import {Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewEncapsulation} from '@angular/core';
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

    tableConfig: TableProvider<any> = {
        ...INSTANCE_TABLE_CONFIG
    };

    _rows: any[] = [];
    versionColor: any = {};
    today = new Date();

    @Input() set rows(value: any[]) {
        this._rows = value;
        this.versionColor = groupByColor(value, (v: any) => v.version);
    };

    @Input() isLoading = true;
}
