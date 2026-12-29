import {Component, EventEmitter, inject, Input, Output, ViewEncapsulation} from '@angular/core';
import {InstanceService} from "../../../../service/jquery/instance.service";
import {TableProvider} from '@oneteme/jquery-table';
import {DASHBOARD_INSTANCE_TABLE_CONFIG} from '../../../../shared/_component/table/table.config';
import {groupByColor} from "../../../../shared/util";
import {PodStatus} from "../../dashboard.view";
import {Constants} from "../../../constants";

@Component({
    selector: 'dashboard-instance-table',
  templateUrl: './instance-table.component.html',
  styleUrls: ['./instance-table.component.scss'],
    encapsulation: ViewEncapsulation.None
})
export class InstanceTableComponent {
    private readonly _instanceService = inject(InstanceService);

    tableConfig: TableProvider<any> = {
        ...DASHBOARD_INSTANCE_TABLE_CONFIG
    };

    _rows: {appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string}[] = [];
    versionColor: any = {};
    today = new Date();
    readonly trackLocation = Constants.MAPPING_TYPE['deploiment'].title + ' • ' + Constants.MAPPING_TYPE['dashboard'].title;

    private podsByApp: {[app: string]: {id: string, status: PodStatus}[]} = {};
    loadConfiguration = (appName: string) => this._instanceService.getLastServerConfiguration(this.namespace, appName);

    @Input() set rows(value: {appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string}[]) {
        this._rows = value;
        this.versionColor = groupByColor(value, (v: any) => v.version);
    };

    @Input() isLoading = true;
    @Input() namespace: string;

    @Input() set pods(value: {[app: string]: {id: string, status: PodStatus}[]}) {
        this.podsByApp = value || {};
    }

    @Output() onNavigateInstance = new EventEmitter<{event: MouseEvent, appName: string, instanceId: string}>();
    @Output() restartClick = new EventEmitter<{ event: MouseEvent, minStart: number, appName: string }>();

    hoveredApp: string | null = null;
    pinnedApp: string | null = null;
    private closeTimer: ReturnType<typeof setTimeout>;

    podsOf(app: string) {
        return this.podsByApp[app] || [];
    }

    pluralS(count: number): string {
        return count > 1 ? 's' : '';
    }

    onAppClick(app: string) {
        if (this.pinnedApp === app) {
            this.pinnedApp = null;
            this.hoveredApp = null;
        } else {
            this.pinnedApp = app;
            this.hoveredApp = app;
        }
    }

    onOutsideClick(event: MouseEvent, app: string, cell: HTMLElement) {
        if (cell.contains(event.target as Node)) {
            return;
        }
        if (this.pinnedApp === app) {
            this.pinnedApp = null;
            this.hoveredApp = null;
        }
    }

    openHover(app: string) {
        clearTimeout(this.closeTimer);
        this.hoveredApp = app;
    }

    // Délai pour pouvoir passer de la ligne au popover sans le fermer
    scheduleClose(app: string) {
        if (this.pinnedApp === app) {
            return;
        }
        clearTimeout(this.closeTimer);
        this.closeTimer = setTimeout(() => {
            if (this.hoveredApp === app) {
                this.hoveredApp = null;
            }
        }, 150);
    }

    trackByStatus = (_: number, s: {status: PodStatus}) => s.status;

    activeCount(app: string) {
        return this.podsOf(app).filter(p => p.status === 'active').length;
    }

    stats(app: string): {status: PodStatus, count: number}[] {
        const pods = this.podsOf(app);
        return (['active', 'pending', 'offline'] as PodStatus[]).map(status => ({
            status,
            count: pods.filter(p => p.status === status).length
        }));
    }
}
