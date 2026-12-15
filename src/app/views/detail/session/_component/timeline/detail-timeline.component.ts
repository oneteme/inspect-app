import {Component, inject, Input, OnChanges, SimpleChanges} from "@angular/core";
import {formatTimelineRange, formatTimelineTime, TimelineCustomTime, TimelineItemEvent, TimelineProvider} from "@oneteme/jquery-timeline";
import {EVENT_USER} from "../../../../constants";
import {MainSessionView, RestSessionView} from "../../../../../model/request.model";
import {ExceptionInfo, InstanceEnvironment, TimelineItem} from "../../../../../model/trace.model";
import {EnvRouter} from "../../../../../service/router.service";
import {normalizeTimestamp} from "../../../../../shared/util";

const ONE_HOUR_MS = 3600000;

/** Hauteur fixe : la fenêtre moins l'en-tête de la page (207px), la barre d'outils de la timeline (42px) et une marge basse (8px). */
const TIMELINE_HEIGHT = 'calc(100vh - 257px)';

/** Attribut affiché dans « Champs », « Grouper par » et « Filtrer par ». */
interface OrganizerAttribute {
    key: string;
    label: string;
    icon: string;
    value: (r: any) => string | undefined;
    group: (r: any) => string | undefined;
    groupLabel?: (v: unknown) => string;
}

const SEARCH_FIELDS = [
    'id', 'name', 'value', 'type', 'typeTimeline', 'threadName', 'scope', 'thread', 'nodeName', 'location',
    'host', 'protocol', 'scheme', 'path', 'method', 'command', 'schema', 'productName', 'level', 'message'
];

const LEGEND_ENTRIES = [
    {key: 'rest', label: 'HTTP'},
    {key: 'ftp', label: 'FTP'},
    {key: 'smtp', label: 'SMTP'},
    {key: 'ldap', label: 'LDAP'},
    {key: 'jdbc', label: 'JDBC'},
    {key: 'local', label: 'LOCAL'},
    {key: 'event', label: 'EVENT'},
    {key: 'exception', label: 'EXCEPTION'}
];

const HTML_ESCAPES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

@Component({
    selector: 'detail-timeline',
    templateUrl: './detail-timeline.component.html'
})
export class DetailTimelineComponent implements OnChanges {

    private readonly _router: EnvRouter = inject(EnvRouter);

    @Input() instance: InstanceEnvironment;
    @Input() request: MainSessionView | RestSessionView;

    dataArray: any[] = [];
    timelineConfig: TimelineProvider;
    isWebApp: boolean = false;

    private readonly LEVEL_ICONS: {[k: string]: {icon: string, color: string}} = {
        warn:  {icon: 'error',  color: '#9a5b00'},
        error: {icon: 'cancel', color: '#b42318'},
        info:  {icon: 'info',   color: '#1769aa'}
    };

    ngOnChanges(changes: SimpleChanges): void {
        if (!(changes.instance || changes.request) || !this.instance || !this.request) {
            return;
        }
        this.isWebApp = this.request['type'] === 'VIEW';
        const rows: any[] = [
            ...(this.request.sessionEvents ?? []).map(r => ({...r, start: r.instant, name: r.value, nodeName: r.location, threadName: r.scope, typeTimeline: 'event'})),
            ...(this.request.exceptions ?? []).map(r => ({...r, start: normalizeTimestamp(r.offset), type: r.type, name: r.message, typeTimeline: 'exception'})),
            ...(this.request.restRequests ?? []).map(r => ({...r, typeTimeline: 'rest'})),
            ...(this.request.ftpRequests ?? []).map(r => ({...r, typeTimeline: 'ftp'})),
            ...(this.request.mailRequests ?? []).map(r => ({...r, typeTimeline: 'smtp'})),
            ...(this.request.ldapRequests ?? []).map(r => ({...r, typeTimeline: 'ldap'})),
            ...(this.request.databaseRequests ?? []).map(r => ({...r, typeTimeline: 'jdbc'})),
            ...(this.request.localRequests ?? []).map(r => ({...r, typeTimeline: 'local'})),
            ...(this.request.httpSessionStages ?? []).map(r => ({...r, typeTimeline: 'session-stage'}))
        ];
        this.dataArray = rows.sort((a, b) => a.start - b.start || (a.threadName ?? '').localeCompare(b.threadName ?? ''));
        this.timelineConfig = this.buildConfig();
    }

    onItemDoubleClick(event: TimelineItemEvent): void {
        const row = event.row;
        if (row?.id && row.typeTimeline !== 'session-stage') {
            this._router.open(`#/request/${row.typeTimeline}/${row.id}`);
        }
    }

    private buildConfig(): TimelineProvider {
        const start = this.request.start * 1000;
        const requestEnd = this.request.end ? this.request.end * 1000 : null;
        const attributes = this.buildAttributes();
        let end = requestEnd ?? start + ONE_HOUR_MS;
        for (const row of this.dataArray.filter(r => this.isRequestRow(r))) {
            end = Math.max(end, row.end ? row.end * 1000 : Date.now());
        }
        const padding = Math.ceil((end - start) * 0.01);
        const customTimes: TimelineCustomTime[] = requestEnd && end > requestEnd
            ? [{id: 'async', time: requestEnd, title: 'async'}]
            : [];

        return {
            height: TIMELINE_HEIGHT,
            item: {
                id: (r: any, idx: number) => `${r.typeTimeline}_${idx}`,
                start: (r: any) => r.start * 1000,
                end: (r: any) => r.end ? r.end * 1000 : null,
                content: (r: any) => this.getContent(r),
                title: (r: any) => this.getTitle(r),
                type: (r: any) => this.getType(r),
                className: (r: any) => this.getClassName(r)
            },
            legend: {
                type: (r: any) => r.typeTimeline === 'session-stage' ? undefined : r.typeTimeline,
                label: 'Type',
                icon: 'category',
                entries: LEGEND_ENTRIES
            },
            organizer: {
                enabled: true,
                fields: attributes.map((a, i) => ({
                    key: a.key,
                    label: a.label,
                    icon: a.icon,
                    target: 'label',
                    value: (r: any) => {
                        if (r.typeTimeline === 'exception') {
                            return undefined;
                        }

                        return a.value(r) ?? (this.isRequestRow(r) ? 'N/A' : undefined);
                    },
                    visible: i === 0
                })),                groupBy: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, group: a.group, groupLabel: a.groupLabel})),
                // La clé « type » remplace le filtre de la légende, à cette position.
                filters: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, value: a.value, keepEmpty: true})),
                defaultGroupBy: 'thread'
            },
            search: {
                enabled: true,
                searchFields: SEARCH_FIELDS
            },
            inProgress: {enabled: true},
            customTimes,
            options: {
                selectable: false,
                tooltip: {followMouse: true},
                margin: {item: {horizontal: -1}},
                order: (a: any, b: any) => b.start - a.start,
                start: start - padding,
                end: end + padding
            }
        };
    }

    /** Attributs communs aux champs, aux groupes et aux filtres, dans le même ordre. Seuls ceux qui ont une valeur dans au moins une ligne sont retenus. */
    private buildAttributes(): OrganizerAttribute[] {
        const attributes: OrganizerAttribute[] = [
            {key: 'serverName', label: 'Serveur / Nom', icon: 'dns', value: (r: any) => this.getServerOrName(r), group: (r: any) => this.getServerGroup(r)},
            {key: 'thread', label: 'Thread', icon: 'call_split', value: (r: any) => this.getThread(r), group: (r: any) => this.getThreadGroup(r)},
            {key: 'type', label: 'Type', icon: 'category', value: (r: any) => this.getTypeField(r), group: (r: any) => this.getTypeGroup(r), groupLabel: (v: unknown) => String(v).toUpperCase()}
        ];
        return attributes.filter(a => this.dataArray.some(r => a.value(r)));
    }

    private isRequestRow(row: any): boolean {
        return row.typeTimeline !== 'event'
            && row.typeTimeline !== 'exception'
            && row.typeTimeline !== 'session-stage';
    }

    private getType(r: any): 'background' | 'point' | 'range' {
        if (r.typeTimeline === 'session-stage') return 'background';
        if (r.typeTimeline === 'event' || r.typeTimeline === 'exception' || (r.end != null && r.end === r.start)) return 'point';
        return 'range';
    }

    private getClassName(r: any): string {
        if (r.typeTimeline === 'session-stage') {
            return `stage-${(r.name ?? '').toLowerCase() === 'process' ? 'process' : 'other-process'}`;
        }
        if (r.typeTimeline === 'event') {
            return 'event level-icon';
        }
        if (r.typeTimeline === 'exception') {
            return 'exception level-icon';
        }
        return this.isRequestRow(r) && this.getType(r) === 'range'
            ? `${r.typeTimeline} ${this.getErrorClassName(r)}`.trim()
            : r.typeTimeline;
    }

    private getContent(r: any): string | HTMLElement {
        switch (r.typeTimeline) {
            case 'session-stage':
                return '';
            case 'event':
                return this.buildActionContent(r);
            case 'exception':
                return this.buildExceptionContent(r);
            case 'jdbc':
                return r.schema || r.name || 'N/A';
            case 'local':
                return r.name || 'N/A';
            default:
                return r.host || 'N/A';
        }
    }

    private getDetail(r: any): string {
        switch (r.typeTimeline) {
            case 'rest':
                return r.path ?? '';
            case 'local':
                return r.type ?? '';
            case 'ftp':
            case 'smtp':
            case 'ldap':
            case 'jdbc':
                return r.command ?? '';
            default:
                return '';
        }
    }

    private getTitle(r: any): string | undefined {
        if (r.typeTimeline === 'session-stage') {
            return undefined;
        }
        if (r.typeTimeline === 'event') {
            return `${formatTimelineTime(r.start * 1000)}<br><h4>${this.escapeHtml(this.getEventText(r))}</h4>`;
        }

        if (r.typeTimeline === 'exception') {
            return `${formatTimelineTime(r.start * 1000)}<br><h4>${this.escapeHtml(this.getExceptionText(r))}</h4>`;
        }

        const time = r.end
            ? formatTimelineRange(r.start * 1000, r.end * 1000)
            : `${formatTimelineTime(r.start * 1000)} - En cours...`;
        return `${time}<br><h4>${this.escapeHtml(this.getDetail(r))}</h4>`;
    }

    private getEventText(c: any): string {
        const label = EVENT_USER[c.type]?.label ?? c.type;
        const suffix = c.scope ? `, scope: ${c.scope}` : '';
        return c.name ? `${label}:"${c.name}"${suffix}` : `${label}${suffix}`;
    }

    private getExceptionText(exception: ExceptionInfo): string {
        return [exception.type, exception.message].filter(Boolean).join(': ');
    }

    private escapeHtml(value: unknown): string {
        return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
    }

    private getThread(r: any): string | undefined {
        return r.threadName || r.thread || this.request.threadName;
    }

    private getServer(r: any): string | undefined {
        return r.nodeName || r.location || r.host;
    }

    /** Type de la requête (REST, JDBC…) ; les événements et les étapes n'ont pas de type affiché. */
    private getTypeField(r: any): string | undefined {
        return this.isRequestRow(r) ? r.typeTimeline : undefined;
    }

    /** Serveur (host) pour les appels réseau, schéma ou nom pour JDBC, nom pour LOCAL. */
    private getServerOrName(r: any): string | undefined {
        switch (r.typeTimeline) {
            case 'exception':
                return r.type || undefined;
            case 'rest':
            case 'ftp':
            case 'smtp':
            case 'ldap':
                return r.host;
            case 'jdbc':
                return r.schema || r.name;
            case 'local':
                return r.name;
            default:
                return undefined;
        }
    }

    private getThreadGroup(r: any): string | undefined {
        if (r.typeTimeline === 'session-stage') return undefined;
        return this.isWebApp ? this.instance.re : this.getThread(r);
    }

    private getServerGroup(r: any): string | undefined {
        if (r.typeTimeline === 'session-stage') return undefined;
        return this.getServer(r);
    }

    private getTypeGroup(r: any): string | undefined {
        return r.typeTimeline === 'session-stage' ? undefined : r.typeTimeline;
    }

    getErrorClassName(o: any): string {
        if (o.status >= 500) return "error";
        if (o.status >= 400 && o.status < 500) return "client-error";
        if (o.status >= 200 && o.status < 400) return "";
        return "unreachable";
    }

    getEventIcon(item: TimelineItem): string {
        switch (item.event?.type) {
            case 'DOMContentLoaded':
            case 'Initialisation':
                return 'language';
            case 'click':
            case 'Click':
                return 'left_click';
            case 'dblclick':
            case 'Dblclick':
                return 'ads_click';
            case 'scroll':
            case 'Scroll':
                return 'swipe_vertical';
            case 'resize':
            case 'Resize':
                return 'resize';
            case 'Zoom':
                return item.event?.value?.startsWith('-') ? 'zoom_out' : 'zoom_in';
            case 'DOC_HIDDEN':
            case 'Tab-blur':
                return 'visibility_off';
            case 'DOC_VISIBLE':
            case 'Tab-focus':
                return 'visibility';
            case 'Change':
                return 'edit';
            case 'info':
            case 'INFO':
                return 'info';
            case 'warn':
            case 'WARN':
                return 'error';
            case 'error':
            case 'ERROR':
                return 'cancel';
            default:
                return 'radio_button_checked';
        }
    }

    buildActionContent(c: any): HTMLElement {
        const conf = this.LEVEL_ICONS[(c.type ?? '').toLowerCase()];
        const icon = document.createElement('span');

        icon.textContent = this.getEventIcon({kind: 'event', event: c});
        icon.style.display = 'inline-flex';
        icon.style.alignItems = 'center';
        icon.style.fontFamily = "'Material Symbols Outlined'";
        icon.style.fontVariationSettings = "'FILL' 1, 'wght' 600";
        icon.style.fontSize = '20px';
        icon.style.lineHeight = '1';
        icon.style.color = conf?.color ?? '#1769aa';

        return icon;
    }

    buildExceptionContent(c: any): HTMLElement {
        const conf = this.LEVEL_ICONS[(c.type ?? '').toLowerCase()];
        const icon = document.createElement('span');
        icon.textContent = 'error';
        icon.style.display = 'inline-flex';
        icon.style.alignItems = 'center';
        icon.style.fontFamily = "'Material Symbols Outlined'";
        icon.style.fontVariationSettings = "'FILL' 1, 'wght' 600";
        icon.style.fontSize = '20px';
        icon.style.lineHeight = '1';
        icon.style.color = conf?.color ?? '#FF0000';
        return icon;
    }
}
