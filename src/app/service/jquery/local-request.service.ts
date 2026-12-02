import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {Observable} from "rxjs";
import {LocalRequest} from "../../model/trace.model";

@Injectable({ providedIn: 'root' })
export class LocalRequestService {
    constructor(private http: HttpClient) {

    }

    getRequestsBySession(id: string): Observable<LocalRequest[]> {
        return this.http.get<LocalRequest[]>(`${localStorage.getItem('server')}/v3/query/session/${id}/request/local`);
    }
}
