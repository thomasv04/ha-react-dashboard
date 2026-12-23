import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';

// Home Assistant : les entités, et une connexion qui répond au registre et à Frigate.
const hass = vi.hoisted(() => ({
  frigateUp: true,
  state: {
    entities: {} as Record<string, { state: string; attributes: Record<string, unknown> }>,
    connection: {
      sendMessagePromise: async (msg: { type: string }) => {
        if (msg.type === 'config/entity_registry/list_for_display')
          return {
            entities: [
              { ei: 'camera.sonnette', pl: 'frigate' },
              { ei: 'camera.rtsp', pl: 'generic' },
            ],
          };
        if (!hass.frigateUp) throw new Error('Frigate injoignable');
        return '[]';
      },
    },
  },
}));

vi.mock('@hakit/core', () => ({
  useHass: (selector?: (s: unknown) => unknown) => (selector ? selector(hass.state) : hass.state),
  useAreas: () => [],
}));
vi.mock('@/context/ThemeContext', async importOriginal => ({
  ...(await importOriginal<object>()),
  useTheme: () => ({ behaviourSettings: { phoneCameras: [] } }),
}));
vi.mock('@/components/ui/CameraFeed/components/CameraFeed', () => ({ CameraFeed: () => null }));
vi.mock('./PhoneDoorbell', () => ({ PhoneDoorbell: ({ entityId }: { entityId: string }) => <div data-testid='call'>{entityId}</div> }));
vi.mock('@/hooks/useHaUrl', () => ({ useHaUrl: () => (url: string) => url }));

import { PhoneCameras } from './PhoneCameras';

describe('onglet Caméras du téléphone', () => {
  it('Frigate tombé : le bandeau, ses caméras hors ligne à leur place, et les événements indisponibles', async () => {
    hass.frigateUp = false;
    // Indisponible, la caméra Frigate a perdu ses attributs : seul le registre la reconnaît.
    hass.state.entities = {
      'camera.sonnette': { state: 'unavailable', attributes: {} },
      'camera.rtsp': { state: 'idle', attributes: {} },
    };
    render(<PhoneCameras />);
    expect(await screen.findByRole('alert')).toHaveTextContent('layout.phone.cameras.frigateDown');
    expect(screen.getByRole('button', { name: 'camera.sonnette, layout.phone.cameras.offline' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /camera\.rtsp/ })).toBeNull();
    expect(screen.getByText('layout.phone.cameras.eventsDown')).toBeInTheDocument();
  });

  it('Frigate répond sans rien avoir vu : le bloc des événements le dit', async () => {
    hass.frigateUp = true;
    hass.state.entities = { 'camera.sonnette': { state: 'idle', attributes: { camera_name: 'sonnette' } } };
    render(<PhoneCameras />);
    expect(await screen.findByText('layout.phone.cameras.noEvents')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('on sonne, caméra hors ligne : l’écran d’appel s’ouvre tout de suite', async () => {
    hass.state.entities = { 'camera.sonnette': { state: 'unavailable', attributes: {} } };
    render(<PhoneCameras request={{ name: 'sonnette', ring: true, alert: true }} />);
    expect(await screen.findByTestId('call')).toHaveTextContent('camera.sonnette');
  });

  it('on sonne, caméra inconnue : elle ne sonne pas quand elle apparaît plus tard', async () => {
    hass.state.entities = {};
    const request = { name: 'sonnette', ring: true, alert: true };
    const { rerender } = render(<PhoneCameras request={request} />);
    await act(async () => {});
    hass.state.entities = { 'camera.sonnette': { state: 'idle', attributes: { camera_name: 'sonnette' } } };
    rerender(<PhoneCameras request={request} />);
    await act(async () => {});
    expect(screen.queryByTestId('call')).toBeNull();
  });
});
