import {DecimalPipe} from "@angular/common";
import {finalize, Observable, of, Subscription} from "rxjs";
import {ChartProvider, remapSliceKeys} from "@oneteme/jquery-core";
import {ChartComponent} from "@oneteme/jquery-echarts";
import {
  buildOrganizerChartBinding,
  handleOrganizerChartEvent,
  OrganizerButtonEvent,
  OrganizerChartBridgeOptions,
  OrganizerConfig,
  OrganizerSliceState,
  OrganizerState
} from "@oneteme/jquery-organizer";
import {InstanceTraceService, DiagnosticChartRequest, DiagnosticFilters} from "../../service/jquery/instance-trace.service";
import {activityPeriodManagement, formatChartDates, PeriodGranularities, resolvePeriodSliceDisplay, resolveViewGranularity} from "../../shared/util";
import {
  buildFilterSelections,
  buildSeries,
  ChartConfig,
  ChartItem,
  lineTypeOptions,
  pivotByStack,
  toFilterValues,
  volumetrySeries
} from "../kpi/kpi.config";
import {STATUS_CHART_PROVIDER_BASE} from "../kpi/kpi.constants";
import {kpiStackBreadcrumbLabel, withKpiChartTypes} from "../kpi/kpi-chart-type";
import {DIAGNOSTIC_DIMENSIONS, DIAGNOSTIC_PERIOD_OPTIONS} from "./diagnostic.config";

export interface DiagnosticChartDefinition {
  name: string;  // nom des fichiers exportés
  chartType: string;
  createConfig: (groupedBy: string) => ChartConfig;
  fetch: (service: InstanceTraceService, request: DiagnosticChartRequest, filters: DiagnosticFilters) => Observable<any[]>;
}

export interface DiagnosticChartContext {
  filters: () => DiagnosticFilters;
  chart: () => ChartComponent<any, any> | undefined;
  decimalPipe: DecimalPipe;
}

const LINE_SYMBOL_SIZE = 6;

/**
 * État et comportement d'un graphique de diagnostic piloté par l'organizer : configuration, requête,
 * panneau de filtres et fil d'Ariane. Même mécanique que les pages KPI, partagée entre les deux graphiques.
 */
export class DiagnosticChart {
  repartition: Partial<{data: any[], loading: boolean, chartConfig: ChartConfig, chartProvider: ChartProvider<string, number>}> = {data: [], loading: true};
  organizer: {config: OrganizerConfig, state: OrganizerState} = {config: {}, state: {}};
  slice: OrganizerSliceState | null = null;
  chartType: string;

  private filterValues: Record<string, string[]> = {};
  private granularity: PeriodGranularities = {axis: '', filter: ''};
  private loaded?: {data: any[], indicator: ChartItem | undefined, group: ChartItem | undefined, stack: ChartItem | undefined};
  private subscription?: Subscription;

  constructor(
    private readonly definition: DiagnosticChartDefinition,
    private readonly context: DiagnosticChartContext,
    private readonly service: InstanceTraceService
  ) {
    this.chartType = definition.chartType;
  }

  /** Repart de la configuration par défaut pour la période courante, puis charge les données. */
  reset(): void {
    const {start, end} = this.context.filters();
    const axis = activityPeriodManagement(start, end);
    this.granularity = {axis, filter: axis};
    this.slice = null;
    this.filterValues = {};
    this.repartition.chartConfig = this.definition.createConfig(axis);
    this.organizer = withKpiChartTypes(buildOrganizerChartBinding(this.repartition.chartConfig, this.organizerOptions()), this.chartType);
    this.fetch();
  }

  destroy(): void {
    this.subscription?.unsubscribe();
  }

  onViewChange(event: OrganizerButtonEvent): void {
    if (event.type === 'chartTypeSelected') {
      this.chartType = event.state.selectedChartType ?? this.chartType;
      this.organizer = withKpiChartTypes(this.organizer, this.chartType);
      return;
    }
    const {start, end} = this.context.filters();
    const granularity = resolveViewGranularity(event.state, this.granularity, start, end, activityPeriodManagement);
    if (granularity !== this.granularity) {
      this.granularity = granularity;
      this.repartition.chartConfig = this.definition.createConfig(granularity.axis);
    }
    const result = handleOrganizerChartEvent(event, this.repartition.chartConfig, this.organizer, this.organizerOptions());
    this.organizer = withKpiChartTypes(result.binding, this.chartType);
    if (result.shouldRefetch) {
      this.fetch();
    } else if (event.type === 'seriesToggled') {
      this.render();
    }
  }

  onSliceChange(sliceState: OrganizerSliceState | null): void {
    this.slice = sliceState;
    if (!sliceState) {
      this.filterValues = {};
    }
    if (sliceState?.filterApplied === true) {
      this.fetch();
    }
  }

  onFilterChange(activeKeys: string[][]): void {
    if (!this.slice) return;
    this.filterValues = toFilterValues(this.slice.sliceConfigs, activeKeys);
    this.fetch();
  }

  get groupLabel(): string {
    return this.repartition.chartConfig?.groups?.items?.find(g => g.selected)?.menu?.label || '';
  }

  get stackLabel(): string {
    return this.selectedIndicator()?.extra?.stacks?.items?.find(s => s.selected)?.menu?.label || '';
  }

  get stackBreadcrumbLabel(): string {
    return kpiStackBreadcrumbLabel(this.organizer.state);
  }

  private selectedIndicator() {
    return this.repartition.chartConfig?.indicators?.items?.find(i => i.selected);
  }

  private fetch(): void {
    const cfg = this.repartition.chartConfig;
    const indicator = this.selectedIndicator();
    const group = cfg.groups.items.find(g => g.selected);
    const stack = indicator?.extra?.stacks?.items?.find(s => s.selected);
    const {start} = this.context.filters();

    this.subscription?.unsubscribe();
    this.repartition.loading = true;
    this.repartition.data = [];
    // Toutes les séries sont demandées au serveur ; l'indicateur choisi restreint seulement celles qui sont tracées.
    this.subscription = this.definition.fetch(this.service, {series: cfg.series.items, indicator, group, stack}, {
      ...this.context.filters(),
      selections: buildFilterSelections(cfg, this.filterValues)
    }).pipe(
      finalize(() => this.repartition.loading = false)
    ).subscribe({
      next: rows => {
        const data = group?.key === 'date' ? formatChartDates(rows, this.granularity.axis, undefined, start) : rows;
        this.loaded = {data, indicator, group, stack};
        this.render();
      },
      error: () => this.repartition.data = []
    });
  }

  /** Trace les séries sélectionnées à partir des lignes déjà chargées, sans nouvelle requête. */
  private render(): void {
    if (!this.loaded) return;
    const cfg = this.repartition.chartConfig;
    const {data, indicator, group, stack} = this.loaded;
    const series = volumetrySeries(cfg.series.items.filter(s => s.selected), indicator);
    const chartSeries = buildSeries(series, indicator, group, stack, data, cfg.stacked);
    this.repartition.data = stack ? pivotByStack(series, indicator, group, stack, data) : data;
    this.repartition.chartProvider = {
      ...this.providerBase(),
      series: chartSeries,
      optionsByType: this.lineOptions(chartSeries)
    } as ChartProvider<string, number>;
  }

  private fetchSliceData(filterKey: string): Observable<any[]> {
    const dimension = DIAGNOSTIC_DIMENSIONS.find(d => d.key === filterKey);
    return dimension ? this.service.getDimensionValues(dimension.column, dimension.key, this.context.filters()) : of([]);
  }

  private organizerOptions(): OrganizerChartBridgeOptions {
    const {start} = this.context.filters();
    return {
      showStack: true,
      onFetchSliceData: (filterKey: string) => this.fetchSliceData(filterKey),
      resolveSliceDisplay: (filterKey: string, menu) => resolvePeriodSliceDisplay(filterKey, menu === 'group' ? this.granularity.axis : this.granularity.filter, start),
      resolveXOptions: (groupKey: string) => groupKey === 'date' ? DIAGNOSTIC_PERIOD_OPTIONS : undefined,
      remapSliceSelection: remapSliceKeys,
      onExportVisual: () => this.context.chart()?.exportImage(this.definition.name),
      onExportData: () => this.context.chart()?.exportData(this.definition.name)
    };
  }

  // Compteurs entiers, tracé sans animation (comportement historique de la page).
  private providerBase(): Partial<ChartProvider<string, number>> {
    return {
      ...STATUS_CHART_PROVIDER_BASE,
      options: {
        ...STATUS_CHART_PROVIDER_BASE.options,
        animation: false,
        yAxis: {
          ...STATUS_CHART_PROVIDER_BASE.options?.yAxis,
          minInterval: 1,
          axisLabel: {
            ...(STATUS_CHART_PROVIDER_BASE.options?.yAxis as any)?.axisLabel,
            formatter: (value: number) => this.context.decimalPipe.transform(value)
          }
        }
      }
    };
  }

  // Marqueurs visibles : une seule période (ex. une journée) reste affichée sur la courbe.
  private lineOptions(series: unknown[]): Partial<Record<string, any>> {
    return Object.fromEntries(Object.entries(lineTypeOptions(series)).map(([type, options]) =>
      [type, {series: options.series.map((s: any) => ({...s, symbolSize: LINE_SYMBOL_SIZE}))}]));
  }
}
