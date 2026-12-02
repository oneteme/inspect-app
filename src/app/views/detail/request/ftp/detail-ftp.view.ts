import {Component, inject} from "@angular/core";
import {forkJoin, Observable} from "rxjs";
import {FtpRequestService} from "../../../../service/jquery/ftp-request.service";
import {FtpRequest, FtpRequestStage} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {BaseRequestDetailView} from "../_component/base-request-detail.view";

@Component({
  templateUrl: './detail-ftp.view.html',
  styleUrls: ['./detail-ftp.view.scss']
})
export class DetailFtpView extends BaseRequestDetailView<FtpRequest, FtpRequestStage> {
  private readonly _ftpRequestService = inject(FtpRequestService);
  protected readonly requestType = RequestType.FTP;
  protected readonly kpiType = 'ftp';
  protected readonly itemClass = 'ftp overflow';
  protected readonly pageTitle = {icon: 'smb_share', title: 'Flux FTP'};

  protected fetch(id: string): Observable<[FtpRequest, FtpRequestStage[]]> {
    return forkJoin([this._ftpRequestService.getRequestDetail(id), this._ftpRequestService.getStages(id)]);
  }
}
