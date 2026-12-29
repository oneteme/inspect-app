import {forkJoin, Observable, of, tap} from "rxjs";
import {SIZE_TRANCHE} from "./colors";
import {SIZE_UNIT} from "./common";
import {buildSeries, pivotByStack} from "./series";
import {ChartConfig, ChartItem, ChartSection, IndicatorExtra} from "./types";

/** Remplacé par la série interrogée quand la tranche est choisie en axe X (la valeur est alors résolue sans série). */
export const TRANCHE_SERIE_PLACEHOLDER = '{serie}';

// Menus du Y : chaque direction trace sa série (size_in = entrant, size_out = sortant) et propose les mêmes indicateurs.
const DIRECTIONS = [
  {key: 'out', label: 'Appels sortants', series: ['size_out']},
  {key: 'in', label: 'Appels entrants', series: ['size_in']}
];

type Direction = typeof DIRECTIONS[number];

// Flèche de la série (↑ / ↓) : distingue les directions dans la légende et l'infobulle quand elles sont tracées ensemble.
const serieSuffix = (multi: boolean | undefined, serie?: ChartItem) => multi && serie?.menu?.label ? ` ${serie.menu.label}` : '';

// « Par tranche » : proposé dans « Grouper par » et activé par défaut, pour tous les indicateurs.
const trancheStack = (name: string, multi?: boolean): ChartSection => ({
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
      buildName: (serie, value) => `${name} ${SIZE_TRANCHE[value]?.label ?? value}${serieSuffix(multi, serie)}`,
      buildColor: (value) => SIZE_TRANCHE[value]?.color ?? '#94a3b8'
    }
  }]
});

export interface VolumetryOptions {
  /** Directions activables ensemble, chacune avec son propre agrégat. Faux par défaut : une seule direction active à la fois. */
  multi?: boolean;
}

// Le volume total s'additionne d'une tranche à l'autre ; la moyenne, le minimum et le maximum se lisent côte à côte.
// La flèche de la série distingue les directions seulement si elles peuvent être tracées ensemble.
const sizeIndicator = (
  direction: Direction,
  key: 'sum' | 'avg' | 'min' | 'max',
  label: string,
  name: string,
  {multi}: VolumetryOptions
): ChartItem<IndicatorExtra> => ({
  key: `${direction.key}_${key}`,
  // Multi : le volume total de chaque direction ; sinon, uniquement celui de la première direction.
  selected: key === 'sum' && (multi || direction === DIRECTIONS[0]),
  ...(multi ? {multi: true} : {}),
  group: direction.label,
  series: direction.series,
  unit: SIZE_UNIT,
  menu: {
    label
  },
  jquery: {
    value: (s: string) => `${s}.${key}`,
    buildAlias: (value) => `${key}_${value}`,
    buildName: (serie) => `${name}${serieSuffix(multi, serie)}`
  },
  extra: {
    stacks: trancheStack(name, multi),
    cumulative: key === 'sum'
  }
});

// Indicateurs des graphiques de volumétrie : pour chaque direction, volume total, puis taille moyenne, minimale et maximale.
// Seuls les appels dont la taille est connue sont comptés (cf. getSizeCustom).
export const VOLUMETRY_INDICATORS = (options: VolumetryOptions = {}): ChartSection<IndicatorExtra> => ({
  optional: false,
  items: DIRECTIONS.flatMap(direction => [
    sizeIndicator(direction, 'sum', 'Volume total', 'Volume total', options),
    sizeIndicator(direction, 'avg', 'Moyenne', 'Taille moyenne par appel', options),
    sizeIndicator(direction, 'min', 'Minimum', 'Taille minimale par appel', options),
    sizeIndicator(direction, 'max', 'Maximum', 'Taille maximale par appel', options)
  ])
});

/** Séries tracées pour l'indicateur sélectionné (toutes si l'indicateur ne restreint pas). */
export function volumetrySeries(series: ChartItem[], indicator: ChartItem<IndicatorExtra>): ChartItem[] {
  const keys = indicator?.series;
  return keys ? series.filter(s => keys.includes(s.key)) : series;
}

/** Un indicateur sélectionné avec ses séries et sa tranche : chaque groupe Y (direction) en a au plus un. */
export interface VolumetryPart {
  indicator: ChartItem<IndicatorExtra>;
  series: ChartItem[];
  stack?: ChartItem;
}

export function volumetryParts(chartConfig: ChartConfig): VolumetryPart[] {
  const selected = (chartConfig?.indicators?.items ?? []).filter(i => i.selected) as ChartItem<IndicatorExtra>[];
  // Hors mode multi, un seul indicateur est tracé.
  const indicators = selected.some(i => i.multi) ? selected : selected.slice(0, 1);
  return indicators.map(indicator => ({
    indicator,
    series: volumetrySeries(chartConfig.series.items.filter(s => s.selected), indicator),
    stack: indicator.extra?.stacks?.items?.find(s => s.selected)
  }));
}

const volumetryPartKey = ({indicator, series, stack}: VolumetryPart): string =>
  [indicator.key, ...series.map(s => s.key), stack?.key ?? ''].join('|');

/**
 * Lignes déjà demandées par indicateur pour un même contexte (période, filtres, groupe) :
 * un indicateur Y activé ne relance que ses propres requêtes.
 */
export class VolumetryRowCache {
  private context?: string;
  private readonly rows = new Map<string, any[]>();

  load(parts: VolumetryPart[], context: string, fetchPart: (part: VolumetryPart) => Observable<any[]>): Observable<any[][]> {
    if (context !== this.context) {
      this.context = context;
      this.rows.clear();
    }
    return forkJoin(parts.map(part => {
      const key = volumetryPartKey(part);
      const cached = this.rows.get(key);
      if (cached) return of(cached);
      // Une réponse d'un ancien contexte n'est pas mise en cache.
      return fetchPart(part).pipe(tap(rows => {
        if (context === this.context) this.rows.set(key, rows);
      }));
    }));
  }
}

/** Fusionne les lignes de plusieurs indicateurs sur une même clé : les colonnes de chacun se complètent. */
function mergeVolumetryRows(rowSets: any[][], keyOf: (row: any) => string): any[] {
  const merged = new Map<string, any>();
  rowSets.flat().forEach(row => {
    const key = keyOf(row);
    merged.set(key, {...merged.get(key), ...row});
  });
  return [...merged.values()];
}

/** Colonnes de valeurs (une par série et par indicateur) : sert à choisir l'échelle de l'unité. */
export function volumetryYAliases(parts: VolumetryPart[]): string[] {
  return parts.flatMap(({indicator, series}) => series.map(s => indicator.jquery.buildAlias(s.jquery.buildAlias())));
}

/**
 * Séries et données des indicateurs sélectionnés, sur un même axe X.
 * rowSets[i] contient les lignes (déjà formatées) de parts[i] : chaque indicateur a ses propres colonnes.
 */
export function volumetryChart(parts: VolumetryPart[], rowSets: any[][], group: ChartItem, stacked?: boolean): {data: any[], series: ReturnType<typeof buildSeries>} {
  const series = parts.flatMap((p, i) => buildSeries(p.series, p.indicator, group, p.stack, rowSets[i], stacked));
  const groupAlias = group.jquery.buildAlias();
  const data = parts.map((p, i) => p.stack ? pivotByStack(p.series, p.indicator, group, p.stack, rowSets[i]) : rowSets[i]);
  // Les lignes pivotées portent l'axe X dans `group`, les autres dans son alias.
  return {data: mergeVolumetryRows(data, row => `${row.group ?? row[groupAlias]}`), series};
}

/** Sous-titre « groupe en unité : indicateur » par indicateur sélectionné, séparés par « + ». */
export function volumetrySubheaderLabel(chartConfig: ChartConfig, displayUnit: string): string {
  return volumetryParts(chartConfig).map(({indicator}) => {
    const scope = displayUnit ? `${indicator.group ?? ''} en ${displayUnit}` : indicator.group ?? '';
    return [scope.trim(), indicator.menu?.label ?? ''].filter(Boolean).join(' : ');
  }).join(' + ');
}

/** Axe X par tranche : lignes triées par code de tranche, puis libellés des tranches. */
export function formatTrancheRows(rows: any[], alias: string): any[] {
  return [...rows]
    .sort((a, b) => String(a[alias]).localeCompare(String(b[alias])))
    .map(row => ({...row, [alias]: SIZE_TRANCHE[row[alias]]?.label ?? row[alias]}));
}
