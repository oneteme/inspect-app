import {Component, EventEmitter, Input, Output} from "@angular/core";
import {DirectoryRequestDto} from "../../../../../model/request.model";
import {TableProvider} from '@oneteme/jquery-table';
import {LDAP_REQUEST_TABLE_CONFIG, withInitialLazyColumns} from "../../../../../shared/_component/table/table.config";

@Component({
  selector: 'ldap-table',
  templateUrl: './detail-ldap-table.component.html',
  styleUrls: ['./detail-ldap-table.component.scss']
})
export class DetailLdapTableComponent {
  tableConfig: TableProvider<DirectoryRequestDto> = {
    ...withInitialLazyColumns(LDAP_REQUEST_TABLE_CONFIG),
    onRowSelected: (row: DirectoryRequestDto, event: MouseEvent) => this.selectedRequest(event, row.id)
  };

  _requests: DirectoryRequestDto[] = [];

  @Input() set initialQuery(q: string) {
    if (q) this.tableConfig = { ...this.tableConfig, search: { ...this.tableConfig.search, initialQuery: q } };
  }

  @Input() set emptyLabel(value: string) {
    this.tableConfig.labels.empty = value ?? null;
  }

  @Input() set requests(requests: DirectoryRequestDto[]) {
    this._requests = requests;
  }
  @Input() set initialSearch(value: string) {
    this.tableConfig = {
      ...this.tableConfig,
      search: { ...this.tableConfig?.search, initialQuery: value }
    }
  }
  @Input() isLoading: boolean;

  @Input() set lazyLoader(loader: TableProvider<DirectoryRequestDto>['lazyLoader']) {
    this.tableConfig = {...this.tableConfig, lazyLoader: loader};
  }
  @Output() onClickRow: EventEmitter<{ event: MouseEvent, row: string }> = new EventEmitter();

  selectedRequest(event: MouseEvent, row: string) {
    this.onClickRow.emit({event: event, row: row});
  }
}
