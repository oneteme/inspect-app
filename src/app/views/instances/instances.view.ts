import {Component, inject, OnDestroy, OnInit} from '@angular/core';
import {ActivatedRoute, Params} from '@angular/router';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {finalize, Observable, Subject, takeUntil} from 'rxjs';
import {getInitialLazyColumns} from '@oneteme/jquery-table';
import {INSTANCES_TABLE_CONFIG} from './component/instances-table/instances-table.component';
import {MatSnackBar} from '@angular/material/snack-bar';
import {EnvRouter} from '../../service/router.service';
import {InstanceService, SupervisionInstancePeriod} from '../../service/jquery/instance.service';
import {PageTitleService} from '../../service/page-title.service';
import {IPeriod, IStep, IStepFrom, Period} from '../../model/conf.model';
import {getDefaultRelativePeriod, toDisplayedPeriodEnd, toPeriodEnd} from '../../shared/period-filter';
import {Constants} from '../constants';
import {app} from '../../../environments/environment';

/** Période par défaut de la liste : 7 derniers jours (en minutes). */
const DEFAULT_STEP_MINUTES = 7 * 24 * 60;

type InstanceType = 'SERVER' | 'CLIENT';
const DEFAULT_TYPE: InstanceType = 'SERVER';

@Component({
  templateUrl: './instances.view.html',
  styleUrls: ['./instances.view.scss']
})
export class InstancesView implements OnInit, OnDestroy {
  private readonly _router = inject(EnvRouter);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _instanceService = inject(InstanceService);
  private readonly _pageTitleService = inject(PageTitleService);
  private readonly _snackBar = inject(MatSnackBar);
  private readonly $destroy = new Subject<void>();
  private readonly $loadCancel = new Subject<void>();
  private readonly $appsCancel = new Subject<void>();

  readonly formGroup = new FormGroup({
    range: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required])
    }),
    apps: new FormControl<string[]>([]),
    type: new FormControl<InstanceType>(DEFAULT_TYPE)
  });

  readonly instanceTypes: {value: InstanceType, label: string}[] = [
    {value: 'SERVER', label: 'Serveur'},
    {value: 'CLIENT', label: 'Client'}
  ];

  namespace: string = app.defaultNamespace;
  private loadedNamespace: string | null = null;
  private loadedType: InstanceType | null = null;
  period: Period = getDefaultRelativePeriod(DEFAULT_STEP_MINUTES);
  appNames: string[] = [];
  instances: SupervisionInstancePeriod[] = [];
  /** Instance ciblée par le paramètre `instance` de l'URL (lien depuis le diagnostic), mise en évidence dans la table. */
  highlightedInstanceId: string | null = null;
  /** Colonnes lazy déjà demandées ; la requête de base les inclut (au départ, celles des préférences enregistrées). */
  private _lazyColumns: string[] = getInitialLazyColumns(INSTANCES_TABLE_CONFIG);
  private _criteria: {namespace: string, start: Date, end: Date, appNames: string[], type: string};
  isLoading = false;
  isLoadingApps = false;

  ngOnInit() {
    this._activatedRoute.queryParams.pipe(takeUntil(this.$destroy)).subscribe(params => this.loadRoute(params));
  }

  ngOnDestroy() {
    this.$loadCancel.next();
    this.$appsCancel.next();
    this.$destroy.next();
    this.$destroy.complete();
    this._pageTitleService.clear();
  }

  private loadRoute(params: Params) {
    const namespace = params['namespace'] || app.defaultNamespace;
    const namespaceChanged = namespace !== this.loadedNamespace;
    this.namespace = namespace;
    this.period = this.extractPeriod(params);
    const selectedApps = this.toArray(params['apps']);
    this.highlightedInstanceId = params['instance'] || null;
    const type: InstanceType = params['type'] === 'CLIENT' ? 'CLIENT' : DEFAULT_TYPE;
    const typeChanged = type !== this.loadedType;
    this._pageTitleService.set({
      icon: Constants.MAPPING_TYPE['instances'].icon,
      iconOutlined: true,
      title: Constants.MAPPING_TYPE['instances'].title + ' • Suivi',
      subtitle: Constants.MAPPING_TYPE['instances'].subtitle
    });

    this.formGroup.patchValue({
      range: {start: this.period.start, end: toDisplayedPeriodEnd(this.period.end)},
      apps: selectedApps,
      type
    }, {emitEvent: false});

    if (namespaceChanged || typeChanged) {
      this.loadedNamespace = namespace;
      this.loadedType = type;
      this.loadApplications(selectedApps, type);
    }
    this.loadInstances(selectedApps, type);
  }

  private extractPeriod(params: Params): Period {
    if (params['start'] && params['end']) {
      return new IPeriod(new Date(params['start']), new Date(params['end']));
    }
    if (params['step'] && params['from']) {
      return new IStepFrom(Number(params['step']), Number(params['from']));
    }
    if (params['step']) {
      return new IStep(Number(params['step']));
    }
    return getDefaultRelativePeriod(DEFAULT_STEP_MINUTES);
  }

  private toArray(value: string | string[] | undefined): string[] {
    if (!value) {
      return [];
    }
    return (Array.isArray(value) ? value : [value]).filter(v => !!v);
  }

  private loadApplications(selectedApps: string[], type: InstanceType) {
    this.$appsCancel.next();
    this.appNames = selectedApps;
    this.isLoadingApps = true;
    this._instanceService.getApplications([type], this.namespace)
        .pipe(finalize(() => this.isLoadingApps = false), takeUntil(this.$appsCancel), takeUntil(this.$destroy))
        .subscribe({
          next: res => this.appNames = [...new Set([...selectedApps, ...res.map(r => r.appName)])].sort(),
          error: () => this.notify("Impossible de charger la liste des applications.")
        });
  }

  private loadInstances(appNames: string[], type: InstanceType) {
    this.$loadCancel.next();
    this.isLoading = true;
    this.instances = [];
    this._criteria = {
      namespace: this.namespace,
      start: this.period.start,
      end: this.period.end,
      appNames,
      type
    };
    this._instanceService.getSupervisionInstancesPeriods(this._criteria, this._lazyColumns)
        .pipe(finalize(() => this.isLoading = false), takeUntil(this.$loadCancel), takeUntil(this.$destroy))
        .subscribe({
          next: instances => this.instances = instances,
          error: () => this.notify('Impossible de charger les instances.')
        });
  }

  readonly lazyLoader = (columns: string[]): Observable<SupervisionInstancePeriod[]> => {
    this._lazyColumns = [...columns];
    return this._instanceService.getSupervisionInstancesPeriods(this._criteria, columns);
  };

  search() {
    const range = this.formGroup.controls.range;
    if (!range.valid) {
      return;
    }
    const {start, end} = range.getRawValue();
    const unchangedPeriod = start.getTime() === this.period.start.getTime()
        && end.getTime() === toDisplayedPeriodEnd(this.period.end).getTime();
    const period = unchangedPeriod ? this.period : new IPeriod(start, toPeriodEnd(end));
    const apps = this.formGroup.controls.apps.value ?? [];
    const type = this.formGroup.controls.type.value ?? DEFAULT_TYPE;

    this._router.navigate([], {
      relativeTo: this._activatedRoute,
      queryParams: {
        namespace: this.namespace,
        ...period.buildParams(),
        apps: apps.length ? apps : null,
        type: type === DEFAULT_TYPE ? null : type
      }
    });
  }

  onInstanceSelected({row, event}: { row: SupervisionInstancePeriod, event: MouseEvent | null }) {
    const period = new IPeriod(new Date(row.start), new Date(row.end ?? Date.now()));
    const commands = ['supervision', row.appName];
    const extras = {queryParams: {instance: row.id, namespace: this.namespace, ...period.buildParams()}};
    if (event) {
      this._router.navigateOnClick(event, commands, extras);
    } else {
      this._router.navigate(commands, extras);
    }
  }

  private notify(message: string) {
    this._snackBar.open(message, 'Fermer', {horizontalPosition: 'center', verticalPosition: 'top', duration: 5000});
  }
}
