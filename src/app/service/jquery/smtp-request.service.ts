import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {Observable, map} from "rxjs";
import {SmtpSessionExceptionsByPeriodAndappname} from "src/app/model/jquery.model";
import {MailRequestDto} from "../../model/request.model";
import {Mail, MailRequest, MailRequestStage} from "../../model/trace.model";
import {ChartFilterSelection, ChartItem} from "../../views/kpi/kpi.config";
import {applyGroupOptions, DATE_HOUR_COLUMNS, fetchGroupedRows, groupColumn, groupedRequestContext, isDateHour, packDateHour} from "./kpi-date-granularity";
import {withLazyColumns} from "./request-detail";

/** Colonnes de base de la liste SMTP ; l'alias (`colonne:alias`) donne la clé de la réponse. */
const SMTP_REQUEST_LIST_COLUMNS = 'id,host,command,status,start,end,user,thread:threadName';

/** Colonnes lazy : clé de table vers expression jquery (`colonne:alias`, l'alias est la clé de la réponse). */
const LAZY_SMTP_REQUEST_COLUMNS: Record<string, string> = {
    appName: 'instance.app_name:appName',
    appVersion: 'instance.version:appVersion'
};


@Injectable({ providedIn: 'root' })
export class SmtpRequestService {
    constructor(private readonly http: HttpClient) {

    }
    server = `${localStorage.getItem('server')}/v3/query`;

    getSmtp<T>(params: any): Observable<T> {
        let url = `${localStorage.getItem('server')}/jquery/request/smtp`;
        return this.http.get<T>(url, { params: params });
    }

    /** Liste SMTP : colonnes de base + colonnes lazy demandées. jquery renvoie start/end en ms, la page les attend en secondes. */
    getRequestList(criteria: Record<string, any>, lazyColumns: readonly string[] = []): Observable<MailRequestDto[]> {
        const select = [SMTP_REQUEST_LIST_COLUMNS, ...lazyColumns.map(c => LAZY_SMTP_REQUEST_COLUMNS[c])].join(',');
        return this.getSmtp<any[]>({ ...criteria, select }).pipe(
            map(rows => rows.map(row => ({
                ...row,
                start: row.start / 1000,
                end: row.end == null ? null : row.end / 1000
            })))
        );
    }

    getRequestsBySession(id: string, lazyColumns: readonly string[] = []): Observable<MailRequestDto[]> {
        return withLazyColumns(
            this.http.get<MailRequestDto[]>(`${this.server}/session/${id}/request/smtp`),
            lazyColumns,
            columns => this.getRequestList({'join': 'instance', 'parent.eq': id}, columns)
        );
    }

    /** Requête SMTP par identifiant pour la page de détail. */
    getRequestDetail(id: string): Observable<MailRequest> {
        return this.http.get<MailRequest>(`${this.server}/request/smtp/${id}`);
    }

    /** Stages d'une requête SMTP, dans l'ordre d'exécution. */
    getStages(id: string): Observable<MailRequestStage[]> {
        return this.http.get<MailRequestStage[]>(`${this.server}/request/smtp/${id}/stage`);
    }

    /** Mails d'une requête SMTP. */
    getMails(id: string): Observable<Mail[]> {
        return this.http.get<Mail[]>(`${this.server}/request/smtp/${id}/mail`);
    }

    getHost(type: string, filters: any): Observable<{ host: string }[]> {
        return this.http.get<{ host: string }[]>(`${this.server}/request/${type}/hosts`, { params: filters });
    }

    getExceptionByDate(namespace: string, start: Date, end: Date, groupedBy: string): Observable<{date: string, year: number, label: string, count: number}[]> {
        let args = {
            'select': `count:count,start.${groupedBy}:date,start.year:year,status_tranche:label`,
            'join': 'instance',
            'instance.namespace': namespace,
            'start.ge': start.toISOString(),
            'start.lt': end.toISOString(),
            'label.notNull': '',
            'order': 'date.asc'
        }
        return this.getSmtp(args);
    }

    getCustom(data: {series: ChartItem[], indicator: ChartItem, group: ChartItem, stack?: ChartItem },
              filters: {namespace: string, start: Date, end: Date, groupedBy?: string, hosts?: string[], selections?: ChartFilterSelection[] }): Observable<any[]> {
        const ctx = groupedRequestContext(data, filters);
        let args: any = {
            'select': `${data.series.map(d => data.indicator.jquery.value(d.jquery.value()) + ':' + data.indicator.jquery.buildAlias(d.jquery.buildAlias())).join(',')},${groupColumn(data.group, ctx.groupDateHour)}`,
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'join': 'instance'
        }
        applyGroupOptions(args, data, ctx, data.stack ? `${data.stack.jquery.value()}:${data.stack.jquery.buildAlias()}` : undefined);
        if(filters.hosts?.length && !args['host.in']){
            args['host.in'] = filters.hosts.map(value => `"${value}"`).join(',');
        }
        return fetchGroupedRows(request => this.getSmtp<any[]>(request), args, filters.selections, ctx.dateHour, ctx.packAlias);
    }

    getFilters(filter: ChartItem, filters: {namespace: string, start: Date, end: Date, hosts?: string[], groupedBy?: string }) {
        const dateHour = isDateHour(filters.groupedBy, filter.key);
        let args: any = {
            'select': dateHour ? DATE_HOUR_COLUMNS : `${filter.jquery.value()}:${filter.jquery.buildAlias()}`,
            'distinct': 'true',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'join': 'instance'
        }
        if(filters.hosts?.length){
            args['host.in'] = filters.hosts.map(value => `"${value}"`).join(',');
        }
        return this.getSmtp<any[]>(args).pipe(
            map(rows => dateHour ? packDateHour(rows, filter.jquery.buildAlias()) : rows)
        );
    }

    getCountException(filters: { namespace: string, start: Date, end: Date }): Observable<{
        countError: number,
        countTotal: number,
        type: string
    }[]> {
        let args = {
            'select': `count_error:countError,count:countTotal,varchar(smtp):type`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'count.gt': 0
        }
        return this.getSmtp(args);
    }
}
