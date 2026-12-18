import {Directive, inject, OnDestroy, OnInit} from "@angular/core";
import {ActivatedRoute} from "@angular/router";
import {DatePipe} from "@angular/common";
import {MatDialog} from "@angular/material/dialog";
import {DataGroup, DataItem, Timeline, TimelineOptions} from "vis-timeline";
import {catchError, combineLatest, finalize, map, Observable, of, Subject, switchMap, takeUntil} from "rxjs";
import {PageTitleService} from "../../../../service/page-title.service";
import {SessionParentService} from "../../../../service/jquery/session-parent.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {EnvRouter} from "../../../../service/router.service";
import {app} from "../../../../../environments/environment";
import {DurationPipe} from "../../../../shared/pipe/duration.pipe";
import {Constants, INFINITY, STATUS} from "../../../constants";
import {AbstractRequest, AbstractStage, ExceptionInfo, InstanceEnvironment, StagePayload} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {getDataForRange, getErrorClassName, showifnotnull} from "../../../../shared/util";
import {COMMAND_COLOR} from "../../../../shared/palette";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";
import {PulseDialogComponent} from "../../../../shared/_component/pulse/dialog/pulse-dialog.component";

@Directive()
export abstract class BaseRequestDetailView<R extends AbstractRequest & { host: string }, S extends AbstractStage & { payload?: StagePayload }> implements OnInit, OnDestroy {
  protected readonly _activatedRoute = inject(ActivatedRoute);
  protected readonly _sessionParentService = inject(SessionParentService);
  protected readonly _instanceService = inject(InstanceService);
  protected readonly _router = inject(EnvRouter);
  protected readonly _dialog = inject(MatDialog);
  protected readonly _pageTitleService = inject(PageTitleService);
  protected readonly pipe = new DatePipe('fr-FR');
  protected readonly durationPipe = new DurationPipe();
  protected readonly $destroy = new Subject<void>();

  protected abstract readonly requestType: RequestType;
  protected abstract readonly kpiType: string;
  protected abstract readonly itemClass: string;
  protected abstract readonly pageTitle: { icon: string, title: string };

  REQUEST_TYPE = Constants.REQUEST_MAPPING_TYPE;
  STATUS = STATUS;
  params: Partial<{ id: string, namespace: string }> = {};
  options: TimelineOptions;
  dataItems: DataItem[];
  dataGroups: DataGroup[];
  dataArray: any[] = [];
  request: R;
  stages: S[];
  exceptions: ExceptionInfo[];
  instance: InstanceEnvironment;
  isLoading: boolean;
  tabs: TabData[] = [];
  selectedTabIndex: number = 0;
  /** La chronologie n'est montée qu'à sa première ouverture, puis masquée pour ne pas être reconstruite à chaque retour. */
  timelineOpened = false;
  sessionParent: { id: string, type: string };
  parentLoading: boolean = false;
  timelineStart: number;
  timelineEnd: number;

  protected abstract fetch(id: string): Observable<[R, S[]]>;

  selectTab(index: number) {
    this.selectedTabIndex = index;
    if (this.tabs[index]?.type === 'timeline') {
      this.timelineOpened = true;
    }
  }

  ngOnInit() {
    combineLatest([
      this._activatedRoute.params,
      this._activatedRoute.queryParams
    ]).subscribe({
      next: ([params, queryParams]) => {
        this.params = {id: params.id_request, namespace: queryParams.namespace || app.defaultNamespace};
        this._pageTitleService.set({...this.pageTitle, iconOutlined: true, copyValue: params.id_request, subtitle: 'Communications externes'});
        this.getRequest();
      }
    });
  }

  ngOnDestroy() {
    this.$destroy.next();
    this.$destroy.complete();
    this._pageTitleService.clear();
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
    ];
  }

  getRequest() {
    this.request = null;
    this.instance = null;
    this.isLoading = true;
    this.parentLoading = true;
    this.sessionParent = null;
    this._sessionParentService.getSessionParent(this.requestType, this.params.id).pipe(takeUntil(this.$destroy), catchError(() => of(null)), finalize(() => (this.parentLoading = false))).subscribe(d => this.sessionParent = d);
    this.fetch(this.params.id).pipe(
      takeUntil(this.$destroy),
      switchMap(([request, stages]) => this._instanceService.getInstanceDetail(request.instanceId).pipe(map(instance => ({request, stages, instance})))),
      finalize(() => this.isLoading = false)
    ).subscribe({
      next: ({request, stages, instance}) => {
        this.instance = instance;
        this.request = request;
        this.stages = stages;
        this.exceptions = this.exceptionsOf();
        this.initTabs();
        this.createTimeline();
      }
    });
  }

  protected exceptionsOf(): ExceptionInfo[] {
    return this.stages.filter(s => s.exception).map(s => s.exception);
  }

  protected parentGroup(): string {
    return this.request.command || '<empty>';
  }

  protected backgroundContent(): string {
    return this.request.host || 'N/A';
  }

  protected stageContent(s: S): string {
    return `<div>
              <span class="command" style="color: ${COMMAND_COLOR}; font-weight: 600; text-transform: uppercase; font-size: 0.75rem;">${this.commandOf(s)}</span>
              <span>${this.argsOf(s)}</span>
            </div>`;
  }

  protected stageDetail(s: S): string {
    return `${this.commandOf(s)} ${this.argsOf(s)}`;
  }

  protected groupTitle(s: S): string {
    return undefined;
  }

  protected commandOf(s: S): string {
    return showifnotnull(s.command, () => s.command);
  }

  protected argsOf(s: S): string {
    return showifnotnull(s.payload?.args, () => s.payload.args.join(', '));
  }

  createTimeline() {
    this.timelineStart = Math.trunc(this.request.start * 1000);
    this.timelineEnd = this.request.end ? Math.trunc(this.request.end * 1000) : this.timelineStart + 3600000;
    this.dataArray = [this.backgroundItem(), ...this.stages.map((s, i) => this.stageItem(s, i))];

    const padding = Math.ceil((this.timelineEnd - this.timelineStart) * 0.01);
    if (this.dataArray.length > 50) {
      this.timelineStart = this.dataArray[0].start;
      this.timelineEnd = this.dataArray[50].start;
      this.dataItems = getDataForRange(this.dataArray, this.timelineStart, this.timelineEnd);
    } else {
      this.dataItems = this.dataArray;
    }
    this.dataGroups = this.groupsOf(this.dataItems);
    this.options = {
      start: this.timelineStart - padding,
      end: this.timelineEnd + padding,
      selectable: false,
      clickToUse: true,
      tooltip: {
        followMouse: true
      }
    };
  }

  private backgroundItem() {
    return {
      title: '',
      group: this.parentGroup(),
      start: this.timelineStart,
      end: this.timelineEnd,
      content: this.backgroundContent(),
      className: 'overflow',
      type: 'background'
    };
  }

  private stageItem(s: S, i: number) {
    const start = Math.trunc(s.start * 1000);
    const end = s.end ? Math.trunc(s.end * 1000) : INFINITY;
    return {
      group: `${i}`,
      start,
      end,
      type: end <= start ? 'point' : 'range',
      content: this.stageContent(s),
      className: `${this.itemClass} ${getErrorClassName(s)}`,
      title: `<span>${this.pipe.transform(start, 'HH:mm:ss.SSS')} - ${this.pipe.transform(end, 'HH:mm:ss.SSS')}</span> (⏱ ${this.durationPipe.transform(s.end - s.start)})<br>
              <span>${this.stageDetail(s)}</span>`
    };
  }

  private groupsOf(items: any[]) {
    const children = items.filter(d => d.type !== 'background').map(d => ({
      id: d.group,
      content: this.stages[+d.group].name,
      title: this.groupTitle(this.stages[+d.group]),
      treeLevel: 2
    }));
    const parent = this.parentGroup();
    return [{id: parent, content: parent, treeLevel: 1, nestedGroups: children.map(g => g.id)}, ...children];
  }

  navigate(event: MouseEvent, targetType: string) {
    const params = this.navigationParams(targetType);
    if (!params.length) {
      return;
    }
    if (event.ctrlKey) {
      this._router.open(`#/${params.join('/')}`, '_blank');
    } else {
      void this._router.navigate(params, {
        queryParams: {namespace: this.params.namespace}
      });
    }
  }

  protected navigationParams(targetType: string): any[] {
    return targetType === 'parent' && this.sessionParent
      ? ['session', this.sessionParent.type.toLowerCase(), this.sessionParent.id]
      : [];
  }

  getDate(start: number) {
    return new Date(start);
  }

  onTimelineCreate(timeline: Timeline) {
    timeline.on('rangechanged', (props) => {
      const d = getDataForRange(this.dataArray, props.start.getTime(), props.end.getTime());
      timeline.setGroups(this.groupsOf(d));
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
    const end = this.request.end ? new Date(this.request.end * 1000) : new Date();
    this._router.navigateOnClick(event, ['/kpi/request', this.kpiType], {queryParams: {host: this.request.host, namespace: this.instance.namespace, start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(), end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString()}});
  }
}
