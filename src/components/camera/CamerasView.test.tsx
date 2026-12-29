import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';

const setCurrentPage = vi.hoisted(() => vi.fn());

// Home Assistant : les entités, le registre et Frigate, sur deux étages.
const hass = vi.hoisted(() => ({
  /** L'intégration Frigate est installée. */
  frigate: true,
  frigateUp: true,
  /** Frigate garde la demande sans jamais répondre ; `answer` lâche la réponse, trop tard. */
  silent: false,
  answer: (_: string) => {},
  events: [] as object[],
  areas: [] as object[],
  phone: false,
  state: {
    entities: {} as Record<string, { state: string; attributes: Record<string, unknown> }>,
    connection: {
      sendMessagePromise: async (msg: { type: string; cameras?: string[] }) => {
        if (msg.type === 'config/entity_registry/list_for_display')
          return {
            entities: (hass.frigate ? ['camera.sonnette', 'camera.salon', 'camera.palier'] : []).map(ei => ({ ei, pl: 'frigate' })),
          };
        if (!hass.frigateUp) throw new Error('Frigate injoignable');
        if (hass.silent) return new Promise<string>(resolve => (hass.answer = resolve));
        return JSON.stringify(hass.events.filter(e => msg.cameras?.includes((e as { camera: string }).camera)));
      },
    },
  },
}));

vi.mock('@hakit/core', () => ({
  useHass: (selector?: (s: unknown) => unknown) => (selector ? selector(hass.state) : hass.state),
  useEntity: (id: string) => hass.state.entities[id] ?? null,
  useAreas: () => hass.areas,
}));
vi.mock('@/context/ThemeContext', async importOriginal => ({
  ...(await importOriginal<object>()),
  useTheme: () => ({ behaviourSettings: { phoneCameras: [] } }),
}));
vi.mock('@/context/WidgetConfigContext', () => ({ useWidgetConfig: () => ({ getWidgetConfig: () => undefined }) }));
vi.mock('@/components/ui/CameraFeed/components/CameraFeed', () => ({
  CameraFeed: ({ entityId }: { entityId: string }) => <div data-testid='feed'>{entityId}</div>,
}));
vi.mock('@/components/ui/RecordingVideo', () => ({
  RecordingVideo: ({ eventId, start }: { eventId?: string; start?: number }) => <div data-testid='video'>{eventId ?? `rec ${start}`}</div>,
}));
vi.mock('@/hooks/useHaUrl', () => ({ useHaUrl: () => (url: string) => url }));
vi.mock('@/hooks/useIsMobile', async importOriginal => ({ ...(await importOriginal<object>()), useIsPhone: () => hass.phone }));

vi.mock('@/context/PageContext', () => ({
  usePages: () => ({ pages: [{ id: 'home', label: 'Accueil', icon: 'Home', type: 'grid', order: 0 }], setCurrentPage }),
}));
vi.mock('@/context/DashboardLayoutContext', () => ({ useEditMode: () => ({ isEditMode: false }) }));

import CameraMoreInfo from '@/components/modals/CameraMoreInfo';
import { CamerasView } from './CamerasView';

const ago = (min: number) => Math.floor(Date.now() / 1000) - min * 60;
const camera = (name: string, state = 'recording') => ({
  state,
  attributes: state === 'unavailable' ? {} : { camera_name: name, client_id: 'frigate', friendly_name: name, access_token: 'jeton' },
});
const area = (id: string, floor: string, level: number) => ({
  area_id: id,
  floor: { floor_id: floor, name: floor, level },
  entities: [{ entity_id: `camera.${id}` }],
});

beforeEach(() => {
  hass.frigate = true;
  hass.frigateUp = true;
  hass.silent = false;
  hass.phone = false;
  hass.areas = [area('sonnette', 'rdc', 0), area('salon', 'rdc', 0), area('palier', 'étage', 1)];
  hass.state.entities = {
    'camera.palier': camera('palier'),
    'camera.salon': camera('salon'),
    'camera.sonnette': camera('sonnette'),
    'camera.rtsp': { state: 'idle', attributes: { friendly_name: 'rtsp', access_token: 'jeton' } },
  };
  hass.events = [
    { id: 'e1', camera: 'sonnette', label: 'person', start_time: ago(5), end_time: ago(4), has_clip: true },
    { id: 'e2', camera: 'sonnette', label: 'car', start_time: ago(20), end_time: ago(19), has_clip: false },
    { id: 'e3', camera: 'salon', label: 'person', start_time: ago(40), end_time: ago(39), has_clip: true },
    { id: 'e4', camera: 'palier', label: 'cat', start_time: ago(50), end_time: ago(49), has_clip: true },
  ];
});

/** Ouvre la grille des caméras ou la liste des événements, si elle ne l'est pas. */
// La fiche d'une caméra n'a pas ces boutons : ses événements y sont déjà.
const openPanel = (name: string) => {
  const button = screen.queryByRole('button', { name });
  if (button && button.getAttribute('aria-expanded') !== 'true') fireEvent.click(button);
};
const GRID = 'layout.cameras.grid';
const EVENTS = 'layout.phone.cameras.events';
const list = () => {
  openPanel(EVENTS);
  return screen.getByRole('complementary', { name: 'layout.phone.cameras.cameraEvents' });
};
const rows = () => within(list()).queryAllByRole('listitem');
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const tiles = () => {
  openPanel(GRID);
  return within(screen.getByRole('list', { name: 'layout.phone.cameras.allCameras' })).getAllByRole('button');
};

afterEach(() => void vi.useRealTimers());

async function open() {
  render(<CamerasView />);
  await act(async () => {});
}

describe('page Caméras du grand écran', () => {
  it('« Retour » ramène à la page d’accueil', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'layout.phone.back' }));
    expect(setCurrentPage).toHaveBeenCalledWith('home');
  });

  it('la première caméra en direct, les autres en vignettes, tous les événements à côté', async () => {
    await open();
    expect(title()).toBe('palier');
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.palier');
    expect(tiles()).toHaveLength(3);
    expect(rows()).toHaveLength(4);
  });

  it('un événement de la liste change de caméra et lit son clip ; « Revenir au direct » le quitte', async () => {
    await open();
    fireEvent.click(within(rows()[0]).getByRole('button'));
    expect(title()).toBe('sonnette');
    expect(screen.getByTestId('video')).toHaveTextContent('e1');
    fireEvent.click(screen.getByRole('button', { name: 'layout.cameras.backToLive' }));
    expect(screen.queryByTestId('video')).toBeNull();
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.sonnette');
  });

  it('un événement sans clip montre sa photo et le dit', async () => {
    await open();
    fireEvent.click(within(rows()[1]).getByRole('button'));
    expect(screen.queryByTestId('video')).toBeNull();
    expect(screen.getByText('layout.phone.cameras.noClip')).toBeInTheDocument();
  });

  it('une vignette change de caméra, et quitte le clip', async () => {
    await open();
    fireEvent.click(within(rows()[0]).getByRole('button'));
    fireEvent.click(tiles()[1]);
    expect(title()).toBe('salon');
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.salon');
    expect(tiles()[1]).toHaveAttribute('aria-current', 'true');
  });

  it('l’étage, la catégorie et la caméra filtrent', async () => {
    await open();
    openPanel(GRID);
    fireEvent.click(screen.getByRole('button', { name: 'rdc' }));
    expect(title()).toBe('salon');
    expect(tiles()).toHaveLength(2);
    expect(rows()).toHaveLength(3);
    const people = within(list()).getByRole('button', { name: /^2/ });
    fireEvent.click(people);
    expect(rows()).toHaveLength(2);
    fireEvent.click(within(list()).getByRole('button', { name: 'salon' }));
    expect(rows()).toHaveLength(1);
    fireEvent.click(people);
    fireEvent.click(within(list()).getByRole('button', { name: 'layout.phone.cameras.allCameras' }));
    expect(rows()).toHaveLength(3);
  });

  it('« Image » montre une capture, rechargée à la demande', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'common.moreInfo.snapshot' }));
    const src = () => screen.getByRole('img', { name: 'common.moreInfo.snapshot' }).getAttribute('src');
    const first = src();
    expect(first).toContain('/api/camera_proxy/camera.palier?token=jeton');
    fireEvent.click(screen.getByRole('button', { name: 'common.moreInfo.refresh' }));
    expect(src()).not.toBe(first);
  });

  it('« Image », un clip, puis « Suivant » : on revient au direct, pas à la capture', async () => {
    await open();
    fireEvent.click(tiles()[2]);
    const live = () => within(document.querySelector('section')!).getAllByRole('button', { name: 'layout.phone.cameras.live' });
    const pressed = () => live().map(b => b.getAttribute('aria-pressed'));
    expect(pressed()).toEqual(['true', 'true']);
    fireEvent.click(screen.getByRole('button', { name: 'common.moreInfo.snapshot' }));
    // Devant une capture, ni l'en-tête ni la frise n'annoncent le direct.
    expect(pressed()).toEqual(['false', 'false']);
    fireEvent.click(within(rows()[0]).getByRole('button'));
    expect(screen.getByTestId('video')).toHaveTextContent('e1');
    fireEvent.click(screen.getByRole('button', { name: 'layout.phone.cameras.next' }));
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.sonnette');
    expect(screen.queryByRole('img', { name: 'common.moreInfo.snapshot' })).toBeNull();
    expect(pressed()).toEqual(['true', 'true']);
  });

  it('un saut vers maintenant quitte aussi la capture', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'common.moreInfo.snapshot' }));
    expect(screen.queryByTestId('feed')).toBeNull();
    fireEvent.keyDown(screen.getByRole('group', { name: 'layout.phone.cameras.timeline' }), { key: 'PageDown' });
    expect(screen.getByTestId('feed')).toBeInTheDocument();
  });

  it('un étage sans caméra montrée n’a pas de bouton, et l’étage choisi qui se vide rend tout', async () => {
    // `camera.rtsp`, hors de Frigate, n'est pas montrée : son étage ne filtrerait que du vide.
    hass.areas = [...hass.areas, area('rtsp', 'grenier', 2)];
    const { rerender } = render(<CamerasView />);
    await act(async () => {});
    openPanel(GRID);
    expect(screen.queryByRole('button', { name: 'grenier' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'étage' }));
    expect(title()).toBe('palier');
    hass.areas = [area('sonnette', 'rdc', 0), area('salon', 'rdc', 0), area('palier', 'rdc', 0)];
    rerender(<CamerasView />);
    expect(tiles()).toHaveLength(3);
    expect(rows()).toHaveLength(4);
  });

  it('Frigate muet : le message vient après le délai, une réponse tardive ne compte pas, la suivante oui', async () => {
    vi.useFakeTimers();
    hass.silent = true;
    await open();
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
    await wait(14_000);
    expect(screen.queryByText('layout.phone.cameras.frigateDown')).toBeNull();
    await wait(1_000);
    expect(screen.getByRole('status')).toHaveTextContent('layout.phone.cameras.frigateDown');
    expect(screen.getByTestId('feed')).toBeInTheDocument();
    await act(async () => hass.answer(JSON.stringify(hass.events)));
    expect(rows()).toHaveLength(0);
    hass.silent = false;
    await wait(45_000);
    expect(screen.queryByRole('status')).toBeNull();
    expect(rows()).toHaveLength(4);
    // Muet de nouveau : le message revient, les événements déjà connus restent.
    hass.silent = true;
    await wait(75_000);
    expect(screen.getByRole('status')).toHaveTextContent('layout.phone.cameras.frigateDown');
    expect(rows()).toHaveLength(4);
  });

  it('Frigate ne répond pas : un message, le direct reste, pas de frise', async () => {
    hass.frigateUp = false;
    await open();
    expect(screen.getByRole('status')).toHaveTextContent('layout.phone.cameras.frigateDown');
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.palier');
    expect(screen.queryByRole('group', { name: 'layout.phone.cameras.timeline' })).toBeNull();
    openPanel(EVENTS);
    expect(screen.getByText('layout.phone.cameras.eventsDown')).toBeInTheDocument();
  });

  it('caméras tombées avec Frigate : elles restent à leur place, hors ligne', async () => {
    hass.frigateUp = false;
    for (const id of ['palier', 'salon', 'sonnette']) hass.state.entities[`camera.${id}`] = camera(id, 'unavailable');
    await open();
    expect(screen.getByRole('status')).toHaveTextContent('layout.phone.cameras.frigateDown');
    expect(screen.getByText('common.moreInfo.cameraUnavailable')).toBeInTheDocument();
    expect(tiles()).toHaveLength(3);
  });

  it('sans aucune caméra Frigate : les caméras de HA en direct, sans liste vide', async () => {
    hass.state.entities = { 'camera.rtsp': { state: 'idle', attributes: { friendly_name: 'rtsp' } } };
    hass.frigate = false;
    hass.frigateUp = false;
    await open();
    expect(title()).toBe('rtsp');
    expect(screen.getByRole('status')).toHaveTextContent('layout.cameras.notFrigate');
    expect(screen.queryByRole('complementary')).toBeNull();
  });
});

describe('fiche d’une caméra', () => {
  const openSheet = async (entityId: string) => {
    render(<CameraMoreInfo entityId={entityId} widgetId='w' />);
    await act(async () => {});
  };

  it('au grand écran : la frise et les seuls événements de la caméra', async () => {
    await openSheet('camera.sonnette');
    expect(rows()).toHaveLength(2);
    fireEvent.click(within(rows()[0]).getByRole('button'));
    expect(screen.getByTestId('video')).toHaveTextContent('e1');
    fireEvent.click(screen.getByRole('button', { name: 'layout.cameras.backToLive' }));
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.sonnette');
  });

  it('Frigate muet : la fiche le dit après le délai, le direct reste', async () => {
    vi.useFakeTimers();
    hass.silent = true;
    await openSheet('camera.sonnette');
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    expect(screen.getByRole('status')).toHaveTextContent('layout.phone.cameras.frigateDown');
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.sonnette');
  });

  it('une caméra qui ne vient pas de Frigate garde le direct et la capture, avec un message', async () => {
    await openSheet('camera.rtsp');
    expect(screen.getByRole('status')).toHaveTextContent('layout.cameras.notFrigate');
    expect(screen.getByTestId('feed')).toHaveTextContent('camera.rtsp');
    fireEvent.click(screen.getByRole('button', { name: 'common.moreInfo.snapshot' }));
    expect(screen.getByRole('img', { name: 'common.moreInfo.snapshot' })).toBeInTheDocument();
  });

  it('au téléphone, elle reste l’image seule', async () => {
    hass.phone = true;
    await openSheet('camera.sonnette');
    expect(screen.queryByRole('group', { name: 'layout.phone.cameras.timeline' })).toBeNull();
    expect(screen.getByTestId('feed')).toBeInTheDocument();
  });
});
