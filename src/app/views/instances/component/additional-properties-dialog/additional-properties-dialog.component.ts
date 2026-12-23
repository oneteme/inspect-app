import {Component, inject, Inject} from "@angular/core";
import {MAT_DIALOG_DATA} from "@angular/material/dialog";
import {catchError, map, Observable, of, shareReplay, startWith} from "rxjs";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {JQueryService} from "../../../../service/jquery/jquery.service";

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
    /* Taille fixée sur le viewport : identique quel que soit l'onglet, et réduite avec la fenêtre.
       80vw = largeur max du dialogue Material, moins le padding horizontal de .modal-body. */
    .dialog-table { display: flex; flex-direction: column; width: calc(80vw - 32px); height: 60vh; }
    .dialog-table ::ng-deep jquery-table { --jqt-header-height: 40px; --jqt-footer-height: 40px; }
    .dialog-tabs { width: calc(80vw - 32px); height: 60vh; box-sizing: border-box; overflow: hidden; }
    .dialog-tabs .dialog-table { width: 100%; height: 100%; }
    .dialog-tabs .tab-content { display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); overflow: hidden; }
    /* Les panneaux restent superposés et mesurés : on les masque sans display:none ni animation d'entrée pour éviter tout flash. */
    .dialog-tabs .tab-panel { grid-area: 1 / 1; min-height: 0; overflow: hidden; animation: none; }
    .dialog-tabs .tab-panel.hidden { display: block; visibility: hidden; pointer-events: none; }
    .dialog-loading { display: flex; justify-content: center; align-items: center; height: 100%; }
    .dialog-tabs app-browser-config-modal { grid-area: 1 / 1; min-height: 0; }
  `]
})
export class AdditionalPropertiesDialogComponent {
  readonly tabs: TabData[];
  readonly environmentRows: ParameterRow[];
  readonly jqueryService = inject(JQueryService);
  /** Présent uniquement lorsque la configuration est proposée dans les onglets. */
  readonly configuration$: Observable<ConfigurationState> | null;
  selectedIndex = 0;

  constructor(@Inject(MAT_DIALOG_DATA) public data: {
    additionalProperties: Record<string, unknown>,
    detailsInstance: Record<string, unknown>,
    resource$?: Observable<Record<string, unknown> | null>,
    instanceType?: string;
    subtitleAppName?: string;
    detailsPoste?: { instanceId?: string; os?: string; re?: string } | null,
  }) {
    this.environmentRows = toRows({
      ...data.additionalProperties,
      ...data.detailsInstance
    });
    this.tabs = [sectionTab('environment', 'Environnement', 'cloud')];
    this.configuration$ = null;
    if (data.resource$) {
      this.tabs.push(sectionTab('configuration', 'Configuration', 'settings'));
      this.configuration$ = data.resource$.pipe(
        map(resource => ({loading: false, rows: toRows(resource)})),
        startWith({loading: true, rows: []}),
        shareReplay(1)
      );
    }
    if (data.detailsPoste?.instanceId) {
      const posteTab = {...sectionTab('poste', 'Aperçu', 'computer'), visible: false};
      this.tabs.push(posteTab);
      this.jqueryService.getBrowserConfig({instanceId: [data.detailsPoste.instanceId]})
          .pipe(catchError(() => of(null)))
          .subscribe(configs => posteTab.visible = !!configs?.length);
    }
  }

  selectTab(index: number) {
    this.selectedIndex = index;
  }

  getSubtitle(): string {
    if (this.data.instanceType === 'CLIENT') {
      return this.data.subtitleAppName ?? '';
    }

    if (this.data.instanceType === 'SERVER') {
      return [this.data.subtitleAppName, this.data.detailsInstance['app.version']]
          .filter(value => !!value)
          .join(' - ');
    }

    return '';
  }}
