import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {ActivatedRoute, NavigationEnd} from "@angular/router";
import {DatePipe, DecimalPipe} from "@angular/common";
import {debounceTime, distinctUntilChanged, EMPTY, filter, finalize, map, startWith, Subject, switchMap, takeUntil} from "rxjs";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {TraceService} from "../../service/trace.service";
import {InstanceEnvironment, MachineResource} from "../../model/trace.model";
import {MachineUsageService} from "../../service/jquery/resource-usage.service";
import {ChartProvider, field} from "@oneteme/jquery-core";
import {EnvRouter} from "../../service/router.service";
import {InstanceService, SupervisionInstancePeriod} from "../../service/jquery/instance.service";
import {MatSnackBar} from "@angular/material/snack-bar";
import {PageTitleService} from '../../service/page-title.service';
import {getDefaultRelativePeriod, toDisplayedPeriodEnd, toPeriodEnd} from '../../shared/period-filter';
import {IPeriod, IStep, IStepFrom} from '../../model/conf.model';
import {convertScheduleInterval, shallowEqual} from "../../shared/util";
import {DataGroup, DataItem, TimelineOptions} from "vis-timeline";
import {DurationPipe} from "../../shared/pipe/duration.pipe";
import {app} from "../../../environments/environment";

@Component({
  templateUrl: './supervision.view.html',
  styleUrls: ['./supervision.view.scss']
})
export class SupervisionView implements OnInit, OnDestroy {
  private readonly _router = inject(EnvRouter);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _traceService = inject(TraceService);
  private readonly _machineUsageService = inject(MachineUsageService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _decimalPipe = inject(DecimalPipe);
  private readonly _snackBar = inject(MatSnackBar);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly $destroy = new Subject<void>();
  private readonly $requestCancel = new Subject<void>();
  private readonly $detailCancel = new Subject<void>();
  private readonly $instancesCancel = new Subject<void>();

  readonly formGroup = new FormGroup({
    range: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required])
    }),
    instance: new FormControl<{
      id: string;
      appName: string;
      start: number;
      end: number
    } | null>(null, [Validators.required]),
    server: new FormControl<string | null>(null, [Validators.required])
  });

  readonly USAGE_RESOURCE_BY_PERIOD_LINE: ChartProvider<string, number> = {
    height: 300,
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
      dataZoom: [{type: 'inside', xAxisIndex: 0}],
      xAxis: {axisLabel: {hideOverlap: true}},
      yAxis: {axisLabel: {formatter: (v: number) => this._decimalPipe.transform(v)}},
      series: [{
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
      }]
    }
  };
  readonly USAGE_DISK_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    height: 300,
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
      dataZoom: [{type: 'inside', xAxisIndex: 0}],
      xAxis: {axisLabel: {hideOverlap: true}},
      yAxis: {axisLabel: {formatter: (v: number) => this._decimalPipe.transform(v)}},
      series: [{
        lineStyle: {type: 'dashed'}, areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [{offset: 0, color: '#FEB019CC'}, {offset: 1, color: '#FEB01911'}]
          }
        }
      }]
    }
  };
  readonly USAGE_CPU_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    height: 300,
    stacked: false,
    series: [{data: {x: field('date'), y: field('cpuUsage')}, name: 'CPU utilisée', color: '#7c3aed'}],
    options: {
      animation: false, dataZoom: [{type: 'inside', xAxisIndex: 0}], xAxis: {axisLabel: {hideOverlap: true}}, yAxis: {
        min: 0, axisLabel: {formatter: (v: number) => `${this._decimalPipe.transform(v)} %`}
      }, legend: {show: true}
    }
  };
  readonly USAGE_THREADS_BY_PERIOD_LINE: ChartProvider<string, number> = {
    group: 'sync',
    groupSync: ['tooltip', 'datazoom'],
    height: 300,
    stacked: false,
    series: [{
      data: {x: field('date'), y: field('nbActiveThread')},
      name: 'Threads actifs',
      color: '#2563eb'
    }, {data: {x: field('date'), y: field('nbStartThread')}, name: 'Threads démons', color: '#ea580c'}],
    options: {
      animation: false,
      dataZoom: [{type: 'inside', xAxisIndex: 0}],
      xAxis: {axisLabel: {hideOverlap: true}},
      yAxis: {axisLabel: {formatter: (v: number) => this._decimalPipe.transform(v)}},
      legend: {show: true}
    }
  };
  allInstance: SupervisionInstancePeriod[] = [];
  activeInstancePanel: 'instances' | 'timeline' | null = null;
  options: TimelineOptions;
  dataItems: DataItem[];
  dataGroups: DataGroup[];
  timelineStart: number
  timelineEnd: number
  private readonly pipe = new DatePipe('fr-FR');
  private readonly durationPipe = new DurationPipe();
  servers: string[] = [];
  instance: Partial<InstanceEnvironment> = {};
  chartResource: MachineResource | null = null;
  usageResourceByPeriod: any[] = [];
  params: Partial<{ server: string, instance: string, namespace: string, start: Date, end: Date }> = {};

  isLoading = false;
  isLoadingInstances = false;
  period: IPeriod | IStep | IStepFrom;

  private loadRoute() {
    const {params, queryParams} = this._activatedRoute.snapshot;
    const namespace = queryParams.namespace || app.defaultNamespace;
    const namespaceChanged = this.params.namespace != null && this.params.namespace !== namespace;
    this.$requestCancel.next();
    this.$detailCancel.next();
    this.$instancesCancel.next();
    this.instance = null;
    this.chartResource = null;
    this.usageResourceByPeriod = [];
    this.allInstance = [];
    this.dataItems = [];
    this.dataGroups = [];
    this.formGroup.controls.instance.reset(null, {emitEvent: false});
    this.params.server = params.nomserver;
    this.params.instance = namespaceChanged ? undefined : queryParams.instance || undefined;
    this.params.namespace = namespace;
    this.patchServerValue(this.params.server);
    this._pageTitleService.set({
      icon: 'browse_activity', iconOutlined: true, title: this.params.server, subtitle: 'Supervision • Serveur'
    });

    if (namespaceChanged && queryParams.instance) {
      this._router.navigate(['supervision2', 'server', this.params.server], {
        queryParams: {instance: null, namespace},
        queryParamsHandling: 'merge',
        replaceUrl: true
      });
      return;
    }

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

    this.patchDateValue(this.params.start, toDisplayedPeriodEnd(this.params.end));
    this.getInstances(this.params.start, this.params.end);
    this.loadServerInstances();
  }

  private loadServerInstances() {
    this.$detailCancel.next();
    this.isLoading = true;
    this._instanceService.getSupervisionInstancesPeriodsByAppName({
      namespace: this.params.namespace,
      appName: this.params.server,
      address: undefined
    })
        .pipe(
            takeUntil(this.$detailCancel),
            takeUntil(this.$destroy))
        .subscribe({
          next: instances => {
            this.isLoading = false;
            this.allInstance = instances;
            if (!instances.length) {
              this.notify('Aucune instance disponible pour ce serveur.');
              return;
            }
            if (!this.params.instance) {
              const latest = instances.reduce((a, b) => a.start >= b.start ? a : b);
              this._router.navigate(['supervision2', 'server', this.params.server], {
                queryParams: {instance: latest.id, namespace: this.params.namespace},
                queryParamsHandling: 'merge',
                replaceUrl: true
              });
              return;
            }
            if (!instances.some(instance => instance.id === this.params.instance)) {
              this.notify("L'instance demandée n'appartient pas à ce serveur.");
              return;
            }
            this.getInstance();
          },
          error: () => {
            this.isLoading = false;
            this.notify('Impossible de charger les instances du serveur.');
          }
        });
  }

  private notify(message: string) {
    this._snackBar.open(message, 'Fermer', {
      horizontalPosition: 'center', verticalPosition: 'top', duration: 5000
    });
  }

  ngOnInit() {
    this._router.events.pipe(
      filter(event => event instanceof NavigationEnd),
      startWith(null),
      map(() => this._activatedRoute.snapshot),
      distinctUntilChanged((previous, current) =>
        shallowEqual(previous.params, current.params) && shallowEqual(previous.queryParams, current.queryParams)),
      takeUntil(this.$destroy)
    ).subscribe(() => this.loadRoute());
    this.formGroup.controls.range.valueChanges.pipe(debounceTime(300), takeUntil(this.$destroy)).subscribe(() => {
      const range = this.formGroup.controls.range;
      const start = range.controls.start.value;
      const end = range.controls.end.value;
      if (range.valid && start && end && start <= end) {
        this.getInstances(start, toPeriodEnd(end));
      }
    });
  }

  ngOnDestroy() {
    this.$detailCancel.next();
    this.$detailCancel.complete();
    this.$instancesCancel.next();
    this.$instancesCancel.complete();
    this.$requestCancel.next();
    this.$requestCancel.complete();
    this.$destroy.next();
    this.$destroy.complete();
    this._pageTitleService.clear();
  }

  getInstances(start: Date, end: Date,) {
    this.$instancesCancel.next();
    this.servers = [this.params.server];
    this.isLoadingInstances = true;
    this._instanceService.getInstancesByPeriod({namespace: this.params.namespace, start: start, end: end})
        .pipe(
            finalize(() => this.isLoadingInstances = false),
            takeUntil(this.$instancesCancel),
            takeUntil(this.$destroy))
        .subscribe({
          next: res => {
            if (res.length) {
              this.servers = [...new Set([this.params.server, ...res.map(i => i.appName)])];
              const s = res.find(i => i.id === this.params.instance && i.appName === this.params.server);
              if (s) {
                this.patchInstanceValue(s)
              }
            }
          }
        });
  }

  getInstance() {
    this.$requestCancel.next();
    this.isLoading = true;
    this.instance = null;
    this.chartResource = null;
    this.usageResourceByPeriod = [];
    this._traceService.getInstance(this.params.instance)
        .pipe(switchMap(res => {
          if (res?.namespace !== this.params.namespace || res?.name !== this.params.server) {
            this.notify("L'instance demandée ne correspond pas au serveur et à l'environnement sélectionnés.");
            return EMPTY;
          }
          this.instance = res;
          this.createTimeline(res.type);
          this.updatePageTitle();
          const instanceAsRow = {id: res.id, appName: res.name, start: res.instant, end: res.end};
          this.patchInstanceValue(instanceAsRow);
          return this._machineUsageService.getResourceMachineByPeriod({
            instance: this.params.instance,
            start: this.params.start,
            end: this.params.end
          });
        }), finalize(() => (this.isLoading = false)), takeUntil(this.$requestCancel), takeUntil(this.$destroy)).subscribe({
      next: (usage) => {
        this.chartResource = this.instance.resource ?? null;
        this.usageResourceByPeriod = [];
        if (usage?.length) {
          const interval = convertScheduleInterval(this.instance.configuration.scheduling.interval);
          const intervalMs = Number(interval) * 1000;

          if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
            throw new Error("L'intervalle de collecte doit être positif.");
          }

          const addZeroPoints = (previousDate: number, endDate: number) => {
            const firstMissingDate = previousDate + intervalMs;

            if (endDate - previousDate <= intervalMs * 1.5) { //1.5 avoids errors and wrong charts
              return;
            }

            const zeroPoint = (date: number) => ({
              date: new Date(date),
              maxHeap: 0,
              diskTotalSpace: 0,
              usedHeap: 0,
              commitedHeap: 0,
              usedDiskSpace: 0,
              cpuUsage: 0,
              nbActiveThread: 0,
              nbStartThread: 0
            });

            this.usageResourceByPeriod.push(zeroPoint(firstMissingDate));

            if (endDate - 1 > firstMissingDate) {
              this.usageResourceByPeriod.push(zeroPoint(endDate - 1));
            }
          };

          let previousDate: number | undefined;

          for (const r of usage) {
            const date = new Date(r.date);

            if (previousDate !== undefined) {
              addZeroPoints(previousDate, date.getTime());
            }

            this.usageResourceByPeriod.push({
              ...r,
              date,
              maxHeap: this.instance.resource.maxHeap,
              diskTotalSpace: this.instance.resource.diskTotalSpace
            });

            previousDate = date.getTime();
          }

          addZeroPoints(previousDate, Math.min(Date.now(), this.params.end.getTime()));
        }
        this.updatePageTitle();
      },
      error: () => this.notify("Impossible de charger les données de l'instance.")
    });
  }

  private updatePageTitle() {
    if (!this.instance) return;
    this._pageTitleService.set({
      icon: 'browse_activity', iconOutlined: true, title: this.instance.name, subtitle: 'Supervision • Serveur'
    });
  }

  search() {
    if (this.formGroup.controls.range.valid && this.formGroup.controls.server.valid) {
      const {start, end} = this.formGroup.controls.range.getRawValue();
      if (!this.isLoadedPeriod(start, end)) {
        this.period = new IPeriod(start, toPeriodEnd(end));
      }

      const periodParams = this.period.buildParams();
      const server = this.formGroup.controls.server.value;
      const selected = this.formGroup.controls.instance.value;
      const newQueryParams = {...this._activatedRoute.snapshot.queryParams};
      for (const key of ['app_name', 'instance', 'start', 'end', 'step', 'from']) {
        delete newQueryParams[key];
      }
      Object.assign(newQueryParams, {namespace: this.params.namespace}, periodParams);
      if (selected?.appName === server) {
        newQueryParams.instance = selected.id;
      }

      if (server !== this.params.server || !shallowEqual(this._activatedRoute.snapshot.queryParams, newQueryParams)) {
        // L'instance ou les params ont changé, naviguer (met à jour l'URL)
        this._router.navigate(['supervision2', 'server', server], {
          queryParams: newQueryParams
        });
      } else {
        this.loadRoute();
      }
    }
  }

  private isLoadedPeriod(start: Date, end: Date): boolean {
    return start.getTime() === this.params.start.getTime() && end.getTime() === toDisplayedPeriodEnd(this.params.end).getTime();
  }

  patchDateValue(start: Date, end: Date) {
    this.formGroup.patchValue({
      range: {
        start: start, end: end
      }
    }, {emitEvent: false});
  }

  patchInstanceValue(instance: { id: string, appName: string, start: number, end: number }) {
    this.formGroup.patchValue({
      instance: instance
    }, {emitEvent: false});
  }

  patchServerValue(server: string) {
    this.formGroup.patchValue({
      server: server
    }, {emitEvent: false});
  }

  onServerChange() {
    this.formGroup.controls.instance.reset(null, {emitEvent: false});
    this._router.navigate(['supervision2', 'server', this.formGroup.controls.server.value], {
      queryParams: {instance: null, app_name: null, namespace: this.params.namespace},
      queryParamsHandling: 'merge'
    });
  }

  toggleInstancePanel(panel: 'instances' | 'timeline') {
    this.activeInstancePanel = this.activeInstancePanel === panel ? null : panel;
  }

  onInstanceSelected(itemId: string | number) {
    const instanceId = String(itemId);
    const instance = this.allInstance.find(instance => instance.id === instanceId);
    if (!instance) {
      this.notify("L'instance demandée n'appartient pas à ce serveur.");
      return;
    }
    const period = new IPeriod(new Date(instance.start), new Date(instance.end ?? Date.now()));
    this._router.navigate(['supervision2', 'server', this.params.server], {
      queryParams: {
        instance: instanceId,
        namespace: this.params.namespace,
        ...period.buildParams(),
        step: null,
        from: null
      },
      queryParamsHandling: 'merge'
    });
  }

  createTimeline(instanceType: string) {
    this.timelineStart = Math.trunc(this.allInstance[0]?.start ?? Date.now());
    this.timelineEnd = Math.trunc(this.allInstance.at(-1)?.start ?? this.timelineStart);

    const groups = [...new Set(this.allInstance.map(a =>  a?.version))]
        .filter(v => v != null)
        .map((version, i) => ({
          id: i,
          content: version,
          treeLevel: 2
        }));
    const groupByContent = new Map<string, number>(
        groups.map(g => [g.content, g.id])
    );
    let items = this.allInstance.map((a: any) => {
      let start= Math.trunc(a.start);
      let end = a.end? Math.trunc(a.end) :  new Date().getTime();

      if (end> this.timelineEnd) {
        this.timelineEnd =  end;
      }
      return {
        id: a.id,
        group: `${groupByContent.get(a.version)}`,
        start: start,
        end: end,
        type: end <= start ? 'point' : 'range',
        content:  instanceType === 'CLIENT' ? a.re:a.branch? a.branch + ' / ' + a.hash : 'N/A',
        className: `${this.params.instance === a.id ? 'instance-active' : 'instance'}` + `${a.end ? '' : ' in-progress'}`,
        title: `<span>${this.pipe.transform(start, 'HH:mm:ss.SSS')} - ${this.pipe.transform(end , 'HH:mm:ss.SSS')}</span> (${this.durationPipe.transform((end/1000) - (start/1000))})<br>`
      };
    });

    let padding = (Math.ceil((this.timelineEnd - this.timelineStart)*0.1));
    this.dataItems = items;
    this.dataGroups = groups;
    this.options = {
      start: this.timelineStart - padding,
      end: this.timelineEnd + padding,
      selectable : false,
      clickToUse: false,
      tooltip: {
        followMouse: true
      }
    };
  }

}
