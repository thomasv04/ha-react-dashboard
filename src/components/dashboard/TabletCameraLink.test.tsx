import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const hass = vi.hoisted(() => ({
  entities: {} as Record<string, { state: string; attributes: Record<string, unknown> }>,
}));
const openMoreInfo = vi.hoisted(() => vi.fn());
const playSound = vi.hoisted(() => vi.fn());
const deactivate = vi.hoisted(() => vi.fn());

vi.mock('@hakit/core', () => ({ useHass: (selector: (s: typeof hass) => unknown) => selector(hass) }));
vi.mock('@/context/MoreInfoContext', () => ({ useMoreInfo: () => ({ openMoreInfo }) }));
vi.mock('@/context/WallPanelContext', () => ({ useWallPanel: () => ({ isActive: true, deactivate }) }));
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ behaviourSettings: { doorbellAlert: 'ring' } }) }));
vi.mock('@/lib/sounds', () => ({ playSound }));

import { TabletCameraLink } from './TabletCameraLink';

const online = { 'camera.sonnette': { state: 'idle', attributes: {} } };
const offline = { 'camera.sonnette': { state: 'unavailable', attributes: {} } };

beforeEach(() => {
  vi.clearAllMocks();
  hass.entities = online;
});

describe('sonnette sur la tablette', () => {
  it('une caméra qui revient en ligne ne refait pas sonner', () => {
    const request = { name: 'sonnette', ring: true, alert: true };
    const { rerender } = render(<TabletCameraLink request={request} />);
    expect(playSound).toHaveBeenCalledTimes(1);
    expect(deactivate).toHaveBeenCalledTimes(1);
    expect(openMoreInfo).toHaveBeenCalledWith('camera.sonnette', 'camera', 'camera.sonnette');

    // Frigate redémarre : même demande, la caméra disparaît puis revient.
    hass.entities = offline;
    rerender(<TabletCameraLink request={request} />);
    hass.entities = online;
    rerender(<TabletCameraLink request={request} />);
    expect(playSound).toHaveBeenCalledTimes(1);
    expect(openMoreInfo).toHaveBeenCalledTimes(1);

    // On sonne vraiment une deuxième fois : une nouvelle demande.
    rerender(<TabletCameraLink request={{ ...request }} />);
    expect(playSound).toHaveBeenCalledTimes(2);
  });

  it('caméra hors ligne : la tablette sonne tout de suite, pas au retour de la caméra', () => {
    hass.entities = offline;
    const request = { name: 'sonnette', ring: true, alert: true };
    const { rerender } = render(<TabletCameraLink request={request} />);
    expect(playSound).toHaveBeenCalledTimes(1);

    hass.entities = online;
    rerender(<TabletCameraLink request={request} />);
    expect(playSound).toHaveBeenCalledTimes(1);
    expect(openMoreInfo).not.toHaveBeenCalled();
  });

  it('un lien ouvert au démarrage attend que les entités soient là', () => {
    hass.entities = {};
    const request = { name: 'sonnette', ring: false };
    const { rerender } = render(<TabletCameraLink request={request} />);
    expect(openMoreInfo).not.toHaveBeenCalled();

    hass.entities = online;
    rerender(<TabletCameraLink request={request} />);
    expect(openMoreInfo).toHaveBeenCalledTimes(1);
    expect(playSound).not.toHaveBeenCalled();
  });
});
