import {HttpClient} from "@angular/common/http";
import {Injectable} from "@angular/core";
import {Observable} from "rxjs";
import {RestSessionDto} from "../model/request.model";
import {
  ExceptionInfo,
  InstanceEnvironment,
  LogEntry,
  MainSession,
  RestSession
} from "../model/trace.model";

@Injectable({providedIn: 'root'})
export class TraceService {

  server = `${localStorage.getItem('server')}/v3/query`;

  constructor(private readonly http: HttpClient) {
  }

  getRestSessions(params: any): Observable<Array<RestSessionDto>> {
    return this.http.get<Array<RestSessionDto>>(`${this.server}/session/rest`, {params: params});
  }

  getRestSessionsByInstance(id: string, instanceStart: Date, start: Date, end: Date): Observable<RestSession[]> {
    let params: any = {
      'start.ge': instanceStart.toISOString(),
      'start.le': end.toISOString(),
    }
    params['end.isNull.or(end.ge(' + start.toISOString() + '))'] = '';
    return this.http.get<RestSession[]>(`${this.server}/instance/${id}/session/rest`, {params: params});
  }

  getMainSessionsByInstance(id: string, instanceStart: Date, start: Date, end: Date): Observable<MainSession[]> {
    let params: any = {
      'start.ge': instanceStart.toISOString(),
      'start.le': end.toISOString(),
    }
    params['end.isNull.or(end.ge(' + start.toISOString() + '))'] = '';
    return this.http.get<MainSession[]>(`${this.server}/instance/${id}/session/main`, {params: params});
  }

  getSessionExceptions(sessionId: string): Observable<ExceptionInfo[]> {
    return this.http.get<ExceptionInfo[]>(`${this.server}/session/${sessionId}/exception`);
  }

  getTree(id: string, type: string) {
    return type == "rest" ? this.http.get(`${this.server}/session/rest/${id}/tree`) :
      this.http.get(`${this.server}/session/main/${id}/tree`);
  }

  getCompare(id: string ){
    return this.http.get(`${this.server}/request/rest/${id}/compare`);
  }

  getInstance(id: string): Observable<InstanceEnvironment> {
    return this.http.get<InstanceEnvironment>(`${this.server}/instance/${id}`);
  }

  getLogEntryByPeriod(instanceId: string, start: Date, end: Date): Observable<LogEntry[]> {
    let params: any = {
      'start.ge': start.toISOString(),
      'start.lt': end.toISOString(),
      'parent.isNull': ''
    };
    return this.http.get<LogEntry[]>(`${this.server}/instance/${instanceId}/log/entry`, {params: params});
  }

  getLogEntryBySession(sessionId): Observable<LogEntry[]> {
    return this.http.get<LogEntry[]>(`${this.server}/instance/${sessionId}/log/entry`);
  }

}
