import {Component, Inject} from "@angular/core";
import {MAT_DIALOG_DATA} from "@angular/material/dialog";
import {map, Observable, shareReplay, startWith} from "rxjs";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";

type ParameterRow = { key: string; value: any };

interface ConfigurationState {
  loading: boolean;
  rows: ParameterRow[];
}

function sectionTab(type: string, label: string, icon: string): TabData {
  return {label, icon, type, count: 0, visible: true, hasError: false, errorCount: 0};
}

function toRows(values: Record<string, unknown> | null | undefined): ParameterRow[] {
  return Object.entries(values ?? {}).map(([key, value]) => ({
    key,
    value: typeof value === 'object' ? JSON.stringify(value, null, 2) : value
  }));
}

@Component({
  templateUrl: './additional-properties-dialog.component.html',
  styles: [`
    .dialog-table { display: flex; flex-direction: column; height: 60vh; min-width: min(640px, 80vw); }
    .dialog-table ::ng-deep jquery-table { --jqt-header-height: 40px; --jqt-footer-height: 40px; }
    .dialog-tabs { height: 60vh; min-width: min(640px, 80vw); }
    .dialog-tabs .dialog-table { height: 100%; min-width: 0; }
    .dialog-tabs .tab-content { display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); }
    /* Les panneaux restent superposés et mesurés : on les masque sans display:none ni animation d'entrée pour éviter tout flash. */
    .dialog-tabs .tab-panel { grid-area: 1 / 1; min-height: 0; overflow: hidden; animation: none; }
    .dialog-tabs .tab-panel.hidden { display: block; visibility: hidden; pointer-events: none; }
    .dialog-loading { display: flex; justify-content: center; align-items: center; height: 100%; }
  `]
})
export class AdditionalPropertiesDialogComponent {
  readonly tabs: TabData[];
  readonly environmentRows: ParameterRow[];
  /** Présent uniquement lorsque la configuration est proposée dans les onglets. */
  readonly configuration$: Observable<ConfigurationState> | null;
  selectedIndex = 0;

  constructor(@Inject(MAT_DIALOG_DATA) public data: {
    additionalProperties: Record<string, unknown>,
    detailsInstance: Record<string, unknown>,
    resource$?: Observable<Record<string, unknown> | null>
  }) {
    this.environmentRows = toRows({
      ...data.additionalProperties,
      ...data.detailsInstance
    });
    this.tabs = [sectionTab('environment', 'Environnement', 'computer')];
    this.configuration$ = null;
    if (data.resource$) {
      this.tabs.push(sectionTab('configuration', 'Configuration', 'settings'));
      this.configuration$ = data.resource$.pipe(
        map(resource => ({loading: false, rows: toRows(resource)})),
        startWith({loading: true, rows: []}),
        shareReplay(1)
      );
    }
  }

  selectTab(index: number) {
    this.selectedIndex = index;
  }
}
