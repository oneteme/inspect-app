import {HttpClient} from '@angular/common/http';
import {Injectable} from '@angular/core';
import {map, Observable} from 'rxjs';

export type QddRequestType = 'JDBC' | 'HTTP' | 'FTP' | 'LDAP' | 'SMTP';

export interface MissingSessionCount {
  date: string;
  count: number;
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
      select: `${dataset}.start.year:year,${dataset}.start.monthDay:day,count:count`,
      join: `instance,leftJoin(main_session).criteria(${dataset}.parent.eq(main_session.id)),leftJoin(rest_session).criteria(${dataset}.parent.eq(rest_session.id))`,
      'instance.namespace': namespace,
      [`${dataset}.start.ge`]: start.toISOString(),
      [`${dataset}.start.lt`]: end.toISOString(),
      'main_session.id.isNull': '',
      'rest_session.id.isNull': '',
      order: 'year.asc,day.asc'
    };

    return this.http.get<DailyCountResponse[]>(`${localStorage.getItem('server')}/jquery/request/${path}`, {params}).pipe(
        map(rows => rows.map(row => ({date: formatDay(row.day), count: row.count})))
    );
  }
}
