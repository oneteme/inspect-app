import {Component, Input, OnChanges} from "@angular/core";
import {formatTimelineRange, formatTimelineTime, TimelineGroupDef, TimelineProvider} from "@oneteme/jquery-timeline";
import {AbstractRequest, AbstractStage, StagePayload} from "../../../../../model/trace.model";
import {getErrorClassName} from "../../../../../shared/util";

export type RequestTimelineType = 'rest' | 'ftp' | 'smtp' | 'ldap' | 'jdbc';

type RequestSource = AbstractRequest & {host?: string; method?: string; schema?: string; name?: string};
type StageSource = AbstractStage & {payload?: StagePayload};

interface RequestTimelineRow {
    id: string;
    group: string;
    kind: 'request' | 'stage';
    start: number;
    end: number | null;
    content: string;
    title?: string;
    className: string;
    searchText: string;
    stageName?: string;
    parameters?: string;
    serverName?: string;
    thread?: string;
    requestType: RequestTimelineType;
}

/** Attribut proposé dans « Champs », « Grouper par » et « Filtrer par », à l'identique de la timeline de session. */
interface OrganizerAttribute {
    key: string;
    label: string;
    icon: string;
    value: (r: RequestTimelineRow) => string | undefined;
    group: (r: RequestTimelineRow) => string | undefined;
    groupLabel?: (v: unknown) => string;
}

const STAGE_ATTRIBUTE: OrganizerAttribute = {key: 'stage', label: 'Étape', icon: 'linear_scale', value: r => r.stageName, group: r => r.stageName};

/** Champ « Paramètres » : arguments et compteurs de l'étape, affiché par défaut sur les barres. */
const PARAMETERS_ATTRIBUTE: OrganizerAttribute = {key: 'parametres', label: 'Paramètres', icon: 'data_object', value: r => r.parameters, group: r => r.parameters};

const ORGANIZER_ATTRIBUTES: OrganizerAttribute[] = [
    {key: 'serverName', label: 'Serveur / Nom', icon: 'dns', value: r => r.serverName, group: r => r.serverName},
    {key: 'thread', label: 'Thread', icon: 'call_split', value: r => r.thread, group: r => r.thread},
    {key: 'type', label: 'Type', icon: 'category', value: r => r.requestType, group: r => r.requestType, groupLabel: v => String(v).toUpperCase()}
];

const ONE_HOUR_MS = 3600000;

/** Hauteur fixe : la fenêtre moins l'en-tête de la page, la barre d'outils de la timeline et une marge basse. */
const TIMELINE_HEIGHT = 'calc(100vh - 257px)';

const REQUEST_GROUP = 'request';

const COMMAND_STYLE = 'color: #1565c0; font-weight: 600; text-transform: uppercase; font-size: 0.75rem;';
const ARG_STYLE = 'color: #7f8c8d; font-style: italic; font-size: 0.7rem;';
const COUNT_STYLE = 'color: #2c3e50; font-weight: 500; font-size: 0.7rem;';

const JDBC_ACTION_DESCRIPTIONS: Record<string, string> = {
    'CONNECTION': 'Etablir une connexion avec la base de données',
    'DISCONNECTION': '',
    'STATEMENT': 'Création et validation de la requête SQL',
    'EXECUTE': 'Exécution de la requête',
    'METADATA': '',
    'DATABASE': '',
    'SCHEMA': '',
    'BATCH': '',
    'COMMIT': 'This command is used to permanently save all changes made during the current transaction. Once a transaction is committed, it cannot be undone',
    'ROLLBACK': ' Used to undo transactions that have not yet been committed. It can revert the database to the last committed state',
    'FETCH': 'Parcours et récupération de résultats',
    'MORE': '',
    'SAVEPOINT': 'This command allows you to set a savepoint within a transaction'
};

const HTML_ESCAPES: Record<string, string> = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

@Component({
    selector: 'request-timeline',
    templateUrl: './request-timeline.component.html'
})
export class RequestTimelineComponent implements OnChanges {

    @Input() requestType: RequestTimelineType;
    @Input() request: RequestSource;
    @Input() stages: StageSource[];

    dataArray: RequestTimelineRow[] = [];
    timelineConfig: TimelineProvider<RequestTimelineRow>;
    /** Une lane par étape, dans l'ordre chronologique : le serveur ne garantit pas cet ordre. */
    private lanes: StageSource[] = [];

    ngOnChanges(): void {
        if (!this.request || !this.stages) {
            return;
        }
        const start = Math.trunc(this.request.start * 1000);
        const end = this.request.end ? Math.trunc(this.request.end * 1000) : start + ONE_HOUR_MS;
        this.lanes = [...this.stages].sort((a, b) => a.start - b.start);
        this.dataArray = [
            this.buildRequestRow(start, end),
            ...this.lanes.map((stage, i) => this.buildStageRow(stage, i))
        ];
        this.timelineConfig = this.buildConfig(start, end);
    }

    private buildConfig(start: number, end: number): TimelineProvider<RequestTimelineRow> {
        const padding = Math.ceil((end - start) * 0.01);
        const dimensions = ORGANIZER_ATTRIBUTES.filter(a => this.dataArray.some(r => a.value(r)));
        // Même ordre pour Champs, Grouper par et Filtrer par.
        const attributes = [...dimensions, STAGE_ATTRIBUTE];
        const hasParameters = this.dataArray.some(r => r.parameters);
        // « Paramètres » n'est proposé que dans Champs : le grouper ou le filtrer n'a pas de sens.
        const fieldAttributes = hasParameters ? [PARAMETERS_ATTRIBUTE, ...attributes] : attributes;
        // La lib affiche le champ visible sur les barres : les paramètres des étapes, sinon le serveur ou l'étape.
        const defaultField = hasParameters ? PARAMETERS_ATTRIBUTE.key : dimensions.some(a => a.key === 'serverName') ? 'serverName' : STAGE_ATTRIBUTE.key;
        return {
            height: TIMELINE_HEIGHT,
            item: {
                id: (r: RequestTimelineRow) => r.id,
                start: (r: RequestTimelineRow) => r.start,
                end: (r: RequestTimelineRow) => r.end,
                group: (r: RequestTimelineRow) => r.group,
                content: (r: RequestTimelineRow) => r.content,
                title: (r: RequestTimelineRow) => r.title,
                type: (r: RequestTimelineRow) => this.getType(r),
                className: (r: RequestTimelineRow) => r.className
            },
            groups: this.buildGroups(),
            search: {enabled: true, searchFields: ['searchText']},
            organizer: {
                enabled: true,
                fields: fieldAttributes.map(a => ({key: a.key, label: a.label, icon: a.icon, target: 'label' as const, value: a.value, visible: a.key === defaultField})),
                groupBy: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, group: a.group, groupLabel: a.groupLabel})),
                filters: attributes.map(a => ({key: a.key, label: a.label, icon: a.icon, value: a.value, keepEmpty: true}))
            },
            inProgress: {enabled: true},
            options: {
                selectable: false,
                tooltip: {followMouse: true},
                start: start - padding,
                end: end + padding
            }
        };
    }

    private buildGroups(): TimelineGroupDef[] {
        return [
            {id: REQUEST_GROUP, content: this.escapeHtml(this.getRequestLabel())},
            ...this.lanes.map((stage, i): TimelineGroupDef => ({
                id: this.getStageGroup(i),
                content: this.escapeHtml(stage.name),
                title: this.requestType === 'jdbc' ? JDBC_ACTION_DESCRIPTIONS[stage.name] : undefined
            }))
        ];
    }

    /** Libellé de la requête (méthode REST, commande JDBC…) : il sert de lane unique sans regroupement. */
    private getRequestLabel(): string {
        return this.requestType === 'rest' ? this.request.method : (this.request.command || '<empty>');
    }

    private buildRequestRow(start: number, end: number): RequestTimelineRow {
        return {
            id: REQUEST_GROUP,
            group: REQUEST_GROUP,
            kind: 'request',
            start,
            end,
            content: '',
            className: 'overflow',
            searchText: [this.request.method, this.request.host, this.request.schema, this.request.name, this.request.command, this.request.threadName].filter(Boolean).join(' '),
            ...this.getOrganizerValues()
        };
    }

    private buildStageRow(stage: StageSource, i: number): RequestTimelineRow {
        const start = Math.trunc(stage.start * 1000);
        const end = stage.end ? Math.trunc(stage.end * 1000) : null;
        const args = stage.payload?.args?.join(', ');
        const detail = this.getStageDetail(stage, args);
        return {
            id: `stage_${i}`,
            group: this.getStageGroup(i),
            kind: 'stage',
            start,
            end,
            content: this.getStageContent(stage, args),
            title: `${this.getRange(start, end)}${detail ? `<br><h4>${this.escapeHtml(detail)}</h4>` : ''}`,
            className: `${this.requestType} overflow ${getErrorClassName(stage)}`.trim(),
            searchText: [stage.name, stage.command, args, stage.payload?.count].filter(v => v != null && v !== '').join(' '),
            stageName: stage.name,
            parameters: this.getParameters(stage, args),
            ...this.getOrganizerValues()
        };
    }

    /** Arguments suivis des compteurs de l'étape, par exemple « autoCommit=false ×193 ». */
    private getParameters(stage: StageSource, args: string | undefined): string | undefined {
        const count = stage.payload?.count;
        return [args, count?.length ? `×${count.join(', ')}` : undefined].filter(Boolean).join(' ') || undefined;
    }

    /** Une étape appartient à la requête : elle reprend son serveur, son thread et son type pour le regroupement. */
    private getOrganizerValues(): Pick<RequestTimelineRow, 'serverName' | 'thread' | 'requestType'> {
        return {serverName: this.getServerName(), thread: this.request.threadName, requestType: this.requestType};
    }

    private getServerName(): string | undefined {
        return this.requestType === 'jdbc' ? (this.request.schema || this.request.name) : this.request.host;
    }

    private getStageGroup(i: number): string {
        return `stage_${i}`;
    }

    private getType(r: RequestTimelineRow): 'background' | 'point' | 'range' {
        if (r.kind === 'request') return 'background';
        return r.end != null && r.end <= r.start ? 'point' : 'range';
    }

    private getRange(start: number, end: number | null): string {
        return end != null
            ? formatTimelineRange(start, end)
            : `${formatTimelineTime(start)} - En cours...`;
    }

    private getStageContent(stage: StageSource, args: string | undefined): string {
        const command = this.escapeHtml(stage.command);
        switch (this.requestType) {
            case 'rest':
                return '';
            case 'jdbc': {
                const count = stage.payload?.count;
                return `<span class="command" style="${COMMAND_STYLE}">${command}</span>`
                    + ` <span class="arg" style="${ARG_STYLE}">${args ? `(${this.escapeHtml(args)})` : ''}</span>`
                    + ` <span class="count" style="${COUNT_STYLE}">${count ? `×${this.escapeHtml(count.join(', '))}` : ''}</span>`;
            }
            case 'smtp':
                return `<span class="command" style="${COMMAND_STYLE}">${command}</span>`;
            default:
                return `<span class="command" style="${COMMAND_STYLE}">${command}</span> <span>${this.escapeHtml(args)}</span>`;
        }
    }

    private getStageDetail(stage: StageSource, args: string | undefined): string {
        switch (this.requestType) {
            case 'rest':
                return '';
            case 'jdbc': {
                const count = stage.payload?.count;
                return `${stage.command ?? ''}${args ? `(${args})` : ''}${count ? ` ×${count.join(', ')}` : ''}`;
            }
            default:
                return [stage.command, args].filter(Boolean).join(' ');
        }
    }

    private escapeHtml(value: unknown): string {
        return String(value ?? '').replace(/[&<>"']/g, ch => HTML_ESCAPES[ch]);
    }
}
