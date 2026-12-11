import {Component, inject, OnDestroy} from '@angular/core';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {ChartProvider, field} from '@oneteme/jquery-core';
import {combineLatest, of, Subject} from 'rxjs';
import {catchError, finalize, startWith, switchMap, takeUntil} from 'rxjs/operators';
import {app} from '../../../environments/environment';
import {IPeriod, IStep, IStepFrom, Period} from '../../model/conf.model';
import {MissingSessionCount, QddInspectService, QddRequestType} from '../../service/jquery/qdd-inspect.service';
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
  rows: MissingSessionCount[] = [];
  loading = false;
  error = false;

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
