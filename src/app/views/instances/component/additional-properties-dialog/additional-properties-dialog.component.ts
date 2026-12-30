import {Component, inject, Inject} from "@angular/core";
import {MAT_DIALOG_DATA} from "@angular/material/dialog";
import {catchError, map, Observable, of, shareReplay, startWith} from "rxjs";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {JQueryService} from "../../../../service/jquery/jquery.service";
import {BrowserConfigDto} from "../../../../model/trace.model";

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
      /* Largeur fixe (maxWidth du dialog 800px - padding .modal-body) : la taille ne varie pas selon l'onglet affiché. */
      .dialog-tabs { height: 60vh; box-sizing: border-box; width: min(768px, 80vw); }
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
  readonly jqueryService = inject(JQueryService);
  /** Présent uniquement lorsque la configuration est proposée dans les onglets. */
  readonly configuration$: Observable<ConfigurationState> | null;
  /** Présent uniquement lorsque l'aperçu du poste est proposé dans les onglets. */
  readonly browserConfigs$: Observable<BrowserConfigDto[]> | null;
  selectedIndex = 0;

  constructor(@Inject(MAT_DIALOG_DATA) public data: {
    additionalProperties: Record<string, unknown>,
    detailsInstance: Record<string, unknown>,
    resource$?: Observable<Record<string, unknown> | null>,
    instanceType?: string;
    subtitleAppName?: string;
    appVersion?: string;
    detailsPoste?: { instanceId?: string; os?: string; re?: string } | null,
  }) {
    this.environmentRows = toRows({
      ...data.additionalProperties,
      ...data.detailsInstance
    });
    this.tabs = [sectionTab('environment', 'Environnement', 'cloud')];
    this.configuration$ = null;
    if (data.resource$) {
      this.tabs.push(sectionTab('configuration', 'Paramètres', 'tune')); 
      this.configuration$ = data.resource$.pipe(
        map(resource => ({loading: false, rows: toRows(resource)})),
        startWith({loading: true, rows: []}),
        shareReplay(1)
      );
    }
    this.browserConfigs$ = null;
    if (data.detailsPoste?.instanceId) {
      const posteTab = {...sectionTab('poste', 'Aperçu', 'computer'), visible: false};
      this.tabs.push(posteTab);
      // Chargé une seule fois : sert à afficher l'onglet et est partagé avec l'aperçu.
      this.browserConfigs$ = this.jqueryService.getBrowserConfig({instanceId: [data.detailsPoste.instanceId]}).pipe(
          catchError(() => of([] as BrowserConfigDto[])),
          shareReplay(1)
      );
      this.browserConfigs$.subscribe(configs => posteTab.visible = configs.length > 0);
    }
  }

  selectTab(index: number) {
    this.selectedIndex = index;
  }

  getSubtitle(): string {
    if (this.data.appVersion) {
      return [this.data.subtitleAppName, this.data.appVersion]
          .filter(value => !!value)
          .join(' - ');
    }
    return this.data.subtitleAppName ?? '';
  }}
