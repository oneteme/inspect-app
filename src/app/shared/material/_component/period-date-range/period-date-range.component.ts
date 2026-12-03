import {Component, Input} from "@angular/core";
import {
  DEFAULT_PERIOD_QUICK_RANGES,
  getDefaultTodayPeriod,
  getQuickRangeDates,
  getQuickRangeStep,
  isDefaultTodayPeriod, KpiPeriodQuickRange,
  PeriodQuickRange,
  toDisplayedPeriodEnd
} from "../../../period-filter";
import {IPeriod, IStep} from "../../../../model/conf.model";
import {FormControl, FormGroup} from "@angular/forms";

@Component({
  selector: 'app-period-date-range',
  templateUrl: './period-date-range.component.html',
  styleUrls: ['./period-date-range.component.scss']
})
export class PeriodDateRangeComponent {

  @Input({required: true}) formGroup: FormGroup<{start: FormControl<Date | null>, end: FormControl<Date | null>}>;
  @Input() periodQuickRanges: ReadonlyArray<{ value: string; label: string }> = DEFAULT_PERIOD_QUICK_RANGES;

  private lastCheck?: {start: number, end: number, day: number, result: boolean};

  // Appelée à chaque détection de changement : le résultat est mémoïsé sur (start, end, jour courant)
  isDefaultPeriod(): boolean {
    const {start, end} = this.formGroup.controls;
    if (!start.value || !end.value) {
      return false;
    }
    const startTime = start.value.getTime();
    const endTime = end.value.getTime();
    const day = new Date().setHours(0, 0, 0, 0);
    const last = this.lastCheck;
    if (last && last.start === startTime && last.end === endTime && last.day === day) {
      return last.result;
    }
    const result = isDefaultTodayPeriod(new IPeriod(start.value, end.value));
    this.lastCheck = {start: startTime, end: endTime, day, result};
    return result;
  }

  resetPeriod(): void {
    const defaultPeriod = getDefaultTodayPeriod();
    this.patchDateValue(defaultPeriod.start, toDisplayedPeriodEnd(defaultPeriod.end));
  }

  patchDateValue(start: Date, end: Date) {
    this.formGroup.patchValue({
      start: start,
      end: end
    }, { emitEvent: false });
  }

  applyQuickRange(range: PeriodQuickRange): void {
    let period: IPeriod | IStep;
    if (range === 'yesterday') {
      const dates = getQuickRangeDates(range);
      period = new IPeriod(dates.start, dates.end);
    } else {
      period = getQuickRangeStep(range);
    }
    this.patchDateValue(period.start, toDisplayedPeriodEnd(period.end));
  }
}