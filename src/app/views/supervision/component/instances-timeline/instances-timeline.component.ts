import {Component, EventEmitter, Input, Output} from '@angular/core';
import {
  formatTimelineRange,
  formatTimelineTime,
  TimelineGroupDef,
  TimelineItemEvent,
  TimelineProvider
} from '@oneteme/jquery-timeline';

export interface InstanceTimelineSource {
  id: string;
  version?: string | null;
  start: number;
  end: number | null;
  re?: string | null;
  branch?: string | null;
  hash?: string | null;
  type?: string | null;
}

interface InstanceTimelineRow {
  id: string;
  group: string;
  start: number;
  end: number | null;
  content: string;
  title: string;
  className: string;
}

const HTML_ESCAPES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
}

/** Libellé de lane : icône de version suivie du numéro de version (échappé). */
function versionGroupLabel(version: string): string {
  return `<i>label</i>${escapeHtml(version)}`;
}

/** Historique des démarrages de l'application, groupé par version ; un clic sélectionne l'instance. */
@Component({
  selector: 'instances-timeline',
  templateUrl: './instances-timeline.component.html'
})
export class InstancesTimelineComponent {
  @Input() set instances(instances: InstanceTimelineSource[]) {
    this.build(instances ?? [], this._activeId);
  }

  @Input() set activeId(id: string | undefined) {
    this._activeId = id;
    this.build(this._instances, id);
  }

  @Output() instanceSelected = new EventEmitter<InstanceTimelineSource>();

  rows: InstanceTimelineRow[] = [];
  config: TimelineProvider<InstanceTimelineRow> | undefined;

  private _activeId: string | undefined;
  private _instances: InstanceTimelineSource[] = [];

  onItemClick(event: TimelineItemEvent<InstanceTimelineRow>) {
    const source = this._instances.find(i => i.id === String(event.id));
    if (source) {
      this.instanceSelected.emit(source);
    }
  }

  private build(instances: InstanceTimelineSource[], activeId: string | undefined) {
    this._instances = instances;
    if (!instances.length) {
      this.rows = [];
      this.config = undefined;
      return;
    }
    const versions = [...new Set(instances.map(i => i.version))].filter((v): v is string => v != null);
    const groupIdByVersion = new Map<string, string>(versions.map((v, i) => [v, `version_${i}`]));
    const groups: TimelineGroupDef[] = versions.map(v => ({id: groupIdByVersion.get(v), content: versionGroupLabel(v)}));

    const isClient = instances[0].type === 'CLIENT';
    this.rows = instances.map((a): InstanceTimelineRow => {
      const start = Math.trunc(a.start);
      const end = a.end ? Math.trunc(a.end) : null;
      const range = end != null ? formatTimelineRange(start, end) : `${formatTimelineTime(start)} - En cours...`;
      const details: [string, string | null | undefined][] = [
        ['Version', a.version],
        ['Requête', isClient ? a.re : null],
        ['Branche', a.branch],
        ['Hash', a.hash]
      ];
      const lines = details.filter(([, value]) => !!value).map(([label, value]) => `<b>${label}</b> : ${escapeHtml(value)}`);
      return {
        id: a.id,
        group: groupIdByVersion.get(a.version),
        start,
        end,
        content: (isClient ? a.re : null) || a.branch || a.hash || a.version || '—',
        title: [range, ...lines].join('<br>'),
        className: a.id === activeId ? 'instance-active' : 'instance'
      };
    });

    const timelineStart = this.rows.reduce((min, r) => Math.min(min, r.start), Infinity);
    const timelineEnd = this.rows.reduce((max, r) => Math.max(max, r.end ?? Date.now()), timelineStart);
    const padding = Math.ceil((timelineEnd - timelineStart) * 0.1);

    this.config = {
      height: 'min(210px, calc((100vh - 220px) / 2))',
      item: {
        id: r => r.id,
        start: r => r.start,
        end: r => r.end,
        group: r => r.group,
        content: r => escapeHtml(r.content),
        title: r => r.title,
        type: r => r.end != null && r.end <= r.start ? 'point' : 'range',
        className: r => r.className
      },
      groups,
      inProgress: {enabled: true},
      options: {
        selectable: false,
        tooltip: {followMouse: true},
        start: timelineStart - padding,
        end: timelineEnd + padding
      }
    };
  }
}
