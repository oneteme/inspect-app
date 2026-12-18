import {UnitConfig} from "@oneteme/jquery-core";
import {STATUS} from "../../constants";
import {statusColor} from "./colors";
import {ChartItem, ChartSection, SubmenuConfig} from "./types";

// Les durées (elapsed_time) sont fournies en secondes par le serveur.
export const DURATION_UNIT: UnitConfig = {
  baseUnit: 's',
  scales: [
    { unit: 'µs', scale: 1000000, threshold: 0.001 },
    { unit: 'ms', scale: 1000, threshold: 1 },
    { unit: 's', scale: 1, threshold: Infinity }
  ]
};

// Les durées asynchrones (async_duration) sont fournies en millisecondes par le serveur.
export const ASYNC_DURATION_UNIT: UnitConfig = {
  baseUnit: 'ms',
  scales: [
    { unit: 'ms', scale: 1, threshold: 1000 },
    { unit: 's', scale: 1 / 1000, threshold: Infinity }
  ]
};

// Les tailles (size_in, size_out) sont fournies en octets.
export const SIZE_UNIT: UnitConfig = {
  baseUnit: 'o',
  scales: [
    { unit: 'o', scale: 1, threshold: 1024 },
    { unit: 'Ko', scale: 1/1024, threshold: 1024 * 1024 },
    { unit: 'Mo', scale: 1/(1024 * 1024), threshold: 1024 * 1024 * 1024 },
    { unit: 'Go', scale: 1/(1024 * 1024 * 1024), threshold: Infinity }
  ]
};

const STATUS_SUBMENU: SubmenuConfig = { id: 'statut', label: 'Statut', icon: 'task_alt' };

// Empilement des indicateurs de session par statut (valeur brute ou tranche).
export const STATUS_STACKS = (): ChartSection => ({
  optional: false,
  items: [{
    key: 'status_stack',
    selected: false,
    menu: {
      label: 'Statut'
    },
    submenu: { ...STATUS_SUBMENU, itemLabel: 'Valeur' },
    jquery: {
      value: () => 'status',
      buildAlias: () => 'status',
      buildName: (chartItem, value: string) => value,
      buildColor: (value: string) => statusColor(value)
    }
  }, {
    key: 'status_tranche',
    selected: true,
    menu: {
      label: 'Tranche'
    },
    submenu: STATUS_SUBMENU,
    jquery: {
      value: () => 'status_tranche',
      buildAlias: () => 'status_tranche',
      buildColor: (value: string) => STATUS[value]?.color ?? statusColor(value),
      buildName: (chartItem, value) => statusTrancheLabel(String(value))
    }
  }]
});

// Entrées « Valeur » et « Tranche » du menu Filtrer par des pages de session.
export const STATUS_FILTER_ITEMS = (): ChartItem[] => [{
  key: 'status',
  selected: false,
  submenu: STATUS_SUBMENU,
  menu: {
    label: 'Valeur'
  },
  jquery: {
    value: () => 'status',
    buildAlias: () => 'status',
    order: 'status.asc'
  }
}, {
  key: 'status_tranche',
  selected: false,
  submenu: STATUS_SUBMENU,
  menu: {
    label: 'Tranche'
  },
  jquery: {
    value: () => 'status_tranche',
    buildAlias: () => 'status_tranche',
    order: 'status_tranche.asc'
  }
}];

// Pile « Statut » des indicateurs de performance : aucune pile active par défaut pour garder la vue actuelle.
export const PERFORMANCE_STATUS_STACKS = (): ChartSection => {
  const stacks = STATUS_STACKS();
  return { ...stacks, items: stacks.items.map(item => ({ ...item, selected: false })) };
};

const USER_AGENT_SUBMENU: SubmenuConfig = { id: 'userAgent', label: 'User-Agent', icon: 'devices' };

// Entrées « Valeur » et « Produit » (agent connu ou « Autre ») du menu User-Agent.
export const USER_AGENT_ITEMS = (): ChartItem[] => [{
  key: 'userAgent',
  selected: false,
  submenu: USER_AGENT_SUBMENU,
  menu: {
    label: 'Valeur'
  },
  jquery: {
    value: () => `user_agt.coalesce("Unknown")`,
    buildAlias: () => 'userAgent',
    buildName: (chartItem, value: string) => value,
    order: 'userAgent.asc'
  }
}, {
  key: 'userAgentProduct',
  selected: false,
  submenu: USER_AGENT_SUBMENU,
  menu: {
    label: 'Produit'
  },
  jquery: {
    value: () => 'user_agt_product',
    buildAlias: () => 'userAgentProduct',
    buildName: (chartItem, value: string) => value,
    order: 'userAgentProduct.asc'
  }
}];

export const statusTrancheLabel = (value: string): string => STATUS[value]?.label ?? value;
