import {Component, inject, OnDestroy, OnInit} from '@angular/core';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {combineLatest, debounceTime, finalize, Subject, takeUntil} from 'rxjs';
import {Location} from '@angular/common';
import {extractPeriod,} from '../../../../shared/util';
import {MainSessionService} from '../../../../service/jquery/main-session.service';
import {app} from '../../../../../environments/environment';
import {Constants, STATUS} from '../../../constants';
import {EnvRouter} from "../../../../service/router.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {PageTitleService} from "../../../../service/page-title.service";
import {DateAdapter, MAT_DATE_FORMATS} from "@angular/material/core";
import {CustomDateAdapter} from "../../../../shared/material/custom-date-adapter";
import {MY_DATE_FORMATS} from "../../../../shared/shared.module";
import {MAT_DATE_RANGE_SELECTION_STRATEGY} from "@angular/material/datepicker";
import {CustomDateRangeSelectionStrategy} from "../../../../shared/material/custom-date-range-selection-strategy";
import {IPeriod, IStep, IStepFrom, QueryParams} from "../../../../model/conf.model";
import {shallowEqual} from "../rest/search-rest.view";
import {MainSessionDto} from "../../../../model/request.model";
import {TableProvider} from "@oneteme/jquery-table";
import {MAIN_SESSION_TABLE_CONFIG, SCHEDULE_SESSION_TABLE_CONFIG} from "../../../../shared/_component/table/table.config";
import {
  getDefaultRelativePeriod,
  getQuickRangeDates,
  getQuickRangeStep,
  isDefaultRelativePeriod,
  PERIOD_QUICK_RANGES,
  PeriodQuickRange,
  toDisplayedPeriodEnd
} from '../../../../shared/period-filter';
import {HttpErrorResponse} from "@angular/common/http";

@Component({
  templateUrl: './search-main.view.html',
  styleUrls: ['./search-main.view.scss'],
  providers: [
    { provide: DateAdapter, useClass: CustomDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: MY_DATE_FORMATS },
    { provide: MAT_DATE_RANGE_SELECTION_STRATEGY, useClass: CustomDateRangeSelectionStrategy }
  ]
})
export class SearchMainView implements OnInit, OnDestroy {
  private readonly _router = inject(EnvRouter);
  private readonly _mainSessionService = inject(MainSessionService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _location = inject(Location);
  private readonly $destroy = new Subject<void>();
  private readonly _viewDestroyed = new Subject<void>();

  MAPPING_TYPE = Constants.MAPPING_TYPE;
  readonly periodQuickRanges = PERIOD_QUICK_RANGES;
  tableConfig: TableProvider<MainSessionDto> = this.buildTableConfig();
  sessions: MainSessionDto[];
  /** Critères de la requête de base, rejoués avec les colonnes lazy. */
  private _criteria: Record<string, any> = {};

  serverNameIsLoading = true;
  serverFilterForm = new FormGroup({
    appname: new FormControl([""]),
    rangestatus: new FormControl([]),
    dateRangePicker: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required]),
    })
  });
  nameDataList: any[];
  isLoading = false;
  lazyError = false;
  filters: { icon: string, label: string, color: string, value: any }[] = [
    { icon: STATUS['5xx'].icon, label: STATUS['5xx'].label, color:  STATUS['5xx'].color, value: '5xx' },
    { icon: STATUS['4xx'].icon, label: STATUS['4xx'].label, color: STATUS['4xx'].color, value: '4xx' },
    { icon: STATUS['2xx'].icon, label: STATUS['2xx'].label, color: STATUS['2xx'].color, value: '2xx' },
    { icon: STATUS['0xx'].icon, label: STATUS['0xx'].label, color: STATUS['0xx'].color, value: '0xx' },
    { icon: 'pending', label: 'En cours', color: '', value: 'pending' }
  ];
  queryParams: Partial<QueryParams> = {};
  type: string = '';

  constructor() {
    combineLatest([
      this._activatedRoute.params,
      this._activatedRoute.queryParams
    ]).pipe(
      debounceTime(0),
      takeUntil(this._viewDestroyed)
    ).subscribe({
      next: ([params, queryParams]) => {
        this.type = params.type_main;
        this.tableConfig = this.buildTableConfig(queryParams.q);
        this._pageTitleService.set({
          icon: Constants.MAPPING_TYPE[this.type]?.icon || 'search',
          iconOutlined: true,
          title: (Constants.MAPPING_TYPE[this.type]?.title || this.type) + ' • Suivi',
          subtitle: Constants.MAPPING_TYPE[this.type]?.subtitle
        });
        if (queryParams.start && queryParams.end) this.queryParams = new QueryParams(new IPeriod(new Date(queryParams.start), new Date(queryParams.end)), queryParams.namespace || app.defaultNamespace, !queryParams.server ? [] : Array.isArray(queryParams.server) ? queryParams.server : [queryParams.server], null, !queryParams.rangestatus ? [] : Array.isArray(queryParams.rangestatus) ? queryParams.rangestatus : [queryParams.rangestatus])
        if (!queryParams.start && !queryParams.end) {
          let period;
          if (queryParams.step && queryParams.from) {
            period = new IStepFrom(Number(queryParams.step), Number(queryParams.from));
          } else if (queryParams.step) {
            period = new IStep(Number(queryParams.step));
          }
          this.queryParams = new QueryParams(period || extractPeriod(app.gridViewPeriod, "gridViewPeriod"), queryParams.namespace || app.defaultNamespace, !queryParams.server ? [] : Array.isArray(queryParams.server) ? queryParams.server : [queryParams.server], null, !queryParams.rangestatus ? [] : Array.isArray(queryParams.rangestatus) ? queryParams.rangestatus : [queryParams.rangestatus]);
        }
        this.patchStatusValue(this.queryParams.rangestatus)
        this.patchServerValue(this.queryParams.appname);
        this.patchDateValue(this.queryParams.period.start, new Date(this.queryParams.period.end.getFullYear(), this.queryParams.period.end.getMonth(), this.queryParams.period.end.getDate(), this.queryParams.period.end.getHours(), this.queryParams.period.end.getMinutes(), this.queryParams.period.end.getSeconds(), this.queryParams.period.end.getMilliseconds() - 1));

        this._instanceService.getApplications(this.type == 'view' ? 'CLIENT' : 'SERVER', this.queryParams.namespace)
          .pipe(finalize(() => this.serverNameIsLoading = false))
          .subscribe({
            next: res => {
              this.nameDataList = res.map(r => r.appName);
              this.patchServerValue(this.queryParams.appname);
            }, error: (e) => {
              console.log(e)
            }
          });
        this.getMainRequests();
        this._location.replaceState(`${this._router.url.split('?')[0]}?${this.queryParams.buildPath()}`);
      }
    });
  }

  onChangeStart(event) {
    this.serverFilterForm.controls.dateRangePicker.controls.end.updateValueAndValidity({onlySelf: true})
    let start = this.serverFilterForm.controls.dateRangePicker.controls.start.value;
    let end = this.serverFilterForm.controls.dateRangePicker.controls.end.value || null;
    this.queryParams.period = new IPeriod(start, end);
  }

  onChangeEnd(event) {
    this.serverFilterForm.controls.dateRangePicker.controls.start.updateValueAndValidity({onlySelf: true})
    let start = this.serverFilterForm.controls.dateRangePicker.controls.start.value || null;
    let end = this.serverFilterForm.controls.dateRangePicker.controls.end.value;
    this.queryParams.period = new IPeriod(start, end ? new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1) : null);
  }

  onChangeServer($event) {
    this.queryParams.appname = this.serverFilterForm.controls.appname.value;
  }

  onChangeStatus($event) {
    this.queryParams.rangestatus = this.serverFilterForm.controls.rangestatus.value && this.serverFilterForm.controls.rangestatus.value.map((f: {
      icon: string,
      label: string,
      color: string,
      value: any
    }) => f.value)
  }

  ngOnInit() {

  }

  ngOnDestroy(): void {
    this._viewDestroyed.next();
    this._viewDestroyed.complete();
    this.$destroy.next();
    this.$destroy.complete();
    this._pageTitleService.clear();
  }

  getMainRequests() {
    this.$destroy.next();
    this._criteria = {
      'join': 'instance',
      'instance.namespace': this.queryParams.namespace,
      'instance.app_name': this.queryParams.appname,
      'status.origin': this.queryParams.rangestatus,
      'type': this.type.toUpperCase(),
      'start.ge': this.queryParams.period.start.toISOString(),
      'start.lt': this.queryParams.period.end.toISOString()
    };

    this.isLoading = true;
    this.sessions = [];
    this._mainSessionService.getMainSessionList(this._criteria, this.withScheduleBaseColumns(this._lazyColumns))
    .pipe(takeUntil(this.$destroy), finalize(() => this.isLoading = false))
    .subscribe({
      next: d => {
        this.sessions = d;
      },
      error: (error: HttpErrorResponse) => {
        if(error.status === 413) {
          this.tableConfig.labels.empty = error.error.message;
        }
      }
    });
  }

  private buildTableConfig(initialQuery?: string): TableProvider<MainSessionDto> {
    const config = this.type === 'schedule' ? SCHEDULE_SESSION_TABLE_CONFIG : MAIN_SESSION_TABLE_CONFIG;
    return {
      ...config,
      clearSearchInput: this.type || null,
      search: initialQuery
        ? { ...config.search, initialQuery, searchColumns: ['exception'] }
        : config.search,
      onRowSelected: (row, event) => this.selectedRequest(event, row)
    };
  }

  private _lazyColumns: string[] = [];

  private withScheduleBaseColumns(columns: string[]): string[] {
    return this.type === 'schedule' ? ['name', ...columns] : columns;
  }

  /** Relance la requête complète avec les colonnes lazy demandées, pour que la base les contienne aussi au retour sur la page. */
  onLazyColumnsRequested(columns: string[]) {
    this._lazyColumns = [...columns];
    this.lazyError = false;
    this._mainSessionService.getMainSessionList(this._criteria, this.withScheduleBaseColumns(this._lazyColumns))
      .pipe(takeUntil(this.$destroy))
      .subscribe({
        next: d => this.sessions = d,
        error: () => this.lazyError = true
      });
  }


  search() {
    if (this.serverFilterForm.valid) {
      if (!shallowEqual(this._activatedRoute.snapshot.queryParams, this.queryParams.buildParams())) {
        this._router.navigate([], {
          relativeTo: this._activatedRoute,
          queryParams: this.queryParams.buildParams()
        });
      } else {
        if (this.queryParams.period instanceof IStep) {
          this.patchDateValue(this.queryParams.period.start, new Date(this.queryParams.period.end.getFullYear(), this.queryParams.period.end.getMonth(), this.queryParams.period.end.getDate(), this.queryParams.period.end.getHours(), this.queryParams.period.end.getMinutes(), this.queryParams.period.end.getSeconds(), this.queryParams.period.end.getMilliseconds() - 1));
        }
        this.getMainRequests();
      }
    }
  }

  patchDateValue(start: Date, end: Date) {
    this.serverFilterForm.patchValue({
      dateRangePicker: {
        start: start,
        end: end
      }
    }, {emitEvent: false});
  }

  patchServerValue(appname: any[]) {
    this.serverFilterForm.patchValue({
      appname: appname
    }, {emitEvent: false})
    this.queryParams.appname = appname

  }

  patchStatusValue(rangestatus: any[]) {
    this.serverFilterForm.patchValue({
      rangestatus: this.filters.filter((f: any) => rangestatus.find(s => s == f.value))
    }, {emitEvent: false})
    this.queryParams.rangestatus = rangestatus;
  }

  selectedRequest(event: MouseEvent, row: MainSessionDto) {
    if (row) {
      this._router.navigateOnClick(event, ['/session', this.type, row.id], {
        queryParams: {...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace}
      });
    }
  }

  isDefaultPeriod(): boolean {
    return isDefaultRelativePeriod(this.queryParams?.period);
  }

  resetPeriod(): void {
    const defaultPeriod = getDefaultRelativePeriod();
    this.queryParams.period = defaultPeriod;
    this.patchDateValue(defaultPeriod.start, toDisplayedPeriodEnd(defaultPeriod.end));
  }

  applyQuickRange(range: PeriodQuickRange): void {
    let period;
    if (range === 'yesterday') {
      const dates = getQuickRangeDates(range);
      period = new IPeriod(dates.start, dates.end);
    } else {
      period = getQuickRangeStep(range);
    }
    this.queryParams.period = period;
    this.patchDateValue(period.start, toDisplayedPeriodEnd(period.end));
  }
}
