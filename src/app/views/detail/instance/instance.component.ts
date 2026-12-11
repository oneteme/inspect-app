import {Component, inject, OnDestroy, OnInit} from '@angular/core';
import {combineLatest, finalize, map, Subject, switchMap, takeUntil} from "rxjs";
import {ActivatedRoute} from "@angular/router";
import {InstanceEnvironment} from "../../../model/trace.model";
import {formatTimelineRange, formatTimelineTime, TimelineFieldDef, TimelineFilterDef, TimelineGroupDef, TimelineProvider} from "@oneteme/jquery-timeline";
import {InstanceService} from "../../../service/jquery/instance.service";
import {groupByColor} from "../../../shared/util";
import {TabData} from "../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {PageTitleService} from "../../../service/page-title.service";

interface InstanceTimelineRow {
  id: string;
  group: string;
  start: number;
  end: number | null;
  content: string;
  title: string;
  className: string;
  searchText: string;
  version: string | null;
  re: string | null;
  branch: string | null;
  hash: string | null;
}

/** Hauteur fixe : la fenêtre moins l'en-tête, les onglets, la barre d'outils de la timeline et une marge basse. */
const TIMELINE_HEIGHT = 'calc(100vh - 272px)';

const HTML_ESCAPES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
}

/** Libellé de lane : icône de version suivie du numéro de version (échappé). */
function versionGroupLabel(version: string): string {
  return `<i>label</i>${escapeHtml(version)}`;
}

@Component({
  selector: 'app-instance',
  templateUrl: './instance.component.html',
  styleUrls: ['./instance.component.scss']
})
export class InstanceComponent implements OnInit, OnDestroy {
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _instanceService = inject(InstanceService);
  private readonly _pageTitleService = inject(PageTitleService);

  params: Partial<{id: string, namespace: string}> = {};
  private readonly $destroy = new Subject<void>();
  tabs: TabData[] = [];
  dataArray: InstanceTimelineRow[] = [];
  timelineConfig: TimelineProvider<InstanceTimelineRow>;
  instance: InstanceEnvironment;
  configuration: string;
  resource: string;
  isLoading: boolean;
  allInstance : any[];
  selectedTabIndex: number = 0;
  resourceData: { key: string; value: any }[] = [];
  propertiesData: { key: string; value: any }[] = [];
  additionalPropertiesData: { key: string; value: unknown }[] = [];
  versionColor: any;

  ngOnDestroy() {
    this.$destroy.next();
    this.$destroy.complete();
  }

  ngOnInit() {
    combineLatest([
      this._activatedRoute.params,
      this._activatedRoute.queryParams
    ]).subscribe({
      next: ([params, queryParams]) => {
        this.params.id = params.id_instance;
        this.params.namespace = queryParams.namespace;
        this._pageTitleService.set({ icon: 'history', iconOutlined: true, title: 'Instance', copyValue: this.params.id, subtitle: 'Historique des démarrages' });
        this.getRequest();
      }
    });
  }

  getRequest() {
    this.instance = null;
    this.isLoading = true;

    this._instanceService.getInstanceDetail(this.params.id)
    .pipe(
      takeUntil(this.$destroy),
      switchMap(instance => {
        this.instance = instance;
        this.versionColor = groupByColor([instance], (v: any) => v.version)
        this.resourceData = this.toKeyValueArray( this.instance.resource);
        this.propertiesData = this.toKeyValueArray( this.instance.properties);
        this.additionalPropertiesData = this.toKeyValueArray(this.instance.additionalProperties);
        return this._instanceService.getInstancesPeriodsByAppName({
          namespace: this.params.namespace,
          appName: this.instance.name,
          address: this.instance.type === 'CLIENT' ? this.instance.address : undefined
        })
        .pipe(
            map(instances => ({
              instances
            }))
        );
      }),
      finalize(() => this.isLoading = false))
    .subscribe({
        next : result => {
          this.allInstance = result.instances;
          if (this.instance?.configuration) {
            this.configuration = JSON.stringify(this.instance.configuration, null, 4);
          }
          if (this.instance?.resource) {
            this.resource = JSON.stringify(this.instance.resource, null, 4);
          }
          this.createTimeline();
          this.initTabs();
        }
    })
  }

  initTabs() {
    this.tabs = [
      {
        label: 'Instances',
        icon: 'deployed_code_history',
        count: 0,
        visible: true,
        type: 'instances',
        hasError: false,
        errorCount: 0
      },
      {
        label: 'Détails techniques',
        icon: 'tune',
        count: 0,
        visible: !!this.instance.resource || !!this.instance.additionalProperties,
        type: 'technical',
        hasError: false,
        errorCount: 0,
      },
      {
        label: 'Configuration',
        icon: 'settings',
        count: 0,
        visible: !!this.instance.resource,
        type: 'configuration',
        parent: 'technical',
        hasError: false,
        errorCount: 0,
      },
      {
        label: 'Environnement',
        icon: 'computer',
        count: 0,
        visible: !!this.instance.additionalProperties,
        type: 'environment',
        parent: 'technical',
        hasError: false,
        errorCount: 0,
      },
      {
        label: 'Propriétés',
        icon: 'list_alt',
        count: 0,
        visible: !!this.instance.properties,
        type: 'property',
        hasError: false,
        errorCount: 0,
      },
      {
        label: 'Chronologie',
        icon: 'view_timeline',
        count: 0,
        visible: true,
        type: 'timeline',
        hasError: false,
        errorCount: 0
      }
    ]
  }
  getDate(start: number) {
    return new Date(start);
  }

  onTabSelect(index: number) {
    this.selectedTabIndex = index;
  }

  createTimeline() {
    if (!this.allInstance?.length) {
      return;
    }
    const versions = [...new Set(this.allInstance.map(a => a?.version))].filter(v => v != null);
    const groupIdByVersion = new Map<string, string>(versions.map((v, i) => [v, `version_${i}`]));
    const groups: TimelineGroupDef[] = versions.map(v => ({id: groupIdByVersion.get(v), content: versionGroupLabel(v)}));

    const isClient = this.instance.type === 'CLIENT';
    this.dataArray = this.allInstance.map((a: any, i: number): InstanceTimelineRow => {
      const start = Math.trunc(a.start);
      const end = a.end ? Math.trunc(a.end) : null;
      const content = isClient ? a.re : a.branch ? `${a.branch} / ${a.hash}` : 'N/A';
      return {
        id: `instance_${i}`,
        group: groupIdByVersion.get(a.version),
        start,
        end,
        content,
        title: end != null ? formatTimelineRange(start, end) : `${formatTimelineTime(start)} - En cours...`,
        className: this.instance.id === a.id ? 'instance-active' : 'instance',
        searchText: [a.version, a.re, a.branch, a.hash].filter(Boolean).join(' '),
        version: a.version ?? null,
        re: a.re ?? null,
        branch: a.branch ?? null,
        hash: a.hash ?? null
      };
    });

    // Attributs propres au type d'instance (client : requête ; serveur : branche et hash).
    const attributes: TimelineFilterDef<InstanceTimelineRow>[] = isClient
      ? [{key: 're', label: 'Requête', icon: 'link', value: (r: InstanceTimelineRow) => r.re}]
      : [
        {key: 'branch', label: 'Branche', icon: 'account_tree', value: (r: InstanceTimelineRow) => r.branch},
        {key: 'hash', label: 'Hash', icon: 'tag', value: (r: InstanceTimelineRow) => r.hash}
      ];
    const versionAttribute: TimelineFilterDef<InstanceTimelineRow> = {key: 'version', label: 'Version', icon: 'label', value: (r: InstanceTimelineRow) => r.version};
    const fields: TimelineFieldDef<InstanceTimelineRow>[] = [
      ...attributes.map((a, i): TimelineFieldDef<InstanceTimelineRow> => ({...a, target: 'label', visible: i === 0})),
      {...versionAttribute, target: 'label', visible: false}
    ];

    const timelineStart = this.dataArray.reduce((min, r) => Math.min(min, r.start), Infinity);
    const timelineEnd = this.dataArray.reduce((max, r) => Math.max(max, r.end ?? Date.now()), timelineStart);
    const padding = Math.ceil((timelineEnd - timelineStart) * 0.1);

    this.timelineConfig = {
      height: TIMELINE_HEIGHT,
      item: {
        id: (r: InstanceTimelineRow) => r.id,
        start: (r: InstanceTimelineRow) => r.start,
        end: (r: InstanceTimelineRow) => r.end,
        group: (r: InstanceTimelineRow) => r.group,
        content: (r: InstanceTimelineRow) => escapeHtml(r.content),
        title: (r: InstanceTimelineRow) => r.title,
        type: (r: InstanceTimelineRow) => r.end != null && r.end <= r.start ? 'point' : 'range',
        className: (r: InstanceTimelineRow) => r.className
      },
      groups,
      search: {enabled: true, searchFields: ['searchText']},
      organizer: {
        enabled: true,
        fields,
        groupBy: [{key: 'version', label: 'Version', icon: 'label', group: (r: InstanceTimelineRow) => r.version ?? undefined, groupLabel: (v: string) => versionGroupLabel(v)}],
        defaultGroupBy: 'version',
        filters: [...attributes, versionAttribute]
      },
      inProgress: {enabled: true},
      options: {
        selectable: false,
        tooltip: {followMouse: true},
        start: timelineStart - padding,
        end: timelineEnd + padding
      }
    };
  }
  toKeyValueArray(obj: any): { key: string; value: any }[] {
    if (!obj) {
      return [];
    }

    return Object.entries(obj).map(([key, value]) => ({
      key,
      value: typeof value === 'object'
          ? JSON.stringify(value, null, 2)
          : value
    }));
  }

}
