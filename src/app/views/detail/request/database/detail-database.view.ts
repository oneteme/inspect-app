import {Component, inject} from "@angular/core";
import {forkJoin, Observable} from "rxjs";
import {DatabaseRequestService} from "../../../../service/jquery/database-request.service";
import {DatabaseRequest, DatabaseRequestStage} from "../../../../model/trace.model";
import {RequestType} from "../../../../model/request.model";
import {showifnotnull} from "../../../../shared/util";
import {BaseRequestDetailView} from "../_component/base-request-detail.view";
import {COMMAND_COLOR} from "../../../../shared/palette";

@Component({
  templateUrl: './detail-database.view.html',
  styleUrls: ['./detail-database.view.scss'],
})
export class DetailDatabaseView extends BaseRequestDetailView<DatabaseRequest, DatabaseRequestStage> {
  private readonly _databaseRequestService = inject(DatabaseRequestService);
  protected readonly requestType = RequestType.JDBC;
  protected readonly kpiType = 'jdbc';
  protected readonly itemClass = 'jdbc overflow';
  protected readonly pageTitle = {icon: 'database', title: 'Flux JDBC'};

  jdbcActionDescription: { [key: string]: string } = {
    'CONNECTION': 'Etablir une connexion avec la base de données',
    'DISCONNECTION': '',
    'STATEMENT': 'Création et validation de la requête SQL',
    'EXECUTE': 'Exécution de la requête',
    'METADATA': '',
    'DATABASE': '',
    'SCHEMA': '',
    'BATCH': '',
    'COMMIT': 'This command is used to permanently save all changes made during the current transaction. Once a transaction is committed, it cannot be undone',
    'ROLLBACK': ' Used to undo transactions that have not yet been committed. It can revert the database to the last committed state',
    'FETCH': 'Parcours et récupération de résultats',
    'MORE': '',
    'SAVEPOINT': 'This command allows you to set a savepoint within a transaction'
  };

  protected fetch(id: string): Observable<[DatabaseRequest, DatabaseRequestStage[]]> {
    return forkJoin([this._databaseRequestService.getRequestDetail(id), this._databaseRequestService.getStages(id)]);
  }

  protected override backgroundContent(): string {
    return this.request.schema || this.request.name || 'N/A';
  }

  protected override groupTitle(s: DatabaseRequestStage): string {
    return this.jdbcActionDescription[s?.name];
  }

  protected override stageContent(c: DatabaseRequestStage): string {
    const args = c.payload?.args;
    const count = c.payload?.count;
    const argsText = showifnotnull(args, () => `(${args.join(', ')})`);
    const countText = showifnotnull(count, () => `×${count}`);
    return `<div class="content" style="display: flex; align-items: center; gap: 0.5rem; flex-direction: row;">
                <span class="command" style="color: ${COMMAND_COLOR}; font-weight: 600; text-transform: uppercase; font-size: 0.75rem;">${this.commandOf(c)}</span>
                <span class="arg" style="color: #7f8c8d; font-style: italic; font-size: 0.7rem;">${argsText}</span>
                <span class="count" style="color: #2c3e50; font-weight: 500; font-size: 0.7rem;">${countText}</span>
            </div>`;
  }

  protected override stageDetail(c: DatabaseRequestStage): string {
    const args = c.payload?.args;
    const count = c.payload?.count;
    const argsText = showifnotnull(args, () => `(${args.join(', ')})`);
    const countText = showifnotnull(count, () => `×${count.join(', ')}`);
    return `${this.commandOf(c)}${argsText} ${countText}`;
  }
}
