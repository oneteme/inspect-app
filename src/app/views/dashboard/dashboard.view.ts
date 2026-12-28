import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {toDisplayedPeriodEnd} from "../../shared/period-filter";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {IPeriodNew, IStep, Period} from "../../model/conf.model";
import {formatters, periodManagement, sameQueryParams, shallowEqual} from "../../shared/util";
import {ActivatedRoute, NavigationEnd, Params} from "@angular/router";
import {EnvRouter} from "../../service/router.service";
import {
  catchError,
  defer,
  EMPTY, filter,
  finalize,
  map,
  merge,
  Observable,
  shareReplay, startWith,
  Subject,
  Subscription,
  switchMap,
  takeUntil,
  tap
} from "rxjs";
import {RestSessionService} from "../../service/jquery/rest-session.service";
import {MainSessionService} from "../../service/jquery/main-session.service";
import {DatePipe} from "@angular/common";
import {Constants} from "../constants";
import {PageTitleService} from "../../service/page-title.service";
import {RestRequestService} from "../../service/jquery/rest-request.service";
import {DatabaseRequestService} from "../../service/jquery/database-request.service";
import {FtpRequestService} from "../../service/jquery/ftp-request.service";
import {SmtpRequestService} from "../../service/jquery/smtp-request.service";
import {LdapRequestService} from "../../service/jquery/ldap-request.service";
import {EventSessionService} from "../../service/event-session.service";
import {InstanceService} from "../../service/jquery/instance.service";

export interface SummaryOverview {
  category: string;
  type: string;
  data: {
    date: string,
    year: number,
    label: string,
    count: number
  }[];
}

export interface Summary {
  category: 'session' | 'request' | 'event';
  label: string;
  subSummaries: SubSummary[];
  hasNoData: boolean;
  categoryLabel: string;
}

export interface SubSummary {
  type: string;
  label: string;
  countError: number;
  countWarn: number;
  countTotal: number;
  isLoading: boolean;
}

export const INIT_SUMMARIES: Summary[] = [
  {
    category: 'session',
    label: Constants.MAPPING_TYPE['treatment'].title,
    subSummaries: [
      {type: 'rest', label: Constants.MAPPING_TYPE['rest'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'schedule', label: Constants.MAPPING_TYPE['schedule'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'startup', label: Constants.MAPPING_TYPE['startup'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'view', label: Constants.MAPPING_TYPE['view'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'test', label: Constants.MAPPING_TYPE['test'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false}
    ],
    hasNoData: false,
    categoryLabel: ' sessions'
  },
  {
    category: 'request',
    label: Constants.MAPPING_TYPE['request'].title,
    subSummaries: [
      {type: 'rest', label: Constants.REQUEST_MAPPING_TYPE['rest'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'jdbc', label: Constants.REQUEST_MAPPING_TYPE['jdbc'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'smtp', label: Constants.REQUEST_MAPPING_TYPE['smtp'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'ftp', label: Constants.REQUEST_MAPPING_TYPE['ftp'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'ldap', label: Constants.REQUEST_MAPPING_TYPE['ldap'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false}
    ],
    hasNoData: false,
    categoryLabel: ' requêtes'
  },
  {
    category: 'event',
    label: Constants.MAPPING_TYPE['event'].title,
    subSummaries: [
      {type: 'log', label: Constants.MAPPING_TYPE['log'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false},
      {type: 'user', label: Constants.MAPPING_TYPE['user'].title, countError: 0, countWarn: 0, countTotal: 0, isLoading: false}
    ],
    hasNoData: false,
    categoryLabel: ' événements'
  }
]

@Component({
  templateUrl: './dashboard.view.html',
  styleUrls: ['./dashboard.view.scss']
})
export class DashboardView implements OnInit, OnDestroy {
  private readonly _activatedRoute: ActivatedRoute = inject(ActivatedRoute);
  private readonly _router: EnvRouter = inject(EnvRouter);
  private readonly _datePipe = inject(DatePipe);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _restSessionService = inject(RestSessionService);
  private readonly _mainSessionService = inject(MainSessionService);
  private readonly _restRequestService = inject(RestRequestService);
  private readonly _databaseRequestService = inject(DatabaseRequestService);
  private readonly _ftpRequestService = inject(FtpRequestService);
  private readonly _smtpRequestService = inject(SmtpRequestService);
  private readonly _ldapRequestService = inject(LdapRequestService);
  private readonly _eventSessionService = inject(EventSessionService);

  private readonly destroy$ = new Subject<void>();
  private readonly refresh$ = new Subject<void>();
  private readonly summaryCache = new Map<string, Observable<SummaryOverview['data']>>();
  private summarySubscription?: Subscription;

  MAPPING_TYPE = Constants.MAPPING_TYPE;

  params: Partial<{ namespace: string, period: Period, fromNow: boolean }> = {};

  periodFilterForm = new FormGroup({
    start: new FormControl<Date | null>(null, [Validators.required]),
    end: new FormControl<Date | null>(null, [Validators.required]),
    fromNow: new FormControl<boolean>(null)
  });

  appRows: {appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string, minStart: string}[] = [];
  instancesByApp: {[app: string]: {id: string, status: PodStatus}[]} = {};
  private filterCache?: {rows: {appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string}[], pods:  {[app: string]: {id: string, status: PodStatus}[]}, type: string, result: typeof this.instanceRows};

  selectedSummary: SummaryOverview = {category: 'instance', type: 'all', data: []};

  summaries = INIT_SUMMARIES;

  isInstanceLoading = false;
  isStateLoading = false;
  isSummaryLoading = false;

  ngOnInit(): void {
    this.initTitlePage();
    merge(
        this._activatedRoute.queryParams,
        this.refresh$.pipe(map(() => this._activatedRoute.snapshot.queryParams))
    ).pipe(
        tap(queryParams => {
          this.params = this.buildParams(queryParams);
          this.patchDateValue(this.params.period.start, toDisplayedPeriodEnd(this.params.period.end), this.params.fromNow);
          this.resetSidebar();
          this.resetSelectedSummary();
        }),
        switchMap(() => merge(
            this.instanceState$(),
            this.lastInstances$(),
            this.mainSessionCount$(),
            this.restSessionCount$(),
            this.restRequestCount$(),
            this.databaseRequestCount$(),
            this.ldapRequestCount$(),
            this.ftpRequestCount$(),
            this.smtpRequestCount$(),
            this.eventCount$()
        )),
        takeUntil(this.destroy$)
    ).subscribe();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  patchDateValue(start: Date, end: Date, fromNow: boolean) {
    this.periodFilterForm.patchValue({
      start: start,
      end: end,
      fromNow: fromNow
    }, {emitEvent: false});
  }

  search(event: MouseEvent) {
    if (this.periodFilterForm.valid) {
      const {start, end, fromNow} = this.periodFilterForm.getRawValue();
      const until = new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1);
      const diff = Math.round((until.getTime() - new Date(start).getTime()) / 60000);
      this.params.period = fromNow ? new IStep(diff) : new IPeriodNew(diff, until);
      const queryParams = this.buildQueryParams(this.params);
      if (!event.ctrlKey && sameQueryParams(queryParams, this._activatedRoute.snapshot.queryParams)) {
        this.refresh$.next();
      } else {
        this._router.navigateOnClick(event, [], { relativeTo: this._activatedRoute, queryParams });
      }
    }
  }

  private initTitlePage() {
    this._pageTitleService.set({
      icon: Constants.MAPPING_TYPE['dashboard']?.icon,
      title: Constants.MAPPING_TYPE['dashboard']?.title,
      iconOutlined: true,
      subtitle: Constants.MAPPING_TYPE['dashboard']?.subtitle
    });
  }

  private buildParams(queryParams: Params): Partial<{ namespace: string, period: Period, fromNow: boolean }> {
    const toDate = (value: string) => {
      const date = new Date(value);
      return isNaN(date.getTime()) ? null : date;
    };
    const namespace = queryParams.namespace;
    const step = Number(queryParams.step);
    const until = toDate(queryParams.until);

    let period: IPeriodNew | IStep;
    if (until) {
      period = new IPeriodNew(step, until);
    } else {
      period = new IStep(step);
    }
    return {namespace, period: period, fromNow: period instanceof IStep};
  }

  private buildQueryParams(params: Partial<{ namespace: string, period: Period }>): Params {
    return {
      namespace: params.namespace,
      ...params.period.buildParams()
    };
  }

  private resetSidebar() {
    this.summaries = INIT_SUMMARIES.map(s => ({...s, hasNoData: false, subSummaries: s.subSummaries.map(sub => ({...sub}))}));
    this.summaryCache.clear();
  }

  private countSummary$(
      category: 'session' | 'request' | 'event',
      match: (s: SubSummary) => boolean,
      request: () => Observable<{type: string, countError: number, countWarn?: number, countTotal: number}[]>
  ): Observable<unknown> {
    const subs = () => this.summaries.find(s => s.category === category).subSummaries.filter(match);
    return defer(() => {
      subs().forEach(s => s.isLoading = true);
      return request();
    }).pipe(
        tap(res => subs().forEach(s => {
          const found = res.find(r => r.type === s.type);
          s.countError = found?.countError || 0;
          s.countWarn = found?.countWarn || 0;
          s.countTotal = found?.countTotal || 0;
        })),
        tap(() => {
          const selected = this.selectedSummary;
          const sub = selected.category === category ? subs().find(s => s.type === selected.type) : null;
          if (sub) {
            this.loadSelectedSummary(sub);
          }
        }),
        catchError(() => {
          subs().forEach(s => {
            s.countError = 0;
            s.countWarn = 0;
            s.countTotal = 0;
          });
          return EMPTY;
        }),
        finalize(() => {
          subs().forEach(s => s.isLoading = false);
          const summary = this.summaries.find(s => s.category === category);
          summary.hasNoData = summary.subSummaries.every(s => !s.isLoading && s.countTotal === 0);
        })
    );
  }

  private get args() {
    return {namespace: this.params.namespace, start: this.params.period.start, end: this.params.period.end};
  }

  private lastInstances$(): Observable<unknown> {
    return defer(() => {
      this.appRows = [];
      this.isInstanceLoading = true;
      return this._instanceService.getLastServerStart(this.params.namespace);
    }).pipe(
        tap(res => {
          this.appRows = res;
        }),
        catchError(() => {
          this.appRows = [];
          return EMPTY;
        }),
        finalize(() => this.isInstanceLoading = false)
    );
  }


  private instanceState$(){
    return defer(() => {
      this.instancesByApp = {};
      this.isStateLoading = true;
      const since = new Date(new Date().getTime() - IGNORE_INSTANCE_AFTER_MS);
      return this._instanceService.getInstanceState(this.params.namespace, since);
    }).pipe(
        tap(res => {
          const now = Date.now();
          const pods: typeof this.instancesByApp = {};
          res.forEach(p => {
            let status: PodStatus = 'active';
            if(now - p.lastTrace > OFFLINE_DELAY_MS) {
              status = 'offline';
            } else if(now - p.lastTrace > PENDING_DELAY_MS) {
              status = 'pending';
            }
            (pods[p.appName] ??= []).push({id: p.id, status});
          });
          this.instancesByApp = pods;
        }),
        catchError(() => {
          this.instancesByApp = {};
          return EMPTY;
        }),
        finalize(() => this.isStateLoading = false)
    );
  }

  private mainSessionCount$() {
    return this.countSummary$('session', s => s.type !== 'rest', () => this._mainSessionService.getCountException(this.args));
  }

  private restSessionCount$() {
    return this.countSummary$('session', s => s.type === 'rest', () => this._restSessionService.getCountException(this.args));
  }

  private restRequestCount$() {
    return this.countSummary$('request', s => s.type === 'rest', () => this._restRequestService.getCountException(this.args));
  }

  private databaseRequestCount$() {
    return this.countSummary$('request', s => s.type === 'jdbc', () => this._databaseRequestService.getCountException(this.args));
  }

  private ldapRequestCount$() {
    return this.countSummary$('request', s => s.type === 'ldap', () => this._ldapRequestService.getCountException(this.args));
  }

  private ftpRequestCount$() {
    return this.countSummary$('request', s => s.type === 'ftp', () => this._ftpRequestService.getCountException(this.args));
  }

  private smtpRequestCount$() {
    return this.countSummary$('request', s => s.type === 'smtp', () => this._smtpRequestService.getCountException(this.args));
  }

  private eventCount$() {
    return this.countSummary$('event', () => true, () => this._eventSessionService.getCountByType(this.args));
  }

  onClickInstance(status: 'all' | PodStatus) {
    this.summarySubscription?.unsubscribe();
    this.selectedSummary = {category: 'instance', type: status, data: []};
  }

  get filteredInstanceRows() {
    const type = this.selectedSummary.type;
    if (this.selectedSummary.category !== 'instance' || type === 'all') {
      return this.appRows;
    }
    const c = this.filterCache;
    if (c && c.rows === this.appRows && c.pods === this.instancesByApp && c.type === type) {
      return c.result;
    }
    const result = this.appRows.filter(r => {
      let hasPod = true;
      if(type == 'offline') {
        hasPod = this.instancesByApp[r.appName] != undefined;
      }
      return !hasPod || this.instancesByApp[r.appName]?.some(p => p.status === type);
    });
    this.filterCache = {rows: this.appRows, pods: this.instancesByApp, type, result};
    return result;
  }

  onClickSummary(category: string, summary: Partial<SubSummary>) {
    this.selectedSummary = {category: category, type: summary.type, data: []};
    this.loadSelectedSummary(summary);
  }

  // Les données du détail sont rechargées une fois les compteurs de la nouvelle période/namespace reçus
  private resetSelectedSummary() {
    this.summarySubscription?.unsubscribe();
    const {category, type} = this.selectedSummary;
    if (['session', 'request', 'event'].includes(category)) {
      this.selectedSummary = {category, type, data: []};
    }
  }

  private loadSelectedSummary(summary: Partial<SubSummary>) {
    this.summarySubscription?.unsubscribe();
    if(summary.type == 'user' || (summary.type !== 'user' && (summary.countError > 0 || summary.countWarn > 0))) {
      const {category, type} = this.selectedSummary;
      const groupedBy = periodManagement(this.params.period.start, this.params.period.end);
      const cacheKey = `${category}|${type}`;

      let request$ = this.summaryCache.get(cacheKey);
      if (!request$) {
        request$ = this.CATEGORY(this.params.namespace, this.params.period.start, this.params.period.end, groupedBy)[category][type]
            .pipe(
                map(r => {
                  formatters[groupedBy](r, this._datePipe);
                  return r;
                }),
                tap({error: () => this.summaryCache.delete(cacheKey)}),
                shareReplay(1)
            );
        this.summaryCache.set(cacheKey, request$);
      }

      this.isSummaryLoading = true;
      this.summarySubscription = request$
          .pipe(
              takeUntil(this.destroy$),
              finalize(() => this.isSummaryLoading = false)
          )
          .subscribe({
            next: res => {
              this.selectedSummary = {...this.selectedSummary, data: res};
            },
            error: () => {
              this.selectedSummary = {...this.selectedSummary, data: []};
            }
          });
    }
  }

  onNavigateInstance(event: MouseEvent, appName: string, instanceId: string) {
    this._router.navigateOnClick(event, ['/supervision', appName], {
      queryParams: {instance: instanceId, ...this.buildQueryParams(this.params)}
    });
  }

  onNavigateSearch(event: MouseEvent, row: {category: string, type: string, label?: string}) {
    const filterKey = row.category === 'event' ? 'type' : 'rangestatus';
    const filter = row.label ? {[filterKey]: [row.label]} : {};
    this._router.navigateOnClick(event, [row.category, row.type], {
      queryParams: {...this.buildQueryParams(this.params), ...filter}
    });
  }

  private CATEGORY = (namespace: string, start: Date, end: Date, groupedBy: string): {
    [key: string]: {
      [key: string]: Observable<{ date: string, year: number, label: string, count: number }[]>
    }
  } => {
    return {
      session: this.SESSION(namespace, start, end, groupedBy),
      request: this.REQUEST(namespace, start, end, groupedBy),
      event: this.EVENT(namespace, start, end, groupedBy)
    };
  }


  private SESSION = (namespace: string, start: Date, end: Date, groupedBy: string): { [key: string]: Observable<{date: string, year: number, label: string, count: number}[]> } => {
    return {
      rest: this._restSessionService.getExceptionByDate(namespace, start, end, groupedBy),
      view: this._mainSessionService.getExceptionByDate(namespace, start, end, groupedBy, 'VIEW'),
      schedule: this._mainSessionService.getExceptionByDate(namespace, start, end, groupedBy, 'SCHEDULE'),
      startup: this._mainSessionService.getExceptionByDate(namespace, start, end, groupedBy, 'STARTUP'),
      test: this._mainSessionService.getExceptionByDate(namespace, start, end, groupedBy, 'TEST')
    };
  };

  private REQUEST = (namespace: string, start: Date, end: Date, groupedBy: string): { [key: string]: Observable<{date: string, year: number, label: string, count: number}[]> } => {
    return {
      rest: this._restRequestService.getExceptionByDate(namespace, start, end, groupedBy),
      jdbc: this._databaseRequestService.getExceptionByDate(namespace, start, end, groupedBy),
      ftp: this._ftpRequestService.getExceptionByDate(namespace, start, end, groupedBy),
      smtp: this._smtpRequestService.getExceptionByDate(namespace, start, end, groupedBy),
      ldap: this._ldapRequestService.getExceptionByDate(namespace, start, end, groupedBy)
    };
  }

  private EVENT = (namespace: string, start: Date, end: Date, groupedBy: string): { [key: string]: Observable<{date: string, year: number, label: string, count: number, countTotal: number}[]> } => {
    return {
      log: this._eventSessionService.getLogEventByDate(namespace, start, end, groupedBy),
      user: this._eventSessionService.getUserEventByDate(namespace, start, end, groupedBy)
    };
  }

  get pendingAppCount() {
    return Object.values(this.instancesByApp).filter(pods => !pods.some(p => p.status === 'active') && pods.some(p => p.status === 'pending')).length;
  }

  get offlineAppCount() {
    return this.appRows.length - this.activeAppCount - this.pendingAppCount; // Stopped instance and offline instance
  }

  get activeAppCount() {
    return Object.values(this.instancesByApp).filter(pods => pods.some(p => p.status === 'active')).length;
  }

  navigateOnRestartClick(event: MouseEvent, minStart: number, server: string) {
    this._router.navigateOnClick(event, ['/instances'], {
      queryParams: {
        namespace: this.params.namespace,
        start: new Date(minStart).toISOString(),
        end: new Date().toISOString(),
        apps: server }
    });
  }
}

export type PodStatus = 'active' | 'pending' | 'offline';
export const PENDING_DELAY_MS = 5 * 60 * 1000; // 5 minutes
export const OFFLINE_DELAY_MS = 60 * 60 * 1000; // 1 hour
const IGNORE_INSTANCE_AFTER_MS = 24 * 60 * 60 * 1000; // 24 hours
