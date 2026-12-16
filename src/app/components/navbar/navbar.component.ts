import { Component, inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { FormControl } from '@angular/forms';
import { ActivatedRoute, Params } from '@angular/router';
import { distinctUntilChanged, finalize, map, Subscription } from 'rxjs';
import { DomSanitizer } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { MatMenuTrigger } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { AboutDialogComponent } from '../about/about-dialog.component';
import { AddEnvironmentDialogComponent } from '../environment/add-environment-dialog.component';
import {app, auth} from 'src/environments/environment';
import { Constants } from '../../views/constants';
import { EnvRouter } from '../../service/router.service';
import { InstanceService } from '../../service/jquery/instance.service';
import { PageTitleService } from '../../service/page-title.service';
import { PagePanelService } from '../../service/page-panel.service';
import { DEFAULT_PERIOD_QUICK_RANGES, toDisplayedPeriodEnd } from '../../shared/period-filter';
import { DatePipe } from '@angular/common';
import { AuthService } from 'src/app/auth/auth.service';

interface SubNavItem {
  label: string;
  icon: string;
  id: string;
  route: string;
  kpiRoute?: string;
}

interface NavItem {
  label: string;
  icon: string;
  id: string;
  route?: string;
  kpiRoute?: string;
  children?: SubNavItem[];
}

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss']
})
export class NavbarComponent implements OnInit, OnDestroy {
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _service = inject(InstanceService);
  private readonly _envRouter = inject(EnvRouter);
  private readonly _panelSvc = inject(PagePanelService);
  readonly pageTitle$ = inject(PageTitleService).config$;
  readonly hasPanel$    = this._panelSvc.hasPanel$;
  readonly isPanelOpen$ = this._panelSvc.isOpen$;

  readonly periodLabel$ = this._activatedRoute.queryParams.pipe(
    map(params => this._buildPeriodLabel(params))
  );

  @ViewChild('mainTrigger') mainMenuTrigger: MatMenuTrigger;

  MAPPING_TYPE = Constants.MAPPING_TYPE;

  pageIdCopied = false;
  private _copyResetTimer: ReturnType<typeof setTimeout>;

  namespaces: string[] = [];
  namespace: FormControl<string> = new FormControl();
  isLoadingNamespace = false;
  subscriptions: Subscription[] = [];
  authEnabled = auth.enabled;

  readonly isFirefox = typeof navigator !== 'undefined' && /Firefox\//.test(navigator.userAgent);

  readonly navItems: NavItem[] = [
    {
      label: Constants.MAPPING_TYPE['request'].title,
      icon: Constants.MAPPING_TYPE['request'].icon,
      id: 'request',
      children: [
        { label: Constants.REQUEST_MAPPING_TYPE['rest'].title.replace(/^Flux\s+/i, ''), icon: Constants.REQUEST_MAPPING_TYPE['rest'].icon, id: 'rest', route: 'request/rest', kpiRoute: 'kpi/request/rest' },
        { label: Constants.REQUEST_MAPPING_TYPE['jdbc'].title.replace(/^Flux\s+/i, ''), icon: Constants.REQUEST_MAPPING_TYPE['jdbc'].icon, id: 'jdbc', route: 'request/jdbc', kpiRoute: 'kpi/request/jdbc' },
        { label: Constants.REQUEST_MAPPING_TYPE['ftp'].title.replace(/^Flux\s+/i, ''), icon: Constants.REQUEST_MAPPING_TYPE['ftp'].icon, id: 'ftp', route: 'request/ftp', kpiRoute: 'kpi/request/ftp' },
        { label: Constants.REQUEST_MAPPING_TYPE['smtp'].title.replace(/^Flux\s+/i, ''), icon: Constants.REQUEST_MAPPING_TYPE['smtp'].icon, id: 'smtp', route: 'request/smtp', kpiRoute: 'kpi/request/smtp' },
        { label: Constants.REQUEST_MAPPING_TYPE['ldap'].title.replace(/^Flux\s+/i, ''), icon: Constants.REQUEST_MAPPING_TYPE['ldap'].icon, id: 'ldap', route: 'request/ldap', kpiRoute: 'kpi/request/ldap' },
      ]
    },
    {
      label: Constants.MAPPING_TYPE['treatment'].title,
      icon: Constants.MAPPING_TYPE['treatment'].icon,
      id: 'treatment',
      children: [
        { label: Constants.MAPPING_TYPE['rest'].title, icon: Constants.MAPPING_TYPE['rest'].icon, id: 'rest', route: 'session/rest', kpiRoute: 'kpi/session/rest' },
        { label: Constants.MAPPING_TYPE['schedule'].title, icon: Constants.MAPPING_TYPE['schedule'].icon, id: 'schedule', route: 'session/schedule', kpiRoute: 'kpi/session/schedule' },
        { label: Constants.MAPPING_TYPE['test'].title, icon: Constants.MAPPING_TYPE['test'].icon, id: 'test', route: 'session/test' },
        { label: Constants.MAPPING_TYPE['startup'].title, icon: Constants.MAPPING_TYPE['startup'].icon, id: 'startup', route: 'session/startup', kpiRoute: 'kpi/session/startup' },
        { label: Constants.MAPPING_TYPE['view'].title, icon: Constants.MAPPING_TYPE['view'].icon, id: 'view', route: 'session/view' }
      ]
    },
    { label: Constants.MAPPING_TYPE['event'].title, icon: Constants.MAPPING_TYPE['event'].icon, id: 'event',
    children: [
      { label: Constants.MAPPING_TYPE['log'].title, icon: Constants.MAPPING_TYPE['log'].icon, id: 'log', route: 'event/log' },
      { label: Constants.MAPPING_TYPE['user'].title, icon: Constants.MAPPING_TYPE['user'].icon, id: 'user', route: 'event/user' },
    ]},
    { label: Constants.MAPPING_TYPE['instances'].title, icon: Constants.MAPPING_TYPE['instances'].icon, id: 'instances', route: 'instances' },
    { label: Constants.MAPPING_TYPE['architecture'].title, icon: Constants.MAPPING_TYPE['architecture'].icon, id: 'architecture', route: 'architecture'}
  ];

  private readonly _dialog = inject(MatDialog);

  private readonly _datePipe = inject(DatePipe);

  constructor(private authService: AuthService) {
    const iconRegistry = inject(MatIconRegistry);
    const sanitizer = inject(DomSanitizer);
    iconRegistry.addSvgIcon('github', sanitizer.bypassSecurityTrustResourceUrl('./assets/github.svg'));
  }

  openAbout(): void {
    (document.activeElement as HTMLElement)?.blur();
    this._dialog.open(AboutDialogComponent, { panelClass: 'about-dialog-panel' });
  }

  ngOnInit() {
    this.namespaces = [app.defaultNamespace];
    if (!localStorage.getItem('server')) {
      localStorage.setItem('server', app.host);
    }
    this.isLoadingNamespace = true;
    this.subscriptions.push(
      this._service.getNamespaces()
        .pipe(finalize(() => (this.isLoadingNamespace = false)))
        .subscribe({ next: res => { this.namespaces = res.map(r => r.namespace); } })
    );
    this.subscriptions.push(
      this.namespace.valueChanges
        .pipe(distinctUntilChanged((prev, curr) => prev === curr))
        .subscribe({
          next: value => {
            this._envRouter.navigate([], {
              queryParamsHandling: 'merge',
              queryParams: { namespace: value }
            });
          }
        })
    );
    this.subscriptions.push(
      this._activatedRoute.queryParams.subscribe({
        next: () => {
          const namespaceParam = this._activatedRoute.snapshot.queryParams['namespace'] || app.defaultNamespace;
          if (this.namespace.value !== namespaceParam) {
            this.namespace.setValue(namespaceParam, { emitEvent: false });
          }
        }
      })
    );
  }

  ngOnDestroy() {
    this.subscriptions.forEach(s => s.unsubscribe());
    clearTimeout(this._copyResetTimer);
  }

  gotoHome(event: MouseEvent) {
    this._envRouter.navigateOnClick(event, ['home'], { queryParams: this.buildNavigationQueryParams() });
  }

  selectNamespace(value: string) {
    this.namespace.setValue(value);
  }

  openAddNamespaceDialog(): void {
    this._dialog.open(AddEnvironmentDialogComponent).afterClosed().subscribe((namespace?: string) => {
      if (namespace && !this.namespaces.includes(namespace)) {
        this.namespaces = [...this.namespaces, namespace];
      }
      if (namespace) {
        this.selectNamespace(namespace);
      }
    });
  }

  navigateTo(event: MouseEvent, route: string) {
    this._envRouter.navigateOnClick(event, [route], { queryParams: this.buildNavigationQueryParams() });
  }

  navigateToSub(event: MouseEvent, _parent: NavItem, child: SubNavItem) {
    this._envRouter.navigateOnClick(event, [child.route], { queryParams: this.buildNavigationQueryParams() });
  }

  navigateToKpi(event: MouseEvent, kpiRoute: string) {
    this.mainMenuTrigger?.closeMenu();
    this._envRouter.navigateOnClick(event, [kpiRoute], { queryParams: this.buildNavigationQueryParams() });
  }

  private buildNavigationQueryParams(): Params {
    const currentQueryParams = this._activatedRoute.snapshot.queryParams;
    const queryParams: Params = { namespace: this.namespace.value };

    if (currentQueryParams.step && currentQueryParams.from) {
      queryParams.step = currentQueryParams.step;
      queryParams.from = currentQueryParams.from;
      return queryParams;
    }

    if (currentQueryParams.step) {
      queryParams.step = currentQueryParams.step;
      return queryParams;
    }

    if (currentQueryParams.start && currentQueryParams.end) {
      queryParams.start = currentQueryParams.start;
      queryParams.end = currentQueryParams.end;
      return queryParams;
    }

    return queryParams;
  }

  getEnvClass(env: string): string {
    const known = ['dev', 'ppd', 'prv', 'rec', 'pg', 'rcc'];
    const suffix = (env ?? '').split('-').pop()!.toLowerCase();
    return known.includes(suffix) ? suffix : 'other';
  }

  onFilterClick(): void { this._panelSvc.toggle(); }

  copyPageId(value: string): void {
    navigator.clipboard.writeText(value).then(() => {
      this.pageIdCopied = true;
      clearTimeout(this._copyResetTimer);
      this._copyResetTimer = setTimeout(() => this.pageIdCopied = false, 1500);
    }).catch(() => {
      this.pageIdCopied = false;
    });
  }

  private _buildPeriodLabel(params: Params): string | null {
    if (params['step']) {
      const stepMin = Number(params['step']);
      const found = DEFAULT_PERIOD_QUICK_RANGES.find(r => {
        const minuteMap: Record<string, number> = { '5m': 5, '15m': 15, '30m': 30, '1h': 60, '3h': 180, '6h': 360, '12h': 720, '24h': 1440, '2d': 2880, '7d': 10080 };
        return minuteMap[r.value] === stepMin;
      });
      if (found) return found.label;
      if (stepMin < 60) return `Dernières ${stepMin} min`;
      if (stepMin < 1440) {
        const h = stepMin / 60;
        return h === 1 ? 'Dernière 1 heure' : `Dernières ${h}h`;
      }
      return `Derniers ${stepMin / 1440}j`;
    }
    if (params['start'] && params['end']) {
      const start = new Date(params['start']);
      const end = toDisplayedPeriodEnd(new Date(params['end']));
      const fmt = (d: Date) => this._datePipe.transform(d, 'dd/MM/yyyy HH:mm') ?? '';
      return `${fmt(start)} – ${fmt(end)}`;
    }
    return null;
  }

  // Locale
  // private readonly mockUserData = {
  //   name: 'Jean Dupont',
  //   email: 'jean.dupont@example.com',
  //   sub: 'user-uuid-123456789',
  //   preferred_username: 'jdupont'
  // };

  getUserClaims(): any {
    // return this.mockUserData;
    return this.authService.getUserProfile() || {};
  }

  getUserInitials(): string {
    // return 'JD';
    const claims = this.getUserClaims();
    const name: string =  claims?.name || claims?.email || claims?.sub || '';
    if (!name) return '?';
    let parts = name.split(/[\s.@_-]/);
    return parts.length >= 2
      ? (parts[0][0] + parts[1][0]).toUpperCase()
      : name.substring(0, 2).toUpperCase();
  }

  getUserDisplayName(): string {
    // return 'JD89567';
    const claims = this.getUserClaims();
    return claims?.name || claims?.preferred_username || claims?.email || claims?.sub || 'Utilisateur';
  }

  getUserEmail(): string {
    // return 'jean.dupont@example.com';
    const claims = this.getUserClaims();
    return claims?.email || '';
  }

  openServerActivity(event: MouseEvent): void {
    this._envRouter.navigateOnClick(event, ['diagnostic'], {
      queryParams: {
        ...this.buildNavigationQueryParams(),
        namespace: this._activatedRoute.snapshot.queryParams.namespace || this.namespace.value || app.defaultNamespace
      }
    });
  }

  logout() {
    this.authService.logout();
  }

  protected readonly auth = auth;
}
