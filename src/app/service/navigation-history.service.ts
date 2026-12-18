import {Injectable} from "@angular/core";
import {forkJoin, map, Observable, switchMap, throwError} from "rxjs";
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
    instanceId: string;
    appName: string;
    namespace: string;
    address: string;
    os: string;
    re: string;
}

export interface NavigationResult {
    browser: NavigationBrowser;
    history: NavigationHistory;
}

/** Levée lorsque l'instance n'existe pas dans l'environnement (namespace) demandé. */
export class InstanceNotFoundError extends Error {
    constructor() {
        super('Instance introuvable');
        this.name = 'InstanceNotFoundError';
    }
}

/** Historique de navigation d'un navigateur (tous ses onglets) pour l'application de l'instance donnée. */
@Injectable({providedIn: 'root'})
export class NavigationHistoryService {

    constructor(private readonly instanceService: InstanceService,
                private readonly mainSessionService: MainSessionService,
                private readonly eventService: EventSessionService) {
    }

    load(instanceId: string, namespace: string, start: Date, end: Date): Observable<NavigationResult> {
        return this.instanceService.getInstance<NavigationBrowser[]>({
            'id.eq': instanceId,
            namespace,
            select: 'id:instanceId,app_name:appName,namespace,address,os,re'
        }).pipe(
            switchMap(rows => {
                const browser = rows?.[0];
                return browser?.address ? this.loadBrowser(browser, start, end) : throwError(() => new InstanceNotFoundError());
            })
        );
    }

    private loadBrowser(browser: NavigationBrowser, start: Date, end: Date): Observable<NavigationResult> {
        const from = start.toISOString();
        const to = end.toISOString();
        const scope = {'instance.address': browser.address, 'instance.app_name': browser.appName, 'instance.namespace': browser.namespace};
        const overlapping = `start.le(${to}).and(end.ge(${from}).or(end.isNull))`;

        return forkJoin({
            instances: this.instanceService.getInstance<RawInstance[]>({
                select: 'id,start,end',
                type: 'CLIENT',
                address: browser.address,
                app_name: browser.appName,
                namespace: browser.namespace,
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
            map(({instances, views, events}) => ({
                browser,
                history: buildNavigationHistory({instances, views, events, window: {start: start.getTime(), end: end.getTime()}, now: Date.now()})
            }))
        );
    }
}
