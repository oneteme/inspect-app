import {Component, inject, OnDestroy} from "@angular/core";
import {DOCUMENT} from "@angular/common";
import {ActivatedRoute} from "@angular/router";
import {EnvRouter} from "../../service/router.service";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {DateAdapter, MAT_DATE_FORMATS} from "@angular/material/core";
import {MAT_DATE_RANGE_SELECTION_STRATEGY} from "@angular/material/datepicker";
import {CustomDateAdapter} from "../../shared/material/custom-date-adapter";
import {CustomDateRangeSelectionStrategy} from "../../shared/material/custom-date-range-selection-strategy";
import {MY_DATE_FORMATS} from "../../shared/shared.module";
import {app} from "../../../environments/environment";
import {PageTitleService} from '../../service/page-title.service';
import {combineLatest, finalize, Subject, takeUntil} from "rxjs";
import {IPeriod, IStep, IStepFrom, Period} from "../../model/conf.model";
import {getDefaultTodayPeriod, toDisplayedPeriodEnd} from "../../shared/period-filter";
import {NavigationHistoryService, NavigationResult} from "../../service/navigation-history.service";
import {MatDialog} from "@angular/material/dialog";
import {
    changedParamKeys, displayRoute, findPauses, NavigationHistory, NavigationPage,
    NavigationTab, NavigationView, parseQueryParams, plural, PresenceSegment, QueryParam, rankPages, RankedPage
} from "../../shared/navigation-history";
import {formatDuration} from "../../shared/pipe/duration.pipe";
import {AdditionalPropertiesDialogComponent} from "../instances/component/additional-properties-dialog/additional-properties-dialog.component";
import {InstanceService} from "../../service/jquery/instance.service";

type SearchFilter = 'hideBackground' | 'onlyParams';

/** Silence minimal entre deux navigations pour le signaler dans l'historique. */
const PAUSE_MS = 15 * 60_000;
const HIGHLIGHT_MS = 2000;
const TOP_PAGES_LIMIT = 5;
const TAB_COLORS = ['#1464dc', '#d97706', '#7c3aed', '#0d9488', '#db2777', '#65a30d'];
const DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});

@Component({
    templateUrl: './user-flow.view.html',
    styleUrls: ['./user-flow.view.scss'],
    providers: [
        {
            provide: DateAdapter, useClass: CustomDateAdapter
        },
        {
            provide: MAT_DATE_FORMATS, useValue: MY_DATE_FORMATS
        },
        {
            provide: MAT_DATE_RANGE_SELECTION_STRATEGY, useClass: CustomDateRangeSelectionStrategy
        }
    ]
})
export class UserFlowView implements OnDestroy {
    private readonly _navigationService = inject(NavigationHistoryService);
    private readonly _activatedRoute = inject(ActivatedRoute);
    private readonly _router = inject(EnvRouter);
    private readonly _pageTitleService = inject(PageTitleService);
    private readonly _dialog = inject(MatDialog);
    private readonly _document = inject(DOCUMENT);
    private readonly $destroy = new Subject<void>();
    private readonly $cancelRequests = new Subject<void>();
    private readonly _instanceService = inject(InstanceService);
    readonly filterForm = new FormGroup({
        range: new FormGroup({
            start: new FormControl<Date | null>(null, [Validators.required]),
            end: new FormControl<Date | null>(null, [Validators.required])
        })
    });

    readonly formatMs = (ms: number): string => formatDuration(ms / 1000);
    readonly plural = plural;
    readonly displayRoute = displayRoute;

    params: Partial<{address: string, appName: string, namespace: string, instanceId: string, start: Date, end: Date}> = {};
    result: NavigationResult | null = null;
    loading = false;
    periodError = false;
    loadError = false;
    notFound = false;

    selectedTab = 0;
    axisTicks: number[] = [];
    query = '';
    hideBackground = false;
    onlyParams = false;
    highlightedId: string | null = null;
    /** Étapes affichées dans l'historique : onglet sélectionné + filtres de recherche. Recalculées par applyFilters(). */
    filteredPages: NavigationPage[] = [];
    /** Étapes filtrées dans l'ordre d'affichage : la plus récente en premier. */
    displayedPages: NavigationPage[] = [];
    /** Nombre d'étapes avant les filtres de recherche (onglet sélectionné uniquement). */
    stepCount = 0;
    /** Classement des routes les plus consultées, limité à l'onglet sélectionné le cas échéant. */
    topPages: RankedPage[] = [];
    /** Route (sans paramètres) choisie dans le classement ; null si aucun filtre de route. */
    routeFilter: string | null = null;

    /** Vrai juste après la copie de l'utilisateur, pour afficher la confirmation. */
    userCopied = false;

    private _highlightTimer: ReturnType<typeof setTimeout>;
    private _userCopyTimer: ReturnType<typeof setTimeout>;
    private _pauses = new Map<string, number>();
    private readonly _expanded = new Set<string>();
    private readonly _changedParams = new Map<string, Set<string>>();
    private readonly _newestViews = new Map<string, NavigationView[]>();
    private readonly _tabPages = new Map<number, NavigationPage[]>();
    /** Onglets dont la frise affiche le temps en arrière-plan à la place du temps actif. */
    private readonly _backgroundLanes = new Set<number>();
    private readonly _queryParams = new Map<string, QueryParam[]>();

    constructor() {
        this.onRouteChange();
    }

    ngOnDestroy() {
        this.$destroy.next();
        this.$destroy.complete();
        this.$cancelRequests.complete();
        clearTimeout(this._highlightTimer);
        clearTimeout(this._userCopyTimer);
        this._pageTitleService.clear();
    }

    copyUser(user: string): void {
        navigator.clipboard.writeText(user).then(() => {
            this.userCopied = true;
            clearTimeout(this._userCopyTimer);
            this._userCopyTimer = setTimeout(() => this.userCopied = false, 1500);
        }).catch(() => {
            this.userCopied = false;
        });
    }

    get history(): NavigationHistory | null {
        return this.result?.history ?? null;
    }

    /** Onglet dont on affiche l'historique : toujours un seul, jamais de mélange entre onglets. */
    get tab(): NavigationTab | null {
        return this.history?.tabs[this.selectedTab] ?? null;
    }

    get hasData(): boolean {
        return !!this.history && this.history.pages.length > 0;
    }

    get filtersActive(): boolean {
        return !!this.query.trim() || this.hideBackground || this.onlyParams || this.routeFilter !== null;
    }

    applyFilters(): void {
        const all = this.history?.pages ?? [];
        const ofTab = all.filter(page => page.tab === this.selectedTab);
        const query = this.query.trim().toLowerCase();
        this.stepCount = ofTab.length;
        this.topPages = rankPages(ofTab, TOP_PAGES_LIMIT);
        this.filteredPages = ofTab.filter(page =>
            (this.routeFilter === null || page.route === this.routeFilter) &&
            (!query || page.name.toLowerCase().includes(query) || page.views.some(view => view.location.toLowerCase().includes(query))) &&
            (!this.hideBackground || !this.isMostlyBackground(page)) &&
            (!this.onlyParams || page.views.some(view => this.queryParams(view.location).length > 0)));
        this.displayedPages = [...this.filteredPages].reverse();
        this._pauses = findPauses(this.filteredPages, PAUSE_MS);
    }

    onSearch(value: string): void {
        this.query = value;
        this.applyFilters();
    }

    toggleFilter(filter: SearchFilter): void {
        this[filter] = !this[filter];
        this.applyFilters();
    }

    resetFilters(): void {
        this.query = '';
        this.hideBackground = false;
        this.onlyParams = false;
        this.routeFilter = null;
        this.applyFilters();
    }

    /** Durée sans aucune navigation affichée au-dessus de cette étape (0 si la visite est continue). */
    pauseAbove(page: NavigationPage): number {
        return this._pauses.get(page.id) ?? 0;
    }

    get hasGroups(): boolean {
        return this.filteredPages.some(page => page.views.length > 1);
    }

    get allExpanded(): boolean {
        return this.filteredPages.filter(page => page.views.length > 1).every(page => this._expanded.has(page.id));
    }

    toggleAll(): void {
        const expand = !this.allExpanded;
        for (const page of this.filteredPages.filter(group => group.views.length > 1)) {
            if (expand) {
                this._expanded.add(page.id);
            } else {
                this._expanded.delete(page.id);
            }
        }
    }

    /** Vue la plus récente d'un groupe : son heure est celle affichée sur la ligne du groupe. */
    latestView(page: NavigationPage): NavigationView {
        return page.views[page.views.length - 1];
    }

    /** Vues d'un groupe, la plus récente en premier comme les étapes. Mémorisé par étape. */
    newestViews(page: NavigationPage): NavigationView[] {
        let views = this._newestViews.get(page.id);
        if (!views) {
            views = [...page.views].reverse();
            this._newestViews.set(page.id, views);
        }
        return views;
    }

    /** Paramètres dont la valeur change d'une vue à l'autre d'un même groupe. */
    changedParams(page: NavigationPage): Set<string> {
        let changed = this._changedParams.get(page.id);
        if (!changed) {
            changed = changedParamKeys(page.views);
            this._changedParams.set(page.id, changed);
        }
        return changed;
    }

    /** Résumé d'un groupe ×N : ce qui distingue ses vues. */
    groupNote(page: NavigationPage): string {
        const changed = [...this.changedParams(page)];
        if (changed.length > 0) {
            return plural(changed.length, 'paramètre varie', 'paramètres varient') + ' : ' + changed.join(', ');
        }
        const sameLocation = page.views.every(view => view.location === page.views[0].location);
        return sameLocation ? plural(page.views.length - 1, 'rechargement') + ' de la même adresse' : '';
    }

    /** Amène une étape à l'écran (depuis la frise des onglets) : bascule sur son onglet et lève les filtres qui la masquent. */
    goToPage(page: NavigationPage): void {
        this.selectedTab = page.tab;
        this.applyFilters();
        if (!this.filteredPages.includes(page)) {
            this.resetFilters();
        }
        this.highlightedId = page.id;
        clearTimeout(this._highlightTimer);
        this._highlightTimer = setTimeout(() => {
            this.highlightedId = null;
        }, HIGHLIGHT_MS);
        this.scrollTo('page-' + page.id, 'center');
    }

    /** Un clic sur une route du classement filtre l'historique sur cette route ; un second clic retire le filtre. */
    filterByRoute(ranked: RankedPage): void {
        this.routeFilter = this.isRouteFiltered(ranked) ? null : ranked.route;
        this.applyFilters();
        if (this.routeFilter !== null) {
            this.scrollTo('history-card', 'start');
        }
    }

    isRouteFiltered(ranked: RankedPage): boolean {
        return this.routeFilter !== null && this.routeFilter === ranked.route;
    }

    /** Défilement différé : le temps que l'étape visée soit rendue après la levée d'un filtre. */
    private scrollTo(elementId: string, block: ScrollLogicalPosition): void {
        setTimeout(() => this._document.getElementById(elementId)?.scrollIntoView({behavior: 'smooth', block}));
    }

    /** Largeur de la barre d'une route, relative à la première du classement. */
    topPageShare(ranked: RankedPage, reference: RankedPage): number {
        return reference.activeMs > 0 ? ranked.activeMs / reference.activeMs * 100 : ranked.views / reference.views * 100;
    }

    /** Les heures seules ne suffisent plus dès que la visite chevauche plusieurs jours. */
    get multiDay(): boolean {
        const summary = this.history?.summary;
        return !!summary && new Date(summary.start).toDateString() !== new Date(summary.end).toDateString();
    }

    getHistory() {
        this.$cancelRequests.next();
        this.loading = true;
        this.loadError = false;
        this.notFound = false;

        this._navigationService.load(this.params.address, this.params.appName, this.params.namespace, this.params.start, this.params.end, this.params.instanceId)
            .pipe(takeUntil(this.$cancelRequests), takeUntil(this.$destroy), finalize(() => {
                this.loading = false;
            }))
            .subscribe({
                next: result => {
                    this.result = result;
                    this.selectedTab = this.originTab(result);
                    this._changedParams.clear();
                    this._newestViews.clear();
                    this._tabPages.clear();
                    this._backgroundLanes.clear();
                    this.resetFilters();
                    this.axisTicks = this.buildAxisTicks();
                },
                error: () => {
                    this.loadError = true;
                    this.result = null;
                    this.applyFilters();
                }
            });
    }

    activePercentage(activeMs: number, durationMs: number): number {
        return durationMs > 0 ? Math.min(100, Math.round(activeMs / durationMs * 100)) : 0;
    }

    /** Mémorisé par location : appelé plusieurs fois par ligne à chaque détection de changements. */
    queryParams(location: string): QueryParam[] {
        let params = this._queryParams.get(location);
        if (!params) {
            params = parseQueryParams(location);
            this._queryParams.set(location, params);
        }
        return params;
    }

    /** Dans un groupe dont les paramètres varient, seuls ceux qui changent sont montrés : les autres sont identiques d'une vue à l'autre. */
    visibleParams(location: string, changed?: Set<string>): QueryParam[] {
        const params = this.queryParams(location);
        return changed?.size ? params.filter(param => changed.has(param.key)) : params;
    }

    paramsTooltip(params: QueryParam[]): string {
        return params.map(param => `${param.key} = ${param.value || '(vide)'}`).join('\n');
    }

    /** Un séparateur de jour n'est utile que si la visite chevauche plusieurs jours. */
    startsNewDay(pages: NavigationPage[], index: number): boolean {
        if (!this.multiDay) {
            return false;
        }
        return index === 0 || new Date(pages[index - 1].start).toDateString() !== new Date(pages[index].start).toDateString();
    }

    formatDay(instant: number): string {
        return DAY_FORMAT.format(instant);
    }

    tabColor(index: number): string {
        return TAB_COLORS[index % TAB_COLORS.length];
    }

    /** Part du temps passée en arrière-plan : signale les pages laissées ouvertes sans être consultées. */
    isMostlyBackground(page: Pick<NavigationPage, 'activeMs' | 'durationMs'>): boolean {
        return page.durationMs >= 60_000 && page.activeMs / page.durationMs < 0.1;
    }

    axisPosition(instant: number): number {
        const {start, end} = this.history.summary;
        return end > start ? Math.min(100, Math.max(0, (instant - start) / (end - start) * 100)) : 0;
    }

    segmentWidth(segment: PresenceSegment): number {
        return this.axisPosition(segment.end) - this.axisPosition(segment.start);
    }

    /** Mémorisé : la frise lit ces listes à chaque détection de changements. */
    tabPages(tab: NavigationTab): NavigationPage[] {
        let pages = this._tabPages.get(tab.index);
        if (!pages) {
            pages = this.history.pages.filter(page => page.tab === tab.index);
            this._tabPages.set(tab.index, pages);
        }
        return pages;
    }

    /** Onglet de l'instance qui a ouvert la page ; à défaut (aucune donnée pour cette instance), le premier. */
    private originTab(result: NavigationResult): number {
        const origin = result.originInstanceId ? result.history.tabs.find(tab => tab.instanceIds.includes(result.originInstanceId)) : undefined;
        return origin?.index ?? 0;
    }

    /** Plusieurs utilisateurs sur une même adresse : rare, signalé par un bandeau. */
    get multipleUsers(): string[] {
        return this.result?.users ?? [];
    }

    tabTooltip(tab: NavigationTab): string {
        return plural(tab.pageViews, 'navigation', 'navigations');
    }

    selectTab(tab: NavigationTab) {
        if (this.selectedTab === tab.index) {
            return;
        }
        this.selectedTab = tab.index;
        this.applyFilters();
    }

    /** Ouvre les détails du poste à partir de la dernière instance de l'onglet ; os et résolution sont ceux du navigateur. */
    openTabDetails(tab: NavigationTab, event: Event): void {
        event.stopPropagation();
        const instanceId = tab.instanceIds[tab.instanceIds.length - 1];
        if (!instanceId)
            return;

        this._instanceService.getInstanceDetail(instanceId).pipe(
            takeUntil(this.$cancelRequests),
            takeUntil(this.$destroy)
        ).subscribe(instance => {
            this._dialog.open(AdditionalPropertiesDialogComponent, {
                maxWidth: '800px',
                maxHeight: '900px',
                ariaLabel: 'Environnement',
                data: {
                    instanceType: instance.type,
                    subtitleAppName: instance.name,
                    detailsInstance: {
                        'app.version': instance.version,
                        'app.env': instance.env,
                        'app.branch': instance.branch,
                        'app.commit': instance.hash,
                        'runtime.version': instance.re,
                        'server.os': instance.os,
                        'server.user': instance.user
                    },
                    additionalProperties: instance.additionalProperties,
                    resource$: this._instanceService.getInstanceResource(instance.id),
                    detailsPoste: {
                        instanceId: instance.id,
                        os: instance.os,
                        re: instance.re
                    }
                }
            });
        });
    }
    isBackgroundView(tab: NavigationTab): boolean {
        return this._backgroundLanes.has(tab.index);
    }

    toggleBackgroundView(tab: NavigationTab) {
        if (!this._backgroundLanes.delete(tab.index)) {
            this._backgroundLanes.add(tab.index);
        }
    }

    isExpanded(page: NavigationPage): boolean {
        return this._expanded.has(page.id);
    }

    toggleExpanded(page: NavigationPage) {
        if (!this._expanded.delete(page.id)) {
            this._expanded.add(page.id);
        }
    }

    private buildAxisTicks(): number[] {
        const summary = this.history?.summary;
        if (!summary || summary.end <= summary.start) {
            return [];
        }
        return Array.from({length: 5}, (_, index) => summary.start + (summary.end - summary.start) * index / 4);
    }

    onRouteChange() {
        combineLatest([
            this._activatedRoute.params,
            this._activatedRoute.queryParams
        ]).pipe(
            takeUntil(this.$destroy)
        ).subscribe(([params, queryParams]) => {
            this.params.address = params.address;
            this.params.instanceId = queryParams.instance;
            this.params.appName = queryParams.app;
            this._pageTitleService.set({
                icon: 'web_stories',
                iconOutlined: true,
                title: 'Parcours Utilisateur • Historique',
                subtitle: 'Chronologie des visites'
            });
            this.params.namespace = queryParams.namespace || app.defaultNamespace;
            const period = this.resolvePeriod(queryParams);
            const start = period.start;
            const end = period.end;
            if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
                this.$cancelRequests.next();
                this.loading = false;
                this.periodError = true;
                this.result = null;
                return;
            }
            this.periodError = false;
            if (!queryParams.start || !queryParams.end || queryParams.date || queryParams.step || queryParams.from) {
                this._router.navigate([], {
                    relativeTo: this._activatedRoute,
                    queryParams: {start: start.toISOString(), end: end.toISOString(), date: null, step: null, from: null},
                    queryParamsHandling: 'merge',
                    replaceUrl: true
                });
                return;
            }
            if (!this.params.appName) {
                this.$cancelRequests.next();
                this.loading = false;
                this.notFound = true;
                this.result = null;
                this.applyFilters();
                return;
            }
            this.notFound = false;
            this.params.start = start;
            this.params.end = end;
            this.filterForm.patchValue({range: {start, end: toDisplayedPeriodEnd(end)}}, {emitEvent: false});
            this.getHistory();
        });
    }

    private resolvePeriod(params: {[key: string]: string}): Period {
        if (params.start && params.end) {
            return new IPeriod(new Date(params.start), new Date(params.end));
        }
        if (params.date) {
            const start = new Date(params.date);
            return new IPeriod(start, new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1));
        }
        if (params.step) {
            return params.from ? new IStepFrom(Number(params.step), Number(params.from)) : new IStep(Number(params.step));
        }
        return getDefaultTodayPeriod();
    }

    search(event: MouseEvent) {
        const {start, end} = this.filterForm.controls.range.getRawValue();
        if (!start || !end || this.filterForm.invalid || start > end) return;
        const exclusiveEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes() + 1);
        this._router.navigateOnClick(event, [], {
            relativeTo: this._activatedRoute,
            queryParams: {start: start.toISOString(), end: exclusiveEnd.toISOString(), date: null, step: null, from: null},
            queryParamsHandling: 'merge'
        });
    }

    /** Élargit la borne de début de la période jusqu'au début réel de l'onglet. */
    widenToTabStart(event: MouseEvent, tab: NavigationTab) {
        if (!this.params.end) return;
        this._router.navigateOnClick(event, [], {
            relativeTo: this._activatedRoute,
            queryParams: {start: new Date(tab.originStart).toISOString(), end: this.params.end.toISOString()},
            queryParamsHandling: 'merge'
        });
    }

    onClickView(event: MouseEvent, view: Pick<NavigationView, 'id'>) {
        if (event.ctrlKey) {
            this._router.open(`#/session/view/` + view.id, '_blank')
        } else {
            void this._router.navigate(['session', 'view', view.id]);
        }
    }
}
