import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {ActivatedRoute} from "@angular/router";
import {DecimalPipe} from "@angular/common";
import {combineLatest, debounceTime, EMPTY, finalize, Subject, switchMap, takeUntil} from "rxjs";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {TraceService} from "../../service/trace.service";
import {InstanceEnvironment} from "../../model/trace.model";
import {MachineUsageService} from "../../service/jquery/resource-usage.service";
import {ChartProvider, field} from "@oneteme/jquery-core";
import {MatDialog} from "@angular/material/dialog";
import {EnvRouter} from "../../service/router.service";
import {InstanceService} from "../../service/jquery/instance.service";
import {InstanceSelectorDialogComponent} from "./component/instance-selector-dialog/instance-selector-dialog.component";
import {MatSnackBar} from "@angular/material/snack-bar";
import {PageTitleService} from '../../service/page-title.service';
import {getDefaultRelativePeriod, toDisplayedPeriodEnd, toPeriodEnd} from '../../shared/period-filter';
import {IPeriod, IStep, IStepFrom} from '../../model/conf.model';
import {convertScheduleInterval, shallowEqual} from "../../shared/util";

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
  private readonly _dialog = inject(MatDialog);
  private readonly _decimalPipe = inject(DecimalPipe);
  private readonly _snackBar = inject(MatSnackBar);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly $destroy = new Subject<void>();
  private readonly $requestCancel = new Subject<void>();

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
    server: new FormControl<string | null>(null)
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
  servers: string[] = [];
  instance: Partial<InstanceEnvironment> = {};
  instances: { id: string, appName: string, start: number, end: number }[] = [];
  usageResourceByPeriod: any[] = [];
  params: Partial<{ instance: string, namespace: string, start: Date, end: Date }> = {};

  isLoading = false;
  isLoadingInstances = false;
  reloadInstances = true;
  period: IPeriod | IStep | IStepFrom;

  constructor() {
    combineLatest([this._activatedRoute.params, this._activatedRoute.queryParams]).pipe(takeUntil(this.$destroy)).subscribe({
      next: ([params, queryParams]: any) => {
        this.params.instance = params.instance;
        this.params.namespace = queryParams.namespace;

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
        this.getInstance();
      }
    });
  }

  ngOnInit() {
    this.formGroup.controls.range.valueChanges.pipe(debounceTime(300), takeUntil(this.$destroy)).subscribe(() => {
      const range = this.formGroup.controls.range;
      const start = range.controls.start.value;
      const end = range.controls.end.value;
      if (range.valid && start && end && start <= end) {
        this.getInstances(start, toPeriodEnd(end));
      }
    });
    this._pageTitleService.set({
      icon: 'browse_activity',
      iconOutlined: true,
      title: 'Supervision',
      subtitle: 'Serveur'
    });
  }

  ngOnDestroy() {
    this.$requestCancel.next();
    this.$requestCancel.complete();
    this.$destroy.next();
    this.$destroy.complete();
    this._pageTitleService.clear();
  }

  getInstances(start: Date, end: Date,) {
    this.instances = [];
    this.servers = [];
    this.isLoadingInstances = true;
    this._instanceService.getInstancesByPeriod({namespace: this.params.namespace, start: start, end: end})
        .pipe(finalize(() => this.isLoadingInstances = false))
        .subscribe({
          next: res => {
            if (res.length) {
              this.instances = res;
              this.servers = [...new Set(this.instances.map(i => i.appName))];
              let s = this.instances.find(i => i.id == this.params.instance);
              if (s) {
                this.patchInstanceValue(s)
                this.patchServerValue(s.appName)
              }
            }
          }
        });
  }

  getInstance() {
    this.$requestCancel.next();
    this.isLoading = true;
    this.instance = null;
    this.usageResourceByPeriod = [];
    this._traceService.getInstance(this.params.instance)
        .pipe(switchMap(res => {
          if (res?.namespace !== this.params.namespace) {
            this._snackBar.open(`L'identifiant de cette instance ne correspond pas à l'environnement ${this.params.namespace}`, "Fermer", {
              horizontalPosition: "center", verticalPosition: "top", duration: 5000
            });
            return EMPTY;
          }
          this.instance = res;
          this.updatePageTitle();
          if (!this.formGroup.controls.server.value) {
            const instanceAsRow = {id: res.id, appName: res.name, start: res.instant, end: res.end};
            if (!this.servers.includes(res.name)) {
              this.servers = [...this.servers, res.name];
            }
            if (!this.instances.some(i => i.id === res.id)) {
              this.instances = [...this.instances, instanceAsRow];
            }
            this.patchServerValue(res.name);
            this.patchInstanceValue(instanceAsRow);
          }
          return this._machineUsageService.getResourceMachineByPeriod({
            instance: this.params.instance,
            start: this.params.start,
            end: this.params.end
          });
        }), finalize(() => (this.isLoading = false)), takeUntil(this.$requestCancel), takeUntil(this.$destroy)).subscribe({
      next: (usage) => {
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
      }
    });
  }

  private updatePageTitle() {
    if (!this.instance) return;
    this._pageTitleService.set({
      icon: 'browse_activity', iconOutlined: true, title: this.instance.name, subtitle: 'Supervision • Serveur'
    });
  }

  search() {
    if (this.formGroup.valid) {
      const {start, end} = this.formGroup.controls.range.getRawValue();
      if (!this.isLoadedPeriod(start, end)) {
        this.period = new IPeriod(start, toPeriodEnd(end));
      }

      const periodParams = this.period.buildParams();
      const newQueryParams = {
        namespace: this.params.namespace, app_name: this.formGroup.controls.server.value || null, ...periodParams
      };
      const newInstanceId = this.formGroup.controls.instance.value.id;
      const currentInstanceId = this._activatedRoute.snapshot.params['instance'];
      const instanceChanged = currentInstanceId !== newInstanceId;

      if (instanceChanged || !shallowEqual(this._activatedRoute.snapshot.queryParams, newQueryParams)) {
        // L'instance ou les params ont changé, naviguer (met à jour l'URL)
        this._router.navigate(['supervision', 'server', newInstanceId], {
          queryParams: newQueryParams
        });
      } else {
        this.reloadInstances = false;
        this.params.start = this.period.start;
        this.params.end = this.period.end;
        this.patchDateValue(this.params.start, toDisplayedPeriodEnd(this.params.end));
        this.getInstances(this.params.start, this.params.end);
        this.getInstance();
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

  openInstanceSelector() {
    const dialogRef = this._dialog.open(InstanceSelectorDialogComponent, {
      width: '500px', data: {
        servers: this.servers,
        instances: this.instances,
        selectedServer: this.formGroup.controls.server.value,
        selectedInstance: this.formGroup.controls.instance.value,
        isLoadingInstances: this.isLoadingInstances
      }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.patchServerValue(result.server);
        this.patchInstanceValue(result.instance);
        this.search();
      }
    });
  }

  onServerChange() {
    if (this.filtredInstances.length > 0) {
      const lastInstance = this.filtredInstances.reduce((a, b) => (a.start > b.start ? a : b), this.filtredInstances[0]);
      this.patchInstanceValue(lastInstance);
    }
  }

  get filtredInstances() {
    return this.instances.filter(s => s.appName == this.formGroup.controls.server?.value);
  }
}
