import {Component, inject, OnDestroy, OnInit, ViewContainerRef} from "@angular/core";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {ActivatedRoute, Params} from "@angular/router";
import {combineLatest, finalize, Subscription} from "rxjs";
import {Location} from "@angular/common";
import {RequestKpiComponentResolverService} from "./request-kpi-component-resolver.service";
import {RestRequestService} from "../../../service/jquery/rest-request.service";
import {DatabaseRequestService} from "../../../service/jquery/database-request.service";
import {FtpRequestService} from "../../../service/jquery/ftp-request.service";
import {SmtpRequestService} from "../../../service/jquery/smtp-request.service";
import {LdapRequestService} from "../../../service/jquery/ldap-request.service";
import {EnvRouter} from "../../../service/router.service";
import {IPeriod, IStep, IStepFrom, Period, QueryParams} from "../../../model/conf.model";
import {app} from "../../../../environments/environment";
import {Constants} from "../../constants";
import {PageTitleService} from "../../../service/page-title.service";
import {getDefaultTodayPeriod, KPI_PERIOD_QUICK_RANGES, toDisplayedPeriodEnd} from '../../../shared/period-filter';

@Component({
  templateUrl: './request-kpi.view.html',
  styleUrls: ['./request-kpi.view.scss']
})
export class RequestKpiView implements OnInit, OnDestroy {
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _router = inject(EnvRouter);
  private readonly _componentResolver = inject(RequestKpiComponentResolverService);
  private readonly _viewContainerRef = inject(ViewContainerRef);
  private readonly _restRequestService = inject(RestRequestService);
  private readonly _databaseRequestService = inject(DatabaseRequestService);
  private readonly _ftpRequestService = inject(FtpRequestService);
  private readonly _smtpRequestService = inject(SmtpRequestService);
  private readonly _ldapRequestService = inject(LdapRequestService);
  private readonly _location = inject(Location);
  private readonly _pageTitleService = inject(PageTitleService);

  MAPPING_TYPE = Constants.REQUEST_MAPPING_TYPE;

  serverNameIsLoading: boolean;
  nameDataList: any[] = [];
  filterForm = new FormGroup({
    host: new FormControl<string[]>([]),
    instanceType: new FormControl<string[]>([]),
    dateRange: new FormGroup({
      start: new FormControl<Date | null>(null, [Validators.required]),
      end: new FormControl<Date | null>(null, [Validators.required])
    })
  });

  readonly INSTANCE_TYPE_OPTIONS = [
    { value: 'SERVER', label: 'Backend to backend' },
    { value: 'CLIENT', label: 'Frontend to backend' }
  ];
  readonly DEFAULT_INSTANCE_TYPE = 'SERVER';
  hostSubscription: Subscription;
  params: Partial<{type: 'jdbc' | 'ftp' | 'smtp' | 'ldap' | 'rest', queryParams: QueryParams}> = {};
  serviceType: { [key: string]: {service : RestRequestService | DatabaseRequestService | FtpRequestService | SmtpRequestService | LdapRequestService }  } =
      {
        "rest": { service: this._restRequestService },
        "jdbc": { service: this._databaseRequestService },
        "ftp" :  { service: this._ftpRequestService },
        "smtp": { service: this._smtpRequestService },
        "ldap": { service: this._ldapRequestService }
      }

  ngOnInit() {
    combineLatest({
      params: this._activatedRoute.params,
      queryParams: this._activatedRoute.queryParams}).subscribe({
      next: (v: { params: Params, queryParams: Params }) => {
        const type = v.params.request_type as 'jdbc' | 'ftp' | 'smtp' | 'ldap' | 'rest';
        this.params.type = type;
        this._pageTitleService.set({
          icon: 'finance_mode',
          iconOutlined: true,
          title: (Constants.REQUEST_MAPPING_TYPE[type]?.title || type) + ' • KPI',
          subtitle: Constants.REQUEST_MAPPING_TYPE[type]?.subtitle
        });
        let period: Period = getDefaultTodayPeriod();
        if (v.queryParams.start && v.queryParams.end) {
          period = new IPeriod(new Date(v.queryParams.start), new Date(v.queryParams.end));
        } else if (v.queryParams.step && v.queryParams.from) {
          period = new IStepFrom(Number(v.queryParams.step), Number(v.queryParams.from));
        } else if (v.queryParams.step) {
          period = new IStep(Number(v.queryParams.step));
        }
        let hosts: string[] = [];
        if (v.queryParams.host) {
          if (Array.isArray(v.queryParams.host)) {
            hosts = v.queryParams.host;
          } else {
            hosts = [v.queryParams.host];
          }
        }
        this.params.queryParams = new QueryParams(period, v.queryParams.namespace || app.defaultNamespace, undefined, hosts)
        const instanceType = v.queryParams.instanceType;
        if(instanceType){
          this.params.queryParams.optional = { instanceType };
        }
        this.filterForm.controls.instanceType.setValue(instanceType, { emitEvent: false });
        this.patchDateValue(this.params.queryParams.period.start, toDisplayedPeriodEnd(this.params.queryParams.period.end));
        this.getHosts();
        if(type) {
          const componentType = this._componentResolver.resolveComponent(type);
          this.loadComponent(componentType);
        }
        this._location.replaceState(`${this._router.url.split('?')[0]}?${this.params.queryParams.buildPath()}`);
      }
    });
  }

  ngOnDestroy() {
    if(this.hostSubscription) {
      this.hostSubscription.unsubscribe();
    }
    this._pageTitleService.clear();
  }

  patchDateValue(start: Date, end: Date) {
    this.filterForm.controls.dateRange.patchValue({
      start: start,
      end: end
    }, {emitEvent: false});
  }

  private loadComponent(componentType: any): void {
    this._viewContainerRef.clear();
    let componentRef = this._viewContainerRef.createComponent(componentType);
    componentRef.setInput('queryParams', this.params.queryParams);
  }

  getHosts(){
    if (!this.params.type || !this.params.queryParams) return;
    if(this.hostSubscription){
      this.hostSubscription.unsubscribe();
    }
    this.nameDataList = [];
    this.serverNameIsLoading = true;
    this.hostSubscription = this.serviceType[this.params.type].service.getHost(this.params.type, { namespace: this.params.queryParams.namespace, start: this.params.queryParams.period.start.toISOString(), end: this.params.queryParams.period.end.toISOString()})
        .pipe(finalize(()=> this.serverNameIsLoading = false))
        .subscribe({
          next: (res: any[]) => {
            this.nameDataList = res;
            this.patchHostValue(this.params.queryParams?.hosts || []);
          }, error: (e: any) => {
            console.log(e)
          }
        });
  }

  patchHostValue(hosts: any[]) {
    this.filterForm.patchValue({
      host: hosts
    },{ emitEvent: false })
  }

  search(event: MouseEvent){
    if(this.filterForm.valid) {
      const start = this.filterForm.controls.dateRange.getRawValue().start;
      const end = this.filterForm.controls.dateRange.getRawValue().end;
      this.params.queryParams.period = new IPeriod(start, new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1));
      this.params.queryParams.hosts = this.filterForm.controls.host.value;
      this.params.queryParams.optional = { instanceType: this.filterForm.controls.instanceType.value }
      this._router.navigateOnClick(event, [], {
        relativeTo: this._activatedRoute,
        queryParams: this.params.queryParams.buildParams()
      });
    }
  }

  protected readonly KPI_PERIOD_QUICK_RANGES = KPI_PERIOD_QUICK_RANGES;
}

