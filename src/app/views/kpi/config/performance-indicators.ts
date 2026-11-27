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

// Durées de traitement asynchrone (async_duration, en ms) : un menu distinct de « Durées » dans l'axe Y.
const ASYNC_SERVER_CRITERIA = {'async_duration.ge': '0'};  // -1 = pas de traitement asynchrone

const asyncIndicator = (key: string, label: string, value: string, alias: string): ChartItem<IndicatorExtra> => ({
  key,
  selected: false,
  group: 'Traitements asynchrones',
  unit: ASYNC_DURATION_UNIT,
  menu: {
    label
  },
  jquery: {
    value: () => value,
    buildAlias: () => alias,
    buildName: () => `Asynchrone · ${label}`,
    buildColor: () => '#0080ff',
    serverCriteria: ASYNC_SERVER_CRITERIA
  }
});

const ASYNC_PERFORMANCE_ITEMS = (): ChartItem<IndicatorExtra>[] => [
  asyncIndicator('asyncPercentile', 'Percentile (95%)', 'percentileDisc(0.95).within(group.order(async_duration))', 'async_percentile'),
  asyncIndicator('asyncP99', 'Percentile (99%)', 'percentileDisc(0.99).within(group.order(async_duration))', 'async_p99'),
  asyncIndicator('asyncMedian', 'Médiane (P50%)', 'percentileDisc(0.5).within(group.order(async_duration))', 'async_median'),
  asyncIndicator('asyncAvg', 'Moyenne', 'async_duration.avg', 'async_avg'),
  asyncIndicator('asyncMin', 'Minimum', 'async_duration.min', 'async_min'),
  asyncIndicator('asyncMax', 'Maximum', 'async_duration.max', 'async_max')
];

/** Indicateurs de performance des pages session : « Durées » suivies de « Traitements asynchrones ». */
export const SESSION_PERFORMANCE_INDICATORS = (): ChartSection<IndicatorExtra> => ({
  optional: false,
  items: [...PERFORMANCE_INDICATORS().items, ...ASYNC_PERFORMANCE_ITEMS()]
});

