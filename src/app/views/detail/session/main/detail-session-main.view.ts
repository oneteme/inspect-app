import {Component, inject, OnDestroy, OnInit} from "@angular/core";
import {PageTitleService} from "../../../../service/page-title.service";
import {ActivatedRoute, Params} from "@angular/router";
import {EnvRouter} from "../../../../service/router.service";
import {catchError, combineLatest, defer, finalize, map, merge, of, Subject, switchMap, takeUntil} from "rxjs";
import {app} from "../../../../../environments/environment";
import {Constants, STATUS} from "../../../constants";
import {EventSessionService} from "../../../../service/event-session.service";
import {MainSessionView} from "../../../../model/request.model";
import {InstanceEnvironment} from "../../../../model/trace.model";
import {PulseDialogComponent} from "../../../../shared/_component/pulse/dialog/pulse-dialog.component";
import {MatDialog} from "@angular/material/dialog";
import {ExceptionService} from "../../../../service/jquery/exception.service";
import {RestRequestService} from "../../../../service/jquery/rest-request.service";
import {DatabaseRequestService} from "../../../../service/jquery/database-request.service";
import {FtpRequestService} from "../../../../service/jquery/ftp-request.service";
import {SmtpRequestService} from "../../../../service/jquery/smtp-request.service";
import {LdapRequestService} from "../../../../service/jquery/ldap-request.service";
import {LocalRequestService} from "../../../../service/jquery/local-request.service";
import {MainSessionService} from "../../../../service/jquery/main-session.service";
import {InstanceService} from "../../../../service/jquery/instance.service";
import {SessionRequestType} from "../_component/detail-session.component";
import {childRequestCriteria, lazyColumnsFor, storeLazyColumns} from "../_component/detail-session-requests";

@Component({
    templateUrl: './detail-session-main.view.html',
    styleUrls: ['./detail-session-main.view.scss'],
})
export class DetailSessionMainView implements OnInit, OnDestroy {
    private readonly _activatedRoute = inject(ActivatedRoute);
    private readonly _mainSessionService = inject(MainSessionService);
    private readonly _instanceService = inject(InstanceService);
    private readonly _sessionEventService = inject(EventSessionService);
    private readonly _exceptionService: ExceptionService = inject(ExceptionService);
    private readonly $destroy = new Subject<void>();
    private readonly _restRequestService = inject(RestRequestService);
    private readonly _databaseRequestService = inject(DatabaseRequestService);
    private readonly _ftpRequestService = inject(FtpRequestService);
    private readonly _smtpRequestService = inject(SmtpRequestService);
    private readonly _ldapRequestService = inject(LdapRequestService);
    private readonly _localRequestService = inject(LocalRequestService);
    private readonly _dialog = inject(MatDialog);
    protected readonly _router = inject(EnvRouter);
    private readonly _pageTitleService = inject(PageTitleService);
    /** Colonnes lazy déjà demandées par type : la requête de base les inclut, pour que les listes les conservent. */
    private readonly _lazyColumns: Partial<Record<SessionRequestType, string[]>> = {};
    MAPPING_TYPE = Constants.MAPPING_TYPE;
    readonly SESSION_TYPE_LABEL: Record<string, string> = { VIEW: 'NAVIGATE', SCHEDULE: 'SCHEDULE', STARTUP: 'STARTUP', TEST: 'TEST' };
    session: MainSessionView;
    completedSession: MainSessionView;
    instance: InstanceEnvironment;
    isLoading: boolean = false;
    namespace: string;
    type: string;

    ngOnInit() {
        combineLatest([
            this._activatedRoute.params,
            this._activatedRoute.queryParams
        ]).subscribe({
            next: ([params, queryParams]) => {
                this.namespace = queryParams.namespace || app.defaultNamespace;
                this.type = params.type_main;
                this._pageTitleService.set({ icon: Constants.MAPPING_TYPE[params.type_main]?.icon || 'manufacturing', iconOutlined: true, title: Constants.MAPPING_TYPE[params.type_main]?.title || params.type_main, copyValue: params.id_session, subtitle: Constants.MAPPING_TYPE[params.type_main]?.subtitle });
                this.getSession(params.id_session);
            }
        });
    }

    getSession(id: string) {
        this.$destroy.next();
        this.isLoading = true;
        this.session = null;
        this.completedSession = null;
        this._mainSessionService.getMainSessionDetail(id).pipe(
                switchMap(s => {
                    return of(s).pipe(
                        map(s=>{
                            this.session = { ...s };
                        }),
                        switchMap((v)=> {
                            return merge( 
                                this._instanceService.getInstanceDetail(this.session.instanceId).pipe(map(d=>(this.instance = d))),
                                this.loadSessionExceptions(this.session),
                                (this.session.requestsMask & 4) > 0 ? defer(()=> {this.session.restRequests = []; return this._restRequestService.getRequestList(childRequestCriteria(this.session.id), lazyColumnsFor(this._lazyColumns, 'rest')).pipe(map(d=>(this.session.restRequests = d)))}) : of(),
                                (this.session.requestsMask & 2) > 0 ? defer(()=> {this.session.databaseRequests = []; return this._databaseRequestService.getRequestList(childRequestCriteria(this.session.id), lazyColumnsFor(this._lazyColumns, 'database')).pipe(map(d=>(this.session.databaseRequests = d)))}) : of(),
                                (this.session.requestsMask & 1) > 0 ? defer(()=> {this.session.localRequests = []; return this._localRequestService.getRequestList(childRequestCriteria(this.session.id), lazyColumnsFor(this._lazyColumns, 'local')).pipe(map(d=>(this.session.localRequests = d)))}) : of(),
                                (this.session.requestsMask & 8) > 0 ? defer(()=> {this.session.ftpRequests = []; return this._ftpRequestService.getRequestList(childRequestCriteria(this.session.id), lazyColumnsFor(this._lazyColumns, 'ftp')).pipe(map(d=>(this.session.ftpRequests = d)))}) : of(),
                                (this.session.requestsMask & 16) > 0 ? defer(()=> {this.session.mailRequests = []; return this._smtpRequestService.getRequestList(childRequestCriteria(this.session.id), lazyColumnsFor(this._lazyColumns, 'smtp')).pipe(map(d=>(this.session.mailRequests = d)))}) : of(),
                                (this.session.requestsMask & 32) > 0 ? defer(()=> {this.session.ldapRequests = []; return this._ldapRequestService.getRequestList(childRequestCriteria(this.session.id), lazyColumnsFor(this._lazyColumns, 'ldap')).pipe(map(d=>(this.session.ldapRequests = d)))}) : of(),
                                (this.session.requestsMask & 1024) > 0 ? this.loadSessionEvents(this.session) : of()
                            )
                        }));
                }),
                takeUntil(this.$destroy),
                finalize(() => {this.completedSession = this.session; this.isLoading = false;})
            )
            .subscribe();
    }

    onLazyColumnsRequested(event: { type: SessionRequestType, columns: string[] }) {
        storeLazyColumns(this._lazyColumns, event);
    }

    openSessionLocation(location: string): void {
        const INSPECT_SERVER_SOURCE = `/-/blob/${this.instance.branch}/src/main/java`;
        const value = location.trim();
        let d = location.replace(/\./g, "/");
        // remove last part after last slash
        d = d.substring(0, d.lastIndexOf("/")); // add .java at the end
        d = d + ".java";
        const url = `${INSPECT_SERVER_SOURCE}/${d}`;
        console.log('Opening session location URL', url);
        //  window.open(url, '_blank');
    }

    private loadSessionEvents(session: MainSessionView) {
        return defer(() => {
            session.sessionEvents = [];
            return this._sessionEventService.getSessionEventsBySession(session.id).pipe(
                map(events => session.sessionEvents = [...(events ?? [])]
                    .sort((first, second) => first.instant - second.instant)),
                catchError(() => of([]))
            );
        });
    }

    private loadSessionExceptions(session: MainSessionView) {
        return defer(() => {
            session.exceptions = [];
            return this._exceptionService.getExceptions(session.id, 1).pipe(
                map(exceptions => session.exceptions = [...(exceptions.map(e => ({...e, traceId: session.id, traceType: 1})) ?? [])]),
                catchError(() => of([]))
            );
        });
    }

    getDate(start: number, complete: boolean) {
        let date = new Date(start);
        if(complete) {return date;}
        else { return new Date(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), 0, 0); }
    }

    ngOnDestroy() {
        this.$destroy.next();
        this.$destroy.complete();
        this._pageTitleService.clear();
    }

    onClickPulse() {
        this._dialog.open(PulseDialogComponent, {
            width: '1000px',
            height: '65vh',
            data: {
                name: this.instance.name,
                instance: this.instance.id,
                instanceStart: new Date(this.instance.instant * 1000),
                start: new Date(this.session.start * 1000 - 1800000),
                end: new Date(this.session.end * 1000 + 1800000)
            }
        });
    }

    navigate(event: MouseEvent) {
        var start = new Date(this.session.start * 1000);
        var end = this.session.end ? new Date(this.session.end * 1000) : new Date();
        this._router.navigateOnClick(event, ['/kpi/session', this.session.type.toLowerCase()], { queryParams: {host: this.instance?.name, namespace: this.instance?.namespace, start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(), end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString()} });
    }

    buildClientSupervisionQueryParams(): Params | null {
        if (!this.session || !this.instance || this.instance.type !== 'CLIENT') {
            return null;
        }

        const start = new Date(this.session.start * 1000);
        const end = this.session.end ? new Date(this.session.end * 1000) : new Date();

        return {
            namespace: this.instance.namespace,
            start: new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0).toISOString(),
            end: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1, 0, 0, 0, 0).toISOString(),
            app_name: this.instance.name
        };
    }

  protected readonly STATUS = STATUS;
}
