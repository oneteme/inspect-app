import {SessionRequestType} from "./detail-session.component";

export function childRequestCriteria(sessionId: string): Record<string, any> {
    return {'join': 'instance', 'parent.eq': sessionId};
}

export function storeLazyColumns(state: Partial<Record<SessionRequestType, string[]>>, event: { type: SessionRequestType, columns: string[] }): void {
    state[event.type] = [...event.columns];
}
