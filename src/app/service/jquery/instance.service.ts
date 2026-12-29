import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {map, Observable, shareReplay} from "rxjs";
import {InspectCollectorConfiguration, InstanceEnvironment} from "../../model/trace.model";
import {firstOrThrow, msToSeconds, parseJsonField} from "./request-detail";

/** Colonnes de la page de détail d'une instance ; les alias donnent les clés du modèle `InstanceEnvironment`. */
const INSTANCE_DETAIL_COLUMNS = 'id,type,start,end,app_name:name,version,address,os,re,user,collector,branch,hash,namespace,environement:env,resource,configuration,additionalProperties';

/** Colonnes de base de la liste des instances. */
const SUPERVISION_INSTANCE_LIST_COLUMNS = 'id,app_name:appName,type,start,end,version,branch,hash,os,re,user,version,environement:env,collector,additionalProperties';
/** Colonnes lazy de la liste : clé de table vers expression jquery. */
const LAZY_SUPERVISION_INSTANCE_COLUMNS: Record<string, string> = {
  address: 'address',
  os: 'os',
  re: 're',
  user: 'user'
};

export interface SupervisionInstancePeriod {
  id: string;
  version: string;
  hash: string;
  branch: string;
  address: string;
  start: number;
  end: number | null;
  collector: string;
  additionalProperties: Record<string, unknown> | null;
  os: string;
  re: string;
  appName?: string;
  type?: string;
  user?: string;
  env?: string;
}

@Injectable({providedIn: 'root'})
export class InstanceService {
  constructor(private readonly http: HttpClient) {

  }

  private readonly _resourceCache = new Map<string, Observable<Record<string, unknown> | null>>();

  getInstance<T>(params: any): Observable<T> {
    let url = `${localStorage.getItem('server')}/jquery/instance`;
    return this.http.get<T>(url, {params: params});
  }

  /** Instance par identifiant pour la page de détail ; `instant` reprend le début en secondes, comme dans le modèle. */
  getInstanceDetail(id: string): Observable<InstanceEnvironment> {
    return this.getInstance<any[]>({'id.eq': id, select: INSTANCE_DETAIL_COLUMNS}).pipe(
        map(rows => {
          const row = msToSeconds(firstOrThrow(rows, 'Instance introuvable'));
          return {
            ...row,
            instant: row.start,
            resource: parseJsonField(row.resource),
            configuration: parseJsonField(row.configuration),
            additionalProperties: parseJsonField(row.additionalProperties),
            env: row.env,
            branch: row.branch,
            hash: row.hash,
            re: row.re,
            os: row.os,
            user: row.user,
            version: row.version
          };
        })
    );
  }

  getInstanceConfiguration(id: string): Observable<InspectCollectorConfiguration | null> {
    return this.getInstance<any[]>({'id.eq': id, select: 'configuration'}).pipe(
        map(rows => parseJsonField<InspectCollectorConfiguration>(rows?.[0]?.configuration) ?? null)
    );
  }

  getInstanceResource(id: string): Observable<Record<string, unknown> | null> {
    let resource$ = this._resourceCache.get(id);
    if (!resource$) {
      resource$ = this.getInstance<any[]>({'id.eq': id, select: 'resource'}).pipe(
          map(rows => parseJsonField<Record<string, unknown>>(rows?.[0]?.resource) ?? null),
          shareReplay(1)
      );
      this._resourceCache.set(id, resource$);
    }
    return resource$;
  }

  getNamespaces(): Observable<{ namespace: string }[]> {
    let args = {
      'select': 'namespace',
      'distinct': true,
      'namespace.notNull': '',
      'order': 'namespace.asc'
    }
    return this.getInstance(args);
  }

  getApplications(type: string[], namespace: string): Observable<{ appName: string }[]> {
    let args = {
      'select': 'app_name:appName',
      'distinct': true,
      'app_name.notNull': '',
      'namespace': namespace,
      'type.in': type,
      'order': 'app_name.asc'
    }
    return this.getInstance(args);
  }

  getLastServerStart(namespace: string): Observable<{appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string, minStart: string}[]> {
    return this.getInstance<any>({
      'select': `v1.appName,v1.version,v1.branch,v1.hash,v1.start,v1.end,v1.collector,v1.restart,v1.os,v1.re,v1.address,v1.user,v1.minStart`,
      'cte': `select(branch,hash,start,end,collector,os,re,user,address,app_name,version,rank.over(partition(namespace,app_name).order(start.desc)):rk,start.min.over(partition(namespace,app_name,version)):minStart,count.over(partition(namespace,app_name,version)):restart).criteria(type.eq(SERVER).and(namespace.eq(${namespace}))):v1`,
      'v1.rk': '1', 'order': 'v1.start.desc'
    });
  }

  getInstanceState(namespace: string, since: Date): Observable<{id: string, appName: string, address: string, start: number, end: number, lastTrace: number}[]> {
    let param = {
      'select': 'id,app_name:appName,v1.lastTrace',
      'namespace': namespace,
      'type': 'SERVER',
      'end.isNull': '', // Only consider instances that have no end time (still running or not stopped properly)
      'join': 'innerJoin(v1).criteria(id.eq(v1.instanceEnv))',
      'cte': `instance_trace.select(instance_env,start.max:lastTrace).criteria(start.ge(${since.toISOString()})):v1`,
      'order': 'app_name.asc,v1.lastTrace.desc', //TODO innerjoin : no need for ordering by lastTrace
    };
    return this.getInstance(param);
  }

  getLastServerConfiguration(namespace: string, appName: string): Observable<InspectCollectorConfiguration | null> {
    return this.getInstance<any[]>({
      'select': `v1.configuration.varchar:conf`, //cast json to string : h2 & pg compatible
      'cte': `select(configuration,rank.over(partition(namespace,app_name).order(start.desc)):rk).criteria(type.eq(SERVER).and(namespace.eq(${namespace})).and(app_name.eq(${appName}))):v1`,
      'v1.rk': '1'
    }).pipe(map(res => res?.length > 0 ? JSON.parse(res[0].conf) : null));
  }

  getMainSessionApplication(start: Date, end: Date, namespace: string): Observable<{ appName: string, type: string }[]> {
    let args = {
      'select': 'app_name:appName,main_session.type',
      'distinct': true,
      'id': 'main_session.instance_env',
      'main_session.start.ge': start.toISOString(),
      'main_session.start.lt': end.toISOString(),
      'app_name.notNull': '',
      'namespace': namespace,
      'main_session.type': 'VIEW',
      'order': 'app_name.asc'
    }
    return this.getInstance(args);
  }

  //new
  getInstancesPeriodsByAppName(filters: { namespace: string,appName: string, address: string | undefined}): Observable<{
    id: string,
    version: string,
    hash: string,
    branch: string,
    address:string,
    start: number,
    end: number,
    collector: string,
    re:string,
    type: string,
  }[]> {
    let args: any = {
      'select': 'id,type,start,end,version,address,branch,hash,os,re,collector',
      'namespace': filters.namespace,
      'app_name': filters.appName,
      'order': 'start.asc'
    }
    if(filters.address){
      args['address']= filters.address;
    }
    return this.getInstance(args);
  }

  /**
   * Instances (toutes applications ou celles filtrées) qui chevauchent la période.
   * Colonnes de base + colonnes lazy demandées (clés de la table des instances).
   */
  getSupervisionInstancesPeriods(filters: {namespace: string, start: Date, end: Date, appNames?: string[], type?: string}, lazyColumns: readonly string[] = []): Observable<SupervisionInstancePeriod[]> {
    const criteria = `start.le(${filters.end.toISOString()}).and(end.ge(${filters.start.toISOString()}).or(end.isNull))`;
    const args: Record<string, string> = {
      select: [SUPERVISION_INSTANCE_LIST_COLUMNS, ...lazyColumns.map(c => LAZY_SUPERVISION_INSTANCE_COLUMNS[c])].join(','),
      namespace: filters.namespace,
      [criteria]: '',
      order: 'app_name.asc,start.desc'
    };
    if (filters.appNames?.length) {
      args['app_name.in'] = filters.appNames.join(',');
    }
    if (filters.type) {
      args['type'] = filters.type;
    }
    return this.getInstance<any[]>(args).pipe(map(rows => rows.map(row => ({
      ...row,
      additionalProperties: parseJsonField<Record<string, unknown>>(row.additionalProperties) ?? null
    }))));
  }

  getInstancesByPeriod(filters: { namespace: string, start: Date, end: Date }): Observable<{
    id: string,
    appName: string,
    start: number,
    end: number
  }[]> {
    let criteria = `start.le(${filters.end.toISOString()}).and(end.ge(${filters.start.toISOString()}).or(end.isNull))`;
    let args: any = {
      'select': 'id,app_name:appName,start,end',
      'namespace': filters.namespace,
      [criteria]: '',
      'order': 'app_name.asc,start.desc'
    }
    return this.getInstance(args);
  }
}
