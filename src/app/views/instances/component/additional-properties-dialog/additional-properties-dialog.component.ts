import {Component, inject, Inject} from "@angular/core";
import {MAT_DIALOG_DATA, MatDialogConfig} from "@angular/material/dialog";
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

export const ADDITIONAL_PROPERTIES_DIALOG_CONFIG: MatDialogConfig = {
  width: '800px',
  height: '650px',
  maxWidth: '90vw',
  maxHeight: '90vh',
  ariaLabel: 'Environnement'
};

@Component({
  templateUrl: './additional-properties-dialog.component.html',
  styles: [`
      :host { display: block; height: 100%; }
      .modal-body { padding: 0; }
      /* 12px partout ; à gauche, la marge du rail des onglets les fournit déjà. */
      app-vertical-tabs { --tab-rail-gutter: 12px; }
      .tabs-container { flex: 1; min-height: 0; padding: 12px 12px 12px 0; }
      .tab-content { padding-left: 12px; }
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
