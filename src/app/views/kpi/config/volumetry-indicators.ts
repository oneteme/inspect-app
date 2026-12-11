import {SIZE_TRANCHE} from "./colors";
import {SIZE_UNIT} from "./common";
import {ChartConfig, ChartItem, ChartSection, IndicatorExtra} from "./types";

/** Remplacé par la série interrogée quand la tranche est choisie en axe X (la valeur est alors résolue sans série). */
export const TRANCHE_SERIE_PLACEHOLDER = '{serie}';

// Menus du Y : chaque direction trace ses séries (size_in = entrant, size_out = sortant) et propose les mêmes indicateurs.
const DIRECTIONS = [
  {key: 'all', label: 'Tous les appels', series: ['size_in', 'size_out']},
  {key: 'out', label: 'Appels sortants', series: ['size_out']},
  {key: 'in', label: 'Appels entrants', series: ['size_in']}
];

type Direction = typeof DIRECTIONS[number];

const serieSuffix = (direction: Direction, serie?: ChartItem) => direction.series.length > 1 ? ` ${serie?.menu?.label ?? ''}` : '';

// « Par tranche » : proposé dans « Grouper par » et activé par défaut, pour tous les indicateurs.
const trancheStack = (direction: Direction, name: string): ChartSection => ({
  optional: true,
  items: [{
    key: 'size_tranche',
    selected: true,
    menu: {
      label: 'tranche',
      icon: 'filter_alt'
    },
    jquery: {
      value: (serieAlias: string = TRANCHE_SERIE_PLACEHOLDER) => serieAlias + '_tranche',
      buildAlias: () => 'size_tranche',
      buildName: (serie, value) => `${name} ${SIZE_TRANCHE[value]?.label ?? value}${serieSuffix(direction, serie)}`,
      buildColor: (value) => SIZE_TRANCHE[value]?.color ?? '#94a3b8'
    }
  }]
});

const totalIndicator = (direction: Direction): ChartItem<IndicatorExtra> => ({
  key: `${direction.key}_total`,
  selected: direction.key === 'all',
  group: direction.label,
  menu: {
    label: 'Nombre d\'appels'
  },
  jquery: {
    value: () => 'count',
    buildAlias: (value: string) => 'count_' + value,
    buildName: (serie) => 'Nombre d\'Appel' + serieSuffix(direction, serie)
  },
  extra: {
    series: direction.series,
    stacks: trancheStack(direction, 'Nombre d\'Appel')
  }
});

// Le volume total s'additionne d'une tranche à l'autre ; la moyenne, le minimum et le maximum se lisent côte à côte.
const sizeIndicator = (direction: Direction, key: 'sum' | 'avg' | 'min' | 'max', label: string, name: string): ChartItem<IndicatorExtra> => ({
  key: `${direction.key}_${key}`,
  selected: false,
  group: direction.label,
  unit: SIZE_UNIT,
  menu: {
    label
  },
  jquery: {
    value: (s: string) => `${s}.${key}`,
    buildAlias: (value) => `${key}_${value}`,
    buildName: (serie) => `${name}${serieSuffix(direction, serie)}`
  },
  extra: {
    series: direction.series,
    stacks: trancheStack(direction, name),
    cumulative: key === 'sum'
  }
});

// Indicateurs des graphiques de volumétrie : pour chaque direction, nombre d'appels, volume total, puis taille moyenne, minimale et maximale.
// Seuls les appels dont la taille est connue sont comptés (cf. getSizeCustom).
export const VOLUMETRY_INDICATORS = (): ChartSection<IndicatorExtra> => ({
  optional: false,
  items: DIRECTIONS.flatMap(direction => [
    totalIndicator(direction),
    sizeIndicator(direction, 'sum', 'Volume total', 'Volume total'),
    sizeIndicator(direction, 'avg', 'Moyenne', 'Taille moyenne par appel'),
    sizeIndicator(direction, 'min', 'Minimum', 'Taille minimale par appel'),
    sizeIndicator(direction, 'max', 'Maximum', 'Taille maximale par appel')
  ])
});

/** Séries tracées pour l'indicateur sélectionné (toutes si l'indicateur ne restreint pas). */
export function volumetrySeries(series: ChartItem[], indicator: ChartItem<IndicatorExtra>): ChartItem[] {
  const keys = indicator?.extra?.series;
  return keys ? series.filter(s => keys.includes(s.key)) : series;
}

/** Sous-titre « groupe : indicateur », l'unité s'intercale après le groupe quand elle est connue. */
export function volumetrySubheaderLabel(chartConfig: ChartConfig, displayUnit: string): string {
  const ind = chartConfig?.indicators?.items?.find(i => i.selected) as ChartItem<IndicatorExtra> | undefined;
  if (!ind) return '';
  const scope = displayUnit ? `${ind.group ?? ''} en ${displayUnit}` : ind.group ?? '';
  return [scope.trim(), ind.menu?.label ?? ''].filter(Boolean).join(' : ');
}

/** Axe X par tranche : lignes triées par code de tranche, puis libellés des tranches. */
export function formatTrancheRows(rows: any[], alias: string): any[] {
  return [...rows]
    .sort((a, b) => String(a[alias]).localeCompare(String(b[alias])))
    .map(row => ({...row, [alias]: SIZE_TRANCHE[row[alias]]?.label ?? row[alias]}));
}
