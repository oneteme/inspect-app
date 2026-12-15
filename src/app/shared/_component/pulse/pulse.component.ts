import {Component, inject, Input, OnDestroy, signal} from "@angular/core";
import {TraceService} from "../../../service/trace.service";
import {forkJoin, Subject, takeUntil} from "rxjs";
import {MainSession, RestSession} from "../../../model/trace.model";
import {DatePipe} from "@angular/common";
import {DurationPipe} from "../../pipe/duration.pipe";
import {EnvRouter} from "../../../service/router.service";
import {TimelineItemEvent, TimelineProvider} from "@oneteme/jquery-timeline";

/*
 * Le dialogue Pulse fait 65vh : en-tête (65px), padding du corps (28px) et barre d'outils de la lib (42px) sont retirés.
 */
const PULSE_TIMELINE_HEIGHT = 'calc(65vh - 135px)';
const PULSE_CONTAINER_HEIGHT = 'calc(65vh - 93px)';

type PulseRow = (RestSession & { typeTimeline: 'rest' }) | (MainSession & { typeTimeline: 'main' });

/** Attribut proposé dans « Champs », « Grouper par » et « Filtrer par », dans le même ordre que la timeline request. */
interface PulseAttribute {
  key: string;
  label: string;
  icon: string;
  value: (r: PulseRow) => string | undefined;
  groupLabel?: (v: unknown) => string;
}

@Component({
  selector: 'app-pulse',
  templateUrl: './pulse.component.html',
  styleUrls: ['./pulse.component.scss']
})
export class PulseComponent implements OnDestroy {
  private readonly _traceService: TraceService = inject(TraceService);
  private readonly $destroy = new Subject<void>();
  private readonly pipe = new DatePipe('fr-FR');
  private readonly durationPipe = new DurationPipe();
  private readonly _router: EnvRouter = inject(EnvRouter);

  readonly timelineHeight = PULSE_TIMELINE_HEIGHT;
  readonly containerHeight = PULSE_CONTAINER_HEIGHT;

  config: TimelineProvider<PulseRow> | null = null;
  rows: PulseRow[] = [];

  loading = signal(true);

  readonly skeletonRows = [
    { id: 1, width: 62 },
    { id: 2, width: 48 },
    { id: 3, width: 75 },
    { id: 4, width: 55 },
    { id: 5, width: 68 },
  ];

  params: Partial<{instance: string, instanceStart: Date, start: Date, end: Date}> = {}

  @Input() set data(value: {instance: string, instanceStart: Date, start: Date, end: Date}) {
    if(value.instance && value.start && value.end) {
      this.config = null;
      this.rows = [];
      this.params = value;
      this.loadData();
    }
  };

  private loadData() {
    this.loading.set(true);
    forkJoin({
      rest: this._traceService.getRestSessionsByInstance(
        this.params.instance, this.params.instanceStart, this.params.start, this.params.end
      ),
      main: this._traceService.getMainSessionsByInstance(
        this.params.instance, this.params.instanceStart, this.params.start, this.params.end
      )
    }).pipe(takeUntil(this.$destroy)).subscribe(({rest, main}) => {
      this.rows = [
        ...rest.map(s => ({...s, typeTimeline: 'rest' as const})),
        ...main.map(s => ({...s, typeTimeline: 'main' as const}))
      ];
      this.config = this.buildConfig();
      this.loading.set(false);
    });
  }

  ngOnDestroy() {
    this.$destroy.next();
    this.$destroy.complete();
  }

  onItemDoubleClick(event: TimelineItemEvent<PulseRow>) {
    const row = event.row;
    const url = row.typeTimeline === 'rest' ? `#/session/rest/${row.id}` : `#/session/${row.type}/${row.id}`;
    this._router.open(url, '_blank');
  }

  private buildConfig(): TimelineProvider<PulseRow> {
    const attributes = this.buildAttributes();
    // La lib affiche le champ visible sur les barres : sans serveur, on prend le type plutôt que le thread.
    const defaultField = attributes.some(a => a.key === 'serverName') ? 'serverName' : 'type';
    // Un groupe par défaut absent de la liste ne regroupe rien : on retombe sur le type si aucune ligne n'a de thread.
    const defaultGroupBy = attributes.some(a => a.key === 'thread') ? 'thread' : 'type';
    return {
      height: this.timelineHeight,
      item: {
        id: (r: PulseRow) => `${r.typeTimeline}_${r.id}`,
        start: (r: PulseRow) => r.start * 1000,
        end: (r: PulseRow) => (r.end ? r.end * 1000 : null),
        content: (r: PulseRow) => `[${r.typeTimeline === 'rest' ? r.method : r.type}] ${r.name ?? ''}`,
        title: (r: PulseRow) => this.buildTitle(r),
        type: (r: PulseRow) => (!r.end || r.end > r.start ? 'range' : 'point'),
        className: (r: PulseRow) => `${r.typeTimeline} overflow${r.status >= 400 ? ' error' : ''}`
      },
      legend: {
        type: (r: PulseRow) => r.typeTimeline,
        label: 'Type',
        icon: 'category',
        entries: [{key: 'rest', label: 'HTTP'}, {key: 'main', label: 'Session'}]
      },
      organizer: {
        enabled: true,
        fields: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, target: 'label' as const, value: a.value, visible: a.key === defaultField})),
        groupBy: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, group: a.value, groupLabel: a.groupLabel})),
        filters: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, value: a.value, keepEmpty: true})),
        defaultGroupBy
      },
      search: {
        enabled: true,
        searchFields: [
          (r: PulseRow) => r.name,
          (r: PulseRow) => r.threadName,
          (r: PulseRow) => r.typeTimeline === 'rest' ? `${r.method} ${r.path} ${r.query}` : r.type
        ]
      },
      inProgress: {enabled: true},
      options: {
        verticalScroll: true,
        zoomKey: 'ctrlKey',
        zoomMax: 60 * 60 * 1000,
        // Pas de min/max : ils bloquent le déplacement horizontal et coupent les libellés en bordure de plage.
        start: this.params.start,
        end: this.params.end
      }
    };
  }

  /** Seuls les attributs qui ont une valeur dans au moins une ligne sont retenus. */
  private buildAttributes(): PulseAttribute[] {
    const attributes: PulseAttribute[] = [
      {key: 'serverName', label: 'Serveur', icon: 'dns', value: (r: PulseRow) => r.typeTimeline === 'rest' ? r.host : undefined},
      {key: 'thread', label: 'Thread', icon: 'call_split', value: (r: PulseRow) => r.threadName},
      {key: 'type', label: 'Type', icon: 'category', value: (r: PulseRow) => r.typeTimeline, groupLabel: (v: unknown) => String(v).toUpperCase()}
    ];
    return attributes.filter(a => this.rows.some(r => a.value(r)));
  }

  private buildTitle(r: PulseRow): string {
    const start = this.pipe.transform(new Date(r.start * 1000), 'HH:mm:ss.SSS');
    const time = r.end
      ? `<span>${start} - ${this.pipe.transform(new Date(r.end * 1000), 'HH:mm:ss.SSS')}</span>  (${this.durationPipe.transform({start: r.start, end: r.end})})`
      : `<span>${start} - En cours...</span>`;
    const detail = r.typeTimeline === 'rest'
      ? `[${r.method}] ${r.path ?? ''}<br>${r.query ? '?' + r.query : ''}`
      : `[${r.type}] ${r.name ?? ''}`;
    return `${time}<br><br>\n<span><b>${detail}</b></span>`;
  }
}
