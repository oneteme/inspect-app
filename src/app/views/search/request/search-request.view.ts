import {Component, inject, OnDestroy, OnInit} from '@angular/core';
import {FormControl, FormGroup, Validators} from '@angular/forms';
import {Location} from '@angular/common';
import {ActivatedRoute, Params} from '@angular/router';
import {combineLatest, debounceTime, finalize, Observable, Subscription} from 'rxjs';
import {extractPeriod, toArrayParam} from 'src/app/shared/util';
import {app} from 'src/environments/environment';
import {Constants, STATUS} from '../../constants';
import {EnvRouter} from "../../../service/router.service";
import {IPeriod, IStep, IStepFrom, QueryParams} from "../../../model/conf.model";
import {RestRequestService} from "../../../service/jquery/rest-request.service";
import {DatabaseRequestService} from "../../../service/jquery/database-request.service";
import {FtpRequestService} from "../../../service/jquery/ftp-request.service";
import {SmtpRequestService} from "../../../service/jquery/smtp-request.service";
import {LdapRequestService} from "../../../service/jquery/ldap-request.service";
import {PageTitleService} from "../../../service/page-title.service";
import {getInitialLazyColumns, TableProvider} from "@oneteme/jquery-table";
import {
  DATABASE_REQUEST_TABLE_CONFIG,
  FTP_REQUEST_TABLE_CONFIG,
  LDAP_REQUEST_TABLE_CONFIG,
  REST_REQUEST_TABLE_CONFIG,
  SMTP_REQUEST_TABLE_CONFIG
} from "../../../shared/_component/table/table.config";

const REQUEST_TABLE_CONFIGS: Record<string, TableProvider<any>> = {
  rest: REST_REQUEST_TABLE_CONFIG,
  jdbc: DATABASE_REQUEST_TABLE_CONFIG,
  ftp: FTP_REQUEST_TABLE_CONFIG,
  smtp: SMTP_REQUEST_TABLE_CONFIG,
  ldap: LDAP_REQUEST_TABLE_CONFIG
};

@Component({
  templateUrl: './search-request.view.html',
  styleUrls: ['./search-request.view.scss']
})
export class SearchRequestView implements OnInit, OnDestroy {
  private readonly _router = inject(EnvRouter);
  private readonly _restRequestService = inject(RestRequestService);
  private readonly _databaseRequestService = inject(DatabaseRequestService);
  private readonly _ftpRequestService = inject(FtpRequestService);
  private readonly _smtpRequestService = inject(SmtpRequestService);
  private readonly _ldapRequestService = inject(LdapRequestService);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _location = inject(Location);


  REQUEST_TYPE = Constants.REQUEST_MAPPING_TYPE;
  private readonly _pageTitleService = inject(PageTitleService);
  nameDataList: any[];
  requests: any[];
  isLoading = true;
  serverNameIsLoading = true;
  requestFilterForm = new FormGroup({
    host: new FormControl([]),
    rangestatus: new FormControl([]),
    dateRangePicker: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required])
    })
  });
  emptyLabel = null;
  queryParams: Partial<QueryParams> = {};
  params: Partial<Params> = {};
  subscriptions: Subscription[] = [];
  hostSubscription: Subscription;
  RequestSubscription: Subscription;
  /** Critères de la requête de base, rejoués avec les colonnes lazy. */
  private _criteria: Record<string, any> = {};
  seviceType: { [key: string]: {service : RestRequestService | DatabaseRequestService | FtpRequestService | SmtpRequestService | LdapRequestService,
                                filters: {icon: string, label: string,color: string, value: any}[] } } =
      {
        "rest": { service: this._restRequestService, filters: [{icon: STATUS['5xx'].icon, label: STATUS['5xx'].label, color: STATUS['5xx'].color, value: '5xx'}, {icon: STATUS['4xx'].icon, label: STATUS['4xx'].label, color: STATUS['4xx'].color, value:'4xx'}, {icon: STATUS['3xx'].icon, label: STATUS['3xx'].label, color: STATUS['3xx'].color, value:'3xx'}, {icon: STATUS['2xx'].icon, label: STATUS['2xx'].label, color: STATUS['2xx'].color, value:'2xx'}, {icon: STATUS['0xx'].icon, label: STATUS['0xx'].label, color: STATUS['0xx'].color, value:'0xx'}, {icon: 'pending', label: 'En cours', color:'', value:'pending'}]},
        "jdbc": { service: this._databaseRequestService, filters:  [{icon: STATUS['5xx'].icon, label: STATUS['5xx'].label, color: STATUS['5xx'].color, value: '5xx'}, {icon: STATUS['4xx'].icon, label: STATUS['4xx'].label, color: STATUS['4xx'].color, value:'4xx'}, {icon: STATUS['3xx'].icon, label: STATUS['3xx'].label, color: STATUS['3xx'].color, value:'3xx'}, {icon: STATUS['2xx'].icon, label: STATUS['2xx'].label, color: STATUS['2xx'].color, value:'2xx'}, {icon: STATUS['0xx'].icon, label: STATUS['0xx'].label, color: STATUS['0xx'].color, value:'0xx'}, {icon: 'pending', label: 'En cours', color:'', value:'pending'}]},
        "ftp" :  { service: this._ftpRequestService, filters:  [{icon: STATUS['5xx'].icon, label: STATUS['5xx'].label, color: STATUS['5xx'].color, value: '5xx'}, {icon: STATUS['4xx'].icon, label: STATUS['4xx'].label, color: STATUS['4xx'].color, value:'4xx'}, {icon: STATUS['3xx'].icon, label: STATUS['3xx'].label, color: STATUS['3xx'].color, value:'3xx'}, {icon: STATUS['2xx'].icon, label: STATUS['2xx'].label, color: STATUS['2xx'].color, value:'2xx'}, {icon: STATUS['0xx'].icon, label: STATUS['0xx'].label, color: STATUS['0xx'].color, value:'0xx'}, {icon: 'pending', label: 'En cours', color:'', value:'pending'}] },
        "smtp": { service: this._smtpRequestService, filters:  [{icon: STATUS['5xx'].icon, label: STATUS['5xx'].label, color: STATUS['5xx'].color, value: '5xx'}, {icon: STATUS['4xx'].icon, label: STATUS['4xx'].label, color: STATUS['4xx'].color, value:'4xx'}, {icon: STATUS['3xx'].icon, label: STATUS['3xx'].label, color: STATUS['3xx'].color, value:'3xx'}, {icon: STATUS['2xx'].icon, label: STATUS['2xx'].label, color: STATUS['2xx'].color, value:'2xx'}, {icon: STATUS['0xx'].icon, label: STATUS['0xx'].label, color: STATUS['0xx'].color, value:'0xx'}, {icon: 'pending', label: 'En cours', color:'', value:'pending'}] },
        "ldap": { service: this._ldapRequestService, filters:  [{icon: STATUS['5xx'].icon, label: STATUS['5xx'].label, color: STATUS['5xx'].color, value: '5xx'}, {icon: STATUS['4xx'].icon, label: STATUS['4xx'].label, color: STATUS['4xx'].color, value:'4xx'}, {icon: STATUS['3xx'].icon, label: STATUS['3xx'].label, color: STATUS['3xx'].color, value:'3xx'}, {icon: STATUS['2xx'].icon, label: STATUS['2xx'].label, color: STATUS['2xx'].color, value:'2xx'}, {icon: STATUS['0xx'].icon, label: STATUS['0xx'].label, color: STATUS['0xx'].color, value:'0xx'}, {icon: 'pending', label: 'En cours', color:'', value:'pending'}] },
      }

  constructor() {

    this.subscriptions.push(combineLatest([
      this._activatedRoute.params,
      this._activatedRoute.queryParams
      ]).pipe(
      debounceTime(0)
      ).subscribe({
      next: ([params, queryParams]) => {
          const type = params.type || 'rest';
          if (type !== this.params.type) this._lazyColumns = getInitialLazyColumns(REQUEST_TABLE_CONFIGS[type]);
          this.params.type = type;
          this._pageTitleService.set({
            icon: Constants.REQUEST_MAPPING_TYPE[this.params.type]?.icon || 'api',
            iconOutlined: true,
            title: (Constants.REQUEST_MAPPING_TYPE[this.params.type]?.title || this.params.type) + ' • Suivi',
            subtitle: Constants.REQUEST_MAPPING_TYPE[this.params.type]?.subtitle
          });
          if(queryParams.start && queryParams.end) this.queryParams = new QueryParams(new IPeriod(new Date(queryParams.start), new Date(queryParams.end)), queryParams.namespace ||  app.defaultNamespace,null,toArrayParam(queryParams.host),toArrayParam(queryParams.rangestatus) )
          if(!queryParams.start && !queryParams.end){
            let period;
            if(queryParams.step && queryParams.from){
              period = new IStepFrom(Number(queryParams.step), Number(queryParams.from));
            } else if(queryParams.step){
              period = new IStep(Number(queryParams.step));
            }
            this.queryParams = new QueryParams(period || extractPeriod(app.gridViewPeriod, "gridViewPeriod"), queryParams.namespace || app.defaultNamespace, null, toArrayParam(queryParams.host), toArrayParam(queryParams.rangestatus));
          }
          if(queryParams.q){
            this.queryParams.optional = { 'q': queryParams.q };
          }
          this.patchStatusValue(this.queryParams.rangestatus)
          this.patchHostValue(this.queryParams.hosts);
          this.patchDateValue(this.queryParams.period.start, new Date(this.queryParams.period.end.getFullYear(), this.queryParams.period.end.getMonth(), this.queryParams.period.end.getDate(), this.queryParams.period.end.getHours(), this.queryParams.period.end.getMinutes(), this.queryParams.period.end.getSeconds(), this.queryParams.period.end.getMilliseconds() - 1));
          this.getHosts();
          this.getRequests();
          this._location.replaceState(`${this._router.url.split('?')[0]}?${this.queryParams.buildPath()}`);
        }
      }));
  }

  ngOnInit(): void {
    this.subscriptions.push(this.requestFilterForm.controls.dateRangePicker.valueChanges.pipe(
      debounceTime(300)
    ).subscribe(({start, end}) => {
      this.queryParams.period = new IPeriod(
        start || null,
        end ? new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1) : null
      );
      if (this.requestFilterForm.controls.dateRangePicker.valid && start <= end) {
        this.getHosts();
      }
    }));
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(s => s.unsubscribe());
    this.hostSubscription.unsubscribe();
    this.RequestSubscription.unsubscribe();
    this._pageTitleService.clear();
  }

  search(event: MouseEvent) {
    if (this.requestFilterForm.valid) {
      const start = this.requestFilterForm.controls.dateRangePicker.getRawValue().start;
      const end = this.requestFilterForm.controls.dateRangePicker.getRawValue().end;
      this.queryParams.period = new IPeriod(start, new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1));
      this.queryParams.hosts = this.requestFilterForm.controls.host.value;
      this.queryParams.rangestatus = this.requestFilterForm.controls.rangestatus.value && this.requestFilterForm.controls.rangestatus.value.map((f:{icon: string, label: string,color: string, value: any}) => f.value)
      this._router.navigateOnClick(event, [], {
        relativeTo: this._activatedRoute,
        queryParams: this.queryParams.buildParams()
      });
    }
  }

  getHosts(){
    if(this.hostSubscription){
        this.hostSubscription.unsubscribe();
    }
    this.nameDataList =null;
    this.serverNameIsLoading =true;
    this.hostSubscription = this.seviceType[this.params.type].service.getHost(this.params.type, { namespace: this.queryParams.namespace, start: this.queryParams.period.start.toISOString(), end: this.queryParams.period.end.toISOString()})
        .pipe(finalize(()=> this.serverNameIsLoading = false))
        .subscribe({
          next: res => {
            this.nameDataList = res;
            this.patchHostValue(this.queryParams.hosts);
          }, error: (e) => {
            console.log(e)
          }
        });
  }

  getRequests() {

    if(this.RequestSubscription){
      this.RequestSubscription.unsubscribe();
      this.isLoading =false;
    }
    this.requests = null;
    this.emptyLabel = null;
    this.isLoading = true;
    this._criteria = {
      'join': 'instance',
      'instance.namespace': this.queryParams.namespace,
      ...(this.queryParams.hosts?.length ? { 'host.in': this.queryParams.hosts.map(value => `"${value}"`).join(',') } : {}),
      'status.origin': this.queryParams.rangestatus,
      'start.ge': this.queryParams.period.start.toISOString(),
      'start.lt': this.queryParams.period.end.toISOString()
    };
    this.RequestSubscription = (this.seviceType[this.params.type].service.getRequestList(this._criteria, this._lazyColumns) as Observable<any[]>)
      .pipe(finalize(()=> this.isLoading = false))
      .subscribe({
        next: (d: any) => {
          if (d) {
            this.requests = d
          }
        },
        error: error => {
          if(error.status === 413) {
            this.emptyLabel = error.error.message;
          }
        }
      });
  }

  /** Colonnes lazy déjà demandées : la requête de base les inclut, pour que `data` les contienne. */
  private _lazyColumns: string[] = [];
  lazyLoader = (columns: string[]) => {
    this._lazyColumns = [...columns];
    return this.seviceType[this.params.type].service.getRequestList(this._criteria, columns);
  };

  patchDateValue(start: Date, end: Date) {
    this.requestFilterForm.patchValue({
      dateRangePicker: {
        start: start,
        end: end
      }
    }, { emitEvent: false });
  }

  patchHostValue(hosts: any[]) {
    this.requestFilterForm.patchValue({
      host: hosts
    },{ emitEvent: false })
  }

  patchStatusValue(rangestatus:any[]){
    this.requestFilterForm.patchValue({
      rangestatus: this.seviceType[this.params.type].filters.filter((f:any)=> rangestatus.toString().includes(f.value))
    },{ emitEvent: false })
  }

  selectedRemote(event: { event: MouseEvent, row: any }) {
    event.event.stopPropagation();
    this._router.navigateOnClick(event.event, ['/session/rest', event.row], {
      queryParams: { ...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace }
    });
  }

  selectedRest(event: { event: MouseEvent, row: any }) {
    if (event.event) event.event.stopPropagation();
    this._router.navigateOnClick(event.event, ['/request/rest', event.row], {
      queryParams: { ...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace }
    });
  }

  selectedSmtp(event: { event: MouseEvent, row: any }) {
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/smtp`, event.row], {
        queryParams: { ...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace }
      });
    }
  }

  selectedLdap(event: { event: MouseEvent, row: any }) {
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/ldap`, event.row], {
        queryParams: { ...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace }
      });
    }
  }

  selectedFtp(event: { event: MouseEvent, row: any }) {
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/ftp`, event.row], {
        queryParams: { ...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace }
      });
    }
  }

  selectedQuery(event: { event: MouseEvent, row: any }) {
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/jdbc`, event.row], {
        queryParams: { ...this.queryParams.period.buildParams(), namespace: this.queryParams.namespace }
      });
    }
  }
}