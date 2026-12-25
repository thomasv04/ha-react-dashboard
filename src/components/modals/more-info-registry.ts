import { lazy } from 'react';

export const MORE_INFO_COMPONENTS: Record<
  string,
  React.LazyExoticComponent<React.ComponentType<{ entityId: string; widgetId: string }>>
> = {
  sensor: lazy(() => import('./SensorMoreInfo')),
  light: lazy(() => import('./LightMoreInfo')),
  cover: lazy(() => import('./CoverMoreInfo')),
  fan: lazy(() => import('./FanMoreInfo')),
  weather: lazy(() => import('./WeatherMoreInfo')),
  thermostat: lazy(() => import('./ThermostatMoreInfo')),
  camera: lazy(() => import('./CameraMoreInfo')),
  person: lazy(() => import('./PersonMoreInfo')),
  automation: lazy(() => import('./AutomationMoreInfo')),
  energy: lazy(() => import('./EnergyMoreInfo')),
  template: lazy(() => import('./TemplateMoreInfo')),
  calendar: lazy(() => import('./CalendarMoreInfo')),
  media_player: lazy(() => import('./MediaPlayerMoreInfo')),
  // L'appli Musique (Music Assistant) : ouverte depuis le lecteur ou le lanceur, jamais par un domaine.
  music: lazy(() => import('@/components/music/MusicApp')),
};

/** Fiches qui occupent tout l'écran au lieu de la feuille latérale. */
export const MORE_INFO_FULLSCREEN = new Set(['calendar', 'media_player', 'music']);

/** Fiches élargies au grand écran : la vidéo et la liste des événements côte à côte. */
export const MORE_INFO_WIDE = new Set(['camera']);

/** Applis plein écran : bord à bord, sans croix — elles portent leur propre bouton de fermeture. */
export const MORE_INFO_APPS = new Set(['music', 'media_player']);

export const MORE_INFO_WIDGET_TYPES = Object.keys(MORE_INFO_COMPONENTS);

/**
 * Cards qui sont elles-mêmes un contrôle (bascule, curseur) : l'appui agit sur
 * l'appareil, la fiche s'ouvre au maintien — sur la grille comme dans un panneau.
 */
export const MORE_INFO_ON_HOLD = new Set(['light', 'cover']);

/** Ce qui, dans une card, agit par lui-même : un appui dessus n'ouvre pas la fiche. */
export const CARD_CONTROLS = 'button, a, input, select, textarea, [role="slider"], [role="switch"]';

/**
 * Domaines HA dont le nom diffère de la clé du registre. Les autres
 * (`light`, `cover`, `camera`, `person`, `automation`…) portent déjà le même.
 */
const DOMAIN_TO_MODAL: Record<string, string> = {
  climate: 'thermostat',
  binary_sensor: 'sensor',
  input_boolean: 'sensor',
  switch: 'sensor',
  sun: 'sensor',
};

/** Modale la plus adaptée à une entité — `sensor` affiche état et historique par défaut. */
export function modalTypeFor(entityId: string): string {
  const domain = entityId.split('.')[0];
  const mapped = DOMAIN_TO_MODAL[domain] ?? domain;
  return mapped in MORE_INFO_COMPONENTS ? mapped : 'sensor';
}
