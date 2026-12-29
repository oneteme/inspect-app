import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {RouterModule} from '@angular/router';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {BrowserModule} from '@angular/platform-browser';
import {BrowserAnimationsModule} from '@angular/platform-browser/animations';
import {SharedModule} from '../shared/shared.module';
import {ChartComponent} from "@oneteme/jquery-echarts";
import {OrganizerButtonModule, SlicePanelComponent} from "@oneteme/jquery-organizer";
import {TimelineComponent} from "@oneteme/jquery-timeline";
import {SearchRestView} from "./search/session/rest/search-rest.view";
import {SearchMainView} from "./search/session/main/search-main.view";
import {DetailSessionRestView} from "./detail/session/rest/detail-session-rest.view";
import {DetailSessionMainView} from "./detail/session/main/detail-session-main.view";
import {DetailDatabaseView} from "./detail/request/database/detail-database.view";
import {DetailFtpView} from "./detail/request/ftp/detail-ftp.view";
import {DetailLdapView} from "./detail/request/ldap/detail-ldap.view";
import {DetailSmtpView} from "./detail/request/smtp/detail-smtp.view";
import {DetailRestTableComponent} from "./detail/session/_component/rest-table/detail-rest-table.component";
import {DetailDatabaseTableComponent} from "./detail/session/_component/database-table/detail-database-table.component";
import {DetailFtpTableComponent} from "./detail/session/_component/ftp-table/detail-ftp-table.component";
import {DetailSmtpTableComponent} from "./detail/session/_component/smtp-table/detail-smtp-table.component";
import {DetailLdapTableComponent} from "./detail/session/_component/ldap-table/detail-ldap-table.component";
import {DetailSessionComponent} from "./detail/session/_component/detail-session.component";
import {TreeView} from "./tree/tree.view";
import {DashboardView} from "./dashboard/dashboard.view";
import {ArchitectureView} from "./architecture/architecture.view";
import {DetailLocalTableComponent} from "./detail/session/_component/local-table/detail-local-table.component";
import {CompactNumberPipe} from '../shared/pipe/number.pipe';
import {SearchRequestView} from "./search/request/search-request.view";
import {DetailTimelineComponent} from "./detail/session/_component/timeline/detail-timeline.component";
import {RequestTimelineComponent} from "./detail/request/_component/timeline/request-timeline.component";
import {DetailRequestView} from "./detail/request/detail-request.view";
import {DetailRestView} from "./detail/request/rest/detail-rest.view";
import {MailTableComponent} from "./detail/request/smtp/_component/mail-table/mail-table.component";
import {InstancesView} from "./instances/instances.view";
import {SupervisionView} from "./supervision/supervision.view";
import {InstancesTableComponent} from "./instances/component/instances-table/instances-table.component";
import {InstancesTimelineComponent} from "./supervision/component/instances-timeline/instances-timeline.component";
import {DiagnosticView} from "./diagnostic/diagnostic.view";
import {QddInspectView} from "./qdd-inspect/qdd-inspect.view";
import {DatabaseInfoDialogComponent} from "./diagnostic/component/database-info-dialog/database-info-dialog.component";
import {ParameterTableComponent} from "./instances/component/parameter-table/parameter-table.component";
import {AdditionalPropertiesDialogComponent} from "./instances/component/additional-properties-dialog/additional-properties-dialog.component";
import {InstanceTableComponent as DashboardInstanceTableComponent} from './dashboard/component/instance-table/instance-table.component';
import {DetailViewComponent} from './dashboard/component/detail-view/detail-view.component';
import {RequestKpiView} from "./kpi/request/request-kpi.view";
import {RestComponent as RequestRestComponent} from "./kpi/request/rest/rest.component";
import {RestComponent as SessionRestComponent} from "./kpi/session/rest/rest.component";
import {StatusChartComponent} from "./kpi/_component/status-chart/status-chart.component";
import {ChartMenuComponent} from "./kpi/_component/chart-menu/chart-menu.component";
import {LatencyChartComponent} from "./kpi/_component/latency-chart/latency-chart.component";
import {TableComponent} from "@oneteme/jquery-table";
import {JdbcComponent} from "./kpi/request/jdbc/jdbc.component";
import {FtpComponent} from "./kpi/request/ftp/ftp.component";
import {LdapComponent} from "./kpi/request/ldap/ldap.component";
import {SmtpComponent} from "./kpi/request/smtp/smtp.component";
import {SessionKpiView} from "./kpi/session/session-kpi.view";
import {ScheduleComponent} from "./kpi/session/schedule/schedule.component";
import {CommandChartComponent} from "./kpi/_component/command-chart/command-chart.component";
import {DependencyChartComponent} from "./kpi/_component/dependency-chart/dependency-chart.component";
import {MediaTypeChartComponent} from "./kpi/_component/media-type-chart/media-type-chart.component";
import {DependentChartComponent} from "./kpi/_component/dependent-chart/dependent-chart.component";
import {StartupComponent} from "./kpi/session/startup/startup.component";
import {CompareView} from "./compare/compare.view";
import {UserFlowView} from "./user-flow/user-flow.view";
import {SearchMainEventView} from "./search/event/main/search-main-event.view";
import {BrowserConfigModalComponent} from "../shared/_component/session-info-modal/browser-config-modal.component";

@NgModule({
  imports: [
    FormsModule,
    ReactiveFormsModule,
    CommonModule,
    RouterModule,
    BrowserModule,
    BrowserAnimationsModule,
    SharedModule,
    ChartComponent,
    SlicePanelComponent,
    TableComponent,
    OrganizerButtonModule,
    TimelineComponent
  ],
  declarations: [
    SearchRestView,
    SearchMainView,
    SearchMainEventView,
    DetailRequestView,
    DetailSessionRestView,
    DetailSessionMainView,
    DetailRestView,
    DetailDatabaseView,
    DetailFtpView,
    DetailLdapView,
    DetailSmtpView,
    DetailRestTableComponent,
    DetailDatabaseTableComponent,
    DetailFtpTableComponent,
    DetailSmtpTableComponent,
    DetailLdapTableComponent,
    DetailLocalTableComponent,
    DetailTimelineComponent,
    RequestTimelineComponent,
    DetailSessionComponent,
    ArchitectureView,
    TreeView,
    CompactNumberPipe,
    SearchRequestView,
    MailTableComponent,
    DiagnosticView,
    QddInspectView,
    InstanceComponent,
    DashboardInstanceTableComponent,
    ParameterTableComponent,
    AdditionalPropertiesDialogComponent,
    InstancesView,
    SupervisionView,
    InstancesTableComponent,
    InstancesTimelineComponent,
    DatabaseInfoDialogComponent,
    BrowserConfigModalComponent,
    DashboardView,
    DetailViewComponent,
    // New
    RequestKpiView,
    RequestRestComponent,
    SessionRestComponent,
    ScheduleComponent,
    StartupComponent,
    JdbcComponent,
    FtpComponent,
    LdapComponent,
    SmtpComponent,
    StatusChartComponent,
    LatencyChartComponent,
    ChartMenuComponent,
    SessionKpiView,
    CommandChartComponent,
    DependencyChartComponent,
    DependentChartComponent,
    MediaTypeChartComponent,
    CompareView,
    UserFlowView
  ]
})
export class ViewsModule { }
