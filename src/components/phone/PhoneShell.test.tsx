import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Page } from '@/context/PageContext';

const view = vi.hoisted(() => ({ page: '' }));

vi.mock('@hakit/core', () => ({ useHass: (sel: (s: unknown) => unknown) => sel({ entities: {} }) }));
vi.mock('@/hooks/useHomeView', () => ({ useHomeView: () => ({ ...view }) }));
vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ behaviourSettings: { phoneHomePage: 'jour', phoneTabs: ['jardin'] } }),
}));
vi.mock('@/context/DashboardLayoutContext', () => ({
  useDashboardLayout: () => ({ layout: { panels: [] } }),
  useEditMode: () => ({ isEditMode: false, setEditMode: vi.fn() }),
}));
vi.mock('./phone-notifications', () => ({ usePhoneNotifications: () => ({ items: [], unread: 0, seen: 0, markSeen: vi.fn() }) }));
vi.mock('@/components/layout/DashboardGrid', async () => ({
  DashboardGrid: () => null,
  LayoutViewCtx: (await import('react')).createContext(null),
}));
vi.mock('@/components/dashboard/DashboardEmptyState', () => ({ DashboardEmptyState: () => null }));
vi.mock('@/components/layout/PageBadges', () => ({ PageBadges: () => null }));
vi.mock('@/components/shell/Launcher', () => ({ Launcher: () => null }));
vi.mock('@/components/assist/AssistSheet', () => ({ AssistSheet: () => null }));
vi.mock('@/components/music/MusicMiniPlayer', () => ({ MusicMiniPlayer: () => null }));
vi.mock('@/components/floorplan/FloorplanView', () => ({ FloorplanView: () => null }));
vi.mock('./PhoneRooms', () => ({ PhoneRooms: () => null }));
vi.mock('./PhoneCameras', () => ({ PhoneCameras: () => null }));
vi.mock('./PhoneNotifications', () => ({ PhoneNotifications: () => null }));
vi.mock('./PhoneSearch', () => ({ PhoneSearch: () => null }));
vi.mock('./PhoneHomeTop', () => ({ PhonePresence: () => null, PhoneQuickActions: () => null }));

import { PageProvider, usePages } from '@/context/PageContext';
import { PhoneShell } from './PhoneShell';

const page = (id: string, type: Page['type'] = 'grid', order = 0): Page => ({ id, label: id, icon: 'Home', type, order });
const PAGES = [page('home'), page('jour', 'grid', 1), page('nuit', 'grid', 2), page('jardin', 'grid', 3), page('plan', 'floorplan', 4)];

const Current = () => <output>{usePages().currentPage?.id}</output>;
const ui = (pages: Page[]) => (
  <PageProvider initialPages={pages}>
    <PhoneShell />
    <Current />
  </PageProvider>
);
const current = () => screen.getByRole('status').textContent;
const tabs = () => screen.getByRole('navigation').querySelectorAll('button');
const go = (i: number) => act(async () => void fireEvent.click(tabs()[i]));
const selected = () => [...tabs()].findIndex(b => b.getAttribute('aria-current') === 'page');
const [HOME, ROOMS, PLAN] = [0, 1, 2];

beforeEach(() => {
  view.page = '';
});

describe('PhoneShell — page d’accueil et onglets', () => {
  it('un rechargement des pages ne sort pas du Plan', async () => {
    const { rerender } = render(ui(PAGES));
    expect(current()).toBe('jour');
    await go(PLAN);
    expect(current()).toBe('plan');
    rerender(ui([...PAGES]));
    expect(current()).toBe('plan');
    expect(selected()).toBe(PLAN);
  });

  it('un « moment » qui commence sous un autre onglet attend le retour à Maison', async () => {
    const { rerender } = render(ui(PAGES));
    await go(ROOMS);
    view.page = 'nuit';
    rerender(ui(PAGES));
    expect(selected()).toBe(ROOMS);
    expect(current()).toBe('jour');
    await go(HOME);
    expect(current()).toBe('nuit');
  });

  it('un « moment » ne remplace pas la page d’un onglet de page', async () => {
    const { rerender } = render(ui(PAGES));
    const jardin = tabs().length - 1;
    await go(jardin);
    expect(current()).toBe('jardin');
    view.page = 'nuit';
    rerender(ui(PAGES));
    expect(current()).toBe('jardin');
    expect(selected()).toBe(jardin);
  });
});
