import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {Observable, map} from "rxjs";
import {LdapSessionExceptionsByPeriodAndappname} from "src/app/model/jquery.model";
import {DirectoryRequestDto} from "../../model/request.model";
import {DirectoryRequest, DirectoryRequestStage} from "../../model/trace.model";
import {ChartFilterSelection, ChartItem} from "../../views/kpi/kpi.config";
import {applyGroupOptions, DATE_HOUR_COLUMNS, fetchGroupedRows, groupColumn, groupedRequestContext, isDateHour, packDateHour} from "./kpi-date-granularity";
import {firstOrThrow, msToSeconds, STAGE_EXCEPTION_COLUMNS, toStages} from "./request-detail";

/** Colonnes de base de la liste LDAP ; l'alias (`colonne:alias`) donne la clé de la réponse. */
const LDAP_REQUEST_LIST_COLUMNS = 'id,host,command,status,start,end,user,thread:threadName';

/** Colonnes lazy : clé de table vers expression jquery (`colonne:alias`, l'alias est la clé de la réponse). */
const LAZY_LDAP_REQUEST_COLUMNS: Record<string, string> = {
    protocol: 'protocol',
    appName: 'instance.app_name:appName',
    appVersion: 'instance.version:appVersion'
};


/** Colonnes de la page de détail LDAP ; les alias donnent les clés du modèle `DirectoryRequest`. */
const LDAP_REQUEST_DETAIL_COLUMNS = 'id,host,port,protocol,start,end,user,command,thread:threadName,instance_env:instanceId,parent:sessionId,status';

/** Colonnes des stages LDAP de la page de détail. */
const LDAP_STAGE_COLUMNS = `name,order,start,end,command,payload,parent:requestId,${STAGE_EXCEPTION_COLUMNS}`;

@Injectable({ providedIn: 'root' })
export class LdapRequestService {

    server = `${localStorage.getItem('server')}/v3/query`;

    constructor(private readonly http: HttpClient) {

    }

    getLdap<T>(params: any): Observable<T> {
        let url = `${localStorage.getItem('server')}/jquery/request/ldap`;
        return this.http.get<T>(url, { params: params });
    }

    /** Liste LDAP : colonnes de base + colonnes lazy demandées. jquery renvoie start/end en ms, la page les attend en secondes. */
    getRequestList(criteria: Record<string, any>, lazyColumns: readonly string[] = []): Observable<DirectoryRequestDto[]> {
        const select = [LDAP_REQUEST_LIST_COLUMNS, ...lazyColumns.map(c => LAZY_LDAP_REQUEST_COLUMNS[c])].join(',');
        return this.getLdap<any[]>({ ...criteria, select }).pipe(
            map(rows => rows.map(row => ({
                ...row,
                start: row.start / 1000,
                end: row.end == null ? null : row.end / 1000
            })))
        );
    }

    /** Requête LDAP par identifiant pour la page de détail. */
    getRequestDetail(id: string): Observable<DirectoryRequest> {
        return this.getLdap<any[]>({ 'id.eq': id, select: LDAP_REQUEST_DETAIL_COLUMNS }).pipe(
            map(rows => msToSeconds(firstOrThrow(rows)))
        );
    }

    /** Stages d'une requête LDAP, dans l'ordre d'exécution. */
    getStages(id: string): Observable<DirectoryRequestStage[]> {
        return this.getLdapStage<any[]>({ 'parent.eq': id, join: 'exception', select: LDAP_STAGE_COLUMNS }).pipe(
            map(toStages)
        );
    }

    private getLdapStage<T>(params: any): Observable<T> {
        return this.http.get<T>(`${localStorage.getItem('server')}/jquery/request/ldap/stage`, { params: params });
    }

    getHost(type: string, filters: any): Observable<{ host: string }[]> {
        return this.http.get<{ host: string }[]>(`${this.server}/request/${type}/hosts`, { params: filters });
    }

    getExceptionByDate(filters: { namespace: string, start: Date, end: Date, groupedBy: string, app_name: string, host?: string[],command?: string[]  }): Observable<LdapSessionExceptionsByPeriodAndappname[]> {
        let args = {
            'select': `count:count,count.sum.over(partition(start.${filters.groupedBy}:date,start.year)):countok,error_type:errorType,start.${filters.groupedBy}:date,start.year:year`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
        }
        return this.getLdap(args);
    }

    getExceptionByDateNew(namespace: string, start: Date, end: Date, groupedBy: string): Observable<{date: string, year: number, label: string, count: number}[]> {
        let args = {
            'select': `count:count,start.${groupedBy}:date,start.year:year,status_tranche:label`,
            'join': 'instance',
            'instance.namespace': namespace,
            'start.ge': start.toISOString(),
            'start.lt': end.toISOString(),
            'label.notNull': '',
            'order': 'date.asc'
        }
        return this.getLdap(args);
    }

    getCustom(data: {series: ChartItem[], indicator: ChartItem, group: ChartItem, stack?: ChartItem },
              filters: {namespace: string, start: Date, end: Date, groupedBy?: string, hosts?: string[], selections?: ChartFilterSelection[] }): Observable<any[]> {
        const ctx = groupedRequestContext(data, filters);
        let args: any = {
            'select': `${data.series.map(d => data.indicator.jquery.value(d.jquery.value()) + ':' + data.indicator.jquery.buildAlias(d.jquery.buildAlias())).join(',')},${groupColumn(data.group, ctx.groupDateHour)}`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        }
        applyGroupOptions(args, data, ctx, data.stack ? `${data.stack.jquery.value()}:${data.stack.jquery.buildAlias()}` : undefined);
        if(filters.hosts?.length && !args['host.in']){
            args['host.in'] = filters.hosts.map(value => `"${value}"`).join(',');
        }
        return fetchGroupedRows(request => this.getLdap<any[]>(request), args, filters.selections, ctx.dateHour, ctx.packAlias);
    }

    getFilters(filter: ChartItem, filters: {namespace: string, start: Date, end: Date, hosts: string[], groupedBy?: string }) {
        const dateHour = isDateHour(filters.groupedBy, filter.key);
        let args: any = {
            'select': dateHour ? DATE_HOUR_COLUMNS : `${filter.jquery.value()}:${filter.jquery.buildAlias()}`,
            'distinct': 'true',
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        }
        if(filters.hosts?.length){
            args['host.in'] = filters.hosts.map(value => `"${value}"`).join(',');
        }
        return this.getLdap<any[]>(args).pipe(
            map(rows => dateHour ? packDateHour(rows, filter.jquery.buildAlias()) : rows)
        );
    }

    getCountException(filters: { namespace: string, start: Date, end: Date }): Observable<{
        countError: number,
        countTotal: number,
        type: string
    }[]> {
        let args = {
            'select': `count_error:countError,count:countTotal,varchar(ldap):type`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'count.gt': 0
        }
        return this.getLdap(args);
    }
}
