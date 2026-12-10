import {Component, Inject} from "@angular/core";
import {MAT_DIALOG_DATA} from "@angular/material/dialog";

@Component({
  templateUrl: './additional-properties-dialog.component.html',
  styles: [`.dialog-table { display: flex; flex-direction: column; height: 60vh; min-width: min(640px, 80vw); }`]
})
export class AdditionalPropertiesDialogComponent {
  readonly rows: { key: string; value: any }[];

  constructor(@Inject(MAT_DIALOG_DATA) public data: { version: string, additionalProperties: Record<string, unknown> }) {
    this.rows = Object.entries(data.additionalProperties ?? {}).map(([key, value]) => ({
      key,
      value: typeof value === 'object' ? JSON.stringify(value, null, 2) : value
    }));
  }
}
