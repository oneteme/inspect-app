import {Component, inject, OnDestroy} from "@angular/core";
import {ActivatedRoute} from "@angular/router";
import {EnvRouter} from "../../service/router.service";
import {FormControl, FormGroup, Validators} from "@angular/forms";
import {DateAdapter, MAT_DATE_FORMATS} from "@angular/material/core";
import {MAT_DATE_RANGE_SELECTION_STRATEGY} from "@angular/material/datepicker";
import {PageEvent} from "@angular/material/paginator";
import {CustomDateAdapter} from "../../shared/material/custom-date-adapter";
import {CustomDateRangeSelectionStrategy} from "../../shared/material/custom-date-range-selection-strategy";
import {MY_DATE_FORMATS} from "../../shared/shared.module";
import {app} from "../../../environments/environment";
import {PageTitleService} from '../../service/page-title.service';
import {combineLatest, finalize, Subject, takeUntil} from "rxjs";
import {IPeriod, IStep, IStepFrom, Period} from "../../model/conf.model";
import {getDefaultTodayPeriod, toDisplayedPeriodEnd} from "../../shared/period-filter";
import {NavigationHistoryService, NavigationResult} from "../../service/navigation-history.service";
import {formatSpan, NavigationHistory, NavigationPage, NavigationTab, NavigationView, plural, PresenceSegment, rankPages, RankedPage} from "./navigation-history";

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
    readonly plural = plural;
    readonly pageSize = 20;
    result: NavigationResult | null = null;
    selectedTab: number | null = null;
    currentPage = 0;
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
        this._pageTitleService.clear();
    }

    get history(): NavigationHistory | null {
        return this.result?.history ?? null;
    }

    get hasData(): boolean {
        return !!this.history && this.history.pages.length > 0;
    }

    get filteredPages(): NavigationPage[] {
        const pages = this.history?.pages ?? [];
        return this.selectedTab === null ? pages : pages.filter(page => page.tab === this.selectedTab);
    }

    get displayedPages(): NavigationPage[] {
        const offset = this.currentPage * this.pageSize;
        return this.filteredPages.slice(offset, offset + this.pageSize);
    }

    /** Classement des routes les plus consultées, limité à l'onglet sélectionné le cas échéant. */
    get topPages(): RankedPage[] {
        return rankPages(this.filteredPages, 5);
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
                    this.currentPage = 0;
                    this._expanded.clear();
                    this.axisTicks = this.buildAxisTicks();
                },
                error: () => {
                    this.loadError = true;
                    this.result = null;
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

    /** Détail d'une vue regroupée : seule la query string distingue les vues d'une même route. */
    displayQuery(location: string): string {
        const query = (location ?? '').split('?')[1];
        if (!query) {
            return '(sans paramètre)';
        }
        try {
            return '?' + decodeURIComponent(query);
        } catch {
            return '?' + query;
        }
    }

    queryParamCount(location: string): number {
        const query = (location ?? '').split('?')[1];
        return query ? query.split('&').filter(Boolean).length : 0;
    }

    /** Un séparateur de jour n'est utile que si la visite chevauche plusieurs jours. */
    startsNewDay(index: number): boolean {
        if (!this.multiDay) {
            return false;
        }
        const pages = this.displayedPages;
        return index === 0 || new Date(pages[index - 1].start).toDateString() !== new Date(pages[index].start).toDateString();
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
        this.currentPage = 0;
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

    onPageChange(event: PageEvent): void {
        this.currentPage = event.pageIndex;
    }
}
