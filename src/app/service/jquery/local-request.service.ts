import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {Observable, map} from "rxjs";
import {LocalRequest} from "../../model/trace.model";

/** Colonnes de base de la liste LOCAL ; `host` vient de la jointure instance, toujours présente. */
const LOCAL_REQUEST_LIST_COLUMNS = 'id,name,location,type,start,end,user,thread,status,instance.address:host';

/** Colonnes lazy : clé de table vers expression jquery. `exceptionType` demande la jointure exception. */
const LAZY_LOCAL_REQUEST_COLUMNS: Record<string, string> = {
    appName: 'instance.app_name:appName',
    appVersion: 'instance.version:appVersion',
    exceptionType: 'exception.err_type:exceptionType'
};

@Injectable({ providedIn: 'root' })
export class LocalRequestService {
    constructor(private readonly http: HttpClient) {

    }

    getLocalRequest<T>(params: any): Observable<T> {
        let url = `${localStorage.getItem('server')}/jquery/request/local`;
        return this.http.get<T>(url, { params: params });
    }

    /** Liste LOCAL : colonnes de base + colonnes lazy demandées. jquery renvoie start/end en ms, la page les attend en secondes. */
    getRequestList(criteria: Record<string, any>, lazyColumns: readonly string[] = []): Observable<LocalRequest[]> {
        const select = [LOCAL_REQUEST_LIST_COLUMNS, ...lazyColumns.map(c => LAZY_LOCAL_REQUEST_COLUMNS[c])].join(',');
        const join = lazyColumns.includes('exceptionType') ? 'instance,exception' : 'instance';
        return this.getLocalRequest<any[]>({ ...criteria, join, select }).pipe(
            map(rows => rows.map(row => ({
                ...row,
                start: row.start / 1000,
                end: row.end == null ? null : row.end / 1000
            })))
        );
    }
}
