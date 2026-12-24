import { getInitialLazyColumns, SliceConfig, TableProvider } from '@oneteme/jquery-table';
import { DatabaseTableInfo, DatabaseRequestDto, DirectoryRequestDto, FtpRequestDto, MailRequestDto, MainSessionDto, RestRequestDto, RestSessionDto, SessionEventDto } from '../../../model/request.model';
import {AbstractStage, LocalRequest, LogEntry} from "../../../model/trace.model";
import { LastServerStart } from "../../../model/jquery.model";
import { formatDuration } from '../../pipe/duration.pipe';
import { parseSizeToBytes } from "../../util";

/** Equivalent de typeColumnFormatPipe utilisable hors template. */
function fmtMethod(value: string | null | undefined): string {
  return '[' + (value || '--') + ']';
}
/** Equivalent de `row.start * 1000 | date:'dd/MM/yyyy HH:mm:ss.SSS'` */
function fmtStart(startSec: number): string {
  const d = new Date(startSec * 1000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}.${ms}`;
}
/** Equivalent de `{start, end} | duration` ou 'En cours...' si end absent. */
function fmtDuration(start: number, end: number | null | undefined): string {
  return end == null ? 'En cours...' : formatDuration(end - start);
}
export const TAG_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-tag"><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path d="M6.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0" /><path d="M3 6v5.172a2 2 0 0 0 .586 1.414l7.71 7.71a2.41 2.41 0 0 0 3.408 0l5.592 -5.592a2.41 2.41 0 0 0 0 -3.408l-7.71 -7.71a2 2 0 0 0 -1.414 -.586h-5.172a3 3 0 0 0 -3 3" /></svg>';
export const DATABASE_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-database"><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path d="M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0" /><path d="M4 6v6a8 3 0 0 0 16 0v-6" /><path d="M4 12v6a8 3 0 0 0 16 0v-6" /></svg>';
export const DB_VERSION_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-database-code"><path stroke="none" d="M0 0h24v24H0z" fill="none" /><path d="M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0" /><path d="M4 6v6c0 1.575 3.238 2.867 7.354 2.99" /><path d="M19.993 12.125c.005 -.041 .007 -.083 .007 -.125v-6" /><path d="M4 12v6c0 1.322 2.282 2.445 5.45 2.844" /><path d="M20 21l2 -2l-2 -2" /><path d="M17 17l-2 2l2 2" /></svg>';

export const DEFAULT_TABLE_CONFIG: TableProvider = {
  search: { enabled: true },
  view: { enabled: true, enableColumnRemoval: true },
  pagination: { enabled: true, pageSize: 10, pageSizeOptions: [5, 10, 15, 20, 100], pageSizeOptionsGroupBy: [20, 50, 100, 200], showFirstLastButtons: true },
  labels: { empty: 'Aucun résultat', loading: 'Chargement des données...' },
};

export const DEFAULT_SORT_CONFIG: { active: string; direction: 'asc' | 'desc'; } = { active: 'start', direction: 'desc' };

/** Plages de durée (en secondes) partagées par les filtres « Temps de Réponse » et « Traitement Asynchrone ». */
function durationRangeCategories(seconds: (row: any) => number | null | undefined) {
  const inRange = (min: number, max: number) => (row: any) => {
    const s = seconds(row);
    return s != null && s >= min && s < max;
  };
  return [
    { key: '<100ms', label: '< 100ms', filter: inRange(0, 0.1) },
    { key: '100-500ms', label: '100ms - 500ms', filter: inRange(0.1, 0.5) },
    { key: '500ms-1s', label: '500ms - 1s', filter: inRange(0.5, 1) },
    { key: '1s-5s', label: '1s - 5s', filter: inRange(1, 5) },
    { key: '>5s', label: '> 5s', filter: inRange(5, Infinity) }
  ];
}

export const SESSION_DURATION_SLICE_CONFIG: SliceConfig = {
  title: 'Temps de Réponse',
  columnKey: 'duration',
  hidden: true,
  categories: [
    ...durationRangeCategories((row) => row.end == null ? null : row.end - row.start),
    { key: 'in-progress', label: 'En cours...', filter: (row) => row.end == null }
  ]
};

export const DEFAULT_DURATION_SLICE_CONFIG: SliceConfig = {
  title: 'Durée',
  columnKey: 'duration',
  hidden: true,
  categories: [
    ...durationRangeCategories((row) => row.end == null ? null : row.end - row.start),
    { key: 'in-progress', label: 'En cours...', filter: (row) => row.end == null }
  ]
};


/** asyncDuration est en millisecondes : null = pas de traitement asynchrone, -1 = traitement en cours, sinon durée réelle. */
export const ASYNC_DURATION_SLICE_CONFIG: SliceConfig = {
  title: 'Traitement Asynchrone',
  columnKey: 'asyncDuration',
  hidden: true,
  categories: [
    ...durationRangeCategories((row) => row.asyncDuration == null || row.asyncDuration < 0 ? null : row.asyncDuration / 1000),
    { key: 'in-progress', label: 'En cours...', filter: (row) => row.asyncDuration === -1 },
    { key: 'none', label: 'Sans traitement asynchrone', filter: (row) => row.asyncDuration == null }
  ]
};

export const REST_SESSION_TABLE_CONFIG: TableProvider<RestSessionDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'appName', header: 'Application', icon: 'widgets', width: '15%', minWidth: 150 },
    {
      key: 'resource', header: 'Ressource', icon: 'extension', width: '30%', minWidth: 160,
      value: (row: RestSessionDto) => fmtMethod(row.method) + ' ' + (row.path || ''),
      searchValue: (row: RestSessionDto) => fmtMethod(row.method) + ' ' + (row.path || '')
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', width: '15%', minWidth: 150, groupable: false, sliceable: false,
      searchValue: (row: RestSessionDto) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Temps de Réponse', icon: 'timer', width: '20%', minWidth: 180, groupable: false, sliceable: false,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: RestSessionDto) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    { key: 'name', header: 'Nom', icon: 'label', iconSvg: TAG_ICON_SVG, lazy: true, minWidth: 200 },
    { key: 'method', header: 'Méthode', icon: 'code', optional: true, minWidth: 130 },
    { key: 'query', header: 'Query', icon: 'search', lazy: true, minWidth: 208, groupable: false, sliceable: false },
    {
      key: 'asyncDuration', header: 'Traitement Asynchrone', icon: 'time_auto', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 240, groupable: false, sliceable: false,
      sortValue: (row: RestSessionDto) => row.asyncDuration == null ? -1 : row.asyncDuration < 0 ? Number.MAX_VALUE : row.asyncDuration,
      value: (row: RestSessionDto) => row.asyncDuration == null ? '--' : row.asyncDuration < 0 ? 'En cours...' : formatDuration(row.asyncDuration / 1000)
    },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 120,
      value: (row: RestSessionDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'host', header: 'Hôte HTTP', lazy: true, icon: 'language', minWidth: 285 },
    { key: 'inDataSize', header: 'Données Reçues', icon: 'arrow_upward', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 170, groupable: false, sliceable: false },
    { key: 'outDataSize', header: 'Données Envoyées', icon: 'arrow_downward', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 195, groupable: false, sliceable: false },
    { key: 'userAgent', header: 'User-Agent', lazy: true, icon: 'devices', minWidth: 260 },
    { key: 'contentType', header: 'Content-Type', lazy: true, icon: 'description', minWidth: 150 },
    { key: 'threadName', header: 'Thread', lazy: true, icon: 'call_split', minWidth: 200 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 170 }
  ],
  slices: [
    SESSION_DURATION_SLICE_CONFIG,
    ASYNC_DURATION_SLICE_CONFIG,
    { title: 'Méthode', columnKey: 'method', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: { active: 'start', direction: 'desc' },
  rowClass: (row: RestSessionDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
}

export const MAIN_SESSION_TABLE_CONFIG: TableProvider<MainSessionDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'appName', header: 'Application', icon: 'widgets', width: '15%', minWidth: 170 },
    { key: 'location', header: 'Ressource', icon: 'extension', width: '30%', minWidth: 200 },
    { key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', width: '15%', minWidth: 150, groupable: false, sliceable: false },
    {
      key: 'duration', header: 'Temps de réponse', icon: 'timer', width: '20%', minWidth: 180, groupable: false, sliceable: false,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    {
      key: 'name', header: 'Nom', icon: 'label', iconSvg: TAG_ICON_SVG, lazy: true, minWidth: 100
    },
    {
      key: 'asyncDuration', header: 'Traitement Asynchrone', icon: 'time_auto', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 240, groupable: false, sliceable: false,
      sortValue: (row: MainSessionDto) => row.asyncDuration == null ? -1 : row.asyncDuration < 0 ? Number.MAX_VALUE : row.asyncDuration,
      value: (row: MainSessionDto) => row.asyncDuration == null ? '--' : row.asyncDuration < 0 ? 'En cours...' : formatDuration(row.asyncDuration / 1000)
    },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: RestSessionDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'threadName', header: 'Thread', icon: 'call_split', lazy: true, minWidth: 160 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 180 }
  ],
  slices: [
    SESSION_DURATION_SLICE_CONFIG,
    ASYNC_DURATION_SLICE_CONFIG,
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: { active: 'start', direction: 'desc' },
  rowClass: (row: MainSessionDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
}

/** Largeurs en % : la colonne « Nom » s'ajoute aux colonnes de MAIN_SESSION_TABLE_CONFIG, la somme doit rester à 100 %. */
const SCHEDULE_COLUMN_WIDTHS: Record<string, string> = { appName: '12%', name: '18%', location: '22%', start: '15%', duration: '18%', user: '15%' };

export const SCHEDULE_SESSION_TABLE_CONFIG: TableProvider<MainSessionDto> = {
  ...MAIN_SESSION_TABLE_CONFIG,
  columns: MAIN_SESSION_TABLE_CONFIG.columns.flatMap(column => {
    if (column.key === 'name') return [];
    if (column.key === 'location') return [{ key: 'name', header: 'Nom', icon: 'label', iconSvg: TAG_ICON_SVG, minWidth: 180 }, column];
    return [column];
  }).map(column => SCHEDULE_COLUMN_WIDTHS[column.key] ? { ...column, width: SCHEDULE_COLUMN_WIDTHS[column.key] } : column)
};

/** Parcours utilisateur (`view`) : pas de traitement asynchrone, la colonne et son filtre sont retirés de MAIN_SESSION_TABLE_CONFIG. */
export const VIEW_SESSION_TABLE_CONFIG: TableProvider<MainSessionDto> = {
  ...MAIN_SESSION_TABLE_CONFIG,
  columns: MAIN_SESSION_TABLE_CONFIG.columns
    .filter(column => column.key !== 'asyncDuration')
    .map(column => column.key === 'duration' ? { ...column, header: 'Durée' } : column),
  slices: MAIN_SESSION_TABLE_CONFIG.slices
    .filter(slice => slice.columnKey !== 'asyncDuration')
    .map(slice => slice.columnKey === 'duration' ? { ...slice, title: 'Durée' } : slice)
};

export const REST_REQUEST_TABLE_CONFIG: TableProvider<RestRequestDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'host', header: 'Serveur', icon: 'dns', width: '14%', minWidth: 140 },
    {
      key: 'resource', header: 'Ressource', icon: 'extension', width: '26%', minWidth: 160,
      value: (row: RestRequestDto) => fmtMethod(row.method) + ' ' + (row.path || ''),
      searchValue: (row: RestRequestDto) => fmtMethod(row.method) + ' ' + (row.path || '')
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '15%', minWidth: 150,
      searchValue: (row: RestRequestDto) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '18%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: RestRequestDto) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '15%', minWidth: 150 },
    { key: 'action', width: '12%', minWidth: 90, sliceable: false, groupable: false, sortable: false, inFieldsMenu: false },
    { key: 'method', header: 'Méthode', icon: 'code', optional: true, minWidth: 145 },
    { key: 'path', header: 'Point d\'accès', icon: 'route', optional: true, minWidth: 208 },
    {
      key: 'status', header: 'Status', sortable: true, optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: RestSessionDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'query', header: 'Query', icon: 'search', lazy: true, minWidth: 208, groupable: false, sliceable: false },
    { key: 'bodyContent', header: 'Réponse', icon: 'reply', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 150, groupable: false, sliceable: false },
    { key: 'outDataSize', header: 'Données envoyées', icon: 'arrow_upward', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 206, groupable: false, sliceable: false },
    { key: 'inDataSize', header: 'Données lues', icon: 'arrow_downward', iconFontSet: 'material-symbols-outlined', lazy: true, minWidth: 170, groupable: false, sliceable: false },
    { key: 'contentType', header: 'Content-Type', icon: 'description', lazy: true, minWidth: 169 },
    { key: 'threadName', header: 'Thread', icon: 'call_split', optional: true, minWidth: 210 },
    { key: 'appName', header: 'Application', icon: 'widgets', lazy: true, minWidth: 225 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 200 }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Méthode', columnKey: 'method', hidden: true },
    { title: 'Point d\'accès', columnKey: 'path', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: DEFAULT_SORT_CONFIG,
  rowClass: (row: RestSessionDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
};

export const DATABASE_REQUEST_TABLE_CONFIG: TableProvider<DatabaseRequestDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'host', header: 'Serveur', icon: 'dns', width: '15%', minWidth: 140 },
    {
      key: 'resource', header: 'Ressource', icon: 'extension', sliceable: false, groupable: false, width: '30%', minWidth: 160,
      searchValue: (row: DatabaseRequestDto) => fmtMethod(row.command) + ' ' + (row.schema || row.name || 'N/A')
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '15%', minWidth: 150,
      searchValue: (row: DatabaseRequestDto) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '20%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: DatabaseRequestDto) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    { key: 'productName', header: 'Base de données', icon: 'table_rows', iconSvg: DATABASE_ICON_SVG, lazy: true, minWidth: 216 },
    { key: 'command', header: 'Commande', icon: 'keyboard_command_key', optional: true, minWidth: 156 },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: DatabaseRequestDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'scheme', header: 'Éditeur', icon: 'hub', lazy: true, minWidth: 130 },
    { key: 'threadName', header: 'Thread', icon: 'call_split', optional: true, minWidth: 210 },
    { key: 'appName', header: 'Application', icon: 'widgets', lazy: true, minWidth: 195 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 200 }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Commande', columnKey: 'command', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: DEFAULT_SORT_CONFIG,
  rowClass: (row: DatabaseRequestDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
};

export const FTP_REQUEST_TABLE_CONFIG: TableProvider<FtpRequestDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'host', header: 'Serveur', icon: 'dns', width: '15%', minWidth: 140 },
    {
      key: 'resource', header: 'Ressource', icon: 'extension', sliceable: false, groupable: false, width: '30%', minWidth: 160,
      searchValue: (row: FtpRequestDto) => fmtMethod(row.command)
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '15%', minWidth: 150,
      searchValue: (row: FtpRequestDto) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '20%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: FtpRequestDto) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    { key: 'command', header: 'Commande', icon: 'keyboard_command_key', optional: true, minWidth: 130 },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: FtpRequestDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'threadName', header: 'Thread', icon: 'call_split', optional: true, minWidth: 210 },
    { key: 'protocol', header: 'Protocole', icon: 'lan', lazy: true, minWidth: 110 },
    { key: 'appName', header: 'Application', icon: 'widgets', lazy: true, minWidth: 150 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 200 }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Commande', columnKey: 'command', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: DEFAULT_SORT_CONFIG,
  rowClass: (row: FtpRequestDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
}

export const LDAP_REQUEST_TABLE_CONFIG: TableProvider<DirectoryRequestDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'host', header: 'Serveur', icon: 'dns', width: '15%', minWidth: 140 },
    {
      key: 'resource', header: 'Ressource', icon: 'extension', sliceable: false, groupable: false, width: '30%', minWidth: 160,
      searchValue: (row: DirectoryRequestDto) => fmtMethod(row.command)
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '15%', minWidth: 150,
      searchValue: (row: DirectoryRequestDto) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '20%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: DirectoryRequestDto) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    { key: 'command', header: 'Commande', icon: 'keyboard_command_key', optional: true, minWidth: 130 },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: DirectoryRequestDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'threadName', header: 'Thread', icon: 'call_split', optional: true, minWidth: 210 },
    { key: 'protocol', header: 'Protocole', icon: 'lan', lazy: true, minWidth: 110 },
    { key: 'appName', header: 'Application', icon: 'widgets', lazy: true, minWidth: 150 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 200 }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Commande', columnKey: 'command', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: DEFAULT_SORT_CONFIG,
  rowClass: (row: DirectoryRequestDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
};

export const LOCAL_REQUEST_TABLE_CONFIG: TableProvider<LocalRequest> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    {
      key: 'resource', header: 'Ressource', icon: 'extension', width: '30%', minWidth: 160,
      searchValue: (row: LocalRequest) => fmtMethod((row as any).type) + ' ' + ((row as any).name || 'N/A')
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '15%', minWidth: 150,
      searchValue: (row: LocalRequest) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '20%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: LocalRequest) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    { key: 'type', header: 'Type', icon: 'data_object', optional: true, minWidth: 130 },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: LocalRequest) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'appName', header: 'Application', icon: 'widgets', lazy: true, minWidth: 150 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 200 },
    { key: 'exceptionType', header: 'Exception', icon: 'error_outline', lazy: true, minWidth: 150 }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Type', columnKey: 'type', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: DEFAULT_SORT_CONFIG,
  rowClass: (row: LocalRequest) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
};

export const SMTP_REQUEST_TABLE_CONFIG: TableProvider<MailRequestDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'host', header: 'Serveur', icon: 'dns', width: '15%', minWidth: 140 },
    {
      key: 'resource', header: 'Ressource', icon: 'extension', sliceable: false, groupable: false, width: '30%', minWidth: 160,
      searchValue: (row: MailRequestDto) => fmtMethod((row as any).command)
    },
    {
      key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '15%', minWidth: 150,
      searchValue: (row: MailRequestDto) => fmtStart(row.start)
    },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '20%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE,
      searchValue: (row: MailRequestDto) => fmtDuration(row.start, row.end)
    },
    { key: 'user', header: 'Utilisateur', icon: 'badge', width: '20%', minWidth: 150 },
    { key: 'command', header: 'Commande', icon: 'keyboard_command_key', optional: true, minWidth: 130 },
    {
      key: 'status', header: 'Status', optional: true, icon: 'task_alt', minWidth: 121,
      value: (row: MailRequestDto) => {
        if (!row.end) return 'En cours...';
        return row.status;
      }
    },
    { key: 'threadName', header: 'Thread', icon: 'call_split', optional: true, minWidth: 210 },
    { key: 'appName', header: 'Application', icon: 'widgets', lazy: true, minWidth: 150 },
    { key: 'appVersion', header: 'Version', icon: 'label', lazy: true, minWidth: 200 }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Commande', columnKey: 'command', hidden: true },
    { title: 'Status', columnKey: 'status', hidden: true }
  ],
  defaultSort: DEFAULT_SORT_CONFIG,
  rowClass: (row: MailRequestDto) => {
    const code = row.status;
    if (code >= 500) return 'row-ko';
    if (code >= 400) return 'row-warning';
    if (code >= 200) return 'row-ok';
    if (code < 100 && row.end) return 'row-unavailable';
    return '';
  }
};

export const STAGE_TABLE_CONFIG: TableProvider<AbstractStage> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'name', header: 'Etape', icon: 'steppers', iconFontSet: 'material-symbols-outlined', width: '20%', minWidth: 150 },
    {
      key: 'resource', header: 'Ressource', icon: 'category', width: '30%', minWidth: 160,
      searchValue: (row: AbstractStage) => fmtMethod(row.command) + ' ' + ((row as any).args ?? row.arg ?? '')
    },
    { key: 'start', header: 'Début', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '20%', minWidth: 150 },
    {
      key: 'duration', header: 'Durée', icon: 'timer', groupable: false, sliceable: false, width: '30%', minWidth: 180,
      sortValue: (row) => row.end != null ? row.end - row.start : Number.MAX_VALUE
    },
    { key: 'command', header: 'Commande', icon: 'keyboard_command_key', optional: true, minWidth: 156 },
    { key: 'exception', header: 'Exception', optional: true, icon: 'error_outline', minWidth: 150, value: (row) => row.exception?.type }
  ],
  slices: [
    DEFAULT_DURATION_SLICE_CONFIG,
    { title: 'Commande', columnKey: 'command', hidden: true }
  ],
  defaultSort: { active: 'start', direction: 'asc' },
  rowClass: (row: AbstractStage) => {
    const failed = row.exception;
    if (row.end == null) return '';
    if (failed) return 'row-ko';
    if (!failed) return 'row-ok';
  }
};

export const LOG_TABLE_CONFIG: TableProvider<LogEntry> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'instant', header: 'Horodate', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '10%', minWidth: 120 },
    { key: 'appName', header: 'Application', icon: 'widgets', width: '13%', minWidth: 120 },
    { key: 'message', header: 'Message', icon: 'chat', sliceable: false, groupable: false, width: '38%', minWidth: 250 },
    { key: 'thread', header: 'Thread', icon: 'call_split', width: '18%', minWidth: 120 },
    { key: 'action', header: 'Tag', icon: 'tag', iconFontSet: 'material-symbols-outlined', width: '19%', minWidth: 120 },
    { key: 'stack', sliceable: false, groupable: false, sortable: false, width: '80px', inFieldsMenu: false },
    { key: 'instance', value: (row: LogEntry) => row.instanceEnv, icon: 'deployed_code', iconFontSet: 'material-symbols-outlined', groupable: true, sliceable: true, sortable: false, inFieldsMenu: false, width: '80px' },
    { key: 'version', header: 'Version', icon: 'label', optional: true, minWidth: 180 },
    { key: 'branch', header: 'Branche', icon: 'fork_right', lazy: true, minWidth: 130 }
  ],
  slices: [
    {
      title: 'Tag',
      columnKey: 'action',
      icon: 'tag',
      iconFontSet: 'material-symbols-outlined',
      hidden: true
    }
  ],
  defaultSort: { active: 'instant', direction: 'desc' }
};

export const LOG_SYSTEM_TABLE_CONFIG: TableProvider<LogEntry> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'instant', header: 'Horodate', icon: 'schedule', iconFontSet: 'material-symbols-outlined', sliceable: false, groupable: false, width: '10%', minWidth: 120 },
    { key: 'message', header: 'Message', icon: 'chat', sliceable: false, groupable: false, width: '44%', minWidth: 250 },
    { key: 'thread', header: 'Thread', icon: 'call_split', width: '20%', minWidth: 120 },
    { key: 'action', header: 'Tag', icon: 'tag', iconFontSet: 'material-symbols-outlined', width: '22%', minWidth: 120 },
    { key: 'stack', sliceable: false, groupable: false, sortable: false, width: '80px', inFieldsMenu: false },
    { key: 'instance', value: (row: LogEntry) => row.instanceEnv, icon: 'deployed_code', iconFontSet: 'material-symbols-outlined', groupable: true, sliceable: true, sortable: false, inFieldsMenu: false, width: '80px' },
    { key: 'version', header: 'Version', icon: 'label', optional: true, minWidth: 180 },
    { key: 'branch', header: 'Branche', icon: 'fork_right', lazy: true, minWidth: 130 }
  ],
  slices: [
    {
      title: 'Tag',
      columnKey: 'action',
      icon: 'tag',
      iconFontSet: 'material-symbols-outlined',
      hidden: true
    }
  ],
  defaultSort: { active: 'instant', direction: 'desc' }
};

export const DEPLOIEMENT_TABLE_CONFIG: TableProvider<LastServerStart & { lastTrace?: number }> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'appName', header: 'Application', icon: 'widgets', width: '25%', minWidth: 180 },
    { key: 'duration', header: 'Depuis', icon: 'schedule', iconFontSet: 'material-symbols-outlined', groupable: false, sliceable: false, width: '12%', minWidth: 120, sortValue: (row) => row.start },
    { key: 'version', header: 'Version', icon: 'label', width: '20%', minWidth: 130 },
    { key: 'branch', header: 'Branche', icon: 'fork_right', width: '25%', minWidth: 180 },
    { key: 'restart', header: 'Démarrage', icon: 'restart_alt', groupable: false, sliceable: false, width: '18%', minWidth: 170 },
    { key: 'user', header: 'Utilisateur', icon: 'badge', optional: true, minWidth: 220 },
    { key: 'os', header: 'OS', icon: 'computer', optional: true, width: '13%', minWidth: 340 },
    { key: 're', header: 'RE', icon: 'sdk', optional: true, width: '8%', minWidth: 170 },
    { key: 'address', header: 'Adresse', icon: 'fingerprint', sliceable: false, groupable: false, optional: true, minWidth: 170 },
    { key: 'collector', header: 'Collector', icon: 'sensors', optional: true, width: '17%', minWidth: 370 }
  ],
  defaultSort: { active: 'duration', direction: 'desc' },
  slices: [
    {
      title: 'Depuis',
      columnKey: 'duration',
      hidden: true,
      categories: [
        { key: '< 1h', label: '< 1h', filter: (row) => (new Date().getTime() - row.start) / 1000 < 3600 },
        { key: '1h - 6h', label: '1h - 6h', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 3600 && s < 6 * 3600; } },
        { key: '6h - 12h', label: '6h - 12h', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 6 * 3600 && s < 12 * 3600; } },
        { key: '12h - 1j', label: '12h - 1j', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 12 * 3600 && s < 86400; } },
        { key: '1j - 7j', label: '1j - 7j', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 86400 && s < 7 * 86400; } },
        { key: '> 7 jours', label: '> 7 jours', filter: (row) => (new Date().getTime() - row.start) / 1000 >= 7 * 86400 }
      ]
    }
  ]
}

export const INSTANCE_TABLE_CONFIG: TableProvider<{appName: string, version: string, branch: string, hash: string, start: number, end: number, collector: string, restart: number, os: string, re: string, user: string}> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'appName', header: 'Application', icon: 'widgets', width: '20%', minWidth: 180 },
    { key: 'duration', header: 'Depuis', icon: 'schedule', iconFontSet: 'material-symbols-outlined', groupable: false, sliceable: false, width: '12%', minWidth: 120, sortValue: (row) => row.start },
    { key: 'version', header: 'Version', icon: 'label', width: '15%', minWidth: 130 },
    { key: 'branch', header: 'Branche', icon: 'fork_right', width: '20%', minWidth: 180 },
    { key: 'restart', header: 'Démarrage', icon: 'restart_alt', width: '10%', minWidth: 150 },
    { key: 'user', header: 'Utilisateur', icon: 'badge', optional: true, width: '10%', minWidth: 220 },
    { key: 'os', header: 'OS', icon: 'computer', optional: true, width: '13%', minWidth: 340 },
    { key: 're', header: 'RE', icon: 'sdk', optional: true, width: '8%', minWidth: 170 },
    { key: 'address', header: 'Adresse', icon: 'fingerprint', sliceable: false, groupable: false, optional: true, minWidth: 170 },
    { key: 'collector', header: 'Collector', icon: 'sensors', optional: true, width: '17%', minWidth: 190 }
  ],
  defaultSort: { active: 'duration', direction: 'desc' },
  slices: [
    {
      title: 'Depuis',
      columnKey: 'duration',
      hidden: true,
      categories: [
        { key: '< 1h', label: '< 1h', filter: (row) => (new Date().getTime() - row.start) / 1000 < 3600 },
        { key: '1h - 6h', label: '1h - 6h', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 3600 && s < 6 * 3600; } },
        { key: '6h - 12h', label: '6h - 12h', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 6 * 3600 && s < 12 * 3600; } },
        { key: '12h - 1j', label: '12h - 1j', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 12 * 3600 && s < 86400; } },
        { key: '1j - 7j', label: '1j - 7j', filter: (row) => { const s = (new Date().getTime() - row.start) / 1000; return s >= 86400 && s < 7 * 86400; } },
        { key: '> 7 jours', label: '> 7 jours', filter: (row) => (new Date().getTime() - row.start) / 1000 >= 7 * 86400 }
      ]
    }
  ]
}

export const SESSION_EVENT_TABLE_CONFIG: TableProvider<SessionEventDto> = {
  ...DEFAULT_TABLE_CONFIG,
  columns: [
    { key: 'appName', header: 'Application', width: '13%', minWidth: 120, icon:'widgets' },
    {
      key: 'instant', header: 'Date', icon: 'schedule', iconFontSet: 'material-symbols-outlined', width: '10%', minWidth: 140, groupable: false, sliceable: false,
      searchValue: (row: SessionEventDto) => fmtStart(row.instant)
    },
    { key: 'resource', header: 'Action', groupable: false, sliceable: false, icon: 'action_key', iconFontSet: 'material-symbols-outlined', width: '52%', minWidth: 160,
      value: (row: SessionEventDto) => row.value,
      sortValue: (row: SessionEventDto) => row.value,
      searchValue: (row: SessionEventDto) => fmtMethod(row.type) + ' ' + (row.value || '')
    },
    { key: 'scope', header: 'Thread', icon: 'call_split', width: '15%', minWidth: 150 },
    { key: 'action', width: '10%', minWidth: 60, sliceable: false, groupable: false, sortable: false, inFieldsMenu: false },
    { key: 'type', header: 'Type', icon: 'rule', iconFontSet: 'material-symbols-outlined', minWidth: 130, optional: true, groupable: true, sliceable: true },
  ],
  defaultSort: { active: 'instant', direction: 'desc' },
  rowClass: (row: SessionEventDto) => {
    if (row.type === 'INFO') return 'row-ok';
    if (row.type === 'ERROR') return 'row-ko';
    if (row.type === 'WARN') return 'row-warning';
    return 'row-standard';
  }
}

const MB = 1000 ** 2;
const GB = 1000 ** 3;

/** Tranches de volumétrie (en octets, cf. `parseSizeToBytes`) pour les colonnes de taille des tables de base de données. */
function sizeSliceConfig(title: string, columnKey: 'table_size' | 'indexes_size' | 'total_size'): SliceConfig {
  const inRange = (min: number, max: number) => (row: DatabaseTableInfo) => {
    const bytes = parseSizeToBytes(row[columnKey]);
    return bytes >= min && bytes < max;
  };
  return {
    title,
    columnKey,
    hidden: true,
    categories: [
      { key: '<1MB', label: '< 1 MB', filter: inRange(0, MB) },
      { key: '1MB-10MB', label: '1 MB - 10 MB', filter: inRange(MB, 10 * MB) },
      { key: '10MB-100MB', label: '10 MB - 100 MB', filter: inRange(10 * MB, 100 * MB) },
      { key: '100MB-1GB', label: '100 MB - 1 GB', filter: inRange(100 * MB, GB) },
      { key: '>1GB', label: '> 1 GB', filter: inRange(GB, Infinity) }
    ]
  };
}

export const DATABASE_MODAL_TABLE: TableProvider<DatabaseTableInfo> = {
  ...DEFAULT_TABLE_CONFIG,
  slices: [
    sizeSliceConfig('Données', 'table_size'),
    sizeSliceConfig('Index', 'indexes_size'),
    sizeSliceConfig('Total', 'total_size')
  ],
  columns: [
    { key: 'table_name', header: 'Table', icon: 'table_chart', iconFontSet: 'material-symbols-outlined', groupable: true, sliceable: true },
    {key: 'table_size', header: 'Données', icon: 'database', iconFontSet: 'material-symbols-outlined', groupable: false, sliceable: true,
      sortValue: (row: DatabaseTableInfo) => parseSizeToBytes((row.table_size))},
    { key: 'indexes_size', header: 'Index', icon: 'manage_search', iconFontSet: 'material-symbols-outlined', groupable: false, sliceable: true,
      sortValue: (row: DatabaseTableInfo) => parseSizeToBytes((row.indexes_size))},
    { key: 'total_size', header: 'Total', icon: 'functions', iconFontSet: 'material-symbols-outlined', groupable: false, sliceable: true,
      sortValue: (row: DatabaseTableInfo) => parseSizeToBytes((row.total_size))},
  ],
  defaultSort: { active: 'total_size', direction: 'desc' },
};

/**
 * Déclare au tableau les colonnes lazy déjà incluses dans sa requête de base (celles des préférences enregistrées,
 * cf. `getInitialLazyColumns`) pour éviter une seconde requête au rechargement de la page.
 * La requête de base doit donc demander `getInitialLazyColumns(config)`.
 */
export function withInitialLazyColumns<T>(config: TableProvider<T>): TableProvider<T> {
  return { ...config, initialLazyColumns: getInitialLazyColumns(config) };
}
