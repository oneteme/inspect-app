import {Injectable} from "@angular/core";
import {forkJoin, map, Observable} from "rxjs";
import {InstanceService} from "./jquery/instance.service";
import {MainSessionService} from "./jquery/main-session.service";
import {EventSessionService} from "./event-session.service";
import {
    buildNavigationHistory,
    NAVIGATION_EVENT_TYPES,
    NavigationHistory,
    RawInstance,
    RawView
} from "../shared/navigation-history";

export interface NavigationBrowser {
    address: string;
    appName: string;
    namespace: string;
    os?: string | null;
    re?: string | null;
}

export interface NavigationResult {
    browser: NavigationBrowser;
    /** Instance d'origine (onglet depuis lequel la page a été ouverte), si fournie et trouvée dans la fenêtre. */
    originInstanceId?: string;
    /** Utilisateurs distincts détectés sur l'adresse dans la fenêtre. */
    users: string[];
    history: NavigationHistory;
}

/** Historique de navigation d'un navigateur (tous ses onglets) identifié par son adresse pour l'application et le namespace donnés. */
@Injectable({providedIn: 'root'})
export class NavigationHistoryService {

    constructor(private readonly instanceService: InstanceService,
                private readonly mainSessionService: MainSessionService,
                private readonly eventService: EventSessionService) {
    }

    load(address: string, appName: string, namespace: string, start: Date, end: Date, originInstanceId?: string): Observable<NavigationResult> {
        const from = start.toISOString();
        const to = end.toISOString();
        const scope = {'instance.address': address, 'instance.app_name': appName, 'instance.namespace': namespace};
        const overlapping = `start.le(${to}).and(end.ge(${from}).or(end.isNull))`;

        return forkJoin({
            instances: this.instanceService.getInstance<RawInstance[]>({
                select: 'id,start,end,user,os,re',
                type: 'CLIENT',
                address,
                app_name: appName,
                namespace,
                [overlapping]: '',
                order: 'start.asc'
            }),
            views: this.mainSessionService.getMainSession<RawView[]>({
                ...scope,
                join: 'instance',
                select: 'id,name,location,start,end,user,instance_env:instanceId',
                type: 'VIEW',
                'start.ge': from,
                'start.lt': to,
                order: 'start.asc'
            }),
            events: this.eventService.getNavigationEvents({
                ...scope,
                'type.in': NAVIGATION_EVENT_TYPES.join(','),
                'start.ge': from,
                'start.lt': to
            })
        }).pipe(
            map(({instances, views, events}) => {
                const instanceList = instances ?? [];
                const origin = instanceList.find(i => i.id === originInstanceId) ?? instanceList[instanceList.length - 1];
                return {
                    browser: {address, appName, namespace, os: origin?.os, re: origin?.re},
                    originInstanceId: instanceList.some(i => i.id === originInstanceId) ? originInstanceId : undefined,
                    users: [...new Set(instanceList.map(i => i.user).filter((u): u is string => !!u))],
                    history: buildNavigationHistory({instances: instanceList, views, events, window: {start: start.getTime(), end: end.getTime()}, now: Date.now()})
                };
            })
        );
    }
}
