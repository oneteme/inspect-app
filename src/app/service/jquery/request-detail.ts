import {ExceptionInfo, StackTraceRow, StagePayload} from "../../model/trace.model";

/** Colonnes d'exception d'un stage, à utiliser avec `join=exception` ; les alias sont lus par `toException`. */
export const STAGE_EXCEPTION_COLUMNS = 'exception.err_type:errType,exception.err_msg:errMsg,exception.stacktrace:stacktrace';

/** jquery renvoie start/end en ms, les pages de détail les attendent en secondes. */
export function msToSeconds(row: any): any {
    return {
        ...row,
        start: row.start / 1000,
        end: row.end == null ? null : row.end / 1000
    };
}

/** Champ JSON stocké en texte (payload, stacktrace) : renvoie l'objet parsé, ou undefined si invalide. Déballe aussi la colonne JSON sérialisée en `{type, value}` (PGobject). */
export function parseJsonField<T>(value: unknown): T | undefined {
    const wrapped = value as { type?: unknown, value?: unknown } | null;
    if (wrapped && typeof wrapped === 'object' && typeof wrapped.type === 'string' && typeof wrapped.value === 'string') {
        value = wrapped.value;
    }
    if (typeof value !== 'string') {
        return (value ?? undefined) as T | undefined;
    }
    try {
        return JSON.parse(value) as T;
    } catch {
        return undefined;
    }
}

export function toException(row: any): ExceptionInfo | null {
    if (row.errType == null && row.errMsg == null) {
        return null;
    }
    return {
        type: row.errType,
        message: row.errMsg,
        stackTraceRows: parseJsonField<StackTraceRow[]>(row.stacktrace) ?? null
    };
}

/** Ligne de stage jquery vers le modèle de stage des pages de détail. */
export function toStage(row: any): any {
    return {
        ...msToSeconds(row),
        payload: parseJsonField<StagePayload>(row.payload),
        exception: toException(row)
    };
}

export function toStages(rows: any[]): any[] {
    return rows.map(toStage).sort((a, b) => a.order - b.order);
}

/** Première ligne d'une lecture par identifiant ; lève une erreur si l'entité n'existe pas. */
export function firstOrThrow<T>(rows: T[], notFoundMessage = 'Requête introuvable'): T {
    if (!rows.length) {
        throw new Error(notFoundMessage);
    }
    return rows[0];
}
