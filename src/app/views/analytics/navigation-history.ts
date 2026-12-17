/** Événements de visibilité et d'interaction émis par le collecteur navigateur. */
export const TAB_VISIBLE_EVENT = 'Tab-focus';
export const TAB_HIDDEN_EVENT = 'Tab-blur';
export const CLICK_EVENT = 'Click';
export const NAVIGATION_EVENT_TYPES = [TAB_VISIBLE_EVENT, TAB_HIDDEN_EVENT, CLICK_EVENT] as const;

const STARTUP_VIEW_NAME = '<startup>';
/** Écart toléré entre la fin d'un onglet et le début du suivant pour les considérer comme le même onglet (rechargement). */
const SAME_TAB_TOLERANCE_MS = 2000;
/** Au-delà de ce délai sans signe de vie, une instance sans fin n'est plus considérée en cours. */
const ONGOING_THRESHOLD_MS = 5 * 60 * 1000;

/** Données brutes (jquery) : tous les instants sont en millisecondes. */
export interface RawInstance {
    id: string;
    start: number;
    end?: number | null;
}

export interface RawView {
    id: string;
    name: string;
    location: string;
    start: number;
    end?: number | null;
    user?: string | null;
    instanceId: string;
}

export interface RawEvent {
    start: number;
    type: string;
    sessionId: string;
    instanceId: string;
}

export interface Interval {
    start: number;
    end: number;
}

export interface PresenceSegment extends Interval {
    visible: boolean;
}

export interface NavigationTab {
    index: number;
    start: number;
    end: number;
    ongoing: boolean;
    continuesBefore: boolean;
    continuesAfter: boolean;
    /** Aucun événement de visibilité : la présence de cet onglet est supposée (visible en continu). */
    estimated: boolean;
    segments: PresenceSegment[];
    activeMs: number;
    backgroundMs: number;
    pageViews: number;
}

export interface NavigationView {
    id: string;
    name: string;
    location: string;
    start: number;
    end: number;
    durationMs: number;
    activeMs: number;
    clicks: number;
}

/** Pages consécutives d'un même onglet sur la même route (seuls les paramètres changent). */
export interface NavigationPage {
    id: string;
    tab: number;
    name: string;
    route: string;
    location: string;
    start: number;
    end: number;
    durationMs: number;
    activeMs: number;
    clicks: number;
    ongoing: boolean;
    views: NavigationView[];
}

export interface NavigationSummary {
    user: string | null;
    start: number;
    end: number;
    /** La visite était déjà en cours avant le début de la période. */
    continuesBefore: boolean;
    /** La visite se poursuit après la fin de la période (ou est encore en cours) : `end` n'est alors que la borne de la période. */
    continuesAfter: boolean;
    /** Au moins un onglet est encore ouvert à l'instant présent. */
    ongoing: boolean;
    /** Durée pendant laquelle l'application était ouverte dans au moins un onglet. */
    openMs: number;
    /** Durée pendant laquelle l'application était visible dans au moins un onglet. */
    activeMs: number;
    /** Application ouverte mais jamais visible. */
    backgroundMs: number;
    pageViews: number;
    distinctPages: number;
    clicks: number;
    tabCount: number;
    estimated: boolean;
}

export interface NavigationHistory {
    summary: NavigationSummary;
    tabs: NavigationTab[];
    pages: NavigationPage[];
}

export interface NavigationInput {
    instances: RawInstance[];
    views: RawView[];
    events: RawEvent[];
    window: Interval;
    now: number;
}

interface InstanceTimeline {
    instance: RawInstance;
    start: number;
    end: number;
    ongoing: boolean;
    continuesBefore: boolean;
    continuesAfter: boolean;
    estimated: boolean;
    segments: PresenceSegment[];
}

export function buildNavigationHistory(input: NavigationInput): NavigationHistory {
    const windowEnd = Math.min(input.window.end, input.now);
    const viewsByInstance = groupBy(input.views, view => view.instanceId);
    const eventsByInstance = groupBy(input.events, event => event.instanceId);

    const timelines = input.instances
        .filter(instance => viewsByInstance.has(instance.id) || eventsByInstance.has(instance.id))
        .map(instance => buildInstanceTimeline(instance, viewsByInstance.get(instance.id) ?? [], eventsByInstance.get(instance.id) ?? [], input.window.start, windowEnd, input.now))
        .sort((first, second) => first.start - second.start);

    const lanes = assignLanes(timelines);
    const tabs = lanes.map((lane, index) => buildTab(index, lane));
    const clicksBySession = countBy(input.events.filter(event => event.type === CLICK_EVENT), event => event.sessionId);

    const pages = lanes
        .flatMap((lane, index) => buildPages(index, lane, viewsByInstance, clicksBySession, windowEnd))
        .sort((first, second) => first.start - second.start);
    tabs.forEach(tab => tab.pageViews = pages.filter(page => page.tab === tab.index).reduce((total, page) => total + page.views.length, 0));

    return {tabs, pages, summary: buildSummary(tabs, pages, input.views)};
}

function buildInstanceTimeline(instance: RawInstance, views: RawView[], events: RawEvent[], windowStart: number, windowEnd: number, now: number): InstanceTimeline {
    const lastSeen = Math.max(
        instance.start,
        ...views.map(view => view.end ?? view.start),
        ...events.map(event => event.start)
    );
    const start = Math.max(instance.start, windowStart);
    const end = Math.max(start, Math.min(instance.end ?? lastSeen, windowEnd));
    const toggles = events
        .filter(event => (event.type === TAB_VISIBLE_EVENT || event.type === TAB_HIDDEN_EVENT) && event.start >= start && event.start <= end)
        .sort((first, second) => first.start - second.start);

    const ongoing = instance.end == null && now - lastSeen < ONGOING_THRESHOLD_MS;

    return {
        instance,
        start,
        end,
        ongoing,
        continuesBefore: instance.start < windowStart,
        continuesAfter: ongoing || (instance.end ?? lastSeen) > windowEnd,
        estimated: toggles.length === 0,
        segments: buildSegments(start, end, toggles)
    };
}

/**
 * Découpe la vie d'un onglet en segments visible / masqué.
 * L'état initial se déduit du premier événement : un onglet qui se masque en premier était visible, et inversement.
 */
function buildSegments(start: number, end: number, toggles: RawEvent[]): PresenceSegment[] {
    const segments: PresenceSegment[] = [];
    let visible = toggles.length === 0 || toggles[0].type === TAB_HIDDEN_EVENT;
    let cursor = start;
    for (const toggle of toggles) {
        if ((toggle.type === TAB_VISIBLE_EVENT) === visible) {
            continue;
        }
        if (toggle.start > cursor) {
            segments.push({start: cursor, end: toggle.start, visible});
        }
        visible = !visible;
        cursor = toggle.start;
    }
    if (end > cursor || segments.length === 0) {
        segments.push({start: cursor, end, visible});
    }
    return segments;
}

/** Répartit les instances sur des onglets : une instance qui démarre quand une autre est terminée réutilise son onglet. */
function assignLanes(timelines: InstanceTimeline[]): InstanceTimeline[][] {
    const lanes: InstanceTimeline[][] = [];
    for (const timeline of timelines) {
        let best = -1;
        lanes.forEach((lane, index) => {
            const lastEnd = lane[lane.length - 1].end;
            if (lastEnd <= timeline.start + SAME_TAB_TOLERANCE_MS && (best < 0 || lastEnd > lanes[best][lanes[best].length - 1].end)) {
                best = index;
            }
        });
        if (best < 0) {
            lanes.push([timeline]);
        } else {
            lanes[best].push(timeline);
        }
    }
    return lanes;
}

function buildTab(index: number, lane: InstanceTimeline[]): NavigationTab {
    const segments = lane.flatMap(timeline => timeline.segments);
    const activeMs = sumLength(segments.filter(segment => segment.visible));
    const total = sumLength(segments);
    return {
        index,
        start: lane[0].start,
        end: lane[lane.length - 1].end,
        ongoing: lane[lane.length - 1].ongoing,
        continuesBefore: lane[0].continuesBefore,
        continuesAfter: lane[lane.length - 1].continuesAfter,
        estimated: lane.every(timeline => timeline.estimated),
        segments,
        activeMs,
        backgroundMs: total - activeMs,
        pageViews: 0
    };
}

function buildPages(tabIndex: number, lane: InstanceTimeline[], viewsByInstance: Map<string, RawView[]>, clicksBySession: Map<string, number>, windowEnd: number): NavigationPage[] {
    const pages: NavigationPage[] = [];
    for (const timeline of lane) {
        const views = (viewsByInstance.get(timeline.instance.id) ?? [])
            .filter(view => view.name !== STARTUP_VIEW_NAME)
            .sort((first, second) => first.start - second.start);

        views.forEach((view, index) => {
            const end = Math.max(view.start, Math.min(view.end ?? views[index + 1]?.start ?? timeline.end, windowEnd));
            const navigationView: NavigationView = {
                id: view.id,
                name: view.name,
                location: view.location,
                start: view.start,
                end,
                durationMs: end - view.start,
                activeMs: overlap(timeline.segments.filter(segment => segment.visible), view.start, end),
                clicks: clicksBySession.get(view.id) ?? 0
            };
            const ongoing = view.end == null && index === views.length - 1 && timeline.ongoing;
            const previous = pages[pages.length - 1];
            if (previous && previous.route === toRoute(view.location)) {
                previous.views.push(navigationView);
                previous.end = end;
                previous.location = view.location;
                previous.durationMs += navigationView.durationMs;
                previous.activeMs += navigationView.activeMs;
                previous.clicks += navigationView.clicks;
                previous.ongoing = ongoing;
            } else {
                pages.push({
                    id: view.id,
                    tab: tabIndex,
                    name: view.name,
                    route: toRoute(view.location),
                    location: view.location,
                    start: view.start,
                    end,
                    durationMs: navigationView.durationMs,
                    activeMs: navigationView.activeMs,
                    clicks: navigationView.clicks,
                    ongoing,
                    views: [navigationView]
                });
            }
        });
    }
    return pages;
}

function buildSummary(tabs: NavigationTab[], pages: NavigationPage[], views: RawView[]): NavigationSummary {
    const segments = tabs.flatMap(tab => tab.segments);
    const openMs = unionLength(segments);
    const activeMs = unionLength(segments.filter(segment => segment.visible));
    return {
        user: views.find(view => view.user)?.user ?? null,
        start: tabs.length ? Math.min(...tabs.map(tab => tab.start)) : 0,
        end: tabs.length ? Math.max(...tabs.map(tab => tab.end)) : 0,
        continuesBefore: tabs.some(tab => tab.continuesBefore),
        continuesAfter: tabs.some(tab => tab.continuesAfter),
        ongoing: tabs.some(tab => tab.ongoing),
        openMs,
        activeMs,
        backgroundMs: openMs - activeMs,
        pageViews: pages.reduce((total, page) => total + page.views.length, 0),
        distinctPages: new Set(pages.map(page => page.route)).size,
        clicks: pages.reduce((total, page) => total + page.clicks, 0),
        tabCount: tabs.length,
        estimated: tabs.length > 0 && tabs.every(tab => tab.estimated)
    };
}

export interface RankedPage {
    route: string;
    name: string;
    views: number;
    activeMs: number;
    durationMs: number;
}

/** Classe les routes par temps visible, puis par nombre de vues ; le titre retenu est celui de la vue la plus récente. */
export function rankPages(pages: NavigationPage[], limit: number): RankedPage[] {
    const ranking = new Map<string, RankedPage>();
    for (const page of [...pages].sort((first, second) => first.start - second.start)) {
        const entry = ranking.get(page.route) ?? {route: page.route, name: page.name, views: 0, activeMs: 0, durationMs: 0};
        entry.name = page.name;
        entry.views += page.views.length;
        entry.activeMs += page.activeMs;
        entry.durationMs += page.durationMs;
        ranking.set(page.route, entry);
    }
    return [...ranking.values()]
        .sort((first, second) => second.activeMs - first.activeMs || second.views - first.views)
        .slice(0, limit);
}

/** Route sans paramètres de requête : deux pages qui ne diffèrent que par leurs filtres sont regroupées. */
function toRoute(location: string | null | undefined): string {
    return (location ?? '').split('?')[0].replace(/\/+$/, '');
}

function overlap(intervals: Interval[], start: number, end: number): number {
    return intervals.reduce((total, interval) => total + Math.max(0, Math.min(interval.end, end) - Math.max(interval.start, start)), 0);
}

function sumLength(intervals: Interval[]): number {
    return intervals.reduce((total, interval) => total + (interval.end - interval.start), 0);
}

function unionLength(intervals: Interval[]): number {
    const sorted = [...intervals].sort((first, second) => first.start - second.start);
    let total = 0;
    let cursor = -Infinity;
    for (const interval of sorted) {
        const from = Math.max(interval.start, cursor);
        if (interval.end > from) {
            total += interval.end - from;
        }
        cursor = Math.max(cursor, interval.end);
    }
    return total;
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
    const groups = new Map<string, T[]>();
    for (const item of items) {
        const group = groups.get(key(item));
        group ? group.push(item) : groups.set(key(item), [item]);
    }
    return groups;
}

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const item of items) {
        counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
    }
    return counts;
}

/** Accord en nombre : « 0 page », « 1 page », « 2 pages ». */
export function plural(count: number, singular: string, pluralForm = singular + 's'): string {
    return `${count} ${count > 1 ? pluralForm : singular}`;
}

/** Durée lisible : « 3 h 24 min », « 5 min 02 s », « 12 s », « 800 ms ». */
export function formatSpan(durationMs: number): string {
    const ms = Math.max(0, Math.round(durationMs));
    if (ms < 1000) {
        return `${ms} ms`;
    }
    const totalSeconds = Math.floor(ms / 1000);
    if (totalSeconds < 60) {
        return `${totalSeconds} s`;
    }
    const totalMinutes = Math.floor(totalSeconds / 60);
    if (totalMinutes < 60) {
        return `${totalMinutes} min ${(totalSeconds % 60).toString().padStart(2, '0')} s`;
    }
    return `${Math.floor(totalMinutes / 60)} h ${(totalMinutes % 60).toString().padStart(2, '0')} min`;
}

/** Durée exacte à la milliseconde : « 7 s 824 ms », « 2 min 03 s 120 ms », « 1 h 04 min 07 s 5 ms ». */
export function formatPrecise(durationMs: number): string {
    const ms = Math.max(0, Math.round(durationMs));
    if (ms < 1000) {
        return `${ms} ms`;
    }
    const hours = Math.floor(ms / 3_600_000);
    const minutes = Math.floor(ms / 60_000) % 60;
    const seconds = Math.floor(ms / 1000) % 60;
    const millis = ms % 1000;
    const parts: string[] = [];
    if (hours > 0) {
        parts.push(`${hours} h`);
    }
    if (hours > 0 || minutes > 0) {
        parts.push(`${minutes.toString().padStart(hours > 0 ? 2 : 1, '0')} min`);
    }
    parts.push(`${(hours > 0 || minutes > 0) ? seconds.toString().padStart(2, '0') : seconds} s`);
    if (millis > 0) {
        parts.push(`${millis} ms`);
    }
    return parts.join(' ');
}
