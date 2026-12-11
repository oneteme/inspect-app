import {NgModule} from '@angular/core';
import {CommonModule} from '@angular/common';
import {MaterialModule} from './material/material.module';
import {FilterRowPipe} from './pipe/filter-row.pipe';
import {FormsModule, ReactiveFormsModule} from '@angular/forms';
import {DurationPipe} from './pipe/duration.pipe';
import {SizePipe} from './pipe/size.pipe';
import {TitleCasePipe} from "./pipe/title-case.pipe";
import {ExceptionTypePipe} from "./pipe/exception-type.pipe";
import {TruncStringPipe} from "./pipe/trunc-string.pipe";
import {TimelineComponent} from "./_component/timeline/timeline.component";
import {TypeColumnFormatPipe} from "./pipe/type-column-format";
import {StacktraceDialogComponent} from './_component/exception-display/stacktrace-dialog/stacktrace-dialog.component';
import {VersionBadgeComponent} from "./_component/version-badge/version-badge.component";
import {StatusIndicatorComponent} from "./_component/status-indicator/status-indicator.component";
import {ServerCardComponent} from "./_component/server-card/server-card.component";
import {BranchChipComponent} from "./_component/branch-hash-badge/branch-chip.component";
import {JqtCellDefDirective, TableComponent} from "@oneteme/jquery-table";
import {TimelineComponent as JqueryTimelineComponent} from "@oneteme/jquery-timeline";
import {StageTableComponent} from "./_component/table/stage-table/stage-table.component";
import {PulseComponent} from "./_component/pulse/pulse.component";
import {PulseDialogComponent} from "./_component/pulse/dialog/pulse-dialog.component";
import {EmptyStateComponent} from "./_component/empty-state/empty-state.component";
import {ExceptionsTableComponent} from "./_component/table/exceptions-table/exceptions-table.component";
import {ConfigDialogComponent} from './_component/config-dialog/config-dialog.component';
import {PagePanelComponent} from './_component/page-panel/page-panel.component';

import {SessionTimelineComponent} from './_component/session-timeline/session-timeline.component';
import {VerticalTabsComponent} from './_component/vertical-tabs/vertical-tabs.component';
import {NumberFormatterPipe} from './pipe/number.pipe';
import {DateAdapter, MAT_DATE_FORMATS} from "@angular/material/core";
import {CustomDateAdapter} from "./material/custom-date-adapter";
import {MAT_DATE_RANGE_SELECTION_STRATEGY} from "@angular/material/datepicker";
import {CustomDateRangeSelectionStrategy} from "./material/custom-date-range-selection-strategy";
export const MY_DATE_FORMATS = {
  parse: {
    dateInput: 'MM/YYYY',
  },
  display: {
    dateInput: {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric"
    }
  }
};

@NgModule({
  imports: [
    CommonModule,
    MaterialModule,
    FormsModule,
    ReactiveFormsModule,
    TableComponent,
    JqtCellDefDirective,
    JqueryTimelineComponent
  ],
  declarations: [
    FilterRowPipe,
    DurationPipe,
    SizePipe,
    TitleCasePipe,
    ExceptionTypePipe,
    TruncStringPipe,
    TypeColumnFormatPipe,
    NumberFormatterPipe,
    TimelineComponent,
    StacktraceDialogComponent,
    VersionBadgeComponent,
    BranchChipComponent,
    StatusIndicatorComponent,
    ServerCardComponent,
    StageTableComponent,
    PulseComponent,
    PulseDialogComponent,
    EmptyStateComponent,
    ExceptionsTableComponent,
    ConfigDialogComponent,
    PagePanelComponent,
    SessionTimelineComponent,
    VerticalTabsComponent
  ],
  exports: [
    MaterialModule,
    DurationPipe,
    SizePipe,
    TitleCasePipe,
    ExceptionTypePipe,
    TruncStringPipe,
    TypeColumnFormatPipe,
    NumberFormatterPipe,
    TimelineComponent,
    VersionBadgeComponent,
    BranchChipComponent,
    StatusIndicatorComponent,
    ServerCardComponent,
    TableComponent,
    JqtCellDefDirective,
    StageTableComponent,
    PulseDialogComponent,
    EmptyStateComponent,
    ExceptionsTableComponent,
    ConfigDialogComponent,
    PagePanelComponent,
    SessionTimelineComponent,
    VerticalTabsComponent
  ],
  providers: [
    { provide: DateAdapter, useClass: CustomDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: MY_DATE_FORMATS },
    { provide: MAT_DATE_RANGE_SELECTION_STRATEGY, useClass: CustomDateRangeSelectionStrategy }
  ]
})
export class SharedModule { }
