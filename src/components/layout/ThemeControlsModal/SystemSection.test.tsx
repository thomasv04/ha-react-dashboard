import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const saveConfig = vi.hoisted(() => vi.fn());
const importSettings = vi.hoisted(() => vi.fn());
const snapshot = vi.hoisted(() => ({
  v: 1,
  theme: { themeId: 'light', perfSettings: {}, autoTheme: {} },
  dashboard: { version: 2, pages: [], layouts: {}, widgetConfigs: {} },
}));

vi.mock('@/hooks/useDashboardConfig', () => ({ useDashboardConfig: () => ({ saveConfig }) }));
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ importSettings }) }));
vi.mock('@/lib/config-string', () => ({ encodeConfig: vi.fn(), decodeConfig: async () => snapshot }));
vi.mock('@/lib/api-base', () => ({ isPanelMode: () => true, apiFetch: vi.fn() }));
vi.mock('@/components/onboarding/TourOverlay', () => ({ startTour: vi.fn() }));
vi.mock('./ConfigHistorySection', () => ({ ConfigHistorySection: () => null }));

import { SystemSection } from './SystemSection';

const reload = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('__BUILD_VERSION__', 'test');
  vi.stubGlobal('location', { ...window.location, reload });
});
afterEach(() => vi.unstubAllGlobals());

async function importConfig() {
  render(<SystemSection />);
  fireEvent.change(screen.getByPlaceholderText('settings.system_section.configImportPlaceholder'), { target: { value: 'HADASH' } });
  fireEvent.click(screen.getByText('settings.system_section.configImportBtn'));
  fireEvent.click(await screen.findByText('settings.system_section.configImportConfirmBtn'));
}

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
