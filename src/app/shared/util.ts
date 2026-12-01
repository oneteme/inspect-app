import { ChartPeriodGranularity, comparePeriodLabels, formatPeriodLabel, PERIOD_AUTO_OPTION_ID } from "@oneteme/jquery-core";
import { DatePipe } from "@angular/common";
import {ChartGroup} from "../model/chart.model";
import { Filter, FilterMap, Operation } from "../views/constants";
import { statusTrancheLabel } from "../views/kpi/kpi.config";
import { makeDateTimePeriod, makeDateTimePeriodFrom } from "src/environments/environment";

export class Utils {


    reIcon: any = {

    }
    dbactionIcon: any =
        {
            'CONNECTION': '#1423DC',
            'METADATA': '#2134CB',
            'STATEMENT': '#2E45BA',
            'EXECUTE': '#3B56A9',
            'RESULTSET': "#486798",
            'SELECT': '#557887',
            'UPDATE': '#628976',
            'BATCH': '#6F9A65',
            'COMMIT': '#7CAB54',
            'ROLLBACK': '#89BC43',
            'FETCH': '#96CD32',
            ' ': '#e9ecef'
        };
    protocol: any = {
        'http': 'fa-solid fa-lock-open',
        'https': 'fa-solid fa-lock'
    }
    os: any = {
        'Windows 10.0': 'fa-brands fa-windows',
        'Windows 10': 'fa-brands fa-windows',
        'Linux': 'fa-brands fa-linux fa-xl',
    }
    re: any = {
        'firefox': 'fa-brands fa-firefox-browser fa-xl',
        'chrome': 'fa-brands fa-chrome fa-xl',
        'java': 'fa-brands fa-java fa-xl',
    }

    static getStateColor(status: number) { // put it in util class 

        if (status >= 200 && status < 300)
            return "green"

        if (status >= 300 && status < 500)
            return "orange"

        if (status >= 500)
            return 'red';
        return "gray"
    }

    static getStateColorBool(completed: boolean) {
        if (completed)
            return 'green'
        return 'red';
    }

    static statusBorder(completed: any): { [key: string]: string } {
        if (typeof completed == "boolean") {
            return { 'box-shadow': '4px 0px 0px 0px ' + this.getStateColorBool(completed) + ' inset' };
        }
        return { 'box-shadow': '4px 0px 0px 0px ' + this.getStateColor(completed) + ' inset' };
    }

    static getContentTypeIcon(contentType?: string): string {
        const type = contentType?.split(';', 1)[0].trim().toLowerCase() ?? '';

        if (type.includes('json')) return 'file_json';
        if (type.includes('xml')) return 'code_xml';
        if (type.includes('html')) return 'html';
        if (type.includes('css')) return 'css';
        if (type.includes('js'))return 'javascript';
        if (type.includes('csv')) return 'csv';
        if (/tsv|tab-separated/.test(type)) return 'tsv';
        if (/excel|xls/.test(type)) return 'table_view';
        if (/docx|doc/.test(type)) return 'docs';
        if (type.includes('png')) return 'file_png';
        if (/jpeg|jpg/.test(type)) return 'image';
        if (type.includes('gif')) return 'gif_box';
        if (type.includes('zip')) return 'folder_zip';
        if (type.includes('markdown')) return 'markdown';
        if (type.includes('pdf')) return 'picture_as_pdf';
        if (type.includes('txt')) return 'description';
        if (type.includes('form')) return 'list_alt';
        if (type.includes('stream')) return 'deployed_code';
        return 'text_snippet';
    }

    convertSeconds = (seconds: number): string => {
        const hours = Math.round(Math.floor(seconds / 3600))
        const minutes = Math.round(Math.floor((seconds % 3600) / 60))
        const remainingSeconds = Math.round(seconds % 60)

        const hourString = hours > 0 ? `${hours}h` : ''
        const minuteString = minutes > 0 ? `${minutes}min` : ''
        const secondString = `${remainingSeconds}s`

        if (hours > 0) {
            return `${hourString}, ${minuteString || '0 min'} ${secondString ? ': ' + secondString : ''}`
        } else if (!hours && minutes > 0) {
            return `${minuteString} ${secondString ? ': ' + secondString : ''}`
        }

        return secondString
    }

    getRe(re: string) {

        let result = re
        if (re) {
            Object.keys(this.re).forEach(element => {
                const startIndex = re.indexOf(element);
                if (startIndex != -1) {
                    const endIndex = startIndex + element.length;
                    const icon = re.substring(startIndex, endIndex);
                    result = '<i class="' + this.re[icon] + '"></i> ' + re
                }
            });
        }
        return result;
    }

    static getSessionUrl(selectedSession: any) {
        return `${selectedSession?.protocol ? selectedSession?.protocol + '://' : ''}${selectedSession?.host ? selectedSession?.host : ''}${selectedSession?.port > 0 ? ':' + selectedSession?.port : ''}${selectedSession?.path ? selectedSession?.path : ''}${selectedSession?.query ? '?' + selectedSession?.query : ''}`
    }

    static getElapsedTime(end: number, start: number,) {
        return (new Date(end * 1000).getTime() - new Date(start * 1000).getTime()) / 1000
    }

}

export function groupingBy(arr: any[], field: string): {[key: string]: any[]} {
    return arr.reduce((acc, o) => {
        const key = o[field];
        if (!acc[key]) {
            acc[key] = [];
        }
        acc[key].push(o);
        return acc;
    }, {})
}

export function recreateDate(chartGroup: string, row: any, start: Date): {start: Date, end: Date} {
    switch (chartGroup) {
        case "hour": {
            const hour = Number.parseInt(row['date']);
            const startDate = new Date(start);
            const endDate = new Date(startDate);
            startDate.setHours(hour, 0, 0, 0);
            endDate.setHours(hour + 1, 0, 0, 0);
            return { start: startDate, end: endDate };
        }
        case "date": {
            const startDate = new Date(row["date"]);
            const endDate = new Date(startDate);
            endDate.setDate(endDate.getDate() + 1);
            return { start: startDate, end: endDate };
        }
        case "week": {
            const weekNumber = row['date'];
            const year = row['year'];

            // Calculer le premier jour de la semaine ISO (lundi)
            const jan4 = new Date(year, 0, 4);
            const dayOfWeek = jan4.getDay() || 7;
            const startDate = new Date(jan4);
            startDate.setDate(jan4.getDate() - dayOfWeek + 1 + (weekNumber - 1) * 7);
            startDate.setHours(0, 0, 0, 0);

            const endDate = new Date(startDate);
            endDate.setDate(endDate.getDate() + 7);

            return { start: startDate, end: endDate };
        }
        case "month": {
            const month = row['date'] - 1; // Les mois sont 0-indexés en JS
            const year = row['year'];

            const startDate = new Date(year, month, 1, 0, 0, 0, 0);
            const endDate = new Date(year, month + 1, 1, 0, 0, 0, 0);

            return { start: startDate, end: endDate };
        }
        case "year": {
            const year = row['date'];

            const startDate = new Date(year, 0, 1, 0, 0, 0, 0);
            const endDate = new Date(year + 1, 0, 1, 0, 0, 0, 0);

            return { start: startDate, end: endDate };
        }
        default:
            return null;
    }
}

function isSameLocalDay(a: Date, b: Date): boolean {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function periodManagement(start: Date, end: Date): string {
    const dayDiff = (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000);

    // Une fenêtre de moins de 24 h à cheval sur deux jours garde les jours : les heures ne doivent pas fusionner.
    if (dayDiff <= 1 && isSameLocalDay(start, new Date(end.getTime() - 1))) { // 24 heures
        return ChartGroup.byHour;
    }
    if (dayDiff <= 24) {
        return ChartGroup.monthDay;
    }
    if (Math.round(dayDiff / 7) <= 24) {
        return ChartGroup.yearWeek;
    }
    if (Math.round(dayDiff / 30) <= 24) {
        return ChartGroup.yearMonth;
    }
    return ChartGroup.byYear;
}

export type ActivityPeriodGroup = 'yearMonth' | 'yearWeek' | 'monthDay' | 'hour' | 'hourMinute';

export function activityPeriodManagement(start: Date, end: Date): ActivityPeriodGroup {
    const group = periodManagement(start, end);
    if (group === ChartGroup.byHour) {
        const durationMinutes = (end.getTime() - start.getTime()) / (60 * 1000);
        return durationMinutes <= 24 ? 'hourMinute' : 'hour';
    }
    if (group === ChartGroup.monthDay) return 'monthDay';
    if (group === ChartGroup.yearWeek) return 'yearWeek';
    return 'yearMonth';
}

export const formatters: any = {

    year: function byYear(r: any[], _datePipe: DatePipe, nameOutput: string = 'date') {
        r.forEach(e => {
            const date = new Date(e['date'], 0);
            e[nameOutput] = _datePipe.transform(date, 'y');
        });
    },

    yearMonth: function byMonth(r: any[], _datePipe: DatePipe, nameOutput: string = 'date') {
        r.forEach(e => {
            const date = new Date(e['year'], e['date'] - 1, 1);
            e[nameOutput] = _datePipe.transform(date, 'MMM yy');
        });
    },

    yearWeek: function byWeek(r: any[], _datePipe: DatePipe, nameOutput: string = 'date') {
        r.forEach(e => {
            e[nameOutput] = `${e['date']}`
        });
    },

    monthDay: function byMonthDay(r: any[], _datePipe: DatePipe, nameOutput: string = 'date') {
        r.forEach(e => {
            const ts = e['date'];
            if (!ts) return;
            const d = new Date(ts);
            const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            e[nameOutput] = _datePipe.transform(date, 'd MMM');
        });
    },

    date: function byDay(r: any[], _datePipe: DatePipe, nameOutput: string = 'date') {
        r.forEach(e => {
            const ts = e['date'];
            if (!ts) return;
            const d = new Date(ts);
            const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
            e[nameOutput] = _datePipe.transform(date, 'd MMM yy');
        });
    },

    hour: function byHour(r: any[], _datePipe: DatePipe, nameOutput: string = 'date') {
        r.forEach(e => {
            const date = new Date(2000, 1, 1, e['date']);
            e[nameOutput] = _datePipe.transform(date, 'shortTime');
        });
    }
}

/** `dateHour` est un bucket composite (jour + heure) construit par `rest-session.service.ts` : il évite de fusionner les heures de plusieurs jours. */
const PERIOD_GRANULARITY_BY_GROUP: Record<string, ChartPeriodGranularity> = {
    hour: 'hour',
    dateHour: 'monthDayHour',
    date: 'date',
    monthDay: 'monthDay',
    yearWeek: 'yearWeek',
    yearMonth: 'yearMonth',
    year: 'year',
};

/** Granularité core (`monthDayHour`) → groupedBy serveur, quand les deux noms diffèrent. */
const SERVER_GROUP_BY_PERIOD_OPTION: Record<string, string> = {
    monthDayHour: 'dateHour',
};

/** Choix de la granularité « Automatique » à partir de la période. */
export type AutoPeriodResolver = (start: Date, end: Date) => string;

/** Granularité serveur (groupedBy) correspondant à une variante choisie ; « Automatique » suit la période (`auto`, `periodManagement` par défaut). */
export function resolvePeriodGranularity(optionId: string | undefined, start: Date, end: Date, auto: AutoPeriodResolver = periodManagement): string {
    if (!optionId || optionId === PERIOD_AUTO_OPTION_ID) return auto(start, end);
    return SERVER_GROUP_BY_PERIOD_OPTION[optionId] ?? optionId;
}

/** Granularités serveur d'un graphique : `axis` pour la Date de l'axe (X ou Grouper par, jamais les deux) et `filter` pour le filtre Date. */
export interface PeriodGranularities {
    axis: string;
    filter: string;
}

export interface PeriodGranularityState {
    selectedX?: string;
    selectedXOption?: string;
    selectedGroupBy?: string;
    selectedGroupByOption?: string;
    selectedSliceOptions?: Record<string, string>;
}

/** Chaque menu garde sa propre variante ; une variante non choisie vaut « Automatique ». */
export function resolvePeriodGranularities(state: PeriodGranularityState, start: Date, end: Date, auto: AutoPeriodResolver = periodManagement): PeriodGranularities {
    const axisIsDate = state.selectedX === 'date' || state.selectedGroupBy === 'date';
    const groupByOption = state.selectedGroupBy === 'date' ? state.selectedGroupByOption : undefined;
    const axisOption = state.selectedX === 'date' ? state.selectedXOption : groupByOption;
    const axis = resolvePeriodGranularity(axisOption, start, end, auto);
    const filter = resolvePeriodGranularity(state.selectedSliceOptions?.['date'], start, end, auto);
    // Le filtre Date→Heure reste en couples jour/heure (cf. dateHourCriteria) ; un axe Date en « Automatique » suit ce bucket composite.
    const promoteAxis = axisIsDate && axis === 'hour' && filter === 'dateHour';
    return { axis: promoteAxis ? 'dateHour' : axis, filter };
}

/**
 * Formate les libellés de période (buckets UTC renvoyés par le serveur) en français et les trie chronologiquement.
 * `datePipe` n'est plus utilisé, il reste accepté pour les appelants existants.
 * `from` ancre le tri des périodes `monthDay` (plages à cheval sur le 1er janvier).
 */
export function formatChartDates(data: any[], groupedBy: string, _datePipe?: DatePipe, from?: Date): any[] {
    const granularity = PERIOD_GRANULARITY_BY_GROUP[groupedBy];
    if (!data || data.length === 0 || !granularity) {
        return data;
    }

    return [...data]
        .sort((a, b) => comparePeriodLabels(a.date, b.date, granularity, from))
        .map(row => ({ ...row, date: row.date == null ? row.date : formatPeriodLabel(row.date, granularity) }));
}

/** Libellés et tri des valeurs de tranche « date » (valeurs brutes du serveur). */
export function buildPeriodSliceDisplay(groupedBy: string, from?: Date): { formatLabel: (raw: string) => string; compareKeys: (a: string, b: string) => number } | undefined {
    const granularity = PERIOD_GRANULARITY_BY_GROUP[groupedBy];
    if (!granularity) {
        return undefined;
    }
    return {
        formatLabel: raw => formatPeriodLabel(raw, granularity),
        compareKeys: (a, b) => comparePeriodLabels(a, b, granularity, from),
    };
}

/** Renvoie `current` à l'identique si la granularité n'a pas changé, pour éviter de reconstruire le graphique. */
export function resolveViewGranularity(state: PeriodGranularityState, current: PeriodGranularities, start: Date, end: Date, auto: AutoPeriodResolver = periodManagement): PeriodGranularities {
    const next = resolvePeriodGranularities(state, start, end, auto);
    return next.axis === current.axis && next.filter === current.filter ? current : next;
}

/** Libellés et tri des tranches d'un menu : statut (`status_tranche`) ou date selon la granularité du menu. */
export function resolvePeriodSliceDisplay(filterKey: string, granularity: string, from?: Date) {
    if (filterKey === 'status_tranche') {
        return { formatLabel: statusTrancheLabel, compareKeys: (a: string, b: string) => a.localeCompare(b) };
    }
    return filterKey === 'date' ? buildPeriodSliceDisplay(granularity, from) : undefined;
}


export function mapParams(filters: Filter[], filter: FilterMap) {
    return Object.entries(filter).reduce((accumulator: any, [key, value]: any) => {

        const f = filters.find(f => f.key.toLowerCase() == key)

        const val = Array.isArray(value) ? value.join(',') : value
        if (f && f.op.value != Operation.eq.value) {
            accumulator[`${key}.${f.op.value}`] = val;
        } else {
            accumulator[`${key}`] = val;
        }
        return accumulator;
    }, {});
}

export function extractInfo(filterKey: string) {
    const r = /^(.*?)__(.*)$/;
    const match = r.exec(filterKey);
    if (match) {
        return {
            controlName: match[1],
            key: match[2]
        }
    }
    return null;
}

export function getElapsedTime(end: number, start: number) {
    return end - start;
}

export function toArrayParam(value: any): any[] {
    if (!value) {
        return [];
    }
    return Array.isArray(value) ? value : [value];
}

export function extractPeriod(regPeriod: string, name: string){
    const pattern  = /LAST_(\d+)(_\d+)?/;
    const match = pattern.exec(regPeriod);
    if(!match[1]){
        throw new Error(`bad value ${name}=${regPeriod}, pattern=${pattern}`)
    }
    if(match[2]){
        match[2] = match[2].substring(1);
        return makeDateTimePeriodFrom(+match[1],+match[2])
    }
    return makeDateTimePeriod(+match[1]);
}

export function getErrorClassName(o:any): string{
    if (o.exception?.message || o.exception?.type) {
        return "error"
    }
    return '';
}

export function groupByField(arr: any[], field: string): {[key: string]: any[]}{
    return arr.reduce((acc: {[key: string]: any[]}, o)=> {
        let key: string = o[field];
        acc[key] = acc[key] || [];
        acc[key].push(o);
        return acc;
    }, {});
}


export function countByFields<T>(arr: any[], combiner: (args: any[], o: string)=> T, fields: string[]): {[key: string]: T}{
    return fields.reduce((acc: {[key: string]: T}, o)=> {
        acc[o] = combiner(arr, o);
        return acc;
    }, {});
}

export function showifnotnull(value: any,fn: (value:any)=>any) {
    if(value)
        return fn(value);
    return "";
}

export function getDataForRange(items: any[], start: number, end: number) {
    return items.filter(c=> (c.end>= start && c.start <=end))
}


export function groupByColor<T>(array: T[], fn: (o: T) => any): { [name: string]: T[] } { // todo : refacto
  const colors = ["#4f46e5", "#0891b2", "#059669", "#d97706", "#e11d48"];
  let i = 0;
  return array.reduce((acc: any, item: any) => {
    let id = fn(item);
    if (id) {
      if (!acc[id]) {
        if (i == 4) {
          i = 0;
        }
        acc[id] = colors[i];
        i++;
      }
    }
    return acc;
  }, {})
}

export function   getStringOrCall(o?: any) {
    return typeof o === "function" ? o() : o;
}

export function volumeSubtitle(rows: any[], distinctSingular: string, distinctPlural: string): string {
  if (!rows?.length) return '';
  const distinct = rows.length;
  return `${distinct} ${distinct > 1 ? distinctPlural : distinctSingular}`;
}

const SIZE_UNIT_MULTIPLIERS: Record<string, number> = {
    B: 1,
    KB: 1000,
    MB: 1000 ** 2,
    GB: 1000 ** 3,
    TB: 1000 ** 4
};

export function parseSizeToBytes(value: string): number {
    const match = /^([\d.,]+)\s*([A-Za-z]+)$/.exec(value?.trim() ?? '');
    if (!match) return 0;
    const amount = Number(match[1].replace(',', '.'));
    const unit = match[2].toUpperCase();
    const multiplier = SIZE_UNIT_MULTIPLIERS[unit] ?? 1;
    return Number.isFinite(amount) ? amount * multiplier : 0;
}

export function shallowEqual(
    a: {[key: string | symbol]: any},
    b: {[key: string | symbol]: any},
): boolean {
    const k1 = a ? getDataKeys(a) : undefined;
    const k2 = b ? getDataKeys(b) : undefined;
    if (!k1 || !k2 || k1.length != k2.length) {
        return false;
    }
    let key: string | symbol;
    for (let i = 0; i < k1.length; i++) {
        key = k1[i];
        if (!equalArraysOrString(a[key], b[key])) {
            return false;
        }
    }
    return true;
}

export function getDataKeys(obj: Object): Array<string | symbol> {
    return [...Object.keys(obj), ...Object.getOwnPropertySymbols(obj)];
}

export function equalArraysOrString(a: string | string[], b: string | string[]) {
    if (Array.isArray(a) && Array.isArray(b)) {
        if (a.length !== b.length) return false;
        const aSorted = [...a].sort();
        const bSorted = [...b].sort();
        return aSorted.every((val, index) => bSorted[index] === val);
    }
    return a === b;
}

export function convertScheduleInterval(interval: number | string): string {
    if (typeof interval === 'number') {
        return String(interval);
    }

    const match = /^(-)?P(?=\d|T\d)(?:(\d+)D)?(?:T(?=\d)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/.exec(interval);

    if (!match) {
        throw new Error(`Durée invalide : ${interval}`);
    }

    const seconds =
     Number(match[2] ?? 0) * 86400 +
     Number(match[3] ?? 0) * 3600 +
     Number(match[4] ?? 0) * 60 +
     Number((match[5] ?? '0').replace(',', '.'));

    return String(match[1] ? -seconds : seconds);
}

export function normalizeTimestamp(timestamp: number): number {
    // Les événements utilisent des secondes ; l'API peut fournir l'offset en ms.
    return Math.abs(timestamp) >= 100000000000 ? timestamp / 1000 : timestamp;
}
