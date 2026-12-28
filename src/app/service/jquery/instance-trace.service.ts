import {Injectable} from "@angular/core";
import {HttpClient} from "@angular/common/http";
import {map, Observable} from "rxjs";
import {applyFilterSelections, ChartFilterSelection, ChartItem} from "../../views/kpi/kpi.config";
import {SEQUENCE_LOSS_CTE_COLUMNS} from "../../views/diagnostic/diagnostic.config";

/** Requête d'un graphique de diagnostic : séries (toutes demandées au serveur), indicateur, axe X et regroupement éventuel. */
export interface DiagnosticChartRequest {
  series: ChartItem[];
  indicator: ChartItem;
  group: ChartItem;
  stack?: ChartItem;
}

export interface DiagnosticFilters {
  namespace: string;
  start: Date;
  end: Date;
  application?: string[];
  selections?: ChartFilterSelection[];
}

@Injectable({ providedIn: 'root' })
export class InstanceTraceService {
  constructor(private readonly http: HttpClient) {

  }

  getInstanceTrace<T>(params: any): Observable<T> {
    const url = `${localStorage.getItem('server')}/jquery/instance/trace`;
    return this.http.get<T>(url, { params: params });
  }


  getInstanceTraceByPeriod(filters: {instance: string, start: Date, end: Date}): Observable<{date: number, pending: number, attempts: number, traceCount: number}[]> {
    let args: any = {
      'select': 'start:date,pending:pending,attempts:attempts,trace_count:traceCount',
      'instance_env.varchar': filters.instance,
      'start.ge': filters.start.toISOString(),
      'start.lt': filters.end.toISOString(),
      'order': 'date.asc'
    }
    return this.getInstanceTrace(args);
  }

  getPendingSum(filters: {instance: string, date: Date}): Observable<number> {
    return this.getInstanceTrace({
      'select': 'pending.sum:pending',
      'instance_env.varchar': filters.instance,
      'start.lt': filters.date.toISOString()
    }).pipe(map((res: {pending: number}[]) => res[0].pending || 0));
  }

  /** Opérations par période et dimension : agrégées par le serveur ; les colonnes `cumulative` sont cumulées dans le temps (arriéré). */
  getActivityCustom(data: DiagnosticChartRequest, filters: DiagnosticFilters & {cumulative?: string[]}): Observable<any[]> {
    const args: any = {
      'select': this.groupedSelect(data),
      'join': 'instance',
      'instance.namespace': filters.namespace,
      'start.ge': filters.start.toISOString(),
      'start.lt': filters.end.toISOString(),
      ...this.orderArg(data)
    };
    this.applyFilters(args, 'instance.app_name', filters);
    return this.getInstanceTrace<any[]>(args).pipe(
      map(rows => this.cumulate(rows, data, filters.cumulative ?? []))
    );
  }

  /**
   * Pertes de séquence par période et dimension : chaque ligne est une trace, comparée à la précédente de la même instance.
   * Les valeurs négatives (reset de séquence) ne sont pas des pertes ; les lignes sans perte sont ignorées.
   */
  getSequenceLossCustom(data: DiagnosticChartRequest, filters: DiagnosticFilters): Observable<any[]> {
    const args: any = {
      'select': this.groupedSelect(data),
      'cte': `select(instance_env:instanceId,instance.namespace:namespace,${SEQUENCE_LOSS_CTE_COLUMNS},start,sequence,attempts,sequence.lag.over(partition(instance_env).order(start.asc)):prev_seq).join(left_instance):v1`,
      'seq.gt(0).or(atm.gt(0))': '',
      'v1.namespace': filters.namespace,
      'v1.start.ge': filters.start.toISOString(),
      'v1.start.lt': filters.end.toISOString(),
      ...this.orderArg(data)
    };
    this.applyFilters(args, 'v1.application', filters);
    return this.getInstanceTrace<any[]>(args).pipe(
      map(rows => this.aggregateLosses(rows, data))
    );
  }

  /** Valeurs distinctes d'une dimension sur la période, pour le panneau de filtres. */
  getDimensionValues(column: string, alias: string, filters: DiagnosticFilters): Observable<any[]> {
    const args: any = {
      'select': `${column}:${alias}`,
      'distinct': 'true',
      'join': 'instance',
      'instance.namespace': filters.namespace,
      'start.ge': filters.start.toISOString(),
      'start.lt': filters.end.toISOString()
    };
    if (filters.application?.length) {
      args['instance.app_name.in'] = filters.application.join(',');
    }
    return this.getInstanceTrace<any[]>(args);
  }

  // Pas de tri pour l'axe issu d'un regroupement (item synthétique de l'organizer).
  private orderArg(data: DiagnosticChartRequest): {order?: string} {
    return data.group.jquery.order ? {order: data.group.jquery.order} : {};
  }

  private groupedSelect(data: DiagnosticChartRequest): string {
    const values = data.series.map(s => `${data.indicator.jquery.value(s.jquery.value())}:${data.indicator.jquery.buildAlias(s.jquery.buildAlias())}`);
    const columns = [data.group, data.stack].filter(Boolean).map(item => `${item!.jquery.value()}:${item!.jquery.buildAlias()}`);
    return [...values, ...columns].join(',');
  }

  // Les valeurs cochées d'une dimension prennent le pas sur le filtre d'applications de l'en-tête (elles en sont issues).
  private applyFilters(args: any, appNameColumn: string, filters: DiagnosticFilters): void {
    if (filters.application?.length) {
      args[`${appNameColumn}.in`] = filters.application.join(',');
    }
    applyFilterSelections(args, filters.selections);
  }

  private cumulate(rows: any[], data: DiagnosticChartRequest, aliases: string[]): any[] {
    if (!aliases.length || data.group.key !== 'date') {
      return rows;
    }
    const stackAlias = data.stack?.jquery.buildAlias();
    const totals = new Map<string, number>();
    return rows.map(row => {
      const next = {...row};
      aliases.forEach(alias => {
        const key = `${alias}|${stackAlias ? row[stackAlias] : ''}`;
        if (row[alias] != null) {
          totals.set(key, (totals.get(key) ?? 0) + Number(row[alias]));
        }
        next[alias] = totals.get(key) ?? null;
      });
      return next;
    });
  }

  private aggregateLosses(rows: any[], data: DiagnosticChartRequest): any[] {
    const groupAlias = data.group.jquery.buildAlias();
    const stackAlias = data.stack?.jquery.buildAlias();
    const aliases = data.series.map(s => data.indicator.jquery.buildAlias(s.jquery.buildAlias()));
    const aggregated = new Map<string, any>();
    rows.forEach(row => {
      if (row[groupAlias] == null || String(row[groupAlias]).trim() === '') return;
      const values = aliases.map(alias => Math.max(0, Number(row[alias]) || 0));
      if (values.every(value => value === 0)) return;
      const key = `${row[groupAlias]}|${stackAlias ? row[stackAlias] : ''}`;
      const current = aggregated.get(key) ?? {
        [groupAlias]: row[groupAlias],
        ...(stackAlias ? {[stackAlias]: row[stackAlias]} : {}),
        ...Object.fromEntries(aliases.map(alias => [alias, 0]))
      };
      aliases.forEach((alias, i) => current[alias] += values[i]);
      aggregated.set(key, current);
    });
    return [...aggregated.values()];
  }

  getLastInstanceTrace(filters: {instance: string[]}): Observable<{id: string, date: number}[]> {
    let args: any = {
      'select': 'instance_env:id,start:date',
      'instance_env.varchar.in': filters.instance.join(','),
      'rank.over(partition(instance_env).order(start.desc))': '1'
    }
    return this.getInstanceTrace(args);
  }


}
