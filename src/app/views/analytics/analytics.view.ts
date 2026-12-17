import {Component, inject, OnDestroy} from "@angular/core";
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
import {formatPrecise, formatSpan, NavigationHistory, NavigationPage, NavigationTab, NavigationView, plural, PresenceSegment, rankPages, RankedPage} from "./navigation-history";

interface QueryParam {
    key: string;
    value: string;
}

@Component({
    templateUrl: './analytics.view.html',
    styleUrls: ['./analytics.view.scss'],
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
export class AnalyticsView implements OnDestroy {
    private readonly _navigationService = inject(NavigationHistoryService);
    private readonly _activatedRoute = inject(ActivatedRoute);
    private readonly _router = inject(EnvRouter);
    private readonly _pageTitleService = inject(PageTitleService);
    private readonly $destroy = new Subject<void>();
    private readonly $cancelRequests = new Subject<void>();
    readonly filterForm = new FormGroup({
        range: new FormGroup({
            start: new FormControl<Date | null>(null, [Validators.required]),
            end: new FormControl<Date | null>(null, [Validators.required])
        })
    });

    readonly formatSpan = formatSpan;
    readonly formatPrecise = formatPrecise;
    readonly plural = plural;
    result: NavigationResult | null = null;
    selectedTab: number | null = null;
    axisTicks: number[] = [];
    private readonly _expanded = new Set<string>();

    params: Partial<{namespace: string, instanceId: string, start: Date, end: Date}> = {};

    loading: boolean;
    periodError = false;
    loadError = false;

    constructor() {
        this.onRouteChange();
    }

    ngOnDestroy() {
        this.$destroy.next();
        this.$destroy.complete();
        this.$cancelRequests.complete();
        clearTimeout(this._highlightTimer);
        this._pageTitleService.clear();
    }

    get history(): NavigationHistory | null {
        return this.result?.history ?? null;
    }

    get hasData(): boolean {
        return !!this.history && this.history.pages.length > 0;
    }

    /** Étapes affichées dans l'historique : onglet sélectionné + filtres de recherche. Recalculées par applyFilters(). */
    filteredPages: NavigationPage[] = [];
    /** Nombre d'étapes avant les filtres de recherche (onglet sélectionné uniquement). */
    stepCount = 0;
    /** Classement des routes les plus consultées, limité à l'onglet sélectionné le cas échéant. */
    topPages: RankedPage[] = [];
    query = '';
    hideBackground = false;
    onlyParams = false;
    onlyClicks = false;
    highlightedId: string | null = null;
    private _highlightTimer: ReturnType<typeof setTimeout>;
    private readonly _pauses = new Map<string, number>();
    private readonly _changedParams = new Map<string, Set<string>>();

    private static readonly PAUSE_MS = 15 * 60_000;

    get filtersActive(): boolean {
        return !!this.query.trim() || this.hideBackground || this.onlyParams || this.onlyClicks;
    }

    applyFilters(): void {
        const all = this.history?.pages ?? [];
        const ofTab = this.selectedTab === null ? all : all.filter(page => page.tab === this.selectedTab);
        const query = this.query.trim().toLowerCase();
        this.stepCount = ofTab.length;
        this.topPages = rankPages(ofTab, 5);
        this.filteredPages = ofTab.filter(page =>
            (!query || page.name.toLowerCase().includes(query) || page.views.some(view => view.location.toLowerCase().includes(query))) &&
            (!this.hideBackground || !this.isMostlyBackground(page)) &&
            (!this.onlyParams || page.views.some(view => this.queryParams(view.location).length > 0)) &&
            (!this.onlyClicks || page.clicks > 0));
        this._pauses.clear();
        let latestEnd: number | null = null;
        for (const page of this.filteredPages) {
            if (latestEnd !== null && page.start - latestEnd >= AnalyticsView.PAUSE_MS) {
                this._pauses.set(page.id, page.start - latestEnd);
            }
            latestEnd = latestEnd === null ? page.end : Math.max(latestEnd, page.end);
        }
    }

    onSearch(value: string): void {
        this.query = value;
        this.applyFilters();
    }

    toggleFilter(filter: 'hideBackground' | 'onlyParams' | 'onlyClicks'): void {
        this[filter] = !this[filter];
        this.applyFilters();
    }

    resetFilters(): void {
        this.query = '';
        this.hideBackground = this.onlyParams = this.onlyClicks = false;
        this.applyFilters();
    }

    /** Durée sans aucune navigation avant cette étape (0 si la visite est continue). */
    pauseBefore(page: NavigationPage): number {
        return this._pauses.get(page.id) ?? 0;
    }

    get hasGroups(): boolean {
        return this.filteredPages.some(page => page.views.length > 1);
    }

    get allExpanded(): boolean {
        return this.filteredPages.filter(page => page.views.length > 1).every(page => this._expanded.has(page.id));
    }

    toggleAll(): void {
        const groups = this.filteredPages.filter(page => page.views.length > 1);
        const expand = !this.allExpanded;
        groups.forEach(page => expand ? this._expanded.add(page.id) : this._expanded.delete(page.id));
    }

    /** Paramètres dont la valeur change d'une vue à l'autre d'un même groupe. */
    changedParams(page: NavigationPage): Set<string> {
        let changed = this._changedParams.get(page.id);
        if (!changed) {
            changed = new Set<string>();
            const seen = new Map<string, Set<string | null>>();
            const keys = new Set(page.views.flatMap(view => this.queryParams(view.location).map(param => param.key)));
            for (const view of page.views) {
                const values = new Map(this.queryParams(view.location).map(param => [param.key, param.value]));
                keys.forEach(key => {
                    const set = seen.get(key) ?? new Set<string | null>();
                    set.add(values.has(key) ? values.get(key) : null);
                    seen.set(key, set);
                });
            }
            seen.forEach((set, key) => set.size > 1 && changed.add(key));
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

    /** Amène une étape à l'écran (depuis la frise des onglets), en levant les filtres qui la masquent. */
    goToPage(page: NavigationPage): void {
        if (this.selectedTab !== null && this.selectedTab !== page.tab) {
            this.selectedTab = null;
        }
        this.applyFilters();
        if (!this.filteredPages.includes(page)) {
            this.resetFilters();
        }
        this.highlightedId = page.id;
        clearTimeout(this._highlightTimer);
        this._highlightTimer = setTimeout(() => this.highlightedId = null, 2000);
        setTimeout(() => document.getElementById('page-' + page.id)?.scrollIntoView({behavior: 'smooth', block: 'center'}));
    }

    /** Un clic sur une route du classement filtre l'historique sur cette route. */
    filterByRoute(ranked: RankedPage): void {
        this.query = this.isRouteFiltered(ranked) ? '' : this.displayRoute(ranked.route);
        this.applyFilters();
        if (this.query) {
            setTimeout(() => document.getElementById('history-card')?.scrollIntoView({behavior: 'smooth', block: 'start'}));
        }
    }

    isRouteFiltered(ranked: RankedPage): boolean {
        return this.query === this.displayRoute(ranked.route);
    }

    /** Export CSV (séparateur « ; » et BOM pour Excel) des vues actuellement affichées. */
    exportCsv(): void {
        const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
        const rows: (string | number)[][] = [['Début', 'Onglet', 'Page', 'Route', 'Paramètres', 'Durée (ms)', 'Visible (ms)', 'Clics']];
        for (const page of this.filteredPages) {
            for (const view of page.views) {
                rows.push([new Date(view.start).toISOString(), page.tab + 1, view.name, this.displayRoute(view.location),
                    (view.location.split('?')[1] ?? ''), view.durationMs, view.activeMs, view.clicks]);
            }
        }
        const content = '\ufeff' + rows.map(row => row.map(escape).join(';')).join('\r\n');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([content], {type: 'text/csv;charset=utf-8'}));
        link.download = `parcours-${(this.history.summary.user || 'utilisateur').replace(/[^\w.-]+/g, '_')}.csv`;
        link.click();
        URL.revokeObjectURL(link.href);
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

        this._navigationService.load(this.params.instanceId, this.params.start, this.params.end)
            .pipe(takeUntil(this.$cancelRequests), takeUntil(this.$destroy), finalize(() => this.loading = false))
            .subscribe({
                next: result => {
                    this.result = result;
                    this.selectedTab = null;
                    this._expanded.clear();
                    this._changedParams.clear();
                    this.query = '';
                    this.hideBackground = this.onlyParams = this.onlyClicks = false;
                    this.applyFilters();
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

    /** Route lisible : ni l'hôte ni la query string (souvent des filtres très longs) ; l'URL complète reste en infobulle. */
    displayRoute(location: string): string {
        return (location ?? '').replace(/^https?:\/\/[^/]+/, '').replace(/\?.*$/, '');
    }

    /** Paramètres d'URL décodés, mémorisés par location : seule la query string distingue les vues d'une même route. */
    private readonly _queryParams = new Map<string, QueryParam[]>();

    queryParams(location: string): QueryParam[] {
        let params = this._queryParams.get(location);
        if (!params) {
            const query = (location ?? '').split('?')[1] ?? '';
            params = query.split('&').filter(Boolean).map(entry => {
                const separator = entry.indexOf('=');
                return separator < 0
                    ? {key: AnalyticsView.decode(entry), value: ''}
                    : {key: AnalyticsView.decode(entry.slice(0, separator)), value: AnalyticsView.decode(entry.slice(separator + 1))};
            });
            this._queryParams.set(location, params);
        }
        return params;
    }

    private static decode(value: string): string {
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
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

    private static readonly DAY_FORMAT = new Intl.DateTimeFormat('fr-FR', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});

    formatDay(instant: number): string {
        return AnalyticsView.DAY_FORMAT.format(instant);
    }

    private static readonly TAB_COLORS = ['#1464dc', '#d97706', '#7c3aed', '#0d9488', '#db2777', '#65a30d'];

    tabColor(index: number): string {
        return AnalyticsView.TAB_COLORS[index % AnalyticsView.TAB_COLORS.length];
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

    tabPages(tab: NavigationTab): NavigationPage[] {
        return this.history.pages.filter(page => page.tab === tab.index);
    }

    selectTab(tab: NavigationTab) {
        this.selectedTab = this.selectedTab === tab.index ? null : tab.index;
        this.applyFilters();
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
            this.params.instanceId = params.id;
            this._pageTitleService.set({
                icon: 'tab_recent',
                iconOutlined: true,
                title: 'Historique de navigation'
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

    onClickView(event: MouseEvent, view: Pick<NavigationView, 'id'>) {
        if (event.ctrlKey) {
            this._router.open(`#/session/view/` + view.id, '_blank')
        } else {
            void this._router.navigate(['session', 'view', view.id]);
        }
    }
}
