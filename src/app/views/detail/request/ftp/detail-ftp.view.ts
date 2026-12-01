import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {PageTitleService} from '../../../../service/page-title.service';
import {ActivatedRoute} from "@angular/router";
import {SessionParentService} from "../../../../service/jquery/session-parent.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {FtpRequestService} from "../../../../service/jquery/ftp-request.service";
import {catchError, combineLatest, finalize, forkJoin, of, shareReplay, Subject, switchMap, takeUntil} from "rxjs";
import {app} from "../../../../../environments/environment";
import {EnvRouter} from "../../../../service/router.service";
import {Constants, STATUS} from "../../../constants";
import {ExceptionInfo, FtpRequest, FtpRequestStage, InstanceEnvironment} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {MatDialog} from "@angular/material/dialog";
import {PulseDialogComponent} from "../../../../shared/_component/pulse/dialog/pulse-dialog.component";

@Component({
  templateUrl: './detail-ftp.view.html',
  styleUrls: ['./detail-ftp.view.scss']
})
export class DetailFtpView implements OnInit, OnDestroy {
  private readonly _activatedRoute: ActivatedRoute = inject(ActivatedRoute);
  private readonly _sessionParentService = inject(SessionParentService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _ftpRequestService: FtpRequestService = inject(FtpRequestService);
  private readonly _router: EnvRouter = inject(EnvRouter);
  private readonly $destroy = new Subject<void>();
  private readonly _dialog = inject(MatDialog);
  private readonly _pageTitleService = inject(PageTitleService);

  private params: Partial<{ idFtp: string, namespace: string }> = {};
  REQUEST_TYPE = Constants.REQUEST_MAPPING_TYPE;
  request: FtpRequest;
  stages: FtpRequestStage[];
  exceptions: ExceptionInfo[];
  instance: InstanceEnvironment;
  isLoading: boolean;

  tabs: TabData[] = [];
  selectedTabIndex: number = 0;
  /** La chronologie n'est montée qu'à sa première ouverture, puis masquée pour ne pas être reconstruite à chaque retour. */
  timelineOpened = false;

  selectTab(index: number) {
    this.selectedTabIndex = index;
    if (this.tabs[index]?.type === 'timeline') {
      this.timelineOpened = true;
    }
  }

  sessionParent: { id: string, type: string };
  parentLoading: boolean = false;

  ngOnInit() {
    combineLatest([
      this._activatedRoute.params,
      this._activatedRoute.queryParams
    ]).subscribe({
      next: ([params, queryParams]) => {
        this.params = {idFtp: params.id_request, namespace: queryParams.namespace || app.defaultNamespace};
        this._pageTitleService.set({ icon: 'smb_share', iconOutlined: true, title: 'Flux FTP', copyValue: params.id_request, subtitle: 'Communications externes' });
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

    this._sessionParentService.getSessionParent(RequestType.FTP, this.params.idFtp).pipe(takeUntil(this.$destroy), catchError(() => of(null)), finalize(() => (this.parentLoading = false))).subscribe(d => this.sessionParent = d);
    const request$ = this._ftpRequestService.getRequestDetail(this.params.idFtp).pipe(shareReplay(1));
    forkJoin({
      request: request$,
      stages: this._ftpRequestService.getStages(this.params.idFtp),
      instance: request$.pipe(switchMap(r => this._instanceService.getInstanceDetail(r.instanceId)))
    }).pipe(
      takeUntil(this.$destroy),
      finalize(() => this.isLoading = false))
    .subscribe({
      next: result => {
        this.instance = result.instance;
        this.request = result.request;
        this.stages = result.stages;
        this.exceptions = result.stages.filter(s => s.exception).map(s => s.exception);
        this.initTabs();
        this.timelineOpened = this.tabs[this.selectedTabIndex]?.type === 'timeline';
      }
    });
  }

  navigate(event: MouseEvent, targetType: string, extraParam?: string) {
    if(this.sessionParent) {
      let params: any[] = [];
      switch (targetType) {
        case "parent":
          params.push('session', this.sessionParent.type.toLowerCase(), this.sessionParent.id);
      }
      if (event.ctrlKey) {
        this._router.open(`#/${params.join('/')}`, '_blank')
      } else {
        void this._router.navigate(params, {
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
    const start = new Date(this.request.start * 1000);
    const end =  this.request.end ? new Date(this.request.end * 1000) : new Date();
    this._router.navigateOnClick(event, ['/kpi/request', 'ftp'], { queryParams: {host: this.request.host, namespace: this.instance.namespace, start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(), end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString()} });
  }

  protected readonly STATUS = STATUS;
}
