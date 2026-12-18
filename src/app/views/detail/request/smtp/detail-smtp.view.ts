import {Component, inject} from "@angular/core";
import {forkJoin, map, Observable} from "rxjs";
import {SmtpRequestService} from "../../../../service/jquery/smtp-request.service";
import {MailRequest, MailRequestStage} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {BaseRequestDetailView} from "../_component/base-request-detail.view";
import {COMMAND_COLOR} from "../../../../shared/palette";

@Component({
  templateUrl: './detail-smtp.view.html',
  styleUrls: ['./detail-smtp.view.scss'],
})
export class DetailSmtpView extends BaseRequestDetailView<MailRequest, MailRequestStage> {
  private readonly _smtpRequestService = inject(SmtpRequestService);
  protected readonly requestType = RequestType.SMTP;
  protected readonly kpiType = 'smtp';
  protected readonly itemClass = 'smtp';
  protected readonly pageTitle = {icon: 'outgoing_mail', title: 'Flux SMTP'};

  protected fetch(id: string): Observable<[MailRequest, MailRequestStage[]]> {
    return forkJoin([
      this._smtpRequestService.getRequestDetail(id),
      this._smtpRequestService.getStages(id),
      this._smtpRequestService.getMails(id)
    ]).pipe(map(([request, stages, mails]): [MailRequest, MailRequestStage[]] => {
      request.mails = mails;
      return [request, stages];
    }));
  }

  override initTabs() {
    super.initTabs();
    this.tabs.push({
      label: 'Mails',
      icon: 'attach_email',
      count: this.request.mails?.length || 0,
      visible: !!this.request.mails?.length,
      type: 'mail',
      hasError: false,
      errorCount: 0
    } as TabData);
  }

  protected override stageContent(s: MailRequestStage): string {
    return `<div>
                <span class="command" style="color: ${COMMAND_COLOR}; font-weight: 600; text-transform: uppercase; font-size: 0.75rem;">${this.commandOf(s)}</span>
            </div>`;
  }

  protected override stageDetail(s: MailRequestStage): string {
    return this.commandOf(s);
  }
}
