import {Component} from "@angular/core";
import {BaseChartComponent} from "../base-chart/base-chart.component";

@Component({
  selector: 'performance-chart',
  templateUrl: './performance-chart.component.html',
  styleUrls: ['./performance-chart.component.scss']
})
export class PerformanceChartComponent extends BaseChartComponent {}
