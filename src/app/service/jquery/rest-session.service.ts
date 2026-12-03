import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {forkJoin, map, Observable} from "rxjs";
import {ExceptionsByPeriodAndAppname} from "../../model/jquery.model";
import {ChartFilterSelection, ChartItem} from "../../views/kpi/kpi.config";
import {RestSessionDto} from "../../model/request.model";
import {HttpSessionStage, RestSession} from "../../model/trace.model";
import {applyGroupOptions, DATE_HOUR_COLUMNS, fetchGroupedRows, groupColumn, groupedRequestContext, isDateHour, packDateHour} from "./kpi-date-granularity";
import {firstOrThrow, msToSeconds, toStages} from "./request-detail";

/** Colonnes de la page de détail d'une session REST ; les alias donnent les clés du modèle `RestSession`. */
const REST_SESSION_DETAIL_COLUMNS = 'id,protocol,method,host,port,path,query,status,start,end,user,api_name:name,auth:authScheme,media:contentType,size_in:inDataSize,size_out:outDataSize,content_encoding_in:inContentEncoding,content_encoding_out:outContentEncoding,thread:threadName,user_agt:userAgent,cache_control:cacheControl,linked,mask:requestsMask,instance_env:instanceId,async_duration:asyncDuration';

/** Colonnes des stages d'une session REST ; `parent:requestId` correspond au modèle `HttpSessionStage`. */
const REST_SESSION_STAGE_COLUMNS = 'name,order,start,end,parent:requestId';

/** Colonnes de base de la liste REST ; l'alias (`colonne:alias`) donne la clé de la réponse. */
const REST_SESSION_LIST_COLUMNS = 'id,method,protocol,path,status,start,end,user,instance.app_name:appName';

/** Colonnes lazy : clé de table vers expression jquery (`colonne:alias`, l'alias est la clé de la réponse). */
const LAZY_REST_SESSION_COLUMNS: Record<string, string> = {
    name: 'api_name:name',
    userAgent: 'user_agt:userAgent',
    host: 'host',
    contentType: 'media:contentType',
    inDataSize: 'size_in:inDataSize',
    outDataSize: 'size_out:outDataSize',
    threadName: 'thread:threadName',
    asyncDuration: 'async_duration:asyncDuration',
    appVersion: 'instance.version:appVersion',
    query: 'query'
};

@Injectable({ providedIn: 'root' })
export class RestSessionService {
    constructor(private http: HttpClient) {

    }

    getRestSession<T>(params: any): Observable<T> {
        let url = `${localStorage.getItem('server')}/jquery/session/rest`;
        return this.http.get<T>(url, { params: params });
    }

    /** Session REST par identifiant pour la page de détail. */
    getRestSessionDetail(id: string): Observable<RestSession> {
        return this.getRestSession<any[]>({ 'id.eq': id, select: REST_SESSION_DETAIL_COLUMNS }).pipe(
            map(rows => msToSeconds(firstOrThrow(rows, 'Session introuvable')))
        );
    }

    /** Stages d'une session REST, dans l'ordre d'exécution. */
    getRestSessionStages(id: string): Observable<HttpSessionStage[]> {
        return this.http.get<any[]>(`${localStorage.getItem('server')}/jquery/session/rest/stage`, { params: { 'parent.eq': id, select: REST_SESSION_STAGE_COLUMNS } }).pipe(
            map(toStages)
        );
    }

    /** Liste REST : colonnes de base + colonnes lazy demandées. jquery renvoie start/end en ms, la page les attend en secondes. */
    getRestSessionList(criteria: Record<string, any>, lazyColumns: readonly string[] = []): Observable<RestSessionDto[]> {
        const select = [REST_SESSION_LIST_COLUMNS, ...lazyColumns.map(c => LAZY_REST_SESSION_COLUMNS[c])].join(',');
        return this.getRestSession<any[]>({ ...criteria, select }).pipe(
            map(rows => rows.map(row => ({
                ...row,
                start: row.start / 1000,
                end: row.end == null ? null : row.end / 1000
            })))
        );
    }

    getHosts(filters: {start: Date, end: Date , namespace: string}): Observable<{ host: string }[]> {
        var args: any = {
            'select': `instance.app_name.distinct:host`,
            'instance.namespace': filters.namespace,
            'instance.type': 'SERVER',
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'join': 'instance',
            'order': 'instance.app_name.asc',
        };

        return this.getRestSession(args);
    }

    getDependencies(filters: {namespace: string, start: Date, end: Date, servers: string[]}): Observable<{count: number, target: string, origin: string}[]> {
        let args: any = {
            'select': `count:count,instance.app_name:origin,instance_join.app_name:target`,
            'rest_request.start.ge': filters.start.toISOString(),
            'rest_request.start.lt': filters.end.toISOString(),
            'rest_session_join.start.ge': filters.start.toISOString(),
            'rest_session_join.start.lt': filters.end.toISOString(),
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'instance_join.namespace': filters.namespace,
            'join': 'innerJoin(instance).criteria(instance_env.eq(instance.id)),innerJoin(rest_request).criteria(id.eq(rest_request.parent)),innerJoin(rest_session:rest_session_join).criteria(rest_request.id.eq(rest_session_join.id)),innerJoin(instance:instance_join).criteria(rest_session_join.instance_env.eq(instance_join.id))',
            'order': 'count.desc'
        }
        if(filters.servers?.length) {
            args['instance_join.app_name.in'] = filters.servers.join(',');
        }
        return this.getRestSession(args);
    }

    getDependents(filters: {namespace: string, start: Date, end: Date, servers: string[]}): Observable<{count: number, target: string, origin: string}[]> {
        let args: any = {
            'select': `rest_session_join.count:count,instance_join.app_name:target,instance.app_name:origin`,
            'rest_request.start.ge': filters.start.toISOString(),
            'rest_request.start.lt': filters.end.toISOString(),
            'rest_session_join.start.ge': filters.start.toISOString(),
            'rest_session_join.start.lt': filters.end.toISOString(),
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'instance.namespace': filters.namespace,
            'join': 'innerJoin(instance).criteria(instance_env.eq(instance.id)),innerJoin(rest_request).criteria(id.eq(rest_request.parent)),innerJoin(rest_session:rest_session_join).criteria(rest_request.id.eq(rest_session_join.id)),innerJoin(instance:instance_join).criteria(rest_session_join.instance_env.eq(instance_join.id))',
            'order': 'count.desc'
        }
        if(filters.servers?.length) {
            args['instance.app_name.in'] = filters.servers.join(',');
        }
        return this.getRestSession(args);
    }

    getExceptionByDate(filters: {namespace: string, start: Date, end: Date, groupedBy: string}): Observable<ExceptionsByPeriodAndAppname[]> {
        let args: any = {
            "select": `start.${filters.groupedBy}:date,error_type:errorType,count:count,count.sum.over(partition(date)):countok,start.year:year`,
            'join': 'instance',
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'instance.namespace': filters.namespace,
            'instance.type': 'SERVER',
            "order": "date.desc,count.desc"
        }
        return this.getRestSession(args);
    }

    getExceptionByDateNew(namespace: string, start: Date, end: Date, groupedBy: string): Observable<{date: string, year: number, label: string, count: number}[]> {
        let args: any = {
            'select': `count:count,start.${groupedBy}:date,start.year:year,status_tranche:label`,
            'join': 'instance',
            'start.ge': start.toISOString(),
            'start.lt': end.toISOString(),
            'instance.namespace': namespace,
            'label.notNull': '',
            'order': 'date.asc'
        }
        return this.getRestSession(args);
    }

    getCountException(filters: { namespace: string, start: Date, end: Date }): Observable<{countError: number, countTotal: number, type: string}[]> {
        let args = {
            'select': `count_error:countError,count:countTotal,varchar(rest):type`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString(),
            'count.gt': 0
        }
        return this.getRestSession(args);
    }

    getCountByNamespace(filters: {namespace: string, start: Date, end: Date}): Observable<{total: number, errors: number}> {
        return this.getRestSession<{count: number, countErrorServer: number, countErrorClient: number}[]>({
            'select': 'count:count,count_error_server:countErrorServer,count_error_client:countErrorClient',
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        }).pipe(map(data => {
            const d = data[0];
            return d ? { total: d.count, errors: (d.countErrorServer ?? 0) + (d.countErrorClient ?? 0) } : { total: 0, errors: 0 };
        }));
    }

    getSizeCustom(
      data: { series: ChartItem[], indicator: ChartItem, group: ChartItem, stack?: ChartItem },
      filters: { namespace: string, start: Date, end: Date, groupedBy?: string, hosts?: string[], selections?: ChartFilterSelection[] }
    ): Observable<any[]> {
        const ctx = groupedRequestContext(data, filters);
        const groupAlias = data.group.jquery.buildAlias();
        const stackAlias = data.stack?.jquery.buildAlias();

        // Une requête par série (size_in, size_out, ...)
        const requests = data.series.map(serie => {
            const serieAlias = data.indicator.jquery.buildAlias(serie.jquery.buildAlias());
            const args = this._buildArgs(`${data.indicator.jquery.value(serie.jquery.value())}:${serieAlias},${groupColumn(data.group, ctx.groupDateHour)}`, filters);
            applyGroupOptions(args, data, ctx, data.stack ? `${data.stack.jquery.value(serie.jquery.buildAlias())}:${stackAlias}` : undefined);
            if (filters.hosts?.length && !args['instance.app_name.in']) {
                args['instance.app_name.in'] = filters.hosts.map(value => `"${value}"`).join(',');
            }
            return fetchGroupedRows(request => this.getRestSession<any[]>(request), args, filters.selections, ctx.dateHour, ctx.packAlias);
        });

        // Fusion des résultats par clé group (+ stack si présent)
        return forkJoin(requests).pipe(
          map((results: any[][]) => {
              const mergeMap = new Map<string, any>();
              results.forEach((rows, i) => {
                  const serieAlias = data.indicator.jquery.buildAlias(data.series[i].jquery.buildAlias());
                  rows.forEach(row => {
                      const key = stackAlias
                        ? `${row[groupAlias]}__${row[stackAlias]}`
                        : `${row[groupAlias]}`;
                      if (!mergeMap.has(key)) {
                          const base: any = { [groupAlias]: row[groupAlias] };
                          if (stackAlias) base[stackAlias] = row[stackAlias];
                          mergeMap.set(key, base);
                      }
                      mergeMap.get(key)![serieAlias] = row[serieAlias];
                  });
              });
              return Array.from(mergeMap.values());
          })
        );
    }

    getCustom(data: {series: ChartItem[], indicator: ChartItem, group: ChartItem, stack?: ChartItem },
              filters: {namespace: string, start: Date, end: Date, groupedBy?: string, hosts?: string[], selections?: ChartFilterSelection[] }): Observable<any[]> {
        const ctx = groupedRequestContext(data, filters);
        const args = this._buildArgs(`${data.series.map(d => data.indicator.jquery.value(d.jquery.value()) + ':' + data.indicator.jquery.buildAlias(d.jquery.buildAlias())).join(',')},${groupColumn(data.group, ctx.groupDateHour)}`, filters);
        applyGroupOptions(args, data, ctx, data.stack ? `${data.stack.jquery.value()}:${data.stack.jquery.buildAlias()}` : undefined);
        Object.assign(args, data.indicator.jquery.serverCriteria ?? {});
        if(filters.hosts?.length && !args['instance.app_name.in']){
            args['instance.app_name.in'] = filters.hosts.join(',');
        }
        return fetchGroupedRows(request => this.getRestSession<any[]>(request), args, filters.selections, ctx.dateHour, ctx.packAlias);
    }

    private _buildArgs(select: string, filters: { namespace: string, start: Date, end: Date }): any {
        return {
            'select': select,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        };
    }

    getFilters(filter: ChartItem, filters: {namespace: string, start: Date, end: Date, hosts: string[], groupedBy?: string }): Observable<any[]> {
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
            args['instance.app_name.in'] = filters.hosts.join(',');
        }
        return this.getRestSession<any[]>(args).pipe(
            map(rows => dateHour ? packDateHour(rows, filter.jquery.buildAlias()) : rows)
        );
    }
}

