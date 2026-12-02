import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {Observable} from "rxjs";
import {RequestType} from "../../model/request.model";

export interface SessionParent {
  id: string;
  type: string;
}

@Injectable({providedIn: 'root'})
export class SessionParentService {
  constructor(private http: HttpClient) {

  }

  /** Session parente d'une requête, ou null si aucune. */
  getSessionParent(type: RequestType, id: string): Observable<SessionParent | null> {
    return this.http.get<SessionParent | null>(`${localStorage.getItem('server')}/v3/query/${type}/${id}/parent`);
  }
}
