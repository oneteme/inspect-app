import {BrowserModule} from '@angular/platform-browser';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {APP_INITIALIZER, inject, LOCALE_ID, NgModule} from '@angular/core';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  Params,
  Route,
  Router,
  RouterModule,
  RouterStateSnapshot
} from '@angular/router';
import {AppComponent} from './app.component';

import {ViewsModule} from './views/views.module';
import {SharedModule} from './shared/shared.module';

import {HTTP_INTERCEPTORS, HttpClientModule} from '@angular/common/http';

import {DatePipe, DecimalPipe, I18nPluralPipe, registerLocaleData} from '@angular/common';
import localeFr from '@angular/common/locales/fr';
import {SearchRestView} from "./views/search/session/rest/search-rest.view";
import {DetailSessionRestView} from "./views/detail/session/rest/detail-session-rest.view";
import {SearchMainView} from "./views/search/session/main/search-main.view";
import {DetailSessionMainView} from "./views/detail/session/main/detail-session-main.view";
import {EnvRouter} from "./service/router.service";
import {DurationPipe} from "./shared/pipe/duration.pipe";
import {ArchitectureView} from "./views/architecture/architecture.view";
import {TreeView} from './views/tree/tree.view';
import {SizePipe} from "./shared/pipe/size.pipe";
import {Interceptor} from "./shared/interceptor/interceptor";
import {SearchRequestView} from "./views/search/request/search-request.view";
import {Constants} from "./views/constants";
import {DetailRequestView} from "./views/detail/request/detail-request.view";
import {NavbarComponent} from './components/navbar/navbar.component';
import {AboutDialogComponent} from './components/about/about-dialog.component';
import {AddEnvironmentDialogComponent} from './components/environment/add-environment-dialog.component';
import {InstancesView} from "./views/instances/instances.view";
import {SupervisionView} from "./views/supervision/supervision.view";
import {DiagnosticView} from "./views/diagnostic/diagnostic.view";
import {RequestKpiView} from "./views/kpi/request/request-kpi.view";
import {SessionKpiView} from "./views/kpi/session/session-kpi.view";
import {CompareView} from "./views/compare/compare.view";
import {AuthService} from "./auth/auth.service";
import {authGuard} from "./auth/auth.guard";
import {OAuthModule} from "angular-oauth2-oidc";
import {AuthInterceptor} from "./auth/auth.interceptor";
import {UserFlowView} from "./views/user-flow/user-flow.view";
import {SearchMainEventView} from "./views/search/event/main/search-main-event.view";
import {NgCollectorModule} from "@oneteme/inspect-ng-collector";
import {app, environment} from "../environments/environment";
import {DashboardView} from "./views/dashboard/dashboard.view";

const InspectNgCollectorModule = NgCollectorModule.forRoot(environment.inspect);
registerLocaleData(localeFr, 'fr-FR');

export function initializeAuth(authService: AuthService) {
  return () => authService.init();
}

export const defaultParamsGuard = (defaults: Params): CanActivateFn => (route, state) => {
  const router = inject(Router);
  const missing = Object.keys(defaults).some(k => !(k in route.queryParams));
  if (!missing) return true;
  const tree = router.parseUrl(state.url);
  tree.queryParams = { ...defaults, ...route.queryParams };
  return tree;
};

const routes: Route[] = [
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      {
        path: 'request', children: [
          {
            path: ':type',
            children: [
              {
                path: '',
                component: SearchRequestView,
                title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => Constants.REQUEST_MAPPING_TYPE[route.paramMap.get('type')].title + ' • Suivi',
              },
              {
                path: ':id_request',
                children: [
                  {
                    path: '',
                    component: DetailRequestView,
                    title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
                      return Constants.REQUEST_MAPPING_TYPE[route.paramMap.get('type')].title + ' • Détail'
                    }
                  },
                  {
                    path: 'compare',
                    component: CompareView,
                    title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
                      return Constants.REQUEST_MAPPING_TYPE[route.paramMap.get('type')].title + ' • Décryptage du flux';
                    }
                  }
                ]
              }
            ]
          },
          { path: '**', pathMatch: 'full', redirectTo: `/request/rest` }
        ]
      },
      {
        path: 'session', children: [
          {
            path: 'rest',
            children: [
              {
                path: '',
                component: SearchRestView,
                title: Constants.MAPPING_TYPE['rest'].title + ' • Suivi'
              },
              {
                path: ':id_session',
                children: [
                  {
                    path: '',
                    component: DetailSessionRestView,
                    title: Constants.MAPPING_TYPE['rest'].title + ' • Détail'
                  },
                  {
                    path: 'tree',
                    data: { type: 'rest' },
                    component: TreeView,
                    title: Constants.MAPPING_TYPE['rest'].title + ' • Arbre d\'Appels'
                  },
                  {
                    path: 'compare',
                    component: CompareView,
                    title: Constants.MAPPING_TYPE['rest'].title + ' • Décryptage du flux'
                  },
                  { path: '**', pathMatch: 'full', redirectTo: `/session/rest/:id_session` }
                ]
              },
              { path: '**', pathMatch: 'full', redirectTo: `/session/rest` }
            ]
          },
          {
            path: ':type_main',
            children: [
              {
                path: '',
                component: SearchMainView,
                title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
                  return Constants.MAPPING_TYPE[route.paramMap.get('type_main')].title + ' • Suivi';
                }
              },
              {
                path: ':id_session',
                children: [
                  {
                    path: '',
                    component: DetailSessionMainView,
                    title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
                      return Constants.MAPPING_TYPE[route.paramMap.get('type_main')].title + ' • Détail';
                    }
                  },
                  {
                    path: 'tree',
                    data: { type: 'main' },
                    component: TreeView,
                    title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
                      return 'Arbre d\'Appels'; // TODO ajouter le type dans le titre
                    }
                  },
                  { path: '**', pathMatch: 'full', redirectTo: `/main/:type_main/:id_session` }
                ]
              },
              { path: '**', pathMatch: 'full', redirectTo: `/main/:type_main` }
            ]
          },
          { path: '**', pathMatch: 'full', redirectTo: `/session/rest` }
        ]
      },
      {
        path: 'event',
        children: [
          {
            title: 'Logs Applicatifs',
            path: 'log',
            component: SearchMainEventView,
            data: { isLogRoute: true }
          },
          {
            title: 'Actions Utilisateur',
            path: 'user',
            component: SearchMainEventView,
            data: { isLogRoute: false }
          }
        ]
      },
      {
        path: 'web/history/:address',
        component: UserFlowView,
        title: 'Parcours Utilisateur • Historique'
      },
      {
        path: 'home',
        component: DashboardView,
        title: 'Tableau de bord',
        canActivate: [defaultParamsGuard({namespace: app.defaultNamespace, step: app.defaultStep})]
      },
      {
        path: 'architecture',
        component: ArchitectureView,
        title: Constants.MAPPING_TYPE['architecture'].title,
        canActivate: [defaultParamsGuard({namespace: app.defaultNamespace, step: app.defaultStep})]
      },
      {
        path: 'diagnostic',
        component: DiagnosticView,
        title: 'Diagnostic',
        canActivate: [defaultParamsGuard({namespace: app.defaultNamespace, step: app.defaultStep})]
      },
      {
        path: 'instances',
        component: InstancesView,
        title: 'Instances • Suivi'
      },
      {
        path: 'supervision/:app',
        component: SupervisionView,
        title: 'Instances • Supervision'
      },
      {
        path: 'kpi/request/:request_type',
        component: RequestKpiView,
        title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
          return Constants.REQUEST_MAPPING_TYPE[route.paramMap.get('request_type')].title + ' • KPI';
        }
      },
      {
        path: 'kpi/session/:session_type',
        component: SessionKpiView,
        title: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
          return Constants.MAPPING_TYPE[route.paramMap.get('session_type')].title + ' • KPI';
        }
      },
      { path: '**', pathMatch: 'full', redirectTo: `/home` }
    ]
  }
];

@NgModule({
  imports: [
    BrowserModule,
    BrowserAnimationsModule,
    RouterModule.forRoot(routes, { useHash: true }),
    InspectNgCollectorModule,
    FormsModule,
    HttpClientModule,
    ReactiveFormsModule,
    SharedModule,
    ViewsModule,
    OAuthModule.forRoot()
  ],
  declarations: [
    AppComponent,
    NavbarComponent,
    AboutDialogComponent,
    AddEnvironmentDialogComponent
  ],
  providers: [
    SizePipe,
    DatePipe,
    DecimalPipe,
    DurationPipe,
    I18nPluralPipe,
    EnvRouter,
    { provide: LOCALE_ID, useValue: 'fr-FR' },
    {
      provide: APP_INITIALIZER,
      useFactory: initializeAuth,
      deps: [AuthService],
      multi: true
    },
    { provide: HTTP_INTERCEPTORS, useClass: Interceptor, multi: true },
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }

  ],
  bootstrap: [AppComponent]
})
export class AppModule {

}
