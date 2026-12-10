import {buildPeriodOptions} from "@oneteme/jquery-core";
import {OrganizerXOption} from "@oneteme/jquery-organizer";
import {ChartConfig, ChartItem, ChartSection, IndicatorExtra} from "../kpi/kpi.config";
import {dimension} from "../kpi/config/items";
import {IconSpec, withMenuIcons} from "../kpi/config/icons";

interface DiagnosticDimension {
  key: string;
  label: string;
  column: string;  // colonne de l'instance (jointe à instance_trace)
  icon: string;
}

// Colonnes de la table instance proposées pour regrouper ou filtrer les graphiques de diagnostic.
export const DIAGNOSTIC_DIMENSIONS: DiagnosticDimension[] = [
  {key: 'application', label: 'Application', column: 'instance.app_name', icon: 'widgets'},
  {key: 'version', label: 'Version', column: 'instance.version.coalesce("Unknown")', icon: 'label'},
  {key: 'environment', label: 'Environnement', column: 'instance.environement.coalesce("Unknown")', icon: 'cloud'},
  {key: 'address', label: 'Adresse', column: 'instance.address.coalesce("Unknown")', icon: 'dns'},
  {key: 'collector', label: 'Collector', column: 'instance.collector.coalesce("Unknown")', icon: 'sensors'},
  {key: 'type', label: 'Type', column: 'instance.type.coalesce("Unknown")', icon: 'category'},
  {key: 'os', label: 'OS', column: 'instance.os.coalesce("Unknown")', icon: 'computer'},
  {key: 're', label: 'RE', column: 'instance.re.coalesce("Unknown")', icon: 'terminal'}
];

const DIAGNOSTIC_ICONS: Record<string, IconSpec> = {
  date: {icon: 'schedule'},
  ...Object.fromEntries(DIAGNOSTIC_DIMENSIONS.map(d => [d.key, {icon: d.icon}]))
};

// Colonnes de la table instance exposées sous leur clé dans la CTE des ruptures de séquence (la requête externe les lit via `v1.<clé>`).
export const SEQUENCE_LOSS_CTE_COLUMNS = DIAGNOSTIC_DIMENSIONS.map(d => `${d.column}:${d.key}`).join(',');

// Le diagnostic n'offre pas la granularité « Heure » (bucket composite jour + heure) ; « Automatique » garde la finesse minute / heure des courtes périodes.
export const DIAGNOSTIC_PERIOD_OPTIONS: OrganizerXOption[] = buildPeriodOptions().filter(option => option.id !== 'monthDayHour');

/** Résout la colonne d'une dimension selon la requête : colonne de l'instance, ou alias exposé par la CTE (`v1.<clé>`). */
type ColumnResolver = (dimension: DiagnosticDimension) => string;
const TRACE_COLUMN: ColumnResolver = d => d.column;
const SEQUENCE_LOSS_COLUMN: ColumnResolver = d => `v1.${d.key}`;

// Dans la CTE, un tri par alias fait ignorer le filtre `seq>0 or atm>0` par le serveur : on trie sur la colonne `v1.<clé>`.
const dimensions = (column: ColumnResolver): ChartItem[] =>
  DIAGNOSTIC_DIMENSIONS.map(d => dimension(d.key, d.label, column(d), column === TRACE_COLUMN ? {} : {order: `${column(d)}.asc`}));

const dateItem = (groupedBy: string, prefix: string): ChartItem =>
  dimension('date', 'Date', `${prefix}start.${groupedBy}.varchar`, {selected: true, order: `${prefix}start.${groupedBy}.asc`});

const serie = (key: string, label: string, value: string, color?: string): ChartItem => ({
  key,
  selected: true,
  menu: {label},
  jquery: {
    value: () => value,
    buildAlias: () => key,
    ...(color ? {buildColor: () => color} : {})
  }
});

// Le libellé de la série est ajouté à celui du groupe : plusieurs séries sont tracées, sinon les légendes seraient en double.
const stacks = (column: ColumnResolver): ChartSection => withMenuIcons(DIAGNOSTIC_ICONS, {
  optional: true,
  items: dimensions(column).map(item => ({
    ...item,
    jquery: {
      ...item.jquery,
      buildName: (s: ChartItem, value?: string | number) => `${value} · ${s.menu.label}`
    }
  }))
});

// Indicateur porteur d'une seule série : il est un champ de l'axe Y à part entier, activable avec les autres (multi).
const indicator = (key: string, label: string, column: ColumnResolver, series: string): ChartItem<IndicatorExtra> => ({
  key,
  selected: true,
  multi: true,
  series: [series],
  menu: {label},
  jquery: {
    value: (s: string) => s,
    buildAlias: (s?: string) => s ?? '',
    buildName: (s: ChartItem) => s.menu.label
  },
  extra: {stacks: stacks(column)}
});

const chart = (series: ChartItem[], indicators: ChartItem<IndicatorExtra>[], column: ColumnResolver, groupedBy: string, prefix: string): ChartConfig => ({
  series: {optional: false, items: series},
  indicators: {optional: false, items: indicators},
  groups: withMenuIcons(DIAGNOSTIC_ICONS, {optional: false, items: [dateItem(groupedBy, prefix), ...dimensions(column)]}),
  // Le filtre Date n'est pas proposé : la période est déjà celle de l'en-tête.
  filters: withMenuIcons(DIAGNOSTIC_ICONS, {optional: false, items: dimensions(column)})
});

// Volume des opérations : opérations finalisées (trace_count) et en cours (pending), agrégées par le serveur.
export const ACTIVITY_CHART_CONFIG = (groupedBy: string): ChartConfig => chart(
  [
    serie('traceCount', 'Opérations finalisées', 'trace_count.sum'),
    serie('pending', 'Opérations en cours', 'pending.sum')
  ],
  [
    indicator('activity_finalized', 'Opérations finalisées', TRACE_COLUMN, 'traceCount'),
    indicator('activity_pending', 'Opérations en cours', TRACE_COLUMN, 'pending')
  ],
  TRACE_COLUMN, groupedBy, '');

// Indisponibilité : ruptures de séquence et échecs de connexion déduits de chaque trace d'instance (cf. SEQUENCE_LOSS_CTE_COLUMNS).
export const SEQUENCE_LOSS_CHART_CONFIG = (groupedBy: string): ChartConfig => chart(
  [
    serie('seq', 'Ruptures d\'envoi', 'v1.sequence.minus(v1.prev_seq).minus(1)', '#6366f1'),
    serie('atm', 'Échecs de connexion', 'v1.attempts.minus(1)', '#f59e0b')
  ],
  [
    indicator('sequence_loss', 'Ruptures d\'envoi', SEQUENCE_LOSS_COLUMN, 'seq'),
    indicator('sequence_attempts', 'Échecs de connexion', SEQUENCE_LOSS_COLUMN, 'atm')
  ],
  SEQUENCE_LOSS_COLUMN, groupedBy, 'v1.');
