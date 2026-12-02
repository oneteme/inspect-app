import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {PageTitleService} from "../../../../service/page-title.service";
import {ActivatedRoute} from "@angular/router";
import {SessionParentService} from "../../../../service/jquery/session-parent.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {RestRequestService} from "../../../../service/jquery/rest-request.service";
import {EnvRouter} from "../../../../service/router.service";
import {catchError, combineLatest, finalize, forkJoin, of, Subject, switchMap, takeUntil} from "rxjs";
import {app} from "../../../../../environments/environment";
import {RequestType} from "../../../../model/request.model";
import {getErrorClassName, Utils} from "../../../../shared/util";
import {Constants, INFINITY, STATUS} from "../../../constants";
import {ExceptionInfo, HttpRequestStage, InstanceEnvironment, RestRequest} from "../../../../model/trace.model";
import {DataGroup, DataItem, TimelineOptions} from "vis-timeline";
import {DatePipe} from "@angular/common";
import {DurationPipe} from "../../../../shared/pipe/duration.pipe";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {MatDialog} from "@angular/material/dialog";
import {PulseDialogComponent} from "../../../../shared/_component/pulse/dialog/pulse-dialog.component";

@Component({
  templateUrl: './detail-rest.view.html',
  styleUrls: ['./detail-rest.view.scss'],
})
export class DetailRestView implements OnInit, OnDestroy {
  private readonly _activatedRoute: ActivatedRoute = inject(ActivatedRoute);
  private readonly _sessionParentService = inject(SessionParentService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _restRequestService: RestRequestService = inject(RestRequestService);
  private readonly _router: EnvRouter = inject(EnvRouter);
  private readonly $destroy = new Subject<void>();
  private readonly pipe = new DatePipe('fr-FR');
  private readonly durationPipe = new DurationPipe();
  private readonly _dialog = inject(MatDialog);
  private readonly _pageTitleService = inject(PageTitleService);

  private params: Partial<{idRest: string, namespace: string}> = {};
  REQUEST_TYPE = Constants.REQUEST_MAPPING_TYPE;
  tabs: TabData[] = [];
  selectedTabIndex: number = 0;
  options: TimelineOptions;
  dataItems: DataItem[];
  dataGroups: DataGroup[];

  request: RestRequest;
  stages: HttpRequestStage[];
  exceptions: ExceptionInfo[];
  instance: InstanceEnvironment;

  isLoading: boolean;

  sessionParent: { id: string, type: string };
  parentLoading: boolean = false;

  ngOnInit() {
    combineLatest([
      this._activatedRoute.params,
      this._activatedRoute.queryParams
    ]).subscribe({
      next: ([params, queryParams]) => {
        this.params = {idRest: params.id_request, namespace: queryParams.namespace || app.defaultNamespace};
        this._pageTitleService.set({ icon: 'public', iconOutlined: true, title: 'Flux HTTP', copyValue: params.id_request, subtitle: 'Communications externes' });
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
        hasError: this.stages.some(s => s.exception),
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
    this._sessionParentService.getSessionParent(RequestType.REST, this.params.idRest).pipe(takeUntil(this.$destroy), catchError(() => of(null)),finalize(()=>(this.parentLoading = false))).subscribe(d=>this.sessionParent = d);
    forkJoin([
      this._restRequestService.getRequestDetail(this.params.idRest),
      this._restRequestService.getStages(this.params.idRest)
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
        this.exceptions = result.request.bodyContent ? [{ message: result.request.bodyContent, type: null, cause: null, stackTraceRows: null }] : result.stages.filter(s => s.exception).map(s => s.exception);
        this.initTabs();
        this.createTimeline();
      }
    });
  }

  createTimeline() {
    let timelineStart = Math.trunc(this.request.start * 1000);
    let timelineEnd = this.request.end ? Math.trunc(this.request.end * 1000) : timelineStart + 3600000;

    let items = this.stages.map((a: HttpRequestStage, i: number) => {
      let start= Math.trunc(a.start * 1000);
      let end = a.end? Math.trunc(a.end * 1000) : INFINITY;
      return {
        group: `${i}`,
        start: start,
        end: end,
        type: end <= start ? 'point' : 'range',
        content: '',
        className: `rest ${getErrorClassName(a)}`,
        title: `<span>${this.pipe.transform(start, 'HH:mm:ss.SSS')} - ${this.pipe.transform(end , 'HH:mm:ss.SSS')}</span> (⏱ ${this.durationPipe.transform(a.end - a.start)})<br>`
      };
    });
    items.splice(0,0,{
      title: "",
      group: this.request.method,
      start: timelineStart,
      end: timelineEnd,
      content: (this.request.host || 'N/A'),
      className: "overflow",
      type: "background"
    });

    let groups: any[] = this.stages.map((a:HttpRequestStage, i:number) => ({ id: i, content: a?.name, treeLevel: 2}));
    groups.splice(0, 0, {id: this.request.method, content: this.request.method, treeLevel: 1, nestedGroups:groups.map(g=>(g.id))});
    let padding = (Math.ceil((timelineEnd - timelineStart)*0.01));
    this.dataItems = items;
    this.dataGroups = groups;
    this.options = {
      start: timelineStart - padding,
      end: timelineEnd + padding,
      selectable : false,
      clickToUse: true,
      tooltip: {
        followMouse: true
      }
    };
  }

  getSessionUrl() {
    return Utils.getSessionUrl(this.request);
  }

  getContentTypeIcon(contentType?: string): string {
    return Utils.getContentTypeIcon(contentType);
  }

  navigate(event: MouseEvent, targetType: string, extraParam?: string) {
      let params: any[] = [];
      switch (targetType) {
        case "parent":
          params.push('session', this.sessionParent.type.toLowerCase(), this.sessionParent.id);
          break;
        case "remote":
          params.push('session', 'rest', this.request.id);
          break;
      }
      if (event.ctrlKey) {
        this._router.open(`#/${params.join('/')}`, '_blank')
      } else {
        void this._router.navigate(params, {
          queryParams: {namespace: this.params.namespace}
        });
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
    this._router.navigateOnClick(event, ['/kpi/request', 'rest'], { queryParams: {host: this.request.host, namespace: this.instance.namespace, start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(), end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString()} });
  }

  navigateOnCompare(event: MouseEvent) {
    this._router.navigateOnClick(event, ['/request/rest', this.request.id, 'compare']);
  }

  protected readonly STATUS = STATUS;
}
