import {HttpClient} from '@angular/common/http';
import {Injectable} from '@angular/core';
import {forkJoin, map, Observable} from 'rxjs';

export type QddRequestType = 'JDBC' | 'HTTP' | 'FTP' | 'LDAP' | 'SMTP' | 'LOCAL' | 'EVENT' | 'HTTP_LINKED' | 'REST_SESSION_LINKED' | 'ASYNC_PENDING';
type QddDatasetType = Exclude<QddRequestType, 'ASYNC_PENDING'> | 'ASYNC_MAIN' | 'ASYNC_REST';

export interface MissingSessionSummary {
  count: number;
  firstSeen: number | null;
  lastSeen: number | null;
}

export interface MissingSessionApplication extends MissingSessionSummary {
  appName: string | null;
}

export interface MissingSessionRequest {
  id?: string;
  parent?: string | null;
  start: number;
  end?: number | null;
  host?: string | null;
  port?: number | null;
  appName?: string | null;
  protocol?: string | null;
  path?: string | null;
  query?: string | null;
  method?: string | null;
  database?: string | null;
  name?: string | null;
  type?: string | null;
  location?: string | null;
  errType?: string | null;
  errMsg?: string | null;
  eventType?: string | null;
  value?: string | null;
  scope?: string | null;
  threadName?: string | null;
  sessionKind?: 'main' | 'rest';
  linked?: boolean;
}

const REQUEST_DATASETS: Record<QddDatasetType, {path: string; dataset: string; parentField: string}> = {
  JDBC: {path: 'request/database', dataset: 'database_request', parentField: 'parent'},
  HTTP: {path: 'request/rest', dataset: 'rest_request', parentField: 'parent'},
  FTP: {path: 'request/ftp', dataset: 'ftp_request', parentField: 'parent'},
  LDAP: {path: 'request/ldap', dataset: 'ldap_request', parentField: 'parent'},
  SMTP: {path: 'request/smtp', dataset: 'smtp_request', parentField: 'parent'},
  LOCAL: {path: 'request/local', dataset: 'local_request', parentField: 'parent'},
  EVENT: {path: 'session/event', dataset: 'session_event', parentField: 'sessionId'},
  HTTP_LINKED: {path: 'request/rest', dataset: 'rest_request', parentField: 'parent'},
  REST_SESSION_LINKED: {path: 'session/rest', dataset: 'rest_session', parentField: ''},
  ASYNC_MAIN: {path: 'session/main', dataset: 'main_session', parentField: ''},
  ASYNC_REST: {path: 'session/rest', dataset: 'rest_session', parentField: ''}
};

@Injectable({providedIn: 'root'})
export class QddInspectService {
  constructor(private readonly http: HttpClient) {}

  getMissingSessionSummary(type: QddRequestType, namespace: string, start: Date, end: Date): Observable<MissingSessionSummary[]> {
    if (type === 'ASYNC_PENDING') {
      return forkJoin([
        this.getSummary('ASYNC_MAIN', namespace, start, end),
        this.getSummary('ASYNC_REST', namespace, start, end)
      ]).pipe(map(groups => [this.mergeSummary(groups.flat())]));
    }
    return this.getSummary(type, namespace, start, end);
  }

  private getSummary(type: QddDatasetType, namespace: string, start: Date, end: Date): Observable<MissingSessionSummary[]> {
    const {path, dataset} = REQUEST_DATASETS[type];
    const params = {
      ...this.qddParams(type, namespace, start, end),
      select: `count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`
    };
    return this.http.get<MissingSessionSummary[]>(`${localStorage.getItem('server')}/jquery/${path}`, {params});
  }

  getMissingSessionApplications(type: QddRequestType, namespace: string, start: Date, end: Date): Observable<MissingSessionApplication[]> {
    if (type === 'ASYNC_PENDING') {
      return forkJoin([
        this.getApplications('ASYNC_MAIN', namespace, start, end),
        this.getApplications('ASYNC_REST', namespace, start, end)
      ]).pipe(map(groups => {
        const byApplication = new Map<string | null, MissingSessionApplication[]>();
        for (const application of groups.flat()) {
          const existing = byApplication.get(application.appName) || [];
          existing.push(application);
          byApplication.set(application.appName, existing);
        }
        return Array.from(byApplication, ([appName, rows]) => ({appName, ...this.mergeSummary(rows)}))
          .sort((a, b) => b.count - a.count);
      }));
    }
    return this.getApplications(type, namespace, start, end);
  }

  private getApplications(type: QddDatasetType, namespace: string, start: Date, end: Date): Observable<MissingSessionApplication[]> {
    const {path, dataset} = REQUEST_DATASETS[type];
    const params = {
      ...this.qddParams(type, namespace, start, end),
      select: `instance.app_name:appName,count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`,
      order: 'count.desc'
    };
    return this.http.get<MissingSessionApplication[]>(`${localStorage.getItem('server')}/jquery/${path}`, {params});
  }

  getMissingSessionRequests(type: QddRequestType, namespace: string, start: Date, end: Date, offset: number, limit: number, appName?: string | null): Observable<MissingSessionRequest[]> {
    if (type === 'ASYNC_PENDING') {
      return forkJoin([
        this.getRequests('ASYNC_MAIN', namespace, start, end, 0, offset + limit, appName),
        this.getRequests('ASYNC_REST', namespace, start, end, 0, offset + limit, appName)
      ]).pipe(map(([main, rest]) => [
        ...main.map(row => ({...row, sessionKind: 'main' as const})),
        ...rest.map(row => ({...row, sessionKind: 'rest' as const}))
      ].sort((a, b) => b.start - a.start || (a.id || '').localeCompare(b.id || '') || a.sessionKind.localeCompare(b.sessionKind))
        .slice(offset, offset + limit)));
    }
    return this.getRequests(type, namespace, start, end, offset, limit, appName);
  }

  private getRequests(type: QddDatasetType, namespace: string, start: Date, end: Date, offset: number, limit: number, appName?: string | null): Observable<MissingSessionRequest[]> {
    const {path, dataset, parentField} = REQUEST_DATASETS[type];
    const fields = [`${dataset}.start:start`, 'instance.app_name:appName'];
    if (parentField) fields.unshift(`${dataset}.${parentField}:parent`);
    if (type !== 'EVENT') fields.unshift(`${dataset}.id:id`);
    if (type !== 'EVENT') fields.push(`${dataset}.thread:threadName`);
    if (type === 'ASYNC_MAIN') {
      fields.push(`${dataset}.type:type`, `${dataset}.name:name`, `${dataset}.location:location`, `${dataset}.end:end`);
    } else if (type === 'HTTP' || type === 'HTTP_LINKED' || type === 'REST_SESSION_LINKED' || type === 'ASYNC_REST') {
      fields.push(`${dataset}.host:host`, `${dataset}.port:port`);
      fields.push(`${dataset}.protocol:protocol`, `${dataset}.path:path`, `${dataset}.query:query`, `${dataset}.method:method`);
      if (type === 'HTTP_LINKED' || type === 'REST_SESSION_LINKED') fields.push(`${dataset}.linked:linked`);
      if (type === 'ASYNC_REST') fields.push(`${dataset}.end:end`);
    } else if (type === 'JDBC') {
      fields.push(`${dataset}.host:host`, `${dataset}.port:port`);
      fields.push(`${dataset}.db:database`);
    } else if (type === 'LOCAL') {
      fields.push(`${dataset}.name:name`, `${dataset}.type:type`, `${dataset}.location:location`,
        'exception.err_type:errType', 'exception.err_msg:errMsg');
    } else if (type === 'EVENT') {
      fields.push(`${dataset}.type:eventType`, `${dataset}.value:value`, `${dataset}.scope:scope`, `${dataset}.location:location`);
    } else {
      fields.push(`${dataset}.host:host`, `${dataset}.port:port`);
    }
    const params: Record<string, string> = {
      ...this.qddParams(type, namespace, start, end),
      select: fields.join(','),
      order: type === 'EVENT' ? `${dataset}.start.desc,${dataset}.type.asc` : `${dataset}.start.desc,${dataset}.id.asc`,
      offset: String(offset),
      limit: String(limit)
    };
    if (type === 'LOCAL') params.join += ',exception';
    if (appName !== undefined) {
      params[appName === null ? 'instance.app_name.isNull' : 'instance.app_name'] = appName ?? '';
    }
    return this.http.get<MissingSessionRequest[]>(`${localStorage.getItem('server')}/jquery/${path}`, {params});
  }

  private mergeSummary(rows: MissingSessionSummary[]): MissingSessionSummary {
    const first = rows.map(row => row.firstSeen).filter((value): value is number => value != null);
    const last = rows.map(row => row.lastSeen).filter((value): value is number => value != null);
    return {
      count: rows.reduce((sum, row) => sum + row.count, 0),
      firstSeen: first.length ? Math.min(...first) : null,
      lastSeen: last.length ? Math.max(...last) : null
    };
  }

  private qddParams(type: QddDatasetType, namespace: string, start: Date, end: Date): Record<string, string> {
    if (type === 'ASYNC_MAIN' || type === 'ASYNC_REST') {
      const {dataset} = REQUEST_DATASETS[type];
      return {
        join: 'instance',
        'instance.namespace': namespace,
        [`${dataset}.start.ge`]: start.toISOString(),
        [`${dataset}.start.lt`]: end.toISOString(),
        [`${dataset}.async_duration.eq`]: '-1'
      };
    }
    if (type === 'HTTP_LINKED') return this.missingLinkedTraceParams(namespace, start, end);
    if (type === 'REST_SESSION_LINKED') {
      return {
        join: 'instance,leftJoin(rest_request:linked_request).criteria(rest_session.id.eq(linked_request.id))',
        'instance.namespace': namespace,
        'rest_session.start.ge': start.toISOString(),
        'rest_session.start.lt': end.toISOString(),
        'rest_session.linked': 'true',
        'linked_request.id.isNull': ''
      };
    }
    const {dataset, parentField} = REQUEST_DATASETS[type];
    return this.missingSessionParams(dataset, parentField, namespace, start, end);
  }

  private missingSessionParams(dataset: string, parentField: string, namespace: string, start: Date, end: Date): Record<string, string> {
    return {
      join: `instance,leftJoin(main_session).criteria(${dataset}.${parentField}.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.${parentField}.eq(rest_session.id))`,
      'instance.namespace': namespace,
      [`${dataset}.start.ge`]: start.toISOString(),
      [`${dataset}.start.lt`]: end.toISOString(),
      'main_session.id.isNull': '',
      'rest_session.id.isNull': ''
    };
  }

  private missingLinkedTraceParams(namespace: string, start: Date, end: Date): Record<string, string> {
    return {
      join: 'instance,leftJoin(rest_session:linked_session).criteria(rest_request.id.eq(linked_session.id))',
      'instance.namespace': namespace,
      'rest_request.start.ge': start.toISOString(),
      'rest_request.start.lt': end.toISOString(),
      'rest_request.linked': 'true',
      'linked_session.id.isNull': ''
    };
  }
}
