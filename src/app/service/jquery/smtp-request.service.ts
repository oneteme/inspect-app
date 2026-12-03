import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {Observable, map} from "rxjs";
import {SmtpSessionExceptionsByPeriodAndappname} from "src/app/model/jquery.model";
import {MailRequestDto} from "../../model/request.model";
import {Mail, MailRequest, MailRequestStage} from "../../model/trace.model";
import {ChartFilterSelection, ChartItem} from "../../views/kpi/kpi.config";
import {applyGroupOptions, DATE_HOUR_COLUMNS, fetchGroupedRows, groupColumn, groupedRequestContext, isDateHour, packDateHour} from "./kpi-date-granularity";
import {firstOrThrow, msToSeconds, STAGE_EXCEPTION_COLUMNS, toStages} from "./request-detail";

/** Colonnes de base de la liste SMTP ; l'alias (`colonne:alias`) donne la clé de la réponse. */
const SMTP_REQUEST_LIST_COLUMNS = 'id,host,command,status,start,end,user,thread:threadName';

/** Colonnes lazy : clé de table vers expression jquery (`colonne:alias`, l'alias est la clé de la réponse). */
const LAZY_SMTP_REQUEST_COLUMNS: Record<string, string> = {
    appName: 'instance.app_name:appName',
    appVersion: 'instance.version:appVersion'
};


/** Colonnes de la page de détail SMTP ; les alias donnent les clés du modèle `MailRequest`. */
const SMTP_REQUEST_DETAIL_COLUMNS = 'id,host,port,start,end,user,thread:threadName,command,instance_env:instanceId,parent:sessionId,status';

/** Colonnes des stages SMTP de la page de détail. */
const SMTP_STAGE_COLUMNS = `name,order,start,command,end,parent:requestId,${STAGE_EXCEPTION_COLUMNS}`;

/** Colonnes des mails d'une requête SMTP ; `media` est le type de contenu, `reply_to` la liste de réponse. */
const SMTP_MAIL_COLUMNS = 'subject,from,recipients,media:contentType,reply_to:replyTo,size';

/** Listes stockées en texte séparé par des virgules. */
const splitList = (value: string | null): string[] => value ? value.split(',') : [];

@Injectable({ providedIn: 'root' })
export class SmtpRequestService {
    constructor(private http: HttpClient) {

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

    /** Requête SMTP par identifiant pour la page de détail. */
    getRequestDetail(id: string): Observable<MailRequest> {
        return this.getSmtp<any[]>({ 'id.eq': id, select: SMTP_REQUEST_DETAIL_COLUMNS }).pipe(
            map(rows => msToSeconds(firstOrThrow(rows)))
        );
    }

    /** Stages d'une requête SMTP, dans l'ordre d'exécution. */
    getStages(id: string): Observable<MailRequestStage[]> {
        return this.getSmtpStage<any[]>({ 'parent.eq': id, join: 'exception', select: SMTP_STAGE_COLUMNS }).pipe(
            map(toStages)
        );
    }

    /** Mails d'une requête SMTP ; les listes d'adresses sont découpées par virgule. */
    getMails(id: string): Observable<Mail[]> {
        return this.http.get<any[]>(`${localStorage.getItem('server')}/jquery/request/smtp/mail`, { params: { 'parent.eq': id, select: SMTP_MAIL_COLUMNS } }).pipe(
            map(rows => rows.map(row => ({
                ...row,
                from: splitList(row.from),
                recipients: splitList(row.recipients),
                replyTo: splitList(row.replyTo)
            })))
        );
    }

    private getSmtpStage<T>(params: any): Observable<T> {
        return this.http.get<T>(`${localStorage.getItem('server')}/jquery/request/smtp/stage`, { params: params });
    }

    getHost(type: string, filters: any): Observable<{ host: string }[]> {
        return this.http.get<{ host: string }[]>(`${this.server}/request/${type}/hosts`, { params: filters });
    }

    getExceptionByDate(filters: { namespace: string, start: Date, end: Date, groupedBy: string, app_name: string,host?: string[],command?: string[] }): Observable<SmtpSessionExceptionsByPeriodAndappname[]> {
        let args = {
            'select': `count:count,count.sum.over(partition(start.${filters.groupedBy}:date,start.year)):countok,error_type:errorType,start.${filters.groupedBy}:date,start.year:year`,
            'join': 'instance',
            'instance.namespace': `"${filters.namespace}"`,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'order': 'date.asc'
        }
        return this.getSmtp(args);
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
