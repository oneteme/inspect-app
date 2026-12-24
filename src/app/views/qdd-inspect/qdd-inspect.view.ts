import {Component, inject, OnDestroy} from '@angular/core';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {ChartProvider, field} from '@oneteme/jquery-core';
import {combineLatest, forkJoin, of, Subject} from 'rxjs';
import {catchError, finalize, startWith, switchMap, takeUntil} from 'rxjs/operators';
import {app} from '../../../environments/environment';
import {IPeriod, IStep, IStepFrom, Period} from '../../model/conf.model';
import {MissingSessionApplication, MissingSessionRequest, MissingSessionSummary, QddInspectService, QddRequestType} from '../../service/jquery/qdd-inspect.service';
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
  private readonly selectedApplication$ = new Subject<(MissingSessionApplication & {label: string}) | null>();

  readonly types: {value: QddRequestType; question: string}[] = [
    {value: 'JDBC', question: "Les requêtes JDBC qui n'ont pas de session ?"},
    {value: 'HTTP', question: "Les requêtes HTTP qui n'ont pas de session ?"},
    {value: 'FTP', question: "Les requêtes FTP qui n'ont pas de session ?"},
    {value: 'LDAP', question: "Les requêtes LDAP qui n'ont pas de session ?"},
    {value: 'SMTP', question: "Les requêtes SMTP qui n'ont pas de session ?"},
    {value: 'LOCAL', question: "Les requêtes locales qui n'ont pas de session ?"},
    {value: 'EVENT', question: "Les événements qui n'ont pas de session ?"},
    {value: 'HTTP_LINKED', question: "Les requêtes HTTP liées dont la session REST est introuvable ?"},
    {value: 'REST_SESSION_LINKED', question: "Les sessions REST liées dont la requête est introuvable ?"},
    {value: 'ASYNC_PENDING', question: 'Les sessions dont le traitement asynchrone est en cours ?'}
  ];
  readonly typeControl = new FormControl<QddRequestType>('JDBC', {nonNullable: true});
  readonly range = new FormGroup({
    start: new FormControl<Date | null>(null, Validators.required),
    end: new FormControl<Date | null>(null, Validators.required)
  });
  appChartConfig: ChartProvider<string, number> = {
    height: 335,
    series: [{name: 'Requêtes sans session', data: {x: field('label'), y: field('count')}}],
    options: {
      animation: false,
      xAxis: {type: 'category', axisLabel: {hideOverlap: true, rotate: 45}},
      yAxis: {type: 'value', minInterval: 1}
    }
  };
  summary: MissingSessionSummary | null = null;
  applications: (MissingSessionApplication & {label: string})[] = [];
  selectedApplication: (MissingSessionApplication & {label: string}) | null = null;
  applicationsLoading = false;
  applicationsError = false;
  readonly pageSize = 20;
  requestPage = 0;
  requests: MissingSessionRequest[] = [];
  requestsLoading = false;
  requestsError = false;
  currentNamespace = '';

  constructor() {
    this.pageTitleService.set({icon: 'fact_check', iconOutlined: true, title: 'QDD Inspect'});
    combineLatest([this.route.queryParams, this.typeControl.valueChanges.pipe(startWith(this.typeControl.value))]).pipe(
      switchMap(([params, type]) => {
        const {start, end} = this.resolvePeriod(params);
        this.range.patchValue({start, end: toDisplayedPeriodEnd(end)}, {emitEvent: false});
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
          series: [{name: this.typeControl.value === 'ASYNC_PENDING' ? 'Sessions avec traitement asynchrone en cours' : this.typeControl.value === 'REST_SESSION_LINKED' ? 'Sessions REST sans requête liée' : 'Requêtes sans session',
            data: {x: field('label'), y: field('count')}}],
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
        this.selectedApplication = null;
        this.requests = [];
        this.requestPage = 0;
        this.requestsLoading = false;
        this.requestsError = false;
        return this.selectedApplication$.pipe(
          startWith(null),
          switchMap(application => {
            this.selectedApplication = application;
            this.requests = [];
            this.requestPage = 0;
            this.requestsError = false;
            if (!application) {
              this.requestsLoading = false;
              return of(null);
            }
            return this.pageChanges$.pipe(
              startWith(0),
              switchMap(page => {
                this.requestPage = page;
                this.requests = [];
                this.requestsError = false;
                this.requestsLoading = true;
                return this.qddService.getMissingSessionRequests(
                  type, namespace, start, end, page * this.pageSize, this.pageSize + 1, application.appName
                ).pipe(
                  catchError(error => {
                    console.error('Impossible de charger le détail des requêtes sans session', error);
                    this.requestsError = true;
                    return of(null);
                  }),
                  finalize(() => this.requestsLoading = false)
                );
              })
            );
          })
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe(rows => {
      if (rows !== null) this.requests = rows;
    });

  }

  changeRequestPage(page: number): void {
    this.pageChanges$.next(page);
  }

  selectApplication(application: MissingSessionApplication & {label: string}): void {
    this.selectedApplication$.next(application);
  }

  get selectedQuestionWidth(): number {
    return (this.types.find(type => type.value === this.typeControl.value)?.question.length ?? 0) + 8;
  }

  get typeQuestionLabel(): string {
    return this.typeControl.value === 'EVENT' ? 'événements' :
      this.typeControl.value === 'LOCAL' ? 'requêtes locales' :
        this.typeControl.value === 'HTTP_LINKED' ? 'traces HTTP liées' :
        this.typeControl.value === 'REST_SESSION_LINKED' ? 'sessions REST liées' :
        `requêtes ${this.typeControl.value}`;
  }

  get issueLabel(): string {
    if (this.typeControl.value === 'ASYNC_PENDING') return 'sessions dont le traitement asynchrone est en cours';
    if (this.typeControl.value === 'REST_SESSION_LINKED') return 'sessions REST liées sans requête correspondante';
    if (this.typeControl.value === 'HTTP_LINKED') return 'requêtes HTTP liées dont la session REST est introuvable';
    return `${this.typeQuestionLabel} sans session`;
  }

  requestDestination(request: MissingSessionRequest): string {
    if (this.typeControl.value === 'LOCAL') {
      return [request.name, request.type, request.location, request.errType, request.errMsg]
        .filter(Boolean).join(' — ') || 'Non renseignée';
    }
    const authority = `${request.host || ''}${request.port ? ':' + request.port : ''}`;
    if (this.typeControl.value === 'HTTP' || this.typeControl.value === 'HTTP_LINKED' || this.typeControl.value === 'REST_SESSION_LINKED' ||
      (this.typeControl.value === 'ASYNC_PENDING' && request.sessionKind === 'rest')) {
      return `${request.protocol ? request.protocol + '://' : ''}${authority}${request.path || ''}${request.query ? '?' + request.query : ''}` || 'Non renseignée';
    }
    return `${authority}${request.database ? ' / ' + request.database : ''}` || 'Non renseignée';
  }

  get supportsRequestDetails(): boolean {
    return this.typeControl.value !== 'LOCAL' && this.typeControl.value !== 'EVENT' &&
      this.typeControl.value !== 'REST_SESSION_LINKED' && this.typeControl.value !== 'ASYNC_PENDING';
  }

  sessionRouteType(request: MissingSessionRequest): string | null {
    if (request.sessionKind === 'rest') return 'rest';
    const type = request.type?.toLowerCase();
    return type && ['view', 'schedule', 'startup', 'test'].includes(type) ? type : null;
  }

  get requestRouteType(): string {
    const type = this.typeControl.value;
    return type === 'HTTP' || type === 'HTTP_LINKED' ? 'rest' : type.toLowerCase();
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
