import {Component, EventEmitter, inject, Input, OnChanges, Output, SimpleChanges} from "@angular/core";
import {DomSanitizer} from "@angular/platform-browser";
import {MatIconRegistry} from "@angular/material/icon";
import {EnvRouter} from "../../../../service/router.service";
import {MainSessionView, RestSessionView} from "../../../../model/request.model";
import {ExceptionInfo, InstanceEnvironment, SessionEvent} from "../../../../model/trace.model";
import {Constants} from "../../../constants";
import {RestRequestService} from "../../../../service/jquery/rest-request.service";
import {DatabaseRequestService} from "../../../../service/jquery/database-request.service";
import {FtpRequestService} from "../../../../service/jquery/ftp-request.service";
import {SmtpRequestService} from "../../../../service/jquery/smtp-request.service";
import {LdapRequestService} from "../../../../service/jquery/ldap-request.service";
import {LocalRequestService} from "../../../../service/jquery/local-request.service";
import {TabData} from "../../../../shared/_component/vertical-tabs/vertical-tabs.component";

export type SessionRequestType = 'rest' | 'database' | 'ftp' | 'smtp' | 'ldap' | 'local';

@Component({
  selector: 'detail-session',
  templateUrl: './detail-session.component.html',
  styleUrls: ['./detail-session.component.scss']
})
export class DetailSessionComponent implements OnChanges {
  private readonly _router: EnvRouter = inject(EnvRouter);
  private readonly _restRequestService = inject(RestRequestService);
  private readonly _databaseRequestService = inject(DatabaseRequestService);
  private readonly _ftpRequestService = inject(FtpRequestService);
  private readonly _smtpRequestService = inject(SmtpRequestService);
  private readonly _ldapRequestService = inject(LdapRequestService);
  private readonly _localRequestService = inject(LocalRequestService);

  constructor() {
    inject(MatIconRegistry).addSvgIcon('local-code', inject(DomSanitizer).bypassSecurityTrustResourceUrl('./assets/local-code.svg'));
  }

  /** Émis à chaque chargement de colonnes lazy, pour que la vue parente les réinjecte dans la requête de base. */
  @Output() lazyColumnsRequested = new EventEmitter<{ type: SessionRequestType, columns: string[] }>();

  readonly restLazyLoader = (columns: string[]) => {
    this.lazyColumnsRequested.emit({ type: 'rest', columns });
    return this._restRequestService.getRequestList({'join': 'instance', 'parent.eq': this.session.id}, columns);
  };
  readonly databaseLazyLoader = (columns: string[]) => {
    this.lazyColumnsRequested.emit({ type: 'database', columns });
    return this._databaseRequestService.getRequestList({'join': 'instance', 'parent.eq': this.session.id}, columns);
  };
  readonly ftpLazyLoader = (columns: string[]) => {
    this.lazyColumnsRequested.emit({ type: 'ftp', columns });
    return this._ftpRequestService.getRequestList({'join': 'instance', 'parent.eq': this.session.id}, columns);
  };
  readonly smtpLazyLoader = (columns: string[]) => {
    this.lazyColumnsRequested.emit({ type: 'smtp', columns });
    return this._smtpRequestService.getRequestList({'join': 'instance', 'parent.eq': this.session.id}, columns);
  };
  readonly ldapLazyLoader = (columns: string[]) => {
    this.lazyColumnsRequested.emit({ type: 'ldap', columns });
    return this._ldapRequestService.getRequestList({'join': 'instance', 'parent.eq': this.session.id}, columns);
  };
  readonly localLazyLoader = (columns: string[]) => {
    this.lazyColumnsRequested.emit({ type: 'local', columns });
    return this._localRequestService.getRequestList({'join': 'instance', 'parent.eq': this.session.id}, columns);
  };

  @Input() session: MainSessionView | RestSessionView;
  @Input() completedSession: MainSessionView | RestSessionView;
  @Input() instance: InstanceEnvironment;
  @Input() isLoading: boolean;
  tabs: TabData[] = [];
  selectedTabIndex: number = 0;

  get sessionEvents(): SessionEvent[] {
    return this.session.sessionEvents;
  }

  get sessionExceptions(): ExceptionInfo[] {
    return this.session.exceptions;
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['completedSession'] && this.session) {
      this.initTabs();
    }
  }

  initTabs() {
    this.tabs = [
      {
        label: 'LOCAL',
        icon: '',
        svgIcon: 'local-code',
        count: this.session.localRequests?.length || 0,
        visible: (this.session.requestsMask & 1) > 0,
        type: 'local',
        hasError: this.hasLocalErrors(),
        errorCount: this.getLocalErrorCount()
      },
      {
        label: 'JDBC',
        icon: Constants.REQUEST_MAPPING_TYPE['jdbc'].icon,
        count: this.session.databaseRequests?.length || 0,
        visible: (this.session.requestsMask & 2) > 0,
        type: 'database',
        hasError: this.hasDatabaseErrors(),
        errorCount: this.getDatabaseErrorCount()
      },
      {
        label: 'REST',
        icon: Constants.REQUEST_MAPPING_TYPE['rest'].icon,
        count: this.session.restRequests?.length || 0,
        visible: (this.session.requestsMask & 4) > 0,
        type: 'rest',
        hasError: this.hasRestErrors(),
        errorCount: this.getRestErrorCount()
      },
      {
        label: 'FTP',
        icon: Constants.REQUEST_MAPPING_TYPE['ftp'].icon,
        count: this.session.ftpRequests?.length || 0,
        visible: (this.session.requestsMask & 8) > 0,
        type: 'ftp',
        hasError: this.hasFtpErrors(),
        errorCount: this.getFtpErrorCount()
      },
      {
        label: 'SMTP',
        icon: Constants.REQUEST_MAPPING_TYPE['smtp'].icon,
        count: this.session.mailRequests?.length || 0,
        visible: (this.session.requestsMask & 16) > 0,
        type: 'smtp',
        hasError: this.hasSmtpErrors(),
        errorCount: this.getSmtpErrorCount()
      },
      {
        label: 'LDAP',
        icon: Constants.REQUEST_MAPPING_TYPE['ldap'].icon,
        count: this.session.ldapRequests?.length || 0,
        visible: (this.session.requestsMask & 32) > 0,
        type: 'ldap',
        hasError: this.hasLdapErrors(),
        errorCount: this.getLdapErrorCount()
      },
      {
        label: 'Événements',
        icon: Constants.MAPPING_TYPE['event'].icon,
        count: (this.sessionEvents?.length ?? 0) + (this.sessionExceptions?.length ?? 0),
        visible: this.sessionEvents?.length > 0 || this.sessionExceptions?.length > 0,
        type: 'action',
        hasError: this.sessionExceptions?.length > 0,
        errorCount: this.sessionExceptions?.length || 0
      },
      {
        label: 'Stages',
        icon: 'view_object_track',
        count: 0,
        visible: !!this.session['httpSessionStages']?.length,
        type: 'stage',
        hasError: false,
        errorCount: 0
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

    // Sélectionner le premier onglet visible
    const firstVisibleIndex = this.tabs.findIndex(tab => tab.visible);
    if (firstVisibleIndex !== -1) {
      this.selectedTabIndex = firstVisibleIndex;
    }
  }

  // Méthodes pour calculer les erreurs
  private hasRestErrors(): boolean {
    return this.session.restRequests?.some(req => req.status >= 400 || req.status < 100) || false;
  }

  private getRestErrorCount(): number {
    return this.session.restRequests?.filter(req => req.status >= 400 || req.status < 100).length || 0;
  }

  private hasLocalErrors(): boolean {
    return this.session.localRequests?.some(req => req.status >= 400 || req.status < 100) || false;
  }

  private getLocalErrorCount(): number {
    return this.session.localRequests?.filter(req => req.status >= 400 || req.status < 100).length || 0;
  }

  private hasFtpErrors(): boolean {
    return this.session.ftpRequests?.some(req => req.status >= 400 || req.status < 100) || false;
  }

  private getFtpErrorCount(): number {
    return this.session.ftpRequests?.filter(req =>req.status >= 400 || req.status < 100).length || 0;
  }

  private hasSmtpErrors(): boolean {
    return this.session.mailRequests?.some(req => req.status >= 400 || req.status < 100) || false;
  }

  private getSmtpErrorCount(): number {
    return this.session.mailRequests?.filter(req => req.status >= 400 || req.status < 100).length || 0;
  }

  private hasLdapErrors(): boolean {
    return this.session.ldapRequests?.some(req => req.status >= 400 || req.status < 100) || false;
  }

  private getLdapErrorCount(): number {
    return this.session.ldapRequests?.filter(req => req.status >= 400 || req.status < 100).length || 0;
  }

  private hasDatabaseErrors(): boolean {
    return this.session.databaseRequests?.some(req =>req.status >= 400 || req.status < 100) || false;
  }

  private getDatabaseErrorCount(): number {
    return this.session.databaseRequests?.filter(req => req.status >= 400 || req.status < 100).length || 0;
  }

  selectedRemote(event: { event: MouseEvent, row: any }) {
    if (event.row) {
      this._router.navigateOnClick(event.event, ['/session', 'rest', event.row], { queryParams: { namespace: this.instance.namespace } });
    }
  }

  selectedRest(event: { event: MouseEvent, row: any }) {
    if (event.row) {
      this._router.navigateOnClick(event.event, ['/request', 'rest', event.row], {queryParams: {namespace: this.instance.namespace}});
    }
  }

  selectedFtp(event: { event: MouseEvent, row: any }) { // TODO finish this
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/ftp`, event.row], {
        queryParams: { namespace: this.instance.namespace }
      });
    }
  }

  selectedLdap(event: { event: MouseEvent, row: any }) { // TODO finish this
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/ldap`, event.row], {
        queryParams: { namespace: this.instance.namespace }
      });
    }
  }

  selectedSmtp(event: { event: MouseEvent, row: string }) { // TODO finish this
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/smtp`, event.row], {
        queryParams: { namespace: this.instance.namespace }
      });
    }
  }

  selectedQuery(event: { event: MouseEvent, row: string }) { // TODO finish this
    if (event.row) {
      this._router.navigateOnClick(event.event, [`/request/jdbc`, event.row], {
        queryParams: { namespace: this.instance.namespace }
      });
    }
  }
}
