import {Component, EventEmitter, inject, Input, Output} from '@angular/core';
import {ActivatedRoute} from '@angular/router';
import {MatDialog} from '@angular/material/dialog';
import {TableProvider} from '@oneteme/jquery-table';
import {SupervisionInstancePeriod} from '../../../../service/jquery/instance.service';
import {groupByColor} from '../../../../shared/util';
import {DEFAULT_SORT_CONFIG, DEFAULT_TABLE_CONFIG} from '../../../../shared/_component/table/table.config';
import {AdditionalPropertiesDialogComponent} from '../additional-properties-dialog/additional-properties-dialog.component';

@Component({
  selector: 'supervision-instance-table',
  templateUrl: './instance-table.component.html',
  styleUrls: ['./instance-table.component.scss']
})
export class SupervisionInstanceTableComponent {
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _dialog = inject(MatDialog);

  @Output() instanceSelected = new EventEmitter<string>();

  readonly tableConfig: TableProvider<SupervisionInstancePeriod> = {
    ...DEFAULT_TABLE_CONFIG,
    columns: [
      { key: 'version', header: 'Version', icon: 'label' },
      { key: 'branch', header: 'Branche', icon: 'fork_right', width: '40%', minWidth: 180 },
      { key: 'start', header: 'Début', icon: 'schedule', groupable: false, sliceable: false },
      { key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false,
        sortValue: row => row.end != null ? row.end - row.start : Number.MAX_VALUE
      },
      { key: 'os', header: 'OS', icon: 'computer', optional: true },
      { key: 're', header: 'RE', icon: 'sdk', optional: true },
      { key: 'user', header: 'Utilisateur', icon: 'badge', optional: true },
      { key: 'additionalProperties', header: 'Environnement', icon: 'computer', groupable: false, sliceable: false }
    ],
    defaultSort: DEFAULT_SORT_CONFIG,
    rowClass: row => row.id === this._activatedRoute.snapshot.queryParams['instance'] ? 'row-actual' : '',
    onRowSelected: row => this.instanceSelected.emit(row.id)
  };

  versionColor: any;
  _requests: SupervisionInstancePeriod[] = [];

  @Input() set requests(requests: SupervisionInstancePeriod[]) {
    if (requests) {
      this._requests = requests;
      this.versionColor = groupByColor(requests, row => row.version);
    }
  }

  openAdditionalProperties(event: Event, row: SupervisionInstancePeriod) {
    event.stopPropagation();
    this._dialog.open(AdditionalPropertiesDialogComponent, {
      ariaLabel: 'Environnement',
      data: {version: row.version, additionalProperties: row.additionalProperties}
    });
  }
}
