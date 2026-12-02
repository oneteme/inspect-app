import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {PageTitleService} from '../../../../service/page-title.service';
import {ActivatedRoute} from "@angular/router";
import {SessionParentService} from "../../../../service/jquery/session-parent.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {LdapRequestService} from "../../../../service/jquery/ldap-request.service";
import {DataGroup, DataItem, Timeline, TimelineOptions} from "vis-timeline";
import {catchError, combineLatest, finalize, forkJoin, of, Subject, switchMap, takeUntil} from "rxjs";
import {DatePipe} from "@angular/common";
import {app} from "../../../../../environments/environment";
import {DurationPipe} from "../../../../shared/pipe/duration.pipe";
import {EnvRouter} from "../../../../service/router.service";
import {Constants, INFINITY, STATUS} from "../../../constants";
import {
    DirectoryRequest,
    DirectoryRequestStage,
    ExceptionInfo,
    InstanceEnvironment
} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {getDataForRange, getErrorClassName, showifnotnull} from "../../../../shared/util";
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
    private readonly pipe = new DatePipe('fr-FR');
    private readonly durationPipe = new DurationPipe();
    private readonly $destroy = new Subject<void>();
    private readonly _dialog = inject(MatDialog);
    private readonly _pageTitleService = inject(PageTitleService);

    private params: Partial<{idLdap: string, namespace: string}> = {};

    REQUEST_TYPE = Constants.REQUEST_MAPPING_TYPE;
    options: TimelineOptions;
    dataItems: DataItem[];
    dataGroups: DataGroup[];
    dataArray: any[] = [];
    request: DirectoryRequest;
    stages: DirectoryRequestStage[];
    exceptions: ExceptionInfo[];
    instance: InstanceEnvironment;
    isLoading: boolean;
    tabs: TabData[] = [];
    selectedTabIndex: number = 0;
    sessionParent: { id: string, type: string };
    parentLoading: boolean = false;
    timelineStart: number
    timelineEnd: number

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
                this.createTimeline();
            }
        });
    }

    createTimeline() {
        this.timelineStart = Math.trunc(this.request.start * 1000);
        this.timelineEnd = this.request.end ? Math.trunc(this.request.end * 1000) : this.timelineStart + 3600000;

        this.dataArray = this.stages.map((a: DirectoryRequestStage, i: number) => {
            let start= Math.trunc(a.start * 1000);
            let end = a.end? Math.trunc(a.end * 1000) : INFINITY;
            const args = a.payload?.args;
            return {
                group: `${i}`,
                start: start,
                end: end,
                type: end <= start ? 'point' : 'range',
                content: `<div class="content" style="display: flex; align-items: center; gap: 0.5rem; flex-direction: row;">
                                <span class="command" style="color: #1565c0; font-weight: 600; text-transform: uppercase; font-size: 0.75rem;">${showifnotnull(a.command, ()=> a.command)}</span>
                                <span>${showifnotnull(args, ()=> args.join(', '))}</span>
                         </div>`,
                className: `ldap ${getErrorClassName(a)}`,
                title: `<span>${this.pipe.transform(start, 'HH:mm:ss.SSS')} - ${this.pipe.transform(end , 'HH:mm:ss.SSS')}</span> (⏱ ${this.durationPipe.transform(a.end - a.start)})<br>
                        <span>${showifnotnull(a.command, ()=> a.command)} ${showifnotnull(args, ()=> args.join(', '))}</span>`
            };
        });
        this.dataArray.splice(0,0,{
            title: "",
            group: this.request.command ? this.request.command : '<empty>',
            start: this.timelineStart,
            end: this.timelineEnd,
            content: (this.request.host || 'N/A'),
            className: "overflow",
            type: "background"
        });

        let groups: any[];
        let padding = (Math.ceil((this.timelineEnd - this.timelineStart)*0.01));

        if(this.dataArray.length > 50) {
            this.timelineStart = this.dataArray[0].start;
            this.timelineEnd = this.dataArray[50].start;
            this.dataItems = getDataForRange(this.dataArray, this.timelineStart, this.timelineEnd);
            groups = getDataForRange(this.dataArray, this.timelineStart, this.timelineEnd).map((a:DirectoryRequestStage, i:number) => ({ id: i, content: a?.name,treeLevel: 2}));
        }else {
            this.dataItems = this.dataArray
            groups = this.stages.map((a:DirectoryRequestStage, i:number) => ({ id: i, content: a?.name,treeLevel: 2}));
        }
        groups.splice(0, 0, {id: 'parent', content: this.request.threadName, treeLevel: 1, nestedGroups:groups.map(g=>(g.id))});
        this.dataGroups = groups;
        this.options = {
            start: this.timelineStart - padding,
            end: this.timelineEnd + padding,
            selectable : false,
            clickToUse: true,
            tooltip: {
                followMouse: true
            }
        };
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
                void this._router.navigate(params, {
                    queryParams: {namespace: this.params.namespace}
                });
            }
        }
    }

    getDate(start: number) {
        return new Date(start);
    }

    onTimelineCreate(timeline: Timeline) {
        timeline.on('rangechanged', (props)=>{
            let d = getDataForRange( this.dataArray, props.start.getTime(), props.end.getTime());
            let groups:any[]= getDataForRange(this.stages.map(s=>({...s, start:Math.trunc(s.start*1000), end: s.end ? Math.trunc(s.end*1000 ) : INFINITY })), props.start.getTime() , props.end.getTime()).map((a: DirectoryRequestStage, i:number) => ({ id: `${d[i+1].group}`, content: a?.name, treeLevel: 2}))
            groups.splice(0,0,{id:this.request.command ? this.request.command : '<empty>', content: this.request.command ? this.request.command : '<empty>',treeLevel: 1, nestedGroups:groups.map(g=>(g.id))})
            timeline.setGroups(groups);
            timeline.setItems(d);
        });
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
    this._router.navigateOnClick(event, ['/kpi/request', 'ldap'], { queryParams: {host: this.request.host, namespace: this.instance.namespace, start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(), end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString()} });
  }

  protected readonly STATUS = STATUS;
}
