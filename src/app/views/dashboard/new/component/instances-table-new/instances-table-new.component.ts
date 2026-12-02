import {Component, EventEmitter, inject, Input, OnChanges, Output, SimpleChanges, ViewEncapsulation} from '@angular/core';
import {InstanceService} from "../../../../../service/jquery/instance.service";
import {TableProvider} from '@oneteme/jquery-table';
import {formatDuration} from 'src/app/shared/pipe/duration.pipe';
import {INSTANCE_TABLE_CONFIG} from 'src/app/shared/_component/table/table.config';
import {groupByColor} from "../../../../../shared/util";

@Component({
    selector: 'dashboard-instances-table-new',
  templateUrl: './instances-table-new.component.html',
  styleUrls: ['./instances-table-new.component.scss'],
    encapsulation: ViewEncapsulation.None
})
export class DashboardInstancesTableNewComponent {
    private readonly _instanceService = inject(InstanceService);

    tableConfig: TableProvider<any> = {
        ...INSTANCE_TABLE_CONFIG
    };

    _rows: any[] = [];
    versionColor: any = {};
    today = new Date();

    pods: {id: string, appName: string, address: string, start: number, end: number}[] = [];
    private podsByApp: {[app: string]: {id: string, address: string, status: PodStatus}[]} = {};
    loadConfiguration = (appName: string) => this._instanceService.getLastServerConfiguration(this.namespace, appName);

    @Input() set rows(value: any[]) {
        this._rows = value;
        this.versionColor = groupByColor(value, (v: any) => v.version);
    };

    @Input() isLoading = true;
    @Input() namespace: string;

    @Input('pods') set podsInput(value: {id: string, appName: string, address: string, start: number, end: number}[]) {
        this.pods = value || [];
        this.podsByApp = {};
        const now = Date.now();
        this.pods.forEach(p => {
            const status: PodStatus = p.end ? 'offline' : (now - p.start < PENDING_DELAY_MS ? 'pending' : 'active');
            (this.podsByApp[p.appName] ??= []).push({id: p.id, address: p.address, status});
        });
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

export type PodStatus = 'active' | 'pending' | 'offline';
const PENDING_DELAY_MS = 2 * 60 * 1000;
const STATUS_LABEL: Record<PodStatus, string> = {active: 'Actif', pending: 'En attente', offline: 'Hors ligne'};
