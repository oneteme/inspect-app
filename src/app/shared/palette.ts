import {EVENT_LOG} from '../views/constants';

export type ProtocolKey = 'REST' | 'VIEW' | 'JDBC' | 'FTP' | 'SMTP' | 'LDAP' | 'LOCAL';

export interface ProtocolColor {
  /** Barres de la timeline, stages des requêtes */
  timeline: string;
  /** Liens, flèches et légende de l'architecture, textes de l'arbre */
  edge: string;
  /** Cartes et nœuds de l'architecture */
  card: string;
}

/** Source unique des couleurs par protocole, utilisée par les timelines, l'architecture, l'arbre et les stages. */
export const PROTOCOL_COLORS: Record<ProtocolKey, ProtocolColor> = {
  REST: {timeline: '#1E5BD8', edge: '#1E5BD8', card: '#1E5BD8'},
  // VIEW n'a pas de barre de timeline : la valeur timeline est une référence.
  VIEW: {timeline: '#4B1FA0', edge: '#4B1FA0', card: '#4B1FA0'},
  JDBC: {timeline: '#A5622F', edge: '#A5622F', card: '#A5622F'},
  FTP: {timeline: '#C026D3', edge: '#C026D3', card: '#C026D3'},
  SMTP: {timeline: '#8B5CF6', edge: '#8B5CF6', card: '#8B5CF6'},
  LDAP: {timeline: '#009688', edge: '#009688', card: '#009688'},
  LOCAL: {timeline: '#D4A017', edge: '#D4A017', card: '#D4A017'},
};

/** Couleur neutre du libellé de commande dans les stages (indépendante du protocole). */
export const COMMAND_COLOR = '#1565c0';

/**
 * Expose les couleurs au CSS sous forme de variables :
 * --protocol-<type>-<timeline|edge|card> et --event-<info|warn|error>.
 */
export function applyPaletteCssVariables(root: HTMLElement = document.documentElement): void {
  (Object.keys(PROTOCOL_COLORS) as ProtocolKey[]).forEach(protocol => {
    const colors = PROTOCOL_COLORS[protocol];
    (Object.keys(colors) as (keyof ProtocolColor)[]).forEach(part => {
      root.style.setProperty(`--protocol-${protocol.toLowerCase()}-${part}`, colors[part]);
    });
  });
  root.style.setProperty('--event-info', EVENT_LOG.INFO.iconColor);
  root.style.setProperty('--event-warn', EVENT_LOG.WARN.iconColor);
  root.style.setProperty('--event-error', EVENT_LOG.ERROR.iconColor);
}
