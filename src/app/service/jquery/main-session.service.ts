import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {map, Observable} from "rxjs";
import {ExceptionsByPeriodAndAppname} from "src/app/model/jquery.model";
import {ChartFilterSelection, ChartItem} from "../../views/kpi/kpi.config";
import {applyGroupOptions, DATE_HOUR_COLUMNS, fetchGroupedRows, groupColumn, groupedRequestContext, isDateHour, packDateHour} from "./kpi-date-granularity";
import {MainSessionDto} from "../../model/request.model";
import {MainSession} from "../../model/trace.model";
import {firstOrThrow, msToSeconds} from "./request-detail";

/** Colonnes de la page de détail d'une session principale ; les alias donnent les clés du modèle `MainSession`. */
const MAIN_SESSION_DETAIL_COLUMNS = 'id,type,start,end,name,user,location,status,instance_env:instanceId,async_duration:asyncDuration,thread:threadName,mask:requestsMask';

/** Colonnes de base de la liste des sessions principales ; l'alias (`colonne:alias`) donne la clé de la réponse. */
const MAIN_SESSION_LIST_COLUMNS = 'id,location,start,end,user,status,instance.app_name:appName';

/** Colonnes lazy : clé de table vers expression jquery (`colonne:alias`, l'alias est la clé de la réponse). */
const LAZY_MAIN_SESSION_COLUMNS: Record<string, string> = {
    name: 'name',
    asyncDuration: 'async_duration:asyncDuration',
    threadName: 'thread:threadName',
    appVersion: 'instance.version:appVersion'
};

@Injectable({ providedIn: 'root' })
export class MainSessionService {
    constructor(private http: HttpClient) {

    }

    getMainSession<T>(params: any): Observable<T> {
        let url = `${localStorage.getItem('server')}/jquery/session/main`;
        return this.http.get<T>(url, { params: params });
    }

    /** Session principale par identifiant pour la page de détail. */
    getMainSessionDetail(id: string): Observable<MainSession> {
        return this.getMainSession<any[]>({ 'id.eq': id, select: MAIN_SESSION_DETAIL_COLUMNS }).pipe(
            map(rows => msToSeconds(firstOrThrow(rows, 'Session introuvable')))
        );
    }

    /** Liste des sessions principales : colonnes de base + colonnes lazy demandées. jquery renvoie start/end en ms, la page les attend en secondes. */
    getMainSessionList(criteria: Record<string, any>, lazyColumns: readonly string[] = []): Observable<MainSessionDto[]> {
        const select = [MAIN_SESSION_LIST_COLUMNS, ...lazyColumns.map(c => LAZY_MAIN_SESSION_COLUMNS[c])].join(',');
        return this.getMainSession<any[]>({ ...criteria, select }).pipe(
            map(rows => rows.map(row => ({
                ...row,
                start: row.start / 1000,
                end: row.end == null ? null : row.end / 1000
            })))
        );
    }

    getHosts(filters: {start: Date, end: Date, namespace: string, type: string}): Observable<{ host: string }[]> {
        var args: any = {
            'select': `instance.app_name.distinct:host`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'instance.type': 'SERVER',
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'type': filters.type,
            'order': 'instance.app_name.asc',
        };

        return this.getMainSession(args);
    }

    getExceptionByDate(filters: { namespace: string, start: Date, end: Date, groupedBy: string, mainType: string}): Observable<ExceptionsByPeriodAndAppname[]> {
        let args = {
            "select": `start.${filters.groupedBy}:date,error_type,count:count,count.sum.over(partition(date)):countok,start.year:year,type:type`,
            'main_session.type': filters.mainType,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            "order": "date.desc,count.desc"
        }
        return this.getMainSession(args);
    }

    getExceptionByDateNew(namespace: string, start: Date, end: Date, groupedBy: string, mainType: string): Observable<{date: string, year: number, label: string, count: number}[]> {
        let args = {
            'select': `count:count,start.${groupedBy}:date,start.year:year,status_tranche:label`,
            'main_session.type': mainType,
            'join': 'instance',
            'instance.namespace': namespace,
            'start.ge': start.toISOString(),
            'start.lt': end.toISOString(),
            'label.notNull': '',
            'order': 'date.asc'
        }
        return this.getMainSession(args);
    }

    getCountException(filters: { namespace: string, start: Date, end: Date }): Observable<{countError: number, countTotal: number, type: string}[]> {
        let args = {
            'select': `count_error:countError,count:countTotal,main_session.type.lower:type`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'count.gt': 0
        }
        return this.getMainSession(args);
    }

    getDependents(filters: {namespace: string, start: Date, end: Date, servers: string[], type: string}): Observable<{count: number, target: string, origin: string}[]> {
        let args: any = {
            'select': `rest_session_join.count:count,instance_join.app_name:target,instance.app_name:origin`,
            'type': filters.type,
            'rest_request.start.ge': filters.start.toISOString(),
            'rest_request.start.lt': filters.end.toISOString(),
            'rest_session_join.start.ge': filters.start.toISOString(),
            'rest_session_join.start.lt': filters.end.toISOString(),
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'instance.namespace': filters.namespace,
            'instance.type': 'SERVER',
            'join': 'innerJoin(rest_request).criteria(id.eq(rest_request.parent)),innerJoin(rest_session:rest_session_join).criteria(rest_request.id.eq(rest_session_join.id)),innerJoin(instance:instance_join).criteria(instance_join.id.eq(rest_session_join.instance_env)),innerJoin(instance).criteria(instance_env.eq(instance.id))',
            'order': 'count.desc'
        }
        if(filters.servers?.length) {
            args['instance.app_name.in'] = filters.servers.join(',');
        }
        return this.getMainSession(args);
    }

    getUsersView(filters: {namespace: string, date: Date}): Observable<string[]> {
        return this.getMainSession({
            'select': 'user',
            'distinct': true,
            'join': 'instance',
            'user.notNull': '',
            'start.ge': filters.date.toISOString(),
            'type': 'VIEW',
            'instance.namespace': filters.namespace,
            'instance.type': 'CLIENT'
        }).pipe(map((data: {user: string}[]) => (data.map(d => d.user))));
    }

    getCustom(data: {series: ChartItem[], indicator: ChartItem, group: ChartItem, stack?: ChartItem },
              filters: {namespace: string, start: Date, end: Date, hosts?: string[], selections?: ChartFilterSelection[], type: string, groupedBy?: string }): Observable<any[]> {
        const ctx = groupedRequestContext(data, filters);
        let args: any = {
            'select': `${data.series.map(d => data.indicator.jquery.value(d.jquery.value()) + ':' + data.indicator.jquery.buildAlias(d.jquery.buildAlias())).join(',')},${groupColumn(data.group, ctx.groupDateHour)}`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'instance.type': 'SERVER',
            'type': filters.type,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        }
        applyGroupOptions(args, data, ctx, data.stack ? `${data.stack.jquery.value()}:${data.stack.jquery.buildAlias()}` : undefined);
        Object.assign(args, data.indicator.jquery.serverCriteria ?? {});
        if(filters.hosts?.length && !args['instance.app_name.in']){
            args['instance.app_name.in'] = filters.hosts.join(',');
        }
        return fetchGroupedRows(request => this.getMainSession<any[]>(request), args, filters.selections, ctx.dateHour, ctx.packAlias);
    }

    getFilters(filter: ChartItem, filters: {namespace: string, start: Date, end: Date, hosts: string[], type: string, groupedBy?: string }) {
        const dateHour = isDateHour(filters.groupedBy, filter.key);
        let args: any = {
            'select': dateHour ? DATE_HOUR_COLUMNS : `${filter.jquery.value()}:${filter.jquery.buildAlias()}`,
            'distinct': 'true',
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'instance.type': 'SERVER',
            'type': filters.type,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        }
        if(filters.hosts?.length){
            args['instance.app_name.in'] = filters.hosts.join(',');
        }
        return this.getMainSession<any[]>(args).pipe(
            map(rows => dateHour ? packDateHour(rows, filter.jquery.buildAlias()) : rows)
        );
    }
}
