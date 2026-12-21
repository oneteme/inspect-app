import {HttpClient} from '@angular/common/http';
import {Injectable} from '@angular/core';
import {map, Observable} from 'rxjs';

export type QddRequestType = 'JDBC' | 'HTTP' | 'FTP' | 'LDAP' | 'SMTP';

export interface MissingSessionCount {
  date: string;
  count: number;
}

export interface MissingSessionSummary {
  count: number;
  firstSeen: number | null;
  lastSeen: number | null;
}

export interface MissingSessionApplication extends MissingSessionSummary {
  appName: string | null;
}

export interface MissingSessionRequest {
  id: string;
  parent?: string | null;
  start: number;
  host?: string | null;
  port?: number | null;
  appName?: string | null;
  protocol?: string | null;
  path?: string | null;
  query?: string | null;
  method?: string | null;
  database?: string | null;
}

export interface MissingSessionStage {
  name: string;
  order: number;
  start: number;
  end?: number | null;
  errType?: string | null;
  errMsg?: string | null;
  stacktrace?: unknown;
  cause?: unknown;
}

const REQUEST_DATASETS: Record<QddRequestType, {path: string; dataset: string}> = {
  JDBC: {path: 'database', dataset: 'database_request'},
  HTTP: {path: 'rest', dataset: 'rest_request'},
  FTP: {path: 'ftp', dataset: 'ftp_request'},
  LDAP: {path: 'ldap', dataset: 'ldap_request'},
  SMTP: {path: 'smtp', dataset: 'smtp_request'}
};

interface DailyCountResponse {
  year: number | string;
  day: number | string;
  count: number;
}
function formatDay(day: number | string): string {
  const d = new Date(day);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${mm}-${dd}`;
}

@Injectable({providedIn: 'root'})
export class QddInspectService {
  constructor(private readonly http: HttpClient) {}

  getMissingSessions(type: QddRequestType, namespace: string, start: Date, end: Date): Observable<MissingSessionCount[]> {
    const {path, dataset} = REQUEST_DATASETS[type];
    const params = {
      ...this.missingSessionParams(dataset, namespace, start, end),
      select: `${dataset}.start.year:year,${dataset}.start.monthDay:day,count:count`,
      order: 'year.asc,day.asc'
    };

    return this.http.get<DailyCountResponse[]>(`${localStorage.getItem('server')}/jquery/request/${path}`, {params}).pipe(
      map(rows => rows.map(row => ({date: formatDay(row.day), count: row.count})))
    );
  }

  getMissingSessionSummary(type: QddRequestType, namespace: string, start: Date, end: Date): Observable<MissingSessionSummary[]> {
    const {path, dataset} = REQUEST_DATASETS[type];
    const params = {
      ...this.missingSessionParams(dataset, namespace, start, end),
      select: `count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`
    };
    return this.http.get<MissingSessionSummary[]>(`${localStorage.getItem('server')}/jquery/request/${path}`, {params});
  }

  getMissingSessionApplications(type: QddRequestType, namespace: string, start: Date, end: Date): Observable<MissingSessionApplication[]> {
    const {path, dataset} = REQUEST_DATASETS[type];
    const params = {
      ...this.missingSessionParams(dataset, namespace, start, end),
      select: `instance.app_name:appName,count:count,${dataset}.start.min:firstSeen,${dataset}.start.max:lastSeen`,
      order: 'count.desc'
    };
    return this.http.get<MissingSessionApplication[]>(`${localStorage.getItem('server')}/jquery/request/${path}`, {params});
  }

  getMissingSessionRequests(type: QddRequestType, namespace: string, start: Date, end: Date, offset: number, limit: number): Observable<MissingSessionRequest[]> {
    const {path, dataset} = REQUEST_DATASETS[type];
    const fields = [`${dataset}.id:id`, `${dataset}.parent:parent`, `${dataset}.start:start`,
      `${dataset}.host:host`, `${dataset}.port:port`, 'instance.app_name:appName'];
    if (type === 'HTTP') {
      fields.push(`${dataset}.protocol:protocol`, `${dataset}.path:path`, `${dataset}.query:query`, `${dataset}.method:method`);
    } else if (type === 'JDBC') {
      fields.push(`${dataset}.db:database`);
    }
    const params = {
      ...this.missingSessionParams(dataset, namespace, start, end),
      select: fields.join(','),
      order: `${dataset}.start.desc,${dataset}.id.asc`,
      offset: String(offset),
      limit: String(limit)
    };
    return this.http.get<MissingSessionRequest[]>(`${localStorage.getItem('server')}/jquery/request/${path}`, {params});
  }

  getRequestStages(type: QddRequestType, id: string): Observable<MissingSessionStage[]> {
    const {path} = REQUEST_DATASETS[type];
    const params = {
      'parent.eq': id,
      join: 'exception',
      select: 'name,order,start,end,exception.err_type:errType,exception.err_msg:errMsg,exception.stacktrace:stacktrace,exception.cause:cause',
      order: 'order.asc'
    };
    return this.http.get<MissingSessionStage[]>(`${localStorage.getItem('server')}/jquery/request/${path}/stage`, {params});
  }

  private missingSessionParams(dataset: string, namespace: string, start: Date, end: Date): Record<string, string> {
    return {
      join: `instance,leftJoin(main_session).criteria(${dataset}.parent.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.parent.eq(rest_session.id))`,
      'instance.namespace': namespace,
      [`${dataset}.start.ge`]: start.toISOString(),
      [`${dataset}.start.lt`]: end.toISOString(),
      'main_session.id.isNull': '',
      'rest_session.id.isNull': ''
    };
  }
}
