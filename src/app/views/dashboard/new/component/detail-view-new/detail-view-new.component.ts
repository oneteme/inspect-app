import {Component, EventEmitter, Input, Output, ViewEncapsulation} from "@angular/core";
import {ChartProvider, field} from "@oneteme/jquery-core";
import {Constants, EVENT_LOG, EVENT_USER, STATUS} from "../../../../constants";
import {SummaryOverview} from "../../dashboard-new.component";
import {Observable} from "rxjs";
import {SerieProvider} from "@oneteme/jquery-core/lib/jquery-core.model";

@Component({
  selector: 'dashboard-detail-view-new',
  templateUrl: './detail-view-new.component.html',
  styleUrls: ['./detail-view-new.component.scss'],
})
export class DashboardDetailViewNewComponent {

  protected readonly LABELS_CHART = {
    ...STATUS,
    ...EVENT_LOG,
    ...EVENT_USER
  };

  protected readonly LABELS_SUMMARY = {
    'session': Constants.MAPPING_TYPE,
    'request': Constants.REQUEST_MAPPING_TYPE,
    'event': Constants.MAPPING_TYPE
  };

  readonly CHART_CONFIG: ChartProvider<string, number> = {
    continue: true,
    series: [],
    options: {
      backgroundColor: 'transparent',
      grid: { top: 16, bottom: 48, left: 8, right: 16, containLabel: true },
      xAxis: {
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { rotate: 30, overflow: 'truncate', width: 120, fontSize: 11, interval: 'auto' }
      },
      yAxis: {
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: '#f1f5f9', type: 'dashed' } },
        axisLabel: { fontSize: 11, color: '#94a3b8' }
      },
      tooltip: {
        borderRadius: 10,
        borderWidth: 0,
        backgroundColor: 'rgba(15,23,42,0.88)',
        textStyle: { color: '#f1f5f9', fontSize: 12, whiteSpace: 'normal', width: 300 },
        confine: true
      }
    }
  };
  _selectedSummary: SummaryOverview;
  _selectedSummaryGrouped: {label: string, count: number, totalCount: number}[] = [];
  _chartData: {date: string; year: number; [key: string]: string | number}[];

  @Input() isLoading: boolean;
  @Input() set selectedSummary(value: SummaryOverview) {
    this._selectedSummary = value;
    this._selectedSummaryGrouped = this.groupByType(value.data);
    this.CHART_CONFIG.series = this._buildSeries(value.data);
    this._chartData = this._pivot(value.data);

    console.log(this._chartData, this.CHART_CONFIG.series, value)
  };
  @Output() onNavigateSearch = new EventEmitter<{event: MouseEvent; row: {category: string, type: string, label: string} }>();

  private groupByType(value: {date: string, year: number, label: string, count: number}[]): {label: string, count: number, totalCount: number}[] {
    if (!value.length) return [];

    const grouped = new Map<string, number>();
    let totalCount = 0;
    for (const {label, count} of value) {
      grouped.set(label, (grouped.get(label) ?? 0) + count);
      totalCount += count;
    }
    return Array.from(grouped, ([label, count]) => ({label, count, totalCount})).sort((a, b) => b.count - a.count);
  }

  _pivot(res: {date: string, year: number, label: string, count: number}[]): {date: string; year: number; [key: string]: string | number}[] {
    const labels = [...new Set(res.map(row => row.label))];
    const grouped = new Map<string, {date: string; year: number; [key: string]: string | number}>();
    for (const {date, year, label, count} of res) {
      const key = JSON.stringify([year, date]);
      let row = grouped.get(key);

      if (!row) {
        row = {date, year};
        labels.forEach(item => row[`count_${item}`] = 0);
        grouped.set(key, row);
      }

      const countKey = `count_${label}`;
      row[countKey] = Number(row[countKey]) + count;
    }

    return [...grouped.values()];
  }

  _buildSeries(res: {date: string, year: number, label: string, count: number}[]): SerieProvider<string, number>[] {
    const labels = [...new Set(res.map(row => row.label))].sort();

    return labels.map(label => ({
      name: this.LABELS_CHART[label].label,
      data: {
        x: field('date'),
        y: field(`count_${label}`)
      },
      color: this.LABELS_CHART[label].color
    }));
  }
}