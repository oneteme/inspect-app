import {Component, HostListener, inject, OnDestroy, OnInit} from "@angular/core";
import {ActivatedRoute, NavigationEnd} from "@angular/router";
import {DecimalPipe} from "@angular/common";
import {distinctUntilChanged, filter, finalize, forkJoin, map, startWith, Subject, switchMap, takeUntil, of, catchError, Observable} from "rxjs";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {MachineUsageService} from "../../service/jquery/resource-usage.service";
import {ChartProvider, field} from "@oneteme/jquery-core";
import {EnvRouter} from "../../service/router.service";
import {InstanceService} from "../../service/jquery/instance.service";
import {MatSnackBar} from "@angular/material/snack-bar";
import {PageTitleService} from '../../service/page-title.service';
import {getDefaultRelativePeriod, toDisplayedPeriodEnd, toPeriodEnd} from '../../shared/period-filter';
import {IPeriod, IStep, IStepFrom} from '../../model/conf.model';
import {InstanceEnvironment, MachineResource} from "../../model/trace.model";
import {convertScheduleInterval, shallowEqual} from "../../shared/util";
import {app} from "../../../environments/environment";
import {Constants} from "../constants";

interface InstanceUsage {
  detail: InstanceEnvironment | null;
  usage: { date: number }[];
}

@Component({
  templateUrl: './supervision.view.html',
  styleUrls: ['./supervision.view.scss']
})
export class SupervisionView implements OnInit, OnDestroy {
  private readonly _router = inject(EnvRouter);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _machineUsageService = inject(MachineUsageService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _decimalPipe = inject(DecimalPipe);
  private readonly _snackBar = inject(MatSnackBar);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly $destroy = new Subject<void>();
  private readonly $loadCancel = new Subject<void>();
  private readonly $timelineCancel = new Subject<void>();

  readonly formGroup = new FormGroup({
    range: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required])
    }),
    app: new FormControl<string | null>(null, [Validators.required])
  });
  appNames: string[] = [];
  isLoadingApps = false;
  private loadedNamespace: string | null = null;

  private readonly _yFormatter = (v: number) => this._decimalPipe.transform(v);
  /** Le tooltip reste dans son graphique : avec beaucoup d'instances, il ne doit pas agrandir la page. */
  private readonly _tooltip = {confine: true, extraCssText: 'max-width:90%;max-height:100%;overflow:hidden;'};
  /** Style des séries « maximum » : aire pointillée en dégradé. */
  private readonly _maxSeriesStyle = {
    lineStyle: {type: 'dashed'}, areaStyle: {
      color: {
        type: 'linear',
        x: 0,
        y: 0,
        x2: 0,
        y2: 1,
        colorStops: [{offset: 0, color: '#feb019CC'}, {offset: 1, color: '#feb01911'}]
      }
    }
  };

  readonly USAGE_RESOURCE_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    stacked: false,
    ytitle: '',
    series: [{
      data: {x: field('date'), y: field('maxHeap')},
      name: 'Maximum',
      type: 'area',
      color: '#feb019',
      visible: false
    }, {
      data: {x: field('date'), y: field('commitedHeap')},
      name: 'Allouée',
      color: '#00e396'
    }, {data: {x: field('date'), y: field('usedHeap')}, name: 'Utilisée', color: '#008ffb'}],
    options: {
      animation: false,
      tooltip: this._tooltip,
      dataZoom: [{type: 'inside', xAxisIndex: 0}],
      xAxis: {axisLabel: {hideOverlap: true}},
      yAxis: {axisLabel: {formatter: this._yFormatter}},
      series: [this._maxSeriesStyle]
    }
  };
  readonly USAGE_DISK_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    stacked: false,
    ytitle: '',
    series: [{
      data: {x: field('date'), y: field('diskTotalSpace')},
      name: 'Maximum',
      type: 'area',
      color: '#FEB019',
      visible: false
    }, {data: {x: field('date'), y: field('usedDiskSpace')}, name: 'Utilisée', color: '#008ffb'}],
    options: {
      animation: false,
      tooltip: this._tooltip,
      dataZoom: [{type: 'inside', xAxisIndex: 0}],
      xAxis: {axisLabel: {hideOverlap: true}},
      yAxis: {axisLabel: {formatter: this._yFormatter}},
      series: [this._maxSeriesStyle]
    }
  };
  readonly USAGE_CPU_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    stacked: false,
    series: [{data: {x: field('date'), y: field('cpuUsage')}, name: 'CPU utilisée', color: '#7c3aed'}],
    options: {
      animation: false, tooltip: this._tooltip, dataZoom: [{type: 'inside', xAxisIndex: 0}], xAxis: {axisLabel: {hideOverlap: true}}, yAxis: {
        min: 0, axisLabel: {formatter: (v: number) => `${this._decimalPipe.transform(v)} %`}
      }, legend: {show: true}
    }
  };
  readonly USAGE_THREADS_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    stacked: false,
    series: [{
      data: {x: field('date'), y: field('nbActiveThread')},
      name: 'Threads actifs',
      color: '#2563eb'
    }, {data: {x: field('date'), y: field('nbStartThread')}, name: 'Threads démons', color: '#ea580c'}],
    options: {
      animation: false,
      tooltip: this._tooltip,
      dataZoom: [{type: 'inside', xAxisIndex: 0}],
      xAxis: {axisLabel: {hideOverlap: true}},
      yAxis: {axisLabel: {formatter: this._yFormatter}},
      legend: {show: true}
    }
  };

  usageResourceByPeriod: any[] = [];
  /** Ressource (mémoire, disque, processeurs) de l'instance affichée, pour les badges des graphiques. */
  chartResource: MachineResource | null = null;
  timelineInstances: any[] = [];
  /** Libellé du dock : « Instance » s'il n'y en a qu'une dans la chronologie, « Instances » sinon. */
  get instancesLabel(): string {
    return this.timelineInstances.length === 1 ? 'Instance' : 'Instances';
  }
  isTimelineOpen = false;
  /** La chronologie est créée une fois les instances chargées (ou à la première ouverture), puis conservée. */
  isTimelineMounted = false;
  private timelineKey: string | null = null;
  activeCount = 0;
  isLoading = false;
  params: Partial<{ app: string, instance: string, namespace: string, start: Date, end: Date }> = {};
  period: IPeriod | IStep | IStepFrom;

  ngOnInit() {
    this._router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      startWith(null),
      map(() => this._activatedRoute.snapshot),
      distinctUntilChanged((previous, current) =>
        shallowEqual(previous.params, current.params) && shallowEqual(previous.queryParams, current.queryParams)),
      takeUntil(this.$destroy)
    ).subscribe(() => this.loadRoute());
  }

  ngOnDestroy() {
    this.$loadCancel.next();
    this.$loadCancel.complete();
    this.$destroy.next();
    this.$destroy.complete();
    this._pageTitleService.clear();
  }

  private loadRoute() {
    const {params, queryParams} = this._activatedRoute.snapshot;
    this.params.app = params.app;
    this.params.namespace = queryParams.namespace || app.defaultNamespace;
    this.params.instance = queryParams.instance || undefined;

    if (queryParams.start && queryParams.end) {
      this.period = new IPeriod(new Date(queryParams.start), new Date(queryParams.end));
    } else if (queryParams.step && queryParams.from) {
      this.period = new IStepFrom(Number(queryParams.step), Number(queryParams.from));
    } else if (queryParams.step) {
      this.period = new IStep(Number(queryParams.step));
    } else {
      this.period = getDefaultRelativePeriod();
    }
    this.params.start = this.period.start;
    this.params.end = this.period.end;

    this.formGroup.patchValue({
      range: {start: this.params.start, end: toDisplayedPeriodEnd(this.params.end)},
      app: this.params.app
    }, {emitEvent: false});
    if (this.loadedNamespace !== this.params.namespace) {
      this.loadedNamespace = this.params.namespace;
      this.loadApplications();
    } else if (!this.appNames.includes(this.params.app)) {
      this.appNames = [...this.appNames, this.params.app].sort();
    }
    this.updatePageTitle();
    this.loadTimeline();
    this.load();
  }

  toggleTimeline() {
    this.isTimelineOpen = !this.isTimelineOpen;
    this.isTimelineMounted ||= this.isTimelineOpen;
  }

  /** Crée la chronologie (fermée) au repos du navigateur, pour qu'elle soit déjà prête à la première ouverture. */
  private premountTimeline() {
    if (this.isTimelineMounted || !this.timelineInstances.length) {
      return;
    }
    const mount = () => this.isTimelineMounted = true;
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(mount, {timeout: 1000});
    } else {
      setTimeout(mount, 200);
    }
  }

  /** Un clic en dehors du dock referme la chronologie (les menus et dialogues en overlay n'y comptent pas). */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    if (!this.isTimelineOpen) {
      return;
    }
    const target = event.target as Element | null;
    if (target?.isConnected && !target.closest('.timeline-dock, .cdk-overlay-container')) {
      this.isTimelineOpen = false;
    }
  }

  /** Sélection depuis la chronologie : même navigation que depuis la liste, avec la période de l'instance. */
  onTimelineInstanceSelected(instance: { id: string, start: number, end: number | null }) {
    const period = new IPeriod(new Date(instance.start), new Date(instance.end ?? Date.now()));
    this.isTimelineOpen = false;
    this._router.navigate(['supervision', this.params.app], {
      queryParams: {
        instance: instance.id,
        namespace: this.params.namespace,
        ...period.buildParams(),
        step: null,
        from: null
      },
      queryParamsHandling: 'merge'
    });
  }

  /**
   * Historique des démarrages de l'application. Pour une application cliente, il est restreint à l'adresse
   * de l'instance affichée, ou à celle de la plus récente sans `?instance=`.
   */
  private loadTimeline() {
    const appKey = `${this.params.namespace}/${this.params.app}`;
    const instanceId = this.params.instance;
    const sameApp = appKey === this.timelineKey;
    if (sameApp && (!instanceId || this.timelineInstances.some(i => i.id === instanceId))) {
      return;
    }
    this.timelineKey = appKey;
    this.timelineInstances = [];
    this.$timelineCancel.next();

    const detail$ = instanceId
        ? this._instanceService.getInstanceDetail(instanceId).pipe(catchError(() => of(null)))
        : of(null);
    detail$.pipe(
        switchMap(detail => this._instanceService.getInstancesPeriodsByAppName({
          namespace: this.params.namespace,
          appName: this.params.app,
          address: detail?.type === 'CLIENT' ? detail.address : undefined
        }).pipe(map(instances => {
          if (detail || instances[instances.length - 1]?.type !== 'CLIENT') {
            return instances;
          }
          const latestAddress = instances[instances.length - 1].address;
          return instances.filter(i => i.address === latestAddress);
        }))),
        takeUntil(this.$destroy),
        takeUntil(this.$timelineCancel)
    ).subscribe({
      next: instances => {
        this.timelineInstances = instances;
        this.premountTimeline();
      },
      error: () => this.notify("Impossible de charger la chronologie des instances.")
    });
  }

  private loadApplications() {
    this.appNames = [this.params.app];
    this.isLoadingApps = true;
    this._instanceService.getApplications(['SERVER', 'CLIENT'], this.params.namespace)
        .pipe(finalize(() => this.isLoadingApps = false), takeUntil(this.$destroy))
        .subscribe({
          next: res => this.appNames = [...new Set([this.params.app, ...res.map(r => r.appName)])].sort(),
          error: () => this.notify("Impossible de charger la liste des applications.")
        });
  }

  private load() {
    this.$loadCancel.next();
    this.isLoading = true;
    this.usageResourceByPeriod = [];
    this.chartResource = null;
    this.activeCount = 0;
    this._instanceService.getSupervisionInstancesPeriods({
      namespace: this.params.namespace,
      start: this.params.start,
      end: this.params.end,
      appNames: [this.params.app]
    }).pipe(
      switchMap((instances): Observable<InstanceUsage | null> => {
        this.activeCount = instances.length;
        this.updatePageTitle();
        const instanceId = this.params.instance ?? this.latestInstanceId(instances);
        if (!instanceId) {
          return of(null);
        }
        return forkJoin({
          detail: this._instanceService.getInstanceDetail(instanceId).pipe(catchError(() => of(null))),
          usage: this._machineUsageService.getResourceMachineByPeriod({
            instance: instanceId,
            start: this.params.start,
            end: this.params.end
          })
        }).pipe(map(({detail, usage}) => ({detail, usage: usage ?? []})));
      }),
      finalize(() => this.isLoading = false),
      takeUntil(this.$loadCancel),
      takeUntil(this.$destroy)
    ).subscribe({
      next: result => {
        if (!result) {
          this.notify("Aucune instance active sur la période pour cette application.");
          return;
        }
        this.chartResource = result.detail?.resource ?? null;
        this.usageResourceByPeriod = this.buildUsageRows(result.detail, result.usage);
      },
      error: () => this.notify("Impossible de charger les données des instances.")
    });
  }

  /** Instance la plus récente de la période : la liste n'est pas triée par date de début. */
  private latestInstanceId(instances: { id: string, start: number }[]): string | undefined {
    return instances.reduce<{ id: string, start: number } | undefined>(
        (latest, instance) => !latest || instance.start > latest.start ? instance : latest, undefined)?.id;
  }

  /** Une ligne par point, triée par date. Les trous de collecte sont comblés par des zéros. */
  private buildUsageRows(detail: InstanceEnvironment | null, usage: { date: number }[]): any[] {
    const maxHeap = detail?.resource?.maxHeap ?? 0;
    const diskTotalSpace = detail?.resource?.diskTotalSpace ?? 0;
    const intervalMs = this.collectIntervalMs(detail);
    const canFillGaps = Number.isFinite(intervalMs) && intervalMs > 0;
    const rows: any[] = [];
    const zeroRow = (time: number) => ({
      date: new Date(time), maxHeap: 0, diskTotalSpace: 0,
      usedHeap: 0, commitedHeap: 0, usedDiskSpace: 0, cpuUsage: 0, nbActiveThread: 0, nbStartThread: 0
    });
    const addZeroRows = (previousDate: number, endDate: number) => {
      if (!canFillGaps || endDate - previousDate <= intervalMs * 1.5) { //1.5 avoids errors and wrong charts
        return;
      }
      const firstMissingDate = previousDate + intervalMs;
      rows.push(zeroRow(firstMissingDate));
      if (endDate - 1 > firstMissingDate) {
        rows.push(zeroRow(endDate - 1));
      }
    };

    let previousDate: number | undefined;
    for (const point of usage) {
      const time = new Date(point.date).getTime();
      if (previousDate !== undefined) {
        addZeroRows(previousDate, time);
      }
      rows.push({...point, maxHeap, diskTotalSpace, date: new Date(time)});
      previousDate = time;
    }
    if (previousDate !== undefined) {
      const lastDate = detail?.end ? detail.end * 1000 : Date.now();
      addZeroRows(previousDate, Math.min(lastDate, Date.now(), this.params.end.getTime()));
    }

    return rows.sort((a, b) => a.date.getTime() - b.date.getTime());
  }

  private collectIntervalMs(detail: InstanceEnvironment | null): number {
    const interval = detail?.configuration?.scheduling?.interval;
    if (interval == null) {
      return NaN;
    }
    try {
      return Number(convertScheduleInterval(interval)) * 1000;
    } catch {
      return NaN;
    }
  }

  private updatePageTitle() {
    const count = this.activeCount;
    this._pageTitleService.set({
      icon: Constants.MAPPING_TYPE['instances'].icon,
      iconOutlined: true,
      title: this.params.app,
      subtitle: this.isLoading || !count
          ? 'Instances actives sur la période'
          : `${count} instance${count > 1 ? 's' : ''} active${count > 1 ? 's' : ''} sur la période`
    });
  }

  private notify(message: string) {
    this._snackBar.open(message, 'Fermer', {
      horizontalPosition: 'center', verticalPosition: 'top', duration: 5000
    });
  }

  search() {
    const range = this.formGroup.controls.range;
    if (!range.valid) {
      return;
    }
    const {start, end} = range.getRawValue();
    if (start.getTime() !== this.params.start.getTime()
        || end.getTime() !== toDisplayedPeriodEnd(this.params.end).getTime()) {
      this.period = new IPeriod(start, toPeriodEnd(end));
    }
    const app = this.formGroup.controls.app.value ?? this.params.app;
    const appChanged = app !== this.params.app;
    const queryParams: Record<string, any> = {
      ...this._activatedRoute.snapshot.queryParams,
      namespace: this.params.namespace
    };
    for (const key of ['start', 'end', 'step', 'from']) {
      delete queryParams[key];
    }
    if (appChanged) {
      delete queryParams['instance'];
    }
    Object.assign(queryParams, this.period.buildParams());

    if (!appChanged && shallowEqual(this._activatedRoute.snapshot.queryParams, queryParams)) {
      this.loadRoute();
    } else {
      this._router.navigate(['supervision', app], {queryParams});
    }
  }
}
