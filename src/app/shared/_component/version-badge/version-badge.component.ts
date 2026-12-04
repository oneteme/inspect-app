import {Component, inject, Input} from "@angular/core";
import {InspectCollectorConfiguration, InstanceEnvironment} from "../../../model/trace.model";
import {ConfigDialogComponent} from "../config-dialog/config-dialog.component";
import {MatDialog} from "@angular/material/dialog";
import {finalize, Observable} from "rxjs";

@Component({
  selector: 'app-version-badge',
  template: `
    <div class="info-chip version-chip"
         *ngIf="version"
         [class.clickable]="configuration || configLoader"
         [class.loading]="isLoading"
         (click)="onClick($event)"
         [matTooltip]="collector || ''">
      <span class="chip-value" [style.color]="backgroundColor || null">{{ version }}</span>
    </div>
  `,
  styles: [`
    :host { display: contents; }

    .version-chip {
      border-color: #c8d8e8;
      background: #f0f4f8;
    }

    .version-chip.loading {
      opacity: .6;
      pointer-events: none;
    }
  `]
})
export class VersionBadgeComponent {
  private readonly _dialog = inject(MatDialog);

  @Input() backgroundColor: string;
  @Input() version: string;
  @Input() collector: string;
  @Input() name: string;
  @Input() configuration: InspectCollectorConfiguration;
  @Input() instance: InstanceEnvironment;
  // Chargement à la demande de la configuration quand elle n'est pas fournie
  @Input() configLoader?: (name: string) => Observable<InspectCollectorConfiguration | null>;

  isLoading = false;

  onClick(event: Event) {
    if (this.configuration) {
      this.openConfig(this.configuration, event);
    } else if (this.configLoader && !this.isLoading) {
      event.stopPropagation();
      this.isLoading = true;
      this.configLoader(this.name)
          .pipe(finalize(() => this.isLoading = false))
          .subscribe({
            next: config => {
              if (config) {
                this.configuration = config;
                this.openConfig(config, event);
              }
            }
          });
    }
  }

  openConfig(config: InspectCollectorConfiguration, event: any) {
    event.stopPropagation();
    this._dialog.open(ConfigDialogComponent, {
      data: { name: this.name, version: this.version, collector: this.collector, config: config }
    });
  }
}
