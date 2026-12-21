import {Component, inject, OnDestroy} from '@angular/core';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {ChartProvider, field} from '@oneteme/jquery-core';
import {combineLatest, forkJoin, of, Subject} from 'rxjs';
import {catchError, finalize, startWith, switchMap, takeUntil} from 'rxjs/operators';
import {app} from '../../../environments/environment';
import {IPeriod, IStep, IStepFrom, Period} from '../../model/conf.model';
import {MissingSessionApplication, MissingSessionCount, MissingSessionRequest, MissingSessionStage, MissingSessionSummary, QddInspectService, QddRequestType} from '../../service/jquery/qdd-inspect.service';
import {PageTitleService} from '../../service/page-title.service';
import {EnvRouter} from '../../service/router.service';
import {getDefaultRelativePeriod, toDisplayedPeriodEnd} from '../../shared/period-filter';

@Component({
  templateUrl: './qdd-inspect.view.html',
  styleUrls: ['./qdd-inspect.view.scss']
})
export class QddInspectView implements OnDestroy {
  private readonly pageTitleService = inject(PageTitleService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(EnvRouter);
  private readonly qddService = inject(QddInspectService);
  private readonly destroy$ = new Subject<void>();
  private readonly pageChanges$ = new Subject<number>();
  private readonly selectedRequest$ = new Subject<{request: MissingSessionRequest; type: QddRequestType} | null>();

  readonly types: QddRequestType[] = ['JDBC', 'HTTP', 'FTP', 'LDAP', 'SMTP'];
  readonly typeControl = new FormControl<QddRequestType>('JDBC', {nonNullable: true});
  readonly range = new FormGroup({
    start: new FormControl<Date | null>(null, Validators.required),
    end: new FormControl<Date | null>(null, Validators.required)
  });
  readonly chartConfig: ChartProvider<string, number> = {
    height: 335,
    series: [{name: 'Requêtes sans session', data: {x: field('date'), y: field('count')}}],
    options: {
      animation: false,
      xAxis: {type: 'category', axisLabel: {hideOverlap: true, rotate: 45}},
      yAxis: {type: 'value', minInterval: 1}
    }
  };
  appChartConfig: ChartProvider<string, number> = {
    height: 335,
    series: [{name: 'Requêtes sans session', data: {x: field('label'), y: field('count')}}],
    options: {
      animation: false,
      xAxis: {type: 'category', axisLabel: {hideOverlap: true, rotate: 45}},
      yAxis: {type: 'value', minInterval: 1}
    }
  };
  rows: MissingSessionCount[] = [];
  summary: MissingSessionSummary | null = null;
  applications: (MissingSessionApplication & {label: string})[] = [];
  loading = false;
  error = false;
  applicationsLoading = false;
  applicationsError = false;
  readonly pageSize = 20;
  requestPage = 0;
  requests: MissingSessionRequest[] = [];
  requestsLoading = false;
  requestsError = false;
  selectedRequest: MissingSessionRequest | null = null;
  selectedType: QddRequestType = 'JDBC';
  stages: MissingSessionStage[] = [];
  stagesLoading = false;
  stagesError = false;
  currentNamespace = '';

  constructor() {
    this.pageTitleService.set({icon: 'fact_check', iconOutlined: true, title: 'QDD Inspect'});
    combineLatest([this.route.queryParams, this.typeControl.valueChanges.pipe(startWith(this.typeControl.value))]).pipe(
      switchMap(([params, type]) => {
        const period = this.resolvePeriod(params);
        const start = period.start;
        const end = period.end;
        this.range.patchValue({start, end: toDisplayedPeriodEnd(end)}, {emitEvent: false});
        this.rows = [];
        this.error = false;
        this.loading = true;
        return this.qddService.getMissingSessions(type, params.namespace || app.defaultNamespace, start, end).pipe(
          catchError(error => {
            console.error('Impossible de charger les requêtes sans session', error);
            this.error = true;
            return of(null);
          }),
          finalize(() => this.loading = false)
        );
      }),
      takeUntil(this.destroy$)
      ).subscribe(rows => {
      if (rows !== null) {
        this.syncChartCategories(rows);
        this.rows = rows;
      }
    });

    combineLatest([this.route.queryParams, this.typeControl.valueChanges.pipe(startWith(this.typeControl.value))]).pipe(
      switchMap(([params, type]) => {
        const {start, end} = this.resolvePeriod(params);
        const namespace = params.namespace || app.defaultNamespace;
        this.summary = null;
        this.applications = [];
        this.applicationsError = false;
        this.applicationsLoading = true;
        return forkJoin({
          summary: this.qddService.getMissingSessionSummary(type, namespace, start, end),
          applications: this.qddService.getMissingSessionApplications(type, namespace, start, end)
        }).pipe(
          catchError(error => {
            console.error('Impossible de charger la répartition des requêtes sans session', error);
            this.applicationsError = true;
            return of(null);
          }),
          finalize(() => this.applicationsLoading = false)
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe(result => {
      if (result !== null) {
        this.summary = result.summary[0] ?? null;
        this.applications = result.applications.map(application => ({
          ...application,
          label: application.appName || 'Application non renseignée'
        }));
        this.appChartConfig = {
          ...this.appChartConfig,
          options: {
            ...this.appChartConfig.options,
            xAxis: {
              ...(this.appChartConfig.options?.xAxis as object),
              data: this.applications.map(application => application.label)
            }
          }
        };
      }
    });

    combineLatest([this.route.queryParams, this.typeControl.valueChanges.pipe(startWith(this.typeControl.value))]).pipe(
      switchMap(([params, type]) => {
        const {start, end} = this.resolvePeriod(params);
        const namespace = params.namespace || app.defaultNamespace;
        this.currentNamespace = namespace;
        return this.pageChanges$.pipe(
          startWith(0),
          switchMap(page => {
            this.selectedRequest$.next(null);
            this.requestPage = page;
            this.requests = [];
            this.requestsError = false;
            this.requestsLoading = true;
            return this.qddService.getMissingSessionRequests(type, namespace, start, end, page * this.pageSize, this.pageSize + 1).pipe(
              catchError(error => {
                console.error('Impossible de charger le détail des requêtes sans session', error);
                this.requestsError = true;
                return of(null);
              }),
              finalize(() => this.requestsLoading = false)
            );
          })
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe(rows => {
      if (rows !== null) this.requests = rows;
    });

    this.selectedRequest$.pipe(
      switchMap(selection => {
        this.selectedRequest = selection?.request ?? null;
        this.stages = [];
        this.stagesError = false;
        if (!selection) {
          this.stagesLoading = false;
          return of(null);
        }
        this.selectedType = selection.type;
        this.stagesLoading = true;
        return this.qddService.getRequestStages(selection.type, selection.request.id).pipe(
          catchError(error => {
            console.error('Impossible de charger les traces de la requête', error);
            this.stagesError = true;
            return of(null);
          }),
          finalize(() => this.stagesLoading = false)
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe(stages => {
      if (stages !== null) this.stages = stages;
    });
  }

  changeRequestPage(page: number): void {
    this.pageChanges$.next(page);
  }

  showRequest(request: MissingSessionRequest): void {
    this.selectedRequest$.next({request, type: this.typeControl.value});
  }

  requestDestination(request: MissingSessionRequest): string {
    const authority = `${request.host || ''}${request.port ? ':' + request.port : ''}`;
    if (this.typeControl.value === 'HTTP') {
      return `${request.protocol ? request.protocol + '://' : ''}${authority}${request.path || ''}${request.query ? '?' + request.query : ''}` || 'Non renseignée';
    }
    return `${authority}${request.database ? ' / ' + request.database : ''}` || 'Non renseignée';
  }

  get selectedRouteType(): string {
    return this.selectedType === 'HTTP' ? 'rest' : this.selectedType.toLowerCase();
  }

  private syncChartCategories(rows: MissingSessionCount[]): void {
    this.chartConfig.series = [
      {name: 'Requêtes sans session', data: {x: field('date'), y: field('count')}}
    ];
    this.chartConfig.options = {
      ...this.chartConfig.options,
      xAxis: {
        ...(this.chartConfig.options?.xAxis as any),
        data: [...new Set(rows.map(row => row.date))]
      }
    };
  }

  search(event: MouseEvent): void {
    const {start, end} = this.range.getRawValue();
    if (!start || !end || this.range.invalid || start > end) return;
    const exclusiveEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1);
    this.router.navigateOnClick(event, [], {
      relativeTo: this.route,
      queryParams: {start: start.toISOString(), end: exclusiveEnd.toISOString(), step: null, from: null},
      queryParamsHandling: 'merge'
    });
  }

  private resolvePeriod(params: {[key: string]: string}): Period {
    if (params.start && params.end) {
      const start = new Date(params.start);
      const end = new Date(params.end);
      if (Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && start < end) {
        return new IPeriod(start, end);
      }
    }
    const step = Number(params.step);
    const from = Number(params.from);
    if (Number.isFinite(step) && step > 0) {
      return params.from && Number.isFinite(from) && from >= 0 ? new IStepFrom(step, from) : new IStep(step);
    }
    return getDefaultRelativePeriod();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.pageTitleService.clear();
  }
}
