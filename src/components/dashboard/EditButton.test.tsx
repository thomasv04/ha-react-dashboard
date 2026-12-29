import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const editMock = vi.hoisted(() => ({ isEditMode: true, layouts: {} as object }));
const setEditMode = vi.fn();
const saveConfig = vi.fn();

vi.mock('@hakit/core', () => ({ useUser: () => ({ is_admin: true }) }));
vi.mock('@/context/DashboardLayoutContext', () => ({
  useEditMode: () => ({ isEditMode: editMock.isEditMode, setEditMode, organizing: false, setOrganizing: vi.fn() }),
  useDashboardLayout: () => ({
    saveLayout: vi.fn(),
    allLayouts: editMock.layouts,
    packLayout: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: false,
    canRedo: false,
    removeWidgets: vi.fn(),
  }),
}));
vi.mock('@/context/WidgetConfigContext', () => ({ useWidgetConfig: () => ({ allWidgetConfigsByPage: {} }) }));
vi.mock('@/context/PageContext', () => ({ usePages: () => ({ pages: [], currentPage: 'home' }) }));
vi.mock('@/context/WallPanelContext', () => ({
  useWallPanel: () => ({ config: {}, wallPanelLayout: null, wallPanelWidgetConfigs: {} }),
}));
vi.mock('@/context/CustomPanelContext', () => ({ useCustomPanels: () => ({ panels: [], dock: undefined }) }));
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ behaviourSettings: {} }) }));
vi.mock('@/components/layout/DashboardGrid', () => ({ useGridSelection: () => ({ selected: new Set() }) }));
vi.mock('@/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('@/hooks/useDashboardConfig', () => ({ useDashboardConfig: () => ({ saveConfig, isSaving: false }) }));

import { EditButton } from './EditButton';
import { requestEdit } from '@/lib/panel-grid';
import { setGuestPreview } from '@/hooks/useIsAdmin';

beforeEach(() => vi.clearAllMocks());

describe('EditButton — sauvegarde', () => {
  it('reste en mode édition quand le serveur refuse la sauvegarde', async () => {
    // Quitter l'édition après un refus faisait croire à une sauvegarde réussie :
    // les changements disparaissaient au rechargement.
    saveConfig.mockResolvedValue(false);
    render(<EditButton />);
    await userEvent.click(screen.getByTitle('dashboard.doneTooltip'));

    expect(saveConfig).toHaveBeenCalled();
    expect(setEditMode).not.toHaveBeenCalledWith(false);
  });

  it('quitte le mode édition une fois la sauvegarde réussie', async () => {
    saveConfig.mockResolvedValue(true);
    render(<EditButton />);
    await userEvent.click(screen.getByTitle('dashboard.doneTooltip'));

    expect(setEditMode).toHaveBeenCalledWith(false);
  });
});

describe('EditButton — vue invité', () => {
  beforeEach(() => {
    editMock.isEditMode = false;
  });
  afterEach(() => {
    act(() => setGuestPreview(false));
    editMock.isEditMode = true;
  });

  it('hors édition, rien à l’écran : le lanceur et l’appui long y mènent', () => {
    render(<EditButton />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('en vue invité, une seule pastille, pour en sortir', async () => {
    render(<EditButton />);
    act(() => setGuestPreview(true));
    await userEvent.click(screen.getByTestId('guest-view-exit'));
    expect(screen.queryByTestId('guest-view-exit')).toBeNull();
  });

  it('un geste demandé hors édition s’exécute et s’enregistre seul', async () => {
    saveConfig.mockResolvedValue(true);
    const gesture = vi.fn(() => {
      editMock.layouts = { home: { panels: [] } };
    });
    const { rerender } = render(<EditButton />);
    act(() => requestEdit(gesture));
    rerender(<EditButton />);
    expect(gesture).toHaveBeenCalled();
    await vi.waitFor(() => expect(saveConfig).toHaveBeenCalled());
  });
});
