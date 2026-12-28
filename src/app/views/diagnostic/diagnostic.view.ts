import {DecimalPipe} from '@angular/common';
import {Component, inject, OnDestroy, ViewChild} from '@angular/core';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {ActivatedRoute, Params} from '@angular/router';
import {MatDialog} from '@angular/material/dialog';
import {TableProvider} from '@oneteme/jquery-table';
import {ChartComponent} from '@oneteme/jquery-echarts';
import {catchError, EMPTY, finalize, map, merge, Observable, of, Subject, switchMap, takeUntil, tap} from 'rxjs';
import {LogEntry} from '../../model/trace.model';
import {LogEntryService} from '../../service/jquery/log-entry.service';
import {InstanceTraceService} from '../../service/jquery/instance-trace.service';
import {PageTitleService} from '../../service/page-title.service';
import {InstanceService} from '../../service/jquery/instance.service';
import {
  StacktraceDialogComponent
} from '../../shared/_component/exception-display/stacktrace-dialog/stacktrace-dialog.component';
import {DatabaseInfoDialogComponent} from './component/database-info-dialog/database-info-dialog.component';
import {LOG_SYSTEM_TABLE_CONFIG, LOG_TABLE_CONFIG} from '../../shared/_component/table/table.config';
import {app} from '../../../environments/environment';
import {getDefaultRelativePeriod, toDisplayedPeriodEnd} from '../../shared/period-filter';
import {IPeriod, IPeriodNew, IStep, Period, QueryParams} from '../../model/conf.model';
import {parseSizeToBytes, sameQueryParams} from '../../shared/util';
import {DatabaseInfo} from "../../model/request.model";
import {DatabaseRequestService} from "../../service/jquery/database-request.service";
import {TabData} from "../../shared/_component/vertical-tabs/vertical-tabs.component";
import {EnvRouter} from "../../service/router.service";
import {DiagnosticChart, DiagnosticChartContext} from './diagnostic-chart';
import {ACTIVITY_CHART_CONFIG, SEQUENCE_LOSS_CHART_CONFIG} from './diagnostic.config';
import {Constants} from '../constants';

@Component({
  templateUrl: './diagnostic.view.html',
  styleUrls: ['./diagnostic.view.scss']
})
export class DiagnosticView implements OnDestroy {
  private readonly _databaseRequestService = inject(DatabaseRequestService);
  private readonly _router = inject(EnvRouter);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _logEntryService = inject(LogEntryService);
  private readonly _instanceTraceService = inject(InstanceTraceService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly _decimalPipe = inject(DecimalPipe);
  private readonly _dialog = inject(MatDialog);
  private readonly _destroy$ = new Subject<void>();
  private readonly refresh$ = new Subject<void>();
  private readonly _stacktraceCache = new Map<string, {stacktrace: string; errType: string}>();
  private readonly _pendingStacktraceKeys = new Set<string>();

  @ViewChild('activityChartRef') private readonly _activityChartRef: ChartComponent<any, any>;
  @ViewChild('sequenceLossChartRef') private readonly _sequenceLossChartRef: ChartComponent<any, any>;

  /** Colonnes lazy demandées par les tableaux de logs, conservées entre les rechargements. */
  private _lazyAppColumns: string[] = [];
  private _lazySystemColumns: string[] = [];
  readonly anomalyAppTabConfig: TableProvider<LogEntry> = {...LOG_TABLE_CONFIG, lazyLoader: columns => this.loadLazyAppColumns(columns)};
  readonly anomalySystemTabConfig: TableProvider<LogEntry> = {...LOG_SYSTEM_TABLE_CONFIG, lazyLoader: columns => this.loadLazySystemColumns(columns)};
  readonly anomalyTabs: TabData[] = [
    {label: 'Applicatives', icon: 'widgets', count: 0, visible: true, type: 'app', hasError: false, errorCount: 0},
    {label: 'INSPECT', icon: '', imgIcon: './assets/inspect-right.svg', count: 0, visible: true, type: 'system', hasError: false, errorCount: 0}
  ];
  readonly formGroup = new FormGroup({
    range: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required]),
      fromNow: new FormControl<boolean>(null)
    }),
    application: new FormControl<string[]>([], {nonNullable: true})
  });
  appNames: string[] = [];
  /** Période de vie de chaque instance du diagnostic, pour ouvrir la page Instances sur toute sa durée. */
  private readonly _instancePeriods = new Map<string, IPeriod>();
  isLoadingApps = false;
  params: Partial<{ namespace: string, period: Period, fromNow: boolean, application: string[] }> = {};
  logEntryByPeriod: LogEntry[] = [];
  logSystemByPeriod: LogEntry[] = [];
  isLoading = false;
  isLoadingLogs = false;

  databaseInfo: DatabaseInfo | null = null;
  isLoadingDatabaseInfo = true;
  schemaSize = 0;
  databaseSize = 0;
  schemaName = '';
  schemaSizeMb = '';
  databaseSizeMb = '';
  databaseRatio = '...';
  selectedTabIndex: number = 0;

  readonly activityChart = new DiagnosticChart({
    name: 'activity',
    chartType: 'line',
    createConfig: ACTIVITY_CHART_CONFIG,
    // « Opérations en cours » est un arriéré : cumulé dans le temps, sinon c'est la variation nette par période
    fetch: (service, request, filters) => service.getActivityCustom(request, {...filters, cumulative: ['pending']})
  }, this.chartContext(() => this._activityChartRef), this._instanceTraceService);

  readonly sequenceLossChart = new DiagnosticChart({
    name: 'sequence-loss',
    chartType: 'column',
    createConfig: SEQUENCE_LOSS_CHART_CONFIG,
    fetch: (service, request, filters) => service.getSequenceLossCustom(request, filters)
  }, this.chartContext(() => this._sequenceLossChartRef), this._instanceTraceService);

  constructor() {
    this._pageTitleService.set({icon: 'troubleshoot', iconOutlined: true, title: 'Diagnostic', subtitle: Constants.MAPPING_TYPE['diagnostic']?.subtitle});
    this._databaseRequestService.getDatabaseInfo().pipe(
        tap(info => {
          if (info?.[0]) {
            this.databaseInfo = info[0];
            this.schemaName = info[0].schema;
            this.schemaSizeMb = info[0].size_schema;
            this.databaseSizeMb = info[0].size_database;
            this.schemaSize = parseSizeToBytes(info[0].size_schema);
            this.databaseSize = parseSizeToBytes(info[0].size_database);
            this.databaseRatio = this.databaseSize
                ? `${((this.schemaSize / this.databaseSize) * 100).toFixed(2)} %`
                : '...';
          }
        }),
        catchError(() => EMPTY),
        finalize(() => this.isLoadingDatabaseInfo = false),
        takeUntil(this._destroy$)
    ).subscribe();
    merge(
        this._activatedRoute.queryParams,
        this.refresh$.pipe(map(() => this._activatedRoute.snapshot.queryParams))
    ).pipe(
        switchMap(queryParams => {
          this.params = this.buildParams(queryParams);
          this.formGroup.patchValue({
            range: {start: this.params.period.start, end: toDisplayedPeriodEnd(this.params.period.end), fromNow: this.params.fromNow},
            application: this.params.application
          }, {emitEvent: false});
          this.isLoadingApps = true;
          this.resetActivityData();
          this.activityChart.reset();
          this.sequenceLossChart.reset();
          this.isLoading = true;
          this.isLoadingLogs = true;

          const logs$ = merge(
              this._logEntryService.getActivityByPeriod(this.args, this._lazyAppColumns).pipe(
                  tap(logs => {
                    this.logEntryByPeriod = logs;
                    this.syncAnomalyTabCounts();
                  }),
                  catchError(() => EMPTY)
              ),
              this._logEntryService.getSystemActivityLogs(this.args, this._lazySystemColumns).pipe(
                  tap(logs => {
                    this.logSystemByPeriod = logs;
                    this.syncAnomalyTabCounts();
                  }),
                  catchError(() => EMPTY)
              )
          ).pipe(finalize(() => this.isLoadingLogs = false));

          return merge(
              logs$,
              this._instanceService.getInstancesByPeriod({namespace: this.params.namespace, start: this.params.period.start, end: this.params.period.end}).pipe(
                  tap(instances => {
                    this.appNames = [...new Set(instances.map(instance => instance.appName).filter(Boolean))];
                    instances.forEach(instance => this._instancePeriods.set(instance.id, new IPeriod(new Date(instance.start), new Date(instance.end ?? Date.now()))));
                  }),
                  catchError(() => EMPTY),
                  finalize(() => this.isLoadingApps = false)
              )
          ).pipe(finalize(() => this.isLoading = false));
        }),
        takeUntil(this._destroy$)
    ).subscribe();
  }

  ngOnDestroy(): void {
    this._destroy$.next();
    this._destroy$.complete();
    this.activityChart.destroy();
    this.sequenceLossChart.destroy();
    this._pageTitleService.clear();
  }

  get args() {
    return {namespace: this.params.namespace, start: this.params.period.start, end: this.params.period.end, application: this.params.application}
  }

  private buildParams(queryParams: Params): Partial<{ namespace: string, period: Period, fromNow: boolean, application: string[] }> {
    const toDate = (value: string) => {
      const date = new Date(value);
      return isNaN(date.getTime()) ? null : date;
    };
    const namespace = queryParams.namespace;
    const application = !queryParams.application ? [] : Array.isArray(queryParams.application) ? queryParams.application : [queryParams.application];
    const step = Number(queryParams.step);
    const until = toDate(queryParams.until);

    let period: IPeriodNew | IStep;
    if (until) {
      period = new IPeriodNew(step, until);
    } else {
      period = new IStep(step);
    }
    return {namespace, period: period, fromNow: period instanceof IStep, application};
  }

  private buildQueryParams(params: Partial<{ namespace: string, period: Period, application: string[] }>): Params {
    return {
      namespace: params.namespace,
      application: params.application,
      ...params.period.buildParams()
    };
  }

  search(event: MouseEvent): void {
    if (this.formGroup.valid) {
      const {start, end, fromNow} = this.formGroup.controls.range.getRawValue();
      const until = new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1);
      const diff = Math.round((until.getTime() - new Date(start).getTime()) / 60000);
      this.params.period = fromNow ? new IStep(diff) : new IPeriodNew(diff, until);
      this.params.application = this.formGroup.controls.application.value;
      const queryParams = this.buildQueryParams(this.params);
      if (!event.ctrlKey && sameQueryParams(queryParams, this._activatedRoute.snapshot.queryParams)) {
        this.refresh$.next();
      } else {
        this._router.navigateOnClick(event, [], { relativeTo: this._activatedRoute, queryParams });
      }
    }
  }

  openLogStacktrace(row: LogEntry): void {
    const key = JSON.stringify([row.instanceEnv, row.startMs]);
    const cached = this._stacktraceCache.get(key);

    if (cached) {
      this.openStacktraceDialog(row, cached);
      return;
    }

    if (this._pendingStacktraceKeys.has(key)) {
      return;
    }

    this._pendingStacktraceKeys.add(key);
    this._logEntryService.getStacktrace(row.instanceEnv, row.startMs).pipe(
        takeUntil(this._destroy$),
        finalize(() => this._pendingStacktraceKeys.delete(key))
    ).subscribe(result => {
      this._stacktraceCache.set(key, result);
      this.openStacktraceDialog(row, result);
    });
  }

  private openStacktraceDialog(row: LogEntry, result: {stacktrace: string; errType: string}): void {
    this._dialog.open(StacktraceDialogComponent, {
      width: '80vw',
      height: '60vh',
      data: {
        message: row.message,
        stack: result.stacktrace,
        errType: result.errType
      }
    });
  }

  openInstance(event: MouseEvent, row: LogEntry): void {
    const period = this._instancePeriods.get(row.instanceEnv) ?? this.params.period;
    // Ctrl+clic : l'onglet est ouvert tout de suite, un window.open après l'appel réseau serait bloqué.
    const tab = event.ctrlKey ? this._router.open('', '_blank') : null;
    this._instanceService.getInstanceDetail(row.instanceEnv).pipe(
        map(instance => instance.type === 'CLIENT' ? 'CLIENT' : 'SERVER'),
        catchError(() => of('SERVER')),
        takeUntil(this._destroy$)
    ).subscribe(type => {
      const commands = ['/instances'];
      const extras = {queryParams: {namespace: this.params.namespace, apps: row.appName, type, instance: row.instanceEnv, ...period.buildParams()}};
      if (tab) {
        tab.location.href = `#/${this._router.createUrlTree(commands, extras).toString()}`;
      } else {
        void this._router.navigate(commands, extras);
      }
    });
  }

  private loadLazyAppColumns(columns: string[]): Observable<LogEntry[]> {
    this._lazyAppColumns = [...columns];
    return this._logEntryService.getActivityByPeriod(this.args, this._lazyAppColumns);
  }

  private loadLazySystemColumns(columns: string[]): Observable<LogEntry[]> {
    this._lazySystemColumns = [...columns];
    return this._logEntryService.getSystemActivityLogs(this.args, this._lazySystemColumns);
  }

  openDatabaseInfo(): void {
    this._dialog.open(DatabaseInfoDialogComponent, {
      width: '70vw',
      height: '70vh'
    });
  }

  private resetActivityData(): void {
    this.appNames = [];
    this._instancePeriods.clear();
    this.logEntryByPeriod = [];
    this.logSystemByPeriod = [];
    this.syncAnomalyTabCounts();
  }

  private syncAnomalyTabCounts(): void {
    this.anomalyTabs[0].count = this.logEntryByPeriod.length;
    this.anomalyTabs[1].count = this.logSystemByPeriod.length;
  }

  private chartContext(chart: () => ChartComponent<any, any> | undefined): DiagnosticChartContext {
    return {
      filters: () => ({
        namespace: this.params.namespace,
        start: this.params.period.start,
        end: this.params.period.end,
        application: this.params.application
      }),
      chart,
      decimalPipe: this._decimalPipe
    };
  }
}
