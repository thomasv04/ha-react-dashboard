import type { SettingsSection } from './SettingsContent';

/**
 * Ce que trouve la recherche des Paramètres : le libellé d'un réglage, tel qu'il
 * s'affiche dans sa section. Un réglage de plus s'ajoute ici.
 *
 * shortcut: l'écran de veille n'y est que par son nom, ses réglages sont rangés
 * dans des onglets ; à compléter si l'on veut ouvrir le bon onglet.
 */
export const SEARCHABLE: Partial<Record<SettingsSection, string[]>> = {
  appearance: ['theme', 'accent', 'autoTheme', 'haThemeTitle'].map(k => `settings.appearance_section.${k}`),
  layout: [
    'settings.layout_section.display',
    'settings.layout_section.kiosk',
    'settings.layout_section.showUser',
    'settings.layout_section.pageScroll',
    'layout.phone.home.settingsTitle',
    'layout.phone.pageTabs.settingsTitle',
    'layout.phone.actions.settingsTitle',
    'layout.phone.cameras.settingsTitle',
    'layout.phone.doorbell.settingsTitle',
  ],
  performance: ['reduceAnimations', 'disableShadows', 'disableModalAnimation', 'lowQualityCamera'].map(
    k => `settings.performance_section.${k}`
  ),
  sound: ['settings.sound_section.enabled'],
  music: ['settings.music_section.connection'],
  christmas: ['mode', 'snow', 'garlands', 'snowCaps', 'stars'].map(k => `settings.christmas_section.${k}`),
  regional: ['formats', 'hourFormat', 'dateStyle', 'tempUnit', 'firstDay', 'returnHome', 'dnd', 'pin', 'broadcast'].map(
    k => `settings.regional_section.${k}`
  ),
  language: ['languageLabel', 'overridesTitle'].map(k => `settings.language_section.${k}`),
  system: ['buildVersion', 'configExportTitle', 'configImportTitle', 'historyTitle'].map(k => `settings.system_section.${k}`),
};

/** Amène le réglage à l'écran et l'encadre un instant. */
export function revealSetting(root: HTMLElement, label: string) {
  const text = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, n =>
    n.textContent?.trim() === label ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP
  );
  const found = text.nextNode()?.parentElement;
  const row = found?.closest<HTMLElement>('button, section') ?? found;
  if (!row || !root.contains(row)) return;
  row.scrollIntoView({ block: 'center' });
  row.animate?.(
    [
      { outline: '3px solid var(--ds-ink)', outlineOffset: '-3px' },
      { outline: '3px solid var(--ds-ink)', outlineOffset: '-3px', offset: 0.7 },
      { outline: '3px solid transparent', outlineOffset: '-3px' },
    ],
    2000
  );
}
