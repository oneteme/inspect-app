import {forkJoin, map, Observable} from "rxjs";

/** Les colonnes optionnelles restent chargees via jquery, sans remplacer la lecture de base v3. */
export function withLazyColumns<T extends { id: string }>(
    requests: Observable<T[]>,
    columns: readonly string[],
    loadColumns: (columns: readonly string[]) => Observable<T[]>
): Observable<T[]> {
    if (!columns.length) {
        return requests;
    }
    return forkJoin([requests, loadColumns(columns)]).pipe(
        map(([rows, extraRows]) => {
            const extras = new Map(extraRows.map(row => [row.id, row]));
            return rows.map(row => ({
                ...row,
                ...Object.fromEntries(Object.entries(extras.get(row.id) ?? {}).filter(([key]) => columns.includes(key)))
            }));
        })
    );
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
