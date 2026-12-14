import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {PageTitleService} from '../../../../service/page-title.service';
import {ActivatedRoute} from "@angular/router";
import {SessionParentService} from "../../../../service/jquery/session-parent.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {LdapRequestService} from "../../../../service/jquery/ldap-request.service";
import {catchError, combineLatest, finalize, forkJoin, of, Subject, switchMap, takeUntil} from "rxjs";
import {app} from "../../../../../environments/environment";
import {EnvRouter} from "../../../../service/router.service";
import {Constants, STATUS} from "../../../constants";
import {
    DirectoryRequest,
    DirectoryRequestStage,
    ExceptionInfo,
    InstanceEnvironment
} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {MatDialog} from "@angular/material/dialog";
import {PulseDialogComponent} from "../../../../shared/_component/pulse/dialog/pulse-dialog.component";

@Component({
    templateUrl: './detail-ldap.view.html',
    styleUrls: ['./detail-ldap.view.scss']
})
export class DetailLdapView implements OnInit, OnDestroy {
    private readonly _activatedRoute: ActivatedRoute = inject(ActivatedRoute);
    private readonly _sessionParentService = inject(SessionParentService);
    private readonly _instanceService = inject(InstanceService);
    private readonly _ldapRequestService: LdapRequestService = inject(LdapRequestService);
    private readonly _router: EnvRouter = inject(EnvRouter);
    private readonly $destroy = new Subject<void>();
    private readonly _dialog = inject(MatDialog);
    private readonly _pageTitleService = inject(PageTitleService);

    private params: Partial<{idLdap: string, namespace: string}> = {};

    REQUEST_TYPE = Constants.REQUEST_MAPPING_TYPE;
    request: DirectoryRequest;
    stages: DirectoryRequestStage[];
    exceptions: ExceptionInfo[];
    instance: InstanceEnvironment;
    isLoading: boolean;
    tabs: TabData[] = [];
    selectedTabIndex: number = 0;
    sessionParent: { id: string, type: string };
    parentLoading: boolean = false;

    ngOnInit() {
        combineLatest([
            this._activatedRoute.params,
            this._activatedRoute.queryParams
        ]).subscribe({
            next: ([params, queryParams]) => {
                this.params = {idLdap: params.id_request, namespace: queryParams.namespace || app.defaultNamespace};
        this._pageTitleService.set({ icon: 'user_attributes', iconOutlined: true, title: 'Flux LDAP', copyValue: params.id_request, subtitle: 'Communications externes' });
                this.getRequest();
            }
        });
    }

  initTabs() {
    this.tabs = [
      {
        label: 'Stages',
        icon: 'view_object_track',
        count: this.stages.length || 0,
        visible: true,
        type: 'stage',
        hasError: this.exceptions?.length > 0,
        errorCount: this.exceptions?.length || 0
      },
      {
        label: 'Événements',
        icon: Constants.MAPPING_TYPE['event'].icon,
        count: this.exceptions?.length,
        visible: this.exceptions?.length > 0,
        type: 'action',
        hasError: this.exceptions?.length > 0,
        errorCount: this.exceptions?.length || 0
      },
      {
        label: 'Chronologie',
        icon: 'view_timeline',
        count: 0,
        visible: true,
        type: 'timeline',
        hasError: false,
        errorCount: 0
      }
    ]
  }

    ngOnDestroy() {
        this.$destroy.next();
        this.$destroy.complete();
        this._pageTitleService.clear();
    }

    getRequest() {
        this.request = null;
        this.instance = null;
        this.isLoading = true;
        this.parentLoading = true;
        this.sessionParent = null;
        this._sessionParentService.getSessionParent(RequestType.LDAP, this.params.idLdap).pipe(takeUntil(this.$destroy), catchError(() => of(null)),finalize(()=>(this.parentLoading = false))).subscribe(d=>this.sessionParent = d);
        forkJoin([
            this._ldapRequestService.getRequestDetail(this.params.idLdap),
            this._ldapRequestService.getStages(this.params.idLdap)
        ]).pipe(
          takeUntil(this.$destroy),
          switchMap(s => {
              return forkJoin({
                  request: of(s[0]),
                  stages: of(s[1]),
                  instance: this._instanceService.getInstanceDetail(s[0].instanceId)
              })
          }),
          finalize(() => this.isLoading = false)
        ).subscribe({
            next: (result) => {
                this.instance = result.instance;
                this.request = result.request;
                this.stages = result.stages;
                this.exceptions = result.stages.filter(s => s.exception).map(s => s.exception);
                this.initTabs();
            }
        });
    }

    navigate(event: MouseEvent, targetType: string, extraParam?: string) {
        if(this.sessionParent){
            let params: any[] = [];
            switch (targetType) {
                case "parent":
                    params.push('session', this.sessionParent.type.toLowerCase(), this.sessionParent.id);
            }
            if (event.ctrlKey) {
                this._router.open(`#/${params.join('/')}`, '_blank')
            } else {
                this._router.navigate(params, {
                    queryParams: {namespace: this.params.namespace}
                });
            }
        }
    }

    onClickPulse() {
    this._dialog.open(PulseDialogComponent, {
      width: '1000px',
      height: '65vh',
      data: {
        name: this.instance.name,
        instance: this.instance.id,
        instanceStart: new Date(this.instance.instant * 1000),
        start: new Date(this.request.start * 1000 - 1800000),
        end: new Date(this.request.end * 1000 + 1800000)
      }
    });
  }

  navigateOnKpi(event: MouseEvent) {
    var start = new Date(this.request.start * 1000);
    var end = this.request.end ? new Date(this.request.end * 1000) : new Date();
    this._router.navigateOnClick(event, ['/kpi/request', 'ldap'], { queryParams: {host: this.request.host, namespace: this.instance.namespace, start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(), end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString()} });
  }

  protected readonly STATUS = STATUS;
}
