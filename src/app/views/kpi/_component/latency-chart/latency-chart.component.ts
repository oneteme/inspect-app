import {Component} from "@angular/core";
import {BaseChartComponent} from "../base-chart/base-chart.component";

@Component({
  selector: 'latency-chart',
  templateUrl: './latency-chart.component.html',
  styleUrls: ['./latency-chart.component.scss']
})
export class LatencyChartComponent extends BaseChartComponent {}
