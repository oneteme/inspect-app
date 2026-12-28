import {Component, Input} from "@angular/core";
import {
  DEFAULT_PERIOD_QUICK_RANGES,
  getDefaultStep,
  getQuickRangeStep,
  PeriodQuickRange,
  toDisplayedPeriodEnd
} from "../../../period-filter";
import {FormControl, FormGroup} from "@angular/forms";

@Component({
  selector: 'app-period-date-range',
  templateUrl: './period-date-range.component.html',
  styleUrls: ['./period-date-range.component.scss']
})
export class PeriodDateRangeComponent {

  @Input({required: true}) formGroup: FormGroup<{start: FormControl<Date | null>, end: FormControl<Date | null>, fromNow: FormControl<boolean>}>;
  @Input() periodQuickRanges: ReadonlyArray<{ value: PeriodQuickRange; label: string }> = DEFAULT_PERIOD_QUICK_RANGES;

  resetPeriod(): void {
    const defaultPeriod = getDefaultStep();
    this.patchDateValue(defaultPeriod.start, toDisplayedPeriodEnd(defaultPeriod.end), true);
  }

  patchDateValue(start: Date, end: Date, fromNow: boolean) {
    this.formGroup.patchValue({
      start: start,
      end: end,
      fromNow: fromNow
    }, { emitEvent: false });
  }

  applyQuickRange(range: PeriodQuickRange): void {
    let period = getQuickRangeStep(range);
    this.patchDateValue(period.start, toDisplayedPeriodEnd(period.end), true);
  }

  onManualChange(): void {
    if(this.formGroup.valid) {
      this.formGroup.controls.fromNow?.setValue(false, {emitEvent: false});
    }
  }
}