import {UnitConfig} from "@oneteme/jquery-core";
import {ASYNC_DURATION_UNIT, DURATION_UNIT, PERFORMANCE_STATUS_STACKS} from "./common";
import {ChartItem, ChartSection, IndicatorExtra} from "./types";

const TIME_STATS = [
  {alias: 'p99', label: 'p99', value: (e: string) => `percentileDisc(0.99).within(group.order(${e}))`},
  {alias: 'percentile', label: 'p95', value: (e: string) => `percentileDisc(0.95).within(group.order(${e}))`},
  {alias: 'median', label: 'Médiane (p50)', value: (e: string) => `percentileDisc(0.5).within(group.order(${e}))`},
  {alias: 'avg', label: 'Moyenne', value: (e: string) => `${e}.avg`},
  {alias: 'min', label: 'Minimum', value: (e: string) => `${e}.min`},
  {alias: 'max', label: 'Maximum', value: (e: string) => `${e}.max`}
];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Statut en série : le nom de l'indicateur suit la valeur quand plusieurs indicateurs sont tracés ensemble, sinon les légendes se répètent.
const statusStacks = (name: string, multi?: boolean): ChartSection => {
  const stacks = PERFORMANCE_STATUS_STACKS();
  return {...stacks, items: stacks.items.map(item => ({...item, jquery: {...item.jquery, buildName: (_serie: ChartItem, value: string) => multi ? `${value} · ${name}` : value}}))};
};

/** Percentiles, moyenne, minimum et maximum d'une expression ; `prefix` distingue les clés et alias de plusieurs groupes sur un même graphique. */
const timeGroup = (group: string, unit: UnitConfig, expression: (s?: string) => string, options: {prefix?: string, serverCriteria?: Record<string, string>, defaultSelected?: boolean, multi?: boolean} = {}): ChartItem<IndicatorExtra>[] => {
  const {prefix, serverCriteria, defaultSelected = false, multi} = options;
  return TIME_STATS.map(stat => {
    const name = prefix ? `${group} · ${stat.label}` : stat.label;
    return {
      key: prefix ? `${prefix}${capitalize(stat.alias)}` : stat.alias,
      selected: defaultSelected && stat.alias === 'percentile',
      ...(multi ? {multi: true} : {}),
      group,
      unit,
      menu: {
        label: stat.label
      },
      extra: {
        stacks: statusStacks(name, multi)
      },
      jquery: {
        value: (s?: string) => stat.value(expression(s)),
        buildAlias: () => prefix ? `${prefix}_${stat.alias}` : stat.alias,
        buildName: () => name,
        buildColor: () => '#0080ff',
        serverCriteria
      }
    };
  });
};

export const PERFORMANCE_INDICATORS = (): ChartSection<IndicatorExtra> => ({
  optional: false,
  items: timeGroup('Durées', DURATION_UNIT, s => s ?? 'elapsed_time', {defaultSelected: true})
});

// -1 = pas de traitement asynchrone
const ASYNC_SERVER_CRITERIA = {'async_duration.ge': '0'};

// Temps de réponse en ms : elapsed_time (s) converti en ms, plus async_duration (ms) ; async_duration_notnull vaut 0 sans traitement asynchrone.
const TOTAL_DURATION_EXPRESSION = 'elapsed_time.multiply(1000).plus(async_duration_notnull)';

/** Indicateurs de performance des pages session : « Temps différé » (async_duration) et « Temps de réponse » (durée + async), activables ensemble avec `multi`. */
export const SESSION_PERFORMANCE_INDICATORS = (options: {multi?: boolean} = {}): ChartSection<IndicatorExtra> => ({
  optional: false,
  items: [
    ...timeGroup('Temps de réponse', ASYNC_DURATION_UNIT, () => TOTAL_DURATION_EXPRESSION, {prefix: 'total', defaultSelected: true, multi: options.multi}),
    ...timeGroup('Temps différé', ASYNC_DURATION_UNIT, () => 'async_duration', {prefix: 'deferred', serverCriteria: ASYNC_SERVER_CRITERIA, multi: options.multi})
  ]
});

