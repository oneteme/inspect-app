import {Component, Input} from "@angular/core";
import {BaseChartComponent} from "../base-chart/base-chart.component";

@Component({
  selector: 'status-chart',
  templateUrl: './status-chart.component.html',
  styleUrls: ['./status-chart.component.scss']
})
export class StatusChartComponent extends BaseChartComponent {
  @Input() title: string = "Disponibilité";
}
