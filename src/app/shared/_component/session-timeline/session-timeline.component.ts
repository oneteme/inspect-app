import {Component, inject, Input, OnDestroy} from '@angular/core';
import {finalize, Subject, takeUntil} from 'rxjs';
import {ExceptionInfo, SessionEvent} from '../../../model/trace.model';
import {MatDialog} from '@angular/material/dialog';
import {StacktraceDialogComponent} from '../exception-display/stacktrace-dialog/stacktrace-dialog.component';
import {ExceptionService} from "../../../service/jquery/exception.service";
import {formatDuration} from "../../pipe/duration.pipe";

interface TimelineItem {
    kind: 'event' | 'exception';
    event?: SessionEvent;
    exception?: ExceptionInfo;
}

@Component({
    selector: 'session-timeline',
    templateUrl: './session-timeline.component.html',
    styleUrls: ['./session-timeline.component.scss']
})
export class SessionTimelineComponent implements OnDestroy {
    private readonly _exceptionService: ExceptionService = inject(ExceptionService);

    copiedItem: TimelineItem | null = null;
    copyFeedback = '';
    copySucceeded = false;
    private readonly expandedEventMessages = new Set<TimelineItem>();
    private readonly expandedExceptionMessages = new Set<TimelineItem>();
    private readonly exceptionMessageLengthThreshold = 120;
    private readonly _destroy$ = new Subject<void>();
    private readonly _stacktraceCache = new Map<string, {stacktrace: string, cause: string}>();
    private readonly _pendingStacktraceKeys = new Set<string>();
    private copyTimer?: ReturnType<typeof setTimeout>;

    constructor(private dialog: MatDialog) {}

    private _events: SessionEvent[] = [];
    private _exceptions: ExceptionInfo[] = [];
    displayedItems: TimelineItem[] = [];
    private _items: TimelineItem[] = [];

    private readonly collapsedMessageLimit = 120;
    private readonly expandedMessageLimit = 10_000;

    getDisplayedMessage(item: TimelineItem, isException: boolean): string {
        const message = isException
            ? item.exception?.message ?? ''
            : item.event?.value ?? '';

        const limit = this.isMessageExpanded(item, isException)
            ? this.expandedMessageLimit
            : this.collapsedMessageLimit;

        return message.length > limit
            ? message.slice(0, limit) + '…'
            : message;
    }

    isExpandedMessageTruncated(item: TimelineItem, isException: boolean): boolean {
        const message = isException ? item.exception?.message : item.event?.value;
        return this.isMessageExpanded(item, isException)
            && (message?.length ?? 0) > this.expandedMessageLimit;
    }

    @Input()
    set events(events: SessionEvent[] | null | undefined) {
        this._events = events ?? [];
        this.updateDisplayedItems();
    }

    get events(): SessionEvent[] {
        return this._events;
    }

    @Input()
    set exceptions(exceptions: ExceptionInfo | ExceptionInfo[] | null | undefined) {
        if (!exceptions) {
            this._exceptions = [];
        } else if (Array.isArray(exceptions)) {
            this._exceptions = exceptions;
        } else {
            this._exceptions = [exceptions];
        }
        this.updateDisplayedItems();
    }

    get exceptions(): ExceptionInfo[] {
        return this._exceptions;
    }

    private updateDisplayedItems(): void {
        this._items = [
            ...this.events.map(event => ({kind: 'event' as const, event})),
            ...this.exceptions.map(exception => ({kind: 'exception' as const, exception}))
        ].sort((first, second) => {
            const firstInstant = this.getItemInstant(first);
            const secondInstant = this.getItemInstant(second);

            if (firstInstant === null) {
                return 1;
            }
            if (secondInstant === null) {
                return -1;
            }
            return firstInstant - secondInstant;
        });
        this.displayedItems = this._items;
    }

    getItemInstant(item: TimelineItem): number | null {
        if (item.kind === 'event') {
            return item.event?.instant ?? null;
        }

        const offset = item.exception?.offset;
        if (offset === undefined) {
            return null;
        }

        return this.normalizeTimestamp(offset);
    }

    getExceptionTimestamp(exception: ExceptionInfo): number | null {
        if (exception.offset === undefined) {
            return null;
        }

        return this.normalizeTimestamp(exception.offset);
    }

    private normalizeTimestamp(timestamp: number): number {
        // Les événements utilisent des secondes ; l'API peut fournir l'offset en ms.
        return Math.abs(timestamp) >= 100000000000 ? timestamp / 1000 : timestamp;
    }

    getItemCategory(item: TimelineItem): 'page' | 'user' | 'status' | 'exception' | 'unknown' {
        return item.kind === 'exception' ? 'exception' : this.getEventCategory(item.event?.type ?? '');
    }

    getItemLabel(item: TimelineItem): string {
        return item.kind === 'exception' ? '' : this.getEventLabel(item.event?.type ?? '');
    }

    getItemIcon(item: TimelineItem): string {
        // chat_error n'est pas disponible dans la police Material chargée par l'application.
        return item.kind === 'exception' ? 'chat_error' : this.getEventIcon(item);
    }

    getItemCategoryLabel(item: TimelineItem): string {
        return item.kind === 'exception' ? 'Exception applicative' : this.getEventCategoryLabel(item.event?.type ?? '');
    }

    getItemClipboardText(item: TimelineItem): string {
        if (item.kind === 'exception') {
            const exception = item.exception;
            return `${exception?.type ? `${exception.type}: ` : ''}${exception?.message ?? ''}`;
        }

        return [this.getItemLabel(item), item.event?.value, item.event?.location]
            .filter(Boolean)
            .join(' : ');
    }

    hasLongMessage(item: TimelineItem, isException: boolean): boolean {
        if (isException) {
            return (item.exception?.message?.length ?? 0) > this.exceptionMessageLengthThreshold;
        }
        return (item.event?.value?.length ?? 0) > this.exceptionMessageLengthThreshold;
    }

    isMessageExpanded(item: TimelineItem, isException: boolean): boolean {
        return isException ? this.expandedExceptionMessages.has(item) : this.expandedEventMessages.has(item);
    }

    isMessageCollapsed(item: TimelineItem, isException: boolean): boolean {
        return this.hasLongMessage(item, isException) && !this.isMessageExpanded(item, isException);
    }

    toggleMessage(item: TimelineItem, isException: boolean): void {
        if (this.isMessageExpanded(item, isException)) {
            if (isException) {
                this.expandedExceptionMessages.delete(item);
            } else {
                this.expandedEventMessages.delete(item);
            }
        } else {
            if (isException) {
                this.expandedExceptionMessages.add(item);
            } else {
                this.expandedEventMessages.add(item);
            }
        }
    }

    onItemCopied(item: TimelineItem, success: boolean): void {
        this.copiedItem = item;
        this.copySucceeded = success;
        this.copyFeedback = success ? 'Copié !' : 'Échec de la copie';
        clearTimeout(this.copyTimer);
        this.copyTimer = setTimeout(() => this.copiedItem = null, 2000);
    }

    showExceptionStacktrace(exception: ExceptionInfo): void {
        const cacheKey = `${exception.traceId}|${exception.offset}|${exception.traceType}`;
        const cached = this._stacktraceCache.get(cacheKey);

        if (cached) {
            this.openStacktraceDialog(exception, cached);
            return;
        }

        if (this._pendingStacktraceKeys.has(cacheKey)) {
            return;
        }

        this._pendingStacktraceKeys.add(cacheKey);
        this._exceptionService.getStacktrace(exception.traceId, exception.offset, exception.traceType)
            .pipe(
                takeUntil(this._destroy$),
                finalize(() =>
                    this._pendingStacktraceKeys.delete(cacheKey))
            )
            .subscribe({
                next: res => {
                    this._stacktraceCache.set(cacheKey, res);
                    this.openStacktraceDialog(exception, res);
                }
            });
    }

    private openStacktraceDialog(exception: ExceptionInfo, res: {stacktrace: string, cause: string}): void {
        this.dialog.open(StacktraceDialogComponent, {
            width: '80vw',
            height: '60vh',
            data: {
                type: exception.type,
                message: exception.message,
                stack: res.stacktrace,
                cause: res.cause
            }
        });
    }

    ngOnDestroy(): void {
        clearTimeout(this.copyTimer);
        this._destroy$.next();
        this._destroy$.complete();
    }

    getElapsedTimeBetween(current: TimelineItem, next?: TimelineItem): string | null {
        if (!next) {
            return null;
        }

        const currentInstant = this.getItemInstant(current);
        const nextInstant = this.getItemInstant(next);

        if (currentInstant === null || nextInstant === null) {
            return null;
        }

        const diffSeconds = nextInstant - currentInstant;
        if (diffSeconds < 0) {
            return null;
        }

        return `+ ${formatDuration(diffSeconds)}`;
    }

    getEventLabel(type: string): string {
        switch (type) {
            case 'DOMContentLoaded':
            case 'Initialisation':
                return 'Page prête';
            case 'DOC_VISIBLE':
            case 'Tab-focus':
                return 'Page visible';
            case 'DOC_HIDDEN':
            case 'Tab-blur':
                return 'Page masquée';
            case 'click':
            case 'Click':
                return 'Clic';
            case 'dblclick':
            case 'Dblclick':
                return 'Double-clic';
            case 'Change':
            case 'change':
                return 'Valeur modifiée';
            case 'scroll':
            case 'Scroll':
                return 'Défilement';
            case 'scrollend':
            case 'Scrollend':
                return 'Fin du défilement';
            case 'resize':
            case 'Resize':
                return 'Fenêtre redimensionnée';
            case 'zoom':
            case 'Zoom':
                return 'Zoom modifié';
            case 'info':
            case 'INFO':
                return '';
            case 'warn':
            case 'WARN':
                return '';
            case 'error':
            case 'ERROR':
                return '';
            default:
                return 'Autre événement';
        }
    }

    getEventIcon(item: TimelineItem): string {
        switch (item.event?.type) {
            case 'DOMContentLoaded':
            case 'Initialisation':
                return 'language';
            case 'click':
            case 'Click':
                return 'left_click';
            case 'dblclick':
            case 'Dblclick':
                return 'ads_click';
            case 'scroll':
            case 'Scroll':
                return 'swipe_vertical';
            case 'resize':
            case 'Resize':
                return 'resize';
            case 'Zoom':
                return item.event?.value?.startsWith('-') ? 'zoom_out' : 'zoom_in';
            case 'DOC_HIDDEN':
            case 'Tab-blur':
                return 'visibility_off';
            case 'DOC_VISIBLE':
            case 'Tab-focus':
                return 'visibility';
            case 'Change':
                return 'edit';
            case 'info':
            case 'INFO':
                return 'info';
            case 'warn':
            case 'WARN':
                return 'error';
            case 'error':
            case 'ERROR':
                return 'cancel';
            default:
                return 'radio_button_checked';
        }
    }

    getEventCategory(type: string): 'page' | 'user' | 'status' | 'unknown' {
        switch (type) {
            case 'DOMContentLoaded':
            case 'DOC_VISIBLE':
            case 'DOC_HIDDEN':
            case 'Initialisation':
            case 'Tab-focus':
            case 'Tab-blur':
                return 'page';
            case 'resize':
            case 'click':
            case 'dblclick':
            case 'change':
            case 'scroll':
            case 'zoom':
            case 'Resize':
            case 'Click':
            case 'Dblclick':
            case 'Change':
            case 'Scroll':
            case 'Zoom':
                return 'user';
            case 'info':
            case 'INFO':
            case 'warn':
            case 'WARN':
            case 'error':
            case 'ERROR':
                return 'status';
            default:
                return 'unknown';
        }
    }

    getEventCategoryLabel(type: string): string {
        switch (this.getEventCategory(type)) {
            case 'page':
                return 'Événement de page';
            case 'user':
                return 'Action utilisateur';
            case 'status':
                return 'Log applicatif';
            default:
                return 'Type d’événement inconnu';
        }
    }
}
