import {Component, EventEmitter, Input, Output} from "@angular/core";
import {FtpRequestDto} from "../../../../../model/request.model";
import {TableProvider} from '@oneteme/jquery-table';
import {FTP_REQUEST_TABLE_CONFIG, withInitialLazyColumns} from "../../../../../shared/_component/table/table.config";

@Component({
  selector: 'ftp-table',
  templateUrl: './detail-ftp-table.component.html',
  styleUrls: ['./detail-ftp-table.component.scss']
})
export class DetailFtpTableComponent {
  tableConfig: TableProvider<FtpRequestDto> = {
    ...withInitialLazyColumns(FTP_REQUEST_TABLE_CONFIG),
    onRowSelected: (row: FtpRequestDto, event: MouseEvent) => this.selectedRequest(event, row.id)
  };

  _requests: FtpRequestDto[] = [];

  @Input() set initialQuery(q: string) {
    if (q) this.tableConfig = { ...this.tableConfig, search: { ...this.tableConfig.search, initialQuery: q } };
  }

  @Input() set emptyLabel(value: string) {
    this.tableConfig.labels.empty = value ?? null;
  }

  @Input() set requests(requests: FtpRequestDto[]) {
    this._requests = requests;
  }

  @Input() isLoading: boolean;

  @Input() set lazyLoader(loader: TableProvider<FtpRequestDto>['lazyLoader']) {
    this.tableConfig = {...this.tableConfig, lazyLoader: loader};
  }
  @Input() set initialSearch(value: string) {
    this.tableConfig = {
      ...this.tableConfig,
      search: { ...this.tableConfig?.search, initialQuery: value }
    }
  }

  @Output() onClickRow: EventEmitter<{ event: MouseEvent, row: string }> = new EventEmitter();

  selectedRequest(event: MouseEvent, row: string) {
    this.onClickRow.emit({event: event, row: row});
  }
}
