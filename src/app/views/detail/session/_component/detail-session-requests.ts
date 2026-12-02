import {SessionRequestType} from "./detail-session.component";

export function storeLazyColumns(state: Partial<Record<SessionRequestType, string[]>>, event: { type: SessionRequestType, columns: string[] }): void {
    state[event.type] = [...event.columns];
}
