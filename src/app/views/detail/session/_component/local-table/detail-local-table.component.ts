import {Component, Input} from "@angular/core";
import {LocalRequest} from "../../../../../model/trace.model";
import {TableProvider} from '@oneteme/jquery-table';
import {LOCAL_REQUEST_TABLE_CONFIG, withInitialLazyColumns} from "../../../../../shared/_component/table/table.config";

@Component({
  selector: 'local-table',
  templateUrl: './detail-local-table.component.html',
  styleUrls: ['./detail-local-table.component.scss']
})
export class DetailLocalTableComponent {
  tableConfig: TableProvider<LocalRequest> = withInitialLazyColumns(LOCAL_REQUEST_TABLE_CONFIG);

  _requests: LocalRequest[] = [];

  @Input() set requests(requests: LocalRequest[]) {
    this._requests = requests;
  }

  @Input() set lazyLoader(loader: TableProvider<LocalRequest>['lazyLoader']) {
    this.tableConfig = {...this.tableConfig, lazyLoader: loader};
  }
}