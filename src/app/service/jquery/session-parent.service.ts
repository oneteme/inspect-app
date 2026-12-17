import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {map, Observable, of, switchMap} from "rxjs";
import {RequestType} from "../../model/request.model";

/** Chemin jquery de la table des requêtes pour chaque type de requête. */
const REQUEST_PATHS: Record<RequestType, string> = {
  [RequestType.REST]: 'rest',
  [RequestType.JDBC]: 'database',
  [RequestType.FTP]: 'ftp',
  [RequestType.SMTP]: 'smtp',
  [RequestType.LDAP]: 'ldap'
};

export interface SessionParent {
  id: string;
  type: string;
}

@Injectable({providedIn: 'root'})
export class SessionParentService {
  constructor(private readonly http: HttpClient) {

  }

  /** Session parente d'une requête : session REST, sinon session principale (type = type de la session), ou null si aucune. */
  getSessionParent(type: RequestType, id: string): Observable<SessionParent | null> {
    return this.get<{ parent: string }>(`request/${REQUEST_PATHS[type]}`, { 'id.eq': id, select: 'parent' }).pipe(
        map(rows => rows[0]?.parent ?? null),
        switchMap(parentId => parentId ? this.findSession(parentId) : of(null))
    );
  }

  private findSession(sessionId: string): Observable<SessionParent | null> {
    return this.get<{ id: string }>('session/rest', { 'id.eq': sessionId, select: 'id' }).pipe(
        switchMap(rows => rows.length
            ? of({ id: rows[0].id, type: 'rest' })
            : this.get<SessionParent>('session/main', { 'id.eq': sessionId, select: 'id,type' }).pipe(
                map(rows => rows.length ? { id: rows[0].id, type: rows[0].type } : null)
            ))
    );
  }

  private get<T>(path: string, params: any): Observable<T[]> {
    return this.http.get<T[]>(`${localStorage.getItem('server')}/jquery/${path}`, { params: params });
  }
}
