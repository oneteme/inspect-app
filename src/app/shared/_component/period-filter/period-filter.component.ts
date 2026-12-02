import {Component, EventEmitter, Input, Output} from '@angular/core';
import {FormControl, FormGroup} from '@angular/forms';
import {IPeriod, Period} from '../../../model/conf.model';
import {
  getDefaultRelativePeriod,
  getQuickRangeDates,
  getQuickRangeStep,
  isDefaultRelativePeriod,
  PERIOD_QUICK_RANGES,
  PeriodQuickRange,
  toDisplayedPeriodEnd
} from '../../period-filter';

@Component({
  selector: 'app-period-filter',
  templateUrl: './period-filter.component.html',
  styles: [':host { display: contents; }']
})
export class PeriodFilterComponent {
  @Input({required: true}) dateRange: FormGroup<{
    start: FormControl<Date | null>;
    end: FormControl<Date | null>;
  }>;
  @Input() period?: Period;
  @Output() periodChange = new EventEmitter<Period>();

  readonly periodQuickRanges = PERIOD_QUICK_RANGES;

  isDefaultPeriod(): boolean {
    return isDefaultRelativePeriod(this.period);
  }

  onChangeStart(): void {
    this.dateRange.controls.end.updateValueAndValidity({onlySelf: true});
    const {start, end} = this.dateRange.getRawValue();
    this.periodChange.emit(new IPeriod(start, end));
  }

  onChangeEnd(): void {
    this.dateRange.controls.start.updateValueAndValidity({onlySelf: true});
    const {start, end} = this.dateRange.getRawValue();
    this.periodChange.emit(new IPeriod(start, end
      ? new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1)
      : null));
  }

  resetPeriod(): void {
    this.selectPeriod(getDefaultRelativePeriod());
  }

  applyQuickRange(range: PeriodQuickRange): void {
    if (range === 'yesterday') {
      const {start, end} = getQuickRangeDates(range);
      this.selectPeriod(new IPeriod(start, end));
    } else {
      this.selectPeriod(getQuickRangeStep(range));
    }
  }

  private selectPeriod(period: Period): void {
    this.periodChange.emit(period);
    this.dateRange.patchValue({
      start: period.start,
      end: toDisplayedPeriodEnd(period.end)
    }, {emitEvent: false});
  }
}
