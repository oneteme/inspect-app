import {Component, EventEmitter, inject, Input, Output, ViewEncapsulation} from '@angular/core';
import {InstanceService} from "../../../../service/jquery/instance.service";
import {TableProvider} from '@oneteme/jquery-table';
import {INSTANCE_TABLE_CONFIG} from '../../../../shared/_component/table/table.config';
import {groupByColor} from "../../../../shared/util";
import {PodStatus} from "../../dashboard.view";

@Component({
    selector: 'dashboard-instance-table',
  templateUrl: './instance-table.component.html',
  styleUrls: ['./instance-table.component.scss'],
    encapsulation: ViewEncapsulation.None
})
export class InstanceTableComponent {
    private readonly _instanceService = inject(InstanceService);

    tableConfig: TableProvider<any> = {
        ...INSTANCE_TABLE_CONFIG
    };

    _rows: {appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string}[] = [];
    versionColor: any = {};
    today = new Date();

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

    @Output() onNavigateSupervision = new EventEmitter<{event: MouseEvent, instanceId: string}>();
    @Output() onNavigateDetail = new EventEmitter<{event: MouseEvent, instanceId: string}>();

    podsOf(app: string) {
        return this.podsByApp[app] || [];
    }

    trackByStatus = (_: number, s: {status: PodStatus}) => s.status;

    activeCount(app: string) {
        return this.podsOf(app).filter(p => p.status === 'active').length;
    }

    stats(app: string): {status: PodStatus, label: string, count: number, pct: number}[] {
        const pods = this.podsOf(app);
        return (['active', 'pending', 'offline'] as PodStatus[]).map(status => {
            const count = pods.filter(p => p.status === status).length;
            return {status, label: STATUS_LABEL[status], count, pct: pods.length ? Math.round(count * 100 / pods.length) : 0};
        });
    }
}

const STATUS_LABEL: Record<PodStatus, string> = {active: 'Actif', pending: 'En attente', offline: 'Hors ligne'};
