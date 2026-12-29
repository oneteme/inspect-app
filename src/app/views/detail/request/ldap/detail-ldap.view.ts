import {Component, inject} from "@angular/core";
import {forkJoin, Observable} from "rxjs";
import {LdapRequestService} from "../../../../service/jquery/ldap-request.service";
import {DirectoryRequest, DirectoryRequestStage} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {BaseRequestDetailView} from "../_component/base-request-detail.view";
import {COMMAND_COLOR} from "../../../../shared/palette";

@Component({
    templateUrl: './detail-ldap.view.html',
    styleUrls: ['./detail-ldap.view.scss']
})
export class DetailLdapView extends BaseRequestDetailView<DirectoryRequest, DirectoryRequestStage> {
    private readonly _ldapRequestService = inject(LdapRequestService);
    protected readonly requestType = RequestType.LDAP;
    protected readonly kpiType = 'ldap';
    protected readonly itemClass = 'ldap';
    protected readonly pageTitle = {icon: 'user_attributes', title: 'Flux LDAP'};

    protected fetch(id: string): Observable<[DirectoryRequest, DirectoryRequestStage[]]> {
        return forkJoin([this._ldapRequestService.getRequestDetail(id), this._ldapRequestService.getStages(id)]);
    }

    protected override stageContent(s: DirectoryRequestStage): string {
        return `<div class="content" style="display: flex; align-items: center; gap: 0.5rem; flex-direction: row;">
                    <span class="command" style="color: ${COMMAND_COLOR}; font-weight: 600; text-transform: uppercase; font-size: 0.75rem;">${this.commandOf(s)}</span>
                    <span>${this.argsOf(s)}</span>
                </div>`;
    }
}
