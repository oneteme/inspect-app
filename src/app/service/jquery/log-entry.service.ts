import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {map, Observable, of} from "rxjs";
import {LogEntry} from '../../model/trace.model';


/** Colonnes de base de la liste des logs applicatifs. `instance.app_name` et les dimensions des graphiques (cf. DIAGNOSTIC_DIMENSIONS) viennent de la jointure `left_instance`. */
const LOG_ENTRY_BASE_COLUMNS = 'instance_env,start:instant,instance.app_name:appName,log_message,thread,action,has_stack:hasStack,' +
  'instance.version:version';

/** Colonnes lazy (aucun graphique ne les utilise) : clé de table vers expression jquery (`colonne:alias`, l'alias est la clé de la réponse). */
const LAZY_LOG_ENTRY_COLUMNS: Record<string, string> = {
  branch: 'instance.branch:branch'
};

@Injectable({ providedIn: 'root' })
export class LogEntryService {
  constructor(private readonly http: HttpClient) {

  }

  getLogEntry<T>(params: any): Observable<T> {
    let url = `${localStorage.getItem('server')}/jquery/log/entry`;
    return this.http.get<T>(url, { params: params });
  }

  /** Logs applicatifs : colonnes de base + colonnes lazy demandées. */
  getActivityByPeriod(filters: {namespace: string, start: Date, end: Date, application?: string[]}, lazyColumns: readonly string[] = []): Observable<LogEntry[]> {
    const args: any = {
      'select': [LOG_ENTRY_BASE_COLUMNS, ...lazyColumns.map(c => LAZY_LOG_ENTRY_COLUMNS[c])].join(','),
      'join': 'left_instance',
      'instance.namespace': filters.namespace, // todo remove this once @usf fixes the namespace issue in server
      'start.ge': filters.start.toISOString(),
      'start.lt': filters.end.toISOString(),
      'order': 'instant.asc'
    };
    if (filters.application?.length) {
      args['instance.app_name.in'] = filters.application.join(',');
    }
    return this.getLogEntry<any[]>(args).pipe(map(rows => rows.map(row => ({
      instant: row.instant / 1000,
      appName: row.appName ?? '',
      message: row.logMessage ?? '',
      level: row.level ?? '',
      action: row.action ?? '',
      thread: row.thread ?? '',
      instanceEnv: row.instanceEnv ?? '',
      startMs: row.instant,
      hasStack: row.hasStack ?? false,
      version: row.version ?? '',
      branch: row.branch ?? ''
    }))));
  }

  getSystemActivityLogs(filters: {
    namespace: string, start: Date, end: Date, application?: string[],
  }, lazyColumns: readonly string[] = []): Observable<LogEntry[]> {
    const args: any = {
      'select': ['instance_env,start:instant,log_message,thread,action,has_stack:hasStack,instance.version:version',
        ...lazyColumns.map(c => LAZY_LOG_ENTRY_COLUMNS[c])].join(','),
      'join': 'left_instance',
      'instance.app_name': 'inspect-server',
      'start.ge': filters.start.toISOString(),
      'start.lt': filters.end.toISOString(),
      'order': 'instant.asc',
    };
    if (!filters.application?.length) {
      return this.getLogEntry<any[]>(args).pipe(map(rows => rows.map(row => ({
        instant: row.instant / 1000,
        appName: 'inspect-server',
        message: row.logMessage ?? '',
        level: row.level ?? '',
        action: row.action ?? '',
        thread: row.thread ?? '',
        instanceEnv: row.instanceEnv ?? '',
        startMs: row.instant,
        hasStack: row.hasStack ?? false,
        version: row.version ?? '',
        branch: row.branch ?? ''
      }))));
    }
    return of([]);
  }

  getStacktrace(instanceEnv: string, startMs: number): Observable<{ stacktrace: string | null; errType: string | null }> {
    return this.getLogEntry<any[]>({
      select: 'stacktrace:stacktrace,errType:errType',
      instance_env: instanceEnv,
      'start.ge': new Date(startMs).toISOString(),
      'start.lt': new Date(startMs + 1).toISOString()
    }).pipe(map(rows => {
      const row = rows[0];
      return {
        stacktrace: row?.stacktrace?.value ?? row?.stacktrace ?? null,
        errType: row?.errType?.value ?? row?.errType ?? null
      };
    }));
  }
}
