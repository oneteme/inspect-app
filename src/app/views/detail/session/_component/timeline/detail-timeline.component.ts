import {Component, inject, Input, OnChanges, SimpleChanges} from "@angular/core";
import {formatTimelineRange, formatTimelineTime, TimelineCustomTime, TimelineItemEvent, TimelineProvider} from "@oneteme/jquery-timeline";
import {EVENT_USER} from "../../../../constants";
import {MainSessionView, RestSessionView} from "../../../../../model/request.model";
import {InstanceEnvironment} from "../../../../../model/trace.model";
import {EnvRouter} from "../../../../../service/router.service";

const ONE_HOUR_MS = 3600000;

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
    {key: 'event', label: 'EVENT'}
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
        let end = requestEnd ?? start + ONE_HOUR_MS;
        for (const row of this.dataArray.filter(r => this.isRequestRow(r))) {
            end = Math.max(end, row.end ? row.end * 1000 : Date.now());
        }
        const padding = Math.ceil((end - start) * 0.01);
        const customTimes: TimelineCustomTime[] = requestEnd && end > requestEnd
            ? [{id: 'async', time: requestEnd, title: 'async'}]
            : [];

        return {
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
                fields: [
                    {key: 'server', label: 'Serveur', icon: 'dns', value: (r: any) => this.getServerField(r), visible: true},
                    {key: 'name', label: 'Nom', icon: 'label', value: (r: any) => this.getNameField(r), visible: false},
                    {key: 'thread', label: 'Thread', icon: 'call_split', value: (r: any) => this.getThread(r), visible: false}
                ],
                groupBy: [
                    {key: 'thread', label: 'Thread', icon: 'call_split', group: (r: any) => this.getThreadGroup(r)},
                    {key: 'server', label: 'Serveur', icon: 'dns', group: (r: any) => this.getServerGroup(r)},
                    {key: 'type', label: 'Type', icon: 'category', group: (r: any) => this.getTypeGroup(r), groupLabel: (v: unknown) => String(v).toUpperCase()}
                ],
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

    private isRequestRow(row: any): boolean {
        return row.typeTimeline !== 'event' && row.typeTimeline !== 'session-stage';
    }

    private getType(r: any): 'background' | 'point' | 'range' {
        if (r.typeTimeline === 'session-stage') return 'background';
        if (r.typeTimeline === 'event' || (r.end != null && r.end === r.start)) return 'point';
        return 'range';
    }

    private getClassName(r: any): string {
        if (r.typeTimeline === 'session-stage') {
            return `stage-${(r.name ?? '').toLowerCase() === 'process' ? 'process' : 'other-process'}`;
        }
        if (r.typeTimeline === 'event') {
            return 'event level-icon';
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

    private escapeHtml(value: unknown): string {
        return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
    }

    private getThread(r: any): string | undefined {
        return r.threadName || r.thread || this.request.threadName;
    }

    private getServer(r: any): string | undefined {
        return r.nodeName || r.location || r.host;
    }

    /** Serveur (host) des appels réseau ; le contenu reste celui par défaut pour les autres types. */
    private getServerField(r: any): string | undefined {
        return ['rest', 'ftp', 'smtp', 'ldap'].includes(r.typeTimeline) ? r.host : undefined;
    }

    /** Schéma pour JDBC lorsqu'il est renseigné, sinon nom de la ressource (JDBC, LOCAL). */
    private getNameField(r: any): {label: string, value: string} | undefined {
        if (r.typeTimeline === 'jdbc' && r.schema) return {label: 'Schéma', value: r.schema};
        if (r.typeTimeline === 'jdbc' || r.typeTimeline === 'local') return {label: 'Nom', value: r.name};
        return undefined;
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

    getEventIcon(type: string): string {
        switch (type) {
            case 'Initialisation':
            case 'DOMContentLoaded':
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
            case 'zoom':
                return 'zoom_in';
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

        icon.textContent = this.getEventIcon(c.type ?? '');
        icon.style.display = 'inline-flex';
        icon.style.alignItems = 'center';
        icon.style.fontFamily = "'Material Symbols Outlined'";
        icon.style.fontVariationSettings = "'FILL' 1, 'wght' 600";
        icon.style.fontSize = '20px';
        icon.style.lineHeight = '1';
        icon.style.color = conf?.color ?? '#1769aa';

        return icon;
    }
}
