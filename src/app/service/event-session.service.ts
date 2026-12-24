import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {map, Observable} from "rxjs";
import {MainSessionType, SessionEventDto} from "../model/request.model";
import {SessionEvent} from "../model/trace.model";
import {RawEvent} from "../shared/navigation-history";

/** Colonnes de base de la liste ; l'alias (`colonne:alias`) donne la clé de la réponse. sessionId reste en base : il sert au lien de détail. */
const SESSION_EVENT_LIST_COLUMNS = 'start:instant,type,value,sessionId,scope,instance.app_name:appName';

// Columns for UserEvents list => "Section" header is the value in location (and not scope)
const USER_EVENT_LIST_COLUMNS = 'start:instant,type,value,sessionId,location:scope,instance.app_name:appName';

/** Colonnes lazy : clé de table vers expression jquery. */
const LAZY_SESSION_EVENT_COLUMNS: Record<string, string> = {
    namespace: 'instance.namespace:namespace'
};

@Injectable({ providedIn: 'root' })
export class EventSessionService {
    server = `${localStorage.getItem('server')}/v3/query`;

    constructor(private http: HttpClient) {
    }

    getSessionEventsBySession(idSession: string): Observable<SessionEvent[]> {
        return this.http.get<SessionEvent[]>(`${this.server}/session/${idSession}/event`);
    }

    /** Liste jquery : colonnes de base + colonnes lazy demandées. jquery renvoie start en ms, la page attend instant en secondes. */
    getSessionEvents(criteria: Record<string, any>, lazyColumns: readonly string[] = [], isLog: boolean): Observable<SessionEventDto[]> {
        const select = [(isLog ? SESSION_EVENT_LIST_COLUMNS : USER_EVENT_LIST_COLUMNS), ...lazyColumns.map(c => LAZY_SESSION_EVENT_COLUMNS[c])].join(',');
        const params = { ...criteria, join: 'instance', select };
        return this.http.get<any[]>(`${localStorage.getItem('server')}/jquery/session/event`, {params}).pipe(
            map(rows => rows.map(row => ({ ...row, instant: row.instant / 1000 })))
        );
    }

    /** Événements de visibilité et de clic bruts d'un navigateur ; `start` reste en millisecondes. */
    getNavigationEvents(criteria: Record<string, string>): Observable<RawEvent[]> {
        const params = { ...criteria, join: 'instance', select: 'start,type,sessionId,instance.id:instanceId', order: 'start.asc' };
        return this.http.get<RawEvent[]>(`${localStorage.getItem('server')}/jquery/session/event`, {params});
    }

    getSessionEventTypeCount(params: any): Observable<{count: number, type: string}[]> {
        return this.http.get<{count: number, type: string}[]>(`${localStorage.getItem('server')}/jquery/session/event`, {params: params});
    }

    getMainSessionType(idSession: string): Observable<MainSessionType> {
        return this.http.get<MainSessionType>(`${this.server}/session/main/${idSession}`);
    }

    getCountByType(filters: { namespace: string, start: Date, end: Date }): Observable<{countError: number, countWarn: number; countTotal: number, type: string}[]> {
        let args = {
            'select': `count_warn:countWarn,count_error:countError,count:countTotal,fnc_type:type`,
            'join': 'instance',
            'instance.namespace': filters.namespace,
            'start.ge': filters.start.toISOString(),
            'start.lt': filters.end.toISOString()
        }
        return this.http.get<{countError: number, countWarn: number; countTotal: number, type: string}[]>(`${localStorage.getItem('server')}/jquery/session/event`, {params: args});
    }

    getUserEventByDate(namespace: string, start: Date, end: Date, groupedBy: string): Observable<{date: string, year: number, label: string, count: number, countTotal: number}[]> {
        let args = {
            'select': `start.${groupedBy}:date,start.year:year,type:label,count:count,count.sum.over(partition(date)):countTotal`,
            'join': 'instance',
            'instance.namespace': namespace,
            'start.ge': start.toISOString(),
            'start.lt': end.toISOString(),
            'label': 'Initialisation,Click,Dblclick,Scroll,Change,Tab-focus,Tab-blur,Zoom,Resize',
            'order': 'date.asc'
        }
        return this.http.get<{date: string, year: number, label: string, count: number, countTotal: number}[]>(`${localStorage.getItem('server')}/jquery/session/event`, {params: args});
    }

    getLogEventByDate(namespace: string, start: Date, end: Date, groupedBy: string): Observable<{date: string, year: number, label: string, count: number, countTotal: number}[]> {
        let args = {
            'select': `start.${groupedBy}:date,start.year:year,type:label,count:count,count.sum.over(partition(date)):countTotal`,
            'join': 'instance',
            'instance.namespace': namespace,
            'start.ge': start.toISOString(),
            'start.lt': end.toISOString(),
            'label': 'INFO,WARN,ERROR',
            'order': 'date.asc'
        }
        return this.http.get<{date: string, year: number, label: string, count: number, countTotal: number}[]>(`${localStorage.getItem('server')}/jquery/session/event`, {params: args});
    }
}
