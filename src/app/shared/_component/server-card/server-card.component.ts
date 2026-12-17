import {Component, inject, Input} from "@angular/core";
import {ActivatedRoute, Params} from "@angular/router";
import {InstanceEnvironment} from "../../../model/trace.model";
import {InstanceTraceService} from "../../../service/jquery/instance-trace.service";
import {finalize} from "rxjs";
import {MatMenu} from "@angular/material/menu";
import {EnvRouter} from "../../../service/router.service";
import {DatePipe} from "@angular/common";
import {resolveInstanceStatus} from "../status-indicator/status-indicator.component";
import {BrowserConfigModalComponent} from "../session-info-modal/browser-config-modal.component";
import {MatDialog} from "@angular/material/dialog";
import {AdditionalPropertiesDialogComponent} from "../../../views/instances/component/additional-properties-dialog/additional-properties-dialog.component";
import {InstanceService} from "../../../service/jquery/instance.service";

@Component({
  selector: 'app-server-card',
  templateUrl: './server-card.component.html',
  styleUrls: ['./server-card.component.scss']
})
export class ServerCardComponent {
  private readonly _instanceTraceService = inject(InstanceTraceService);
  private readonly _instanceService = inject(InstanceService);
  private readonly _datePipe = inject(DatePipe);
  protected readonly _router: EnvRouter = inject(EnvRouter);
  private readonly _activatedRoute = inject(ActivatedRoute);
  private readonly _dialog = inject(MatDialog);

  date = new Date();
  _instance: InstanceEnvironment;
  _lastTrace: number;
  _isLoadingLastTrace: boolean = false;
  _status: {class: string, tooltip: string} | null = null;

  @Input() set instance(value: InstanceEnvironment) {
    if(value) {
      this._instance = value;
      this._isLoadingLastTrace = true;
      this._status = null;
      this._instanceTraceService.getLastInstanceTrace({instance: [value.id]})
      .pipe(finalize(() => {
        this._isLoadingLastTrace = false;
        this._status = resolveInstanceStatus({end: (value.end * 1000), configuration: value.configuration, lastTrace: this._lastTrace, date: this.date.getTime()}, this._datePipe);
      }))
      .subscribe({
        next: trace => {
          this._lastTrace = trace[0]?.date;
        }
      })
    }
  };

  @Input() menu: MatMenu;
  @Input() supervisionQueryParams: Params | null = null;


  navigate(event: MouseEvent) {
    this._router.navigateOnClick(event, ['/supervision', this._instance.name], {
      queryParams: {instance: this._instance.id, ...this.buildSupervisionQueryParams()}
    });
  }

  openModal(type: string): void {
    if(this.isInstanceServer(type)) {
      this._dialog.open(AdditionalPropertiesDialogComponent, {
        ariaLabel: 'Environnement',
        data: {
          version: this._instance.version,
          additionalProperties: {
            ...(this._instance.additionalProperties ?? {}),
            ...this.getInstanceDetails(this._instance)
          },
          resource$: this._instanceService.getInstanceResource(this._instance.id)     }
      });
    }
    else {
      this._dialog.open(BrowserConfigModalComponent, {
        width: '580px',
        maxWidth: '94vw',
        maxHeight: '90vh',
        data: {
          instanceId: this._instance.id,
          os: this._instance.os || null,
          re: this._instance.re || null
        }
      });    }
  }

  private buildSupervisionQueryParams(): Params {
    if (this.supervisionQueryParams) {
      return {
        namespace: this._instance.namespace,
        ...this.supervisionQueryParams
      };
    }

    const currentQueryParams = this._activatedRoute.snapshot.queryParams;
    const queryParams: Params = { namespace: this._instance.namespace };

    if (currentQueryParams.step && currentQueryParams.from) {
      queryParams.step = currentQueryParams.step;
      queryParams.from = currentQueryParams.from;
      return queryParams;
    }

    if (currentQueryParams.step) {
      queryParams.step = currentQueryParams.step;
      return queryParams;
    }

    if (currentQueryParams.start && currentQueryParams.end) {
      queryParams.start = currentQueryParams.start;
      queryParams.end = currentQueryParams.end;
      return queryParams;
    }

    return queryParams;
  }

  isInstanceServer(type: string): boolean {
    return type === 'SERVER';
  }

  private getInstanceDetails(instance: InstanceEnvironment): Record<string, unknown> {
    return {
      Version: instance.version,
      ENV: instance.env,
      Branch: instance.branch,
      Commit: instance.hash,
      RE: instance.re,
      OS: instance.os,
      User: instance.user
    };
  }

}
