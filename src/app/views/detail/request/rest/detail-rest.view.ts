import {Component, inject} from "@angular/core";
import {forkJoin, Observable} from "rxjs";
import {RestRequestService} from "../../../../service/jquery/rest-request.service";
import {HttpRequestStage, RestRequest} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {Utils} from "../../../../shared/util";
import {BaseRequestDetailView} from "../_component/base-request-detail.view";

@Component({
  templateUrl: './detail-rest.view.html',
  styleUrls: ['./detail-rest.view.scss'],
})
export class DetailRestView extends BaseRequestDetailView<RestRequest, HttpRequestStage> {
  private readonly _restRequestService = inject(RestRequestService);
  protected readonly requestType = RequestType.REST;
  protected readonly kpiType = 'rest';
  protected readonly itemClass = 'rest';
  protected readonly pageTitle = {icon: 'public', title: 'Flux HTTP'};

  protected fetch(id: string): Observable<[RestRequest, HttpRequestStage[]]> {
    return forkJoin([this._restRequestService.getRequestDetail(id), this._restRequestService.getStages(id)]);
  }

  protected override exceptionsOf() {
    return this.request.bodyContent
      ? [{message: this.request.bodyContent, type: null, cause: null, stackTraceRows: null}]
      : super.exceptionsOf();
  }

  protected override parentGroup(): string {
    return this.request.method;
  }

  protected override stageContent(): string {
    return '';
  }

  protected override stageDetail(): string {
    return '';
  }

  protected override navigationParams(targetType: string): any[] {
    return targetType === 'remote'
      ? ['session', 'rest', this.request.id]
      : super.navigationParams(targetType);
  }

  getSessionUrl() {
    return Utils.getSessionUrl(this.request);
  }

  getContentTypeIcon(contentType?: string): string {
    return Utils.getContentTypeIcon(contentType);
  }

  navigateOnCompare(event: MouseEvent) {
    this._router.navigateOnClick(event, ['/request/rest', this.request.id, 'compare']);
  }
}
