import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const saveConfig = vi.hoisted(() => vi.fn());
const importSettings = vi.hoisted(() => vi.fn());
const snapshot = vi.hoisted(() => ({
  v: 1,
  theme: { themeId: 'light', perfSettings: {}, autoTheme: {} },
  dashboard: { version: 2, pages: [{ id: 'jardin', label: 'Jardin' }] as unknown[], layouts: {}, widgetConfigs: {} },
}));
const decodeConfig = vi.hoisted(() => vi.fn());

vi.mock('@/hooks/useDashboardConfig', async original => ({
  ...(await original<object>()),
  useDashboardConfig: () => ({
    saveConfig,
    pages: [{ id: 'home', label: 'Accueil' }],
    allLayouts: { home: { panels: [{ id: 'p', cols: 6, widgets: [{ id: 'a', type: 'light', w: 2, h: 2 }] }] } },
    allWidgetConfigs: {},
  }),
}));
vi.mock('@/context/ThemeContext', async original => ({
  ...(await original<object>()),
  useTheme: () => ({ themeId: 'dark', perfSettings: {}, autoTheme: {}, importSettings }),
}));
vi.mock('@/lib/config-string', () => ({ encodeConfig: vi.fn(), decodeConfig }));
vi.mock('@/lib/api-base', () => ({ isPanelMode: () => true, apiFetch: vi.fn() }));
vi.mock('@/components/onboarding/TourOverlay', () => ({ startTour: vi.fn() }));
vi.mock('./ConfigHistorySection', () => ({ ConfigHistorySection: () => null }));

import { SystemSection } from './SystemSection';

const reload = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  decodeConfig.mockResolvedValue(snapshot);
  vi.stubGlobal('__BUILD_VERSION__', 'test');
  vi.stubGlobal('location', { ...window.location, reload });
});
afterEach(() => vi.unstubAllGlobals());

const textarea = () => screen.getByPlaceholderText('settings.system_section.configImportPlaceholder');

function openPreview() {
  render(<SystemSection />);
  fireEvent.change(textarea(), { target: { value: 'HADASH' } });
  fireEvent.click(screen.getByText('settings.system_section.configImportBtn'));
}

async function importConfig() {
  openPreview();
  fireEvent.click(await screen.findByText('settings.system_section.configImportConfirmBtn'));
}

describe("aperçu avant l'import", () => {
  it('résume les changements sans rien enregistrer', async () => {
    openPreview();

    const preview = await screen.findByRole('group', { name: 'settings.system_section.importPreviewTitle' });
    expect(preview).toHaveTextContent('importPagesAdded1 · « Jardin »');
    expect(preview).toHaveTextContent('importPagesRemoved1 · « Accueil »');
    expect(preview).toHaveTextContent('importCardsRemoved1');
    expect(preview).toHaveTextContent('importSettings1 · settings.system_section.importSetting_theme');
    expect(preview).not.toHaveTextContent('importCardsAdded');
    // Le focus suit l'affichage de peu.
    await waitFor(() => expect(preview).toHaveFocus());
    expect(saveConfig).not.toHaveBeenCalled();
    expect(importSettings).not.toHaveBeenCalled();
  });

  it('annulé, ne change rien et rend le focus au bouton « Importer »', async () => {
    openPreview();
    fireEvent.click(await screen.findByText('common.cancel'));

    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('settings.system_section.configImportBtn')).toHaveFocus());
    expect(saveConfig).not.toHaveBeenCalled();
    expect(importSettings).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([
    ['illisible', () => decodeConfig.mockRejectedValue(new Error('INVALID_COMPRESSED')), 'configImportErrCompressed'],
    [
      'incomplet',
      () => decodeConfig.mockResolvedValue({ ...snapshot, dashboard: { ...snapshot.dashboard, pages: [] } }),
      'configImportErrMissing',
    ],
  ])('fichier %s : le dit, sans aperçu ni enregistrement', async (_name, arrange, key) => {
    arrange();
    openPreview();

    expect(await screen.findByRole('alert')).toHaveTextContent(key);
    expect(screen.queryByText('settings.system_section.configImportConfirmBtn')).not.toBeInTheDocument();
    expect(saveConfig).not.toHaveBeenCalled();
    expect(importSettings).not.toHaveBeenCalled();
  });

  it('retire l’aperçu dès que la chaîne change', async () => {
    openPreview();
    await screen.findByRole('group');
    fireEvent.change(textarea(), { target: { value: 'autre' } });
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
  });
});

describe("import d'une configuration", () => {
  it('recharge la page une fois la configuration puis le thème enregistrés', async () => {
    const calls: string[] = [];
    saveConfig.mockImplementation(async () => calls.push('config') > 0);
    importSettings.mockImplementation(async () => calls.push('theme') > 0);
    reload.mockImplementation(() => void calls.push('reload'));

    await importConfig();

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(['config', 'theme', 'reload']);
    expect(saveConfig).toHaveBeenCalledWith(snapshot.dashboard, { reloads: true });
    expect(importSettings).toHaveBeenCalledWith(snapshot.theme);
  });

  it('refusé par le serveur, ne change ni le thème ni la page', async () => {
    saveConfig.mockResolvedValue(false);

    await importConfig();

    expect(await screen.findByText('dashboard.saveFailed')).toBeInTheDocument();
    expect(importSettings).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it('réglages refusés : le dit, ne recharge pas, et ne renvoie qu’eux', async () => {
    saveConfig.mockResolvedValue(true);
    importSettings.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await importConfig();

    expect(await screen.findByText('settings.system_section.configImportPartial')).toBeInTheDocument();
    expect(screen.queryByText('settings.system_section.configImportSuccess')).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('settings.system_section.configImportRetrySettings'));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(saveConfig).toHaveBeenCalledTimes(1);
    expect(importSettings).toHaveBeenCalledTimes(2);
  });
});
