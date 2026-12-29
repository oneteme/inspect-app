import {Component, EventEmitter, Input, Output} from "@angular/core";
import {MailRequestDto} from "../../../../../model/request.model";
import {TableProvider} from '@oneteme/jquery-table';
import {SMTP_REQUEST_TABLE_CONFIG, withInitialLazyColumns} from "../../../../../shared/_component/table/table.config";

@Component({
  selector: 'smtp-table',
  templateUrl: './detail-smtp-table.component.html',
  styleUrls: ['./detail-smtp-table.component.scss']
})
export class DetailSmtpTableComponent {
  tableConfig: TableProvider<MailRequestDto> = {
    ...withInitialLazyColumns(SMTP_REQUEST_TABLE_CONFIG),
    onRowSelected:  (row, event) => this.selectedRequest(event, row.id)
  };

  _requests: MailRequestDto[] = [];

  @Input() set initialQuery(q: string) {
    if (q) this.tableConfig = { ...this.tableConfig, search: { ...this.tableConfig.search, initialQuery: q } };
  }

  @Input() set emptyLabel(value: string) {
    if (value) this.tableConfig.labels.empty = value;
  }

  @Input() set requests(requests: MailRequestDto[]) {
    this._requests = requests;
  }
  @Input() set initialSearch(value: string) {
    this.tableConfig = {
      ...this.tableConfig,
      search: { ...this.tableConfig?.search, initialQuery: value }
    }
  }
  @Input() isLoading: boolean;

  @Input() set lazyLoader(loader: TableProvider<MailRequestDto>['lazyLoader']) {
    this.tableConfig = {...this.tableConfig, lazyLoader: loader};
  }
  @Output() onClickRow: EventEmitter<{ event: MouseEvent, row: string }> = new EventEmitter();

  selectedRequest(event: MouseEvent, row: string) {
    this.onClickRow.emit({event: event, row: row});
  }
}
