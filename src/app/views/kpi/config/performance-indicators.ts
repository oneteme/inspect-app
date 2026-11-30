import {UnitConfig} from "@oneteme/jquery-core";
import {ASYNC_DURATION_UNIT, DURATION_UNIT} from "./common";
import {ChartItem, ChartSection, IndicatorExtra} from "./types";

export const PERFORMANCE_INDICATORS = (): ChartSection => ({
  optional: false,
  items: [{
    key: 'percentile',
    selected: true,
    group: 'Durées',
    unit: DURATION_UNIT,
    menu: {
      label: 'Percentile (95%)'
    },
    jquery: {
      value: (s: string) => `percentileDisc(0.95).within(group.order(elapsed_time))`,
      buildAlias: () => 'percentile',
      buildName: (chartItem) => 'Percentile (95%)',
      buildColor: () => '#0080ff'
    }
  }, {
    key: 'p99',
    selected: false,
    group: 'Durées',
    unit: DURATION_UNIT,
    menu: {
      label: 'Percentile (99%)'
    },
    jquery: {
      value: (s: string) => `percentileDisc(0.99).within(group.order(elapsed_time))`,
      buildAlias: () => 'p99',
      buildName: (chartItem) => 'Percentile (99%)',
      buildColor: () => '#0080ff'
    }
  }, {
    key: 'median',
    selected: false,
    group: 'Durées',
    unit: DURATION_UNIT,
    menu: {
      label: 'Médiane (P50%)'
    },
    jquery: {
      value: (s: string) => `percentileDisc(0.5).within(group.order(elapsed_time))`,
      buildAlias: () => 'median',
      buildName: (chartItem) => 'Médiane (P50%)',
      buildColor: () => '#0080ff'
    }
  }, {
    key: 'avg',
    selected: false,
    group: 'Durées',
    unit: DURATION_UNIT,
    menu: {
      label: 'Moyenne'
    },
    jquery: {
      value: (s: string) => `${s}.avg`,
      buildAlias: () => 'avg',
      buildName: (chartItem) => 'Moyenne',
      buildColor: () => '#0080ff'
    }
  }, {
    key: 'min',
    selected: false,
    group: 'Durées',
    unit: DURATION_UNIT,
    menu: {
      label: 'Minimum'
    },
    jquery: {
      value: (s: string) => `${s}.min`,
      buildAlias: () => 'min',
      buildName: (chartItem) => 'Minimum',
      buildColor: () => '#0080ff'
    }
  }, {
    key: 'max',
    selected: false,
    group: 'Durées',
    unit: DURATION_UNIT,
    menu: {
      label: 'Maximum'
    },
    jquery: {
      value:  (s: string) => `${s}.max`,
      buildAlias: () => 'max',
      buildName: (chartItem) => 'Maximum',
      buildColor: () => '#0080ff'
    }
  }]
});

// -1 = pas de traitement asynchrone
const ASYNC_SERVER_CRITERIA = {'async_duration.ge': '0'};

// Temps total en ms : elapsed_time (s) converti en ms, plus async_duration (ms), nul quand il n'y a pas de traitement asynchrone.
const TOTAL_DURATION_EXPRESSION = 'elapsed_time.multiply(1000).plus(async_duration.coalesce(0))';

const TIME_STATS = [
  {key: 'Percentile', label: 'Percentile (95%)', alias: 'percentile', value: (e: string) => `percentileDisc(0.95).within(group.order(${e}))`},
  {key: 'P99', label: 'Percentile (99%)', alias: 'p99', value: (e: string) => `percentileDisc(0.99).within(group.order(${e}))`},
  {key: 'Median', label: 'Médiane (P50%)', alias: 'median', value: (e: string) => `percentileDisc(0.5).within(group.order(${e}))`},
  {key: 'Avg', label: 'Moyenne', alias: 'avg', value: (e: string) => `${e}.avg`},
  {key: 'Min', label: 'Minimum', alias: 'min', value: (e: string) => `${e}.min`},
  {key: 'Max', label: 'Maximum', alias: 'max', value: (e: string) => `${e}.max`}
];

const timeGroup = (group: string, unit: UnitConfig, prefix: string, expression: string, serverCriteria?: Record<string, string>, defaultSelected = false): ChartItem<IndicatorExtra>[] =>
  TIME_STATS.map(stat => ({
    key: `${prefix}${stat.key}`,
    selected: defaultSelected && stat.key === 'Percentile',
    group,
    unit,
    menu: {
      label: stat.label
    },
    jquery: {
      value: () => stat.value(expression),
      buildAlias: () => `${prefix}_${stat.alias}`,
      buildName: () => `${group} · ${stat.label}`,
      buildColor: () => '#0080ff',
      serverCriteria
    }
  }));

/** Indicateurs de performance des pages session : « Temps différé » (async_duration) et « Temps total » (durée + async). */
export const SESSION_PERFORMANCE_INDICATORS = (): ChartSection<IndicatorExtra> => ({
  optional: false,
  items: [
    ...timeGroup('Temps total', ASYNC_DURATION_UNIT, 'total', TOTAL_DURATION_EXPRESSION, undefined, true),
    ...timeGroup('Temps différé', ASYNC_DURATION_UNIT, 'deferred', 'async_duration', ASYNC_SERVER_CRITERIA)
  ]
});

