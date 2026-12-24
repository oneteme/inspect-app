import {Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {MatDialog} from '@angular/material/dialog';
import {getInitialLazyColumns, TableProvider} from '@oneteme/jquery-table';
import {EMPTY, Observable} from 'rxjs';
import {InstanceService, SupervisionInstancePeriod} from '../../../../service/jquery/instance.service';
import {InspectCollectorConfiguration} from '../../../../model/trace.model';
import {groupByColor} from '../../../../shared/util';
import {DEFAULT_SORT_CONFIG, DEFAULT_TABLE_CONFIG} from '../../../../shared/_component/table/table.config';
import {
  AdditionalPropertiesDialogComponent
} from '../additional-properties-dialog/additional-properties-dialog.component';

export const INSTANCES_TABLE_CONFIG: TableProvider<SupervisionInstancePeriod> = {
  ...DEFAULT_TABLE_CONFIG,
  columnMinWidth: 120,
  columns: [
    { key: 'appName', header: 'Application', icon: 'widgets', minWidth: 130 },
    { key: 'version', header: 'Version', icon: 'label', width: '15%', minWidth: 180 },
    { key: 'branch', header: 'Branche', icon: 'fork_right', width: '18%', minWidth: 170 },
    { key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', width: '10%', minWidth: 110, groupable: false, sliceable: false },
    { key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '10%', minWidth: 110,
      sortValue: row => row.end != null ? row.end - row.start : Number.MAX_VALUE
    },
    { key: 'additionalProperties', groupable: false, sliceable: false, inFieldsMenu: false, width: '80px' },
    { key: 'address', header: 'Adresse', icon: 'fingerprint', lazy: true, width: '15%', minWidth: 150 },
    { key: 'os', header: 'OS', icon: 'computer', lazy: true, width: '130px' },
    { key: 're', header: 'RE', icon: 'sdk', lazy: true, width: '120px' },
    { key: 'user', header: 'Utilisateur', icon: 'badge', lazy: true, width: '150px' }
  ],
  defaultSort: DEFAULT_SORT_CONFIG
};

@Component({
  selector: 'instances-table',
  templateUrl: './instances-table.component.html',
  styleUrls: ['./instances-table.component.scss']
})
export class InstancesTableComponent {
  private readonly _dialog = inject(MatDialog);
  private readonly _instanceService = inject(InstanceService);
  private readonly _configLoaders = new Map<string, () => Observable<InspectCollectorConfiguration | null>>();

  @Output() instanceSelected = new EventEmitter<{ row: SupervisionInstancePeriod, event: MouseEvent | null }>();

  @Input() isLoading = false;

  /** Identifiant de l'instance à mettre en évidence. */
  @Input() highlightedId: string | null = null;

  /** Recharge les lignes avec les colonnes lazy demandées (cumul). */
  @Input() lazyLoader: (columns: string[]) => Observable<SupervisionInstancePeriod[]> = () => EMPTY;

  readonly tableConfig: TableProvider<SupervisionInstancePeriod> = {
    ...INSTANCES_TABLE_CONFIG,
    initialLazyColumns: getInitialLazyColumns(INSTANCES_TABLE_CONFIG),
    lazyLoader: columns => this.lazyLoader(columns),
    onRowSelected: (row, event) => this.instanceSelected.emit({row, event}),
    rowClass: row => row.id === this.highlightedId ? 'row-highlight' : ''
  };

  versionColor: any;
  _requests: SupervisionInstancePeriod[] = [];

  @Input() set requests(requests: SupervisionInstancePeriod[]) {
    if (requests) {
      this._requests = requests;
      this.versionColor = groupByColor(requests, row => row.version);
    }
  }

  /** Configuration de l'instance chargée à la demande depuis le badge de version, tant que la colonne lazy n'est pas chargée. */
  configLoader(row: SupervisionInstancePeriod): () => Observable<InspectCollectorConfiguration | null> {
    if (!this._configLoaders.has(row.id)) {
      this._configLoaders.set(row.id, () => this._instanceService.getInstanceConfiguration(row.id));
    }
    return this._configLoaders.get(row.id);
  }

  openAdditionalProperties(event: Event, row: SupervisionInstancePeriod) {
    event.stopPropagation();
    this._dialog.open(AdditionalPropertiesDialogComponent, {
      maxWidth: '800px',
      maxHeight: '900px',
      ariaLabel: 'Environnement',
      data: {
        instanceType: row.type,
        subtitleAppName: row.appName,
        detailsInstance: {
          'app.env': row.env,
          'app.branch': row.branch,
          'app.commit': row.hash,
          'app.version': row.version,
          'runtime.version': row.re,
          'server.os': row.os,
          'server.user': row.user,
        },
        additionalProperties: row.additionalProperties,
        resource$: this._instanceService.getInstanceResource(row.id),
        detailsPoste: row.type === 'CLIENT' ? {
          instanceId: row.id,
          os: row.os,
          re: row.re
        } : null
      }
    });
  }
}
