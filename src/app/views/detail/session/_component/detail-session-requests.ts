import {getInitialLazyColumns, TableProvider} from "@oneteme/jquery-table";
import {SessionRequestType} from "./detail-session.component";
import {
    DATABASE_REQUEST_TABLE_CONFIG,
    FTP_REQUEST_TABLE_CONFIG,
    LDAP_REQUEST_TABLE_CONFIG,
    LOCAL_REQUEST_TABLE_CONFIG,
    REST_REQUEST_TABLE_CONFIG,
    SMTP_REQUEST_TABLE_CONFIG
} from "../../../../shared/_component/table/table.config";

const REQUEST_TABLE_CONFIGS: Record<SessionRequestType, TableProvider<any>> = {
    rest: REST_REQUEST_TABLE_CONFIG,
    database: DATABASE_REQUEST_TABLE_CONFIG,
    ftp: FTP_REQUEST_TABLE_CONFIG,
    smtp: SMTP_REQUEST_TABLE_CONFIG,
    ldap: LDAP_REQUEST_TABLE_CONFIG,
    local: LOCAL_REQUEST_TABLE_CONFIG
};

export function childRequestCriteria(sessionId: string): Record<string, any> {
    return {'join': 'instance', 'parent.eq': sessionId};
}

export function storeLazyColumns(state: Partial<Record<SessionRequestType, string[]>>, event: { type: SessionRequestType, columns: string[] }): void {
    state[event.type] = [...event.columns];
}

/** Colonnes lazy de la requête de base : celles déjà demandées par le tableau, sinon celles des préférences enregistrées (pas de seconde requête au rechargement). */
export function lazyColumnsFor(state: Partial<Record<SessionRequestType, string[]>>, type: SessionRequestType): string[] {
    return state[type] ?? getInitialLazyColumns(REQUEST_TABLE_CONFIGS[type]);
}
