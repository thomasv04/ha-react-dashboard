import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const now = Math.floor(Date.now() / 1000);
const connection = vi.hoisted(() => ({
  socket: { url: 'wss://ha.example.org/api/websocket' },
  sendMessagePromise: (() => {}) as unknown as (msg: Record<string, unknown>) => Promise<unknown>,
}));
let config: Record<string, unknown> = {};

vi.mock('@hakit/core', () => ({
  useHass: (selector: (s: unknown) => unknown) =>
    selector({ connection, entities: { 'camera.entree': { state: 'idle', attributes: {} } } }),
}));
vi.mock('@/context/WidgetConfigContext', () => ({ useWidgetConfig: () => ({ getWidgetConfig: () => config }) }));
vi.mock('@/components/layout/DashboardGrid', () => ({ useWidgetId: () => 'events-1' }));
vi.mock('@/components/ui/CameraFeed/components/CameraFeed', () => ({
  CameraFeed: ({ entityId }: { entityId: string }) => <div>flux {entityId}</div>,
}));

import { CameraEventsCard } from './CameraEventsCard';

/** La vignette de la personne, et non son compteur. */
const personTile = () => screen.findByRole('button', { name: /^person.*entree/ });

beforeEach(() => {
  config = {};
  connection.sendMessagePromise = vi.fn(async (msg: Record<string, unknown>) =>
    msg.type === 'auth/sign_path'
      ? { path: `${msg.path}?authSig=x` }
      : [
          { id: 'e1', camera: 'entree', label: 'person', start_time: now - 120, has_clip: true },
          { id: 'e2', camera: 'entree', label: 'package', start_time: now - 600, has_clip: false },
        ]
  );
});

describe('CameraEventsCard', () => {
  it('demande à Frigate les événements de la fenêtre, pour les caméras choisies', async () => {
    config = { cameras: 'entree, jardin', hours: 6, instanceId: 'maison' };
    render(<CameraEventsCard />);
    await screen.findAllByRole('button');
    expect(connection.sendMessagePromise).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'frigate/events/get', instance_id: 'maison', cameras: ['entree', 'jardin'] })
    );
    const { after } = vi.mocked(connection.sendMessagePromise).mock.calls[0][0] as { after: number };
    expect(now - after).toBeGreaterThanOrEqual(6 * 3600 - 5);
  });

  it('montre les compteurs et les vignettes, et ouvre la caméra en plein écran', async () => {
    render(<CameraEventsCard />);
    const person = await personTile();
    expect(screen.getByTitle('package')).toHaveTextContent('1');

    fireEvent.click(person);
    const viewer = screen.getByRole('dialog', { name: 'entree' });
    expect(viewer.querySelector('video')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /widgets.camera_events.live/ }));
    expect(screen.getByText('flux camera.entree')).toBeInTheDocument();
  });

  it('lit le clip en HLS signé, depuis l’instance choisie, pas en clip.mp4 (l’iPad exige des réponses 206)', async () => {
    config = { instanceId: 'maison' };
    // Sans MediaSource (jsdom), hls.js s'efface : la vidéo lit le HLS elle-même, comme Safari.
    const canPlay = vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
    render(<CameraEventsCard />);
    fireEvent.click(await personTile());

    const path = '/api/frigate/maison/vod/event/e1/index.m3u8';
    await waitFor(() => expect(connection.sendMessagePromise).toHaveBeenCalledWith({ type: 'auth/sign_path', path, expires: 3600 }));
    const video = screen.getByRole('dialog', { name: 'entree' }).querySelector('video')!;
    await waitFor(() => expect(video).toHaveAttribute('src', `https://ha.example.org${path}?authSig=x`));
    expect(video).toHaveAttribute('controls');
    expect(document.querySelector('[src*="clip.mp4"]')).toBeNull();
    canPlay.mockRestore();
  });

  it('dit quand le clip ne se lit pas', async () => {
    const events = [{ id: 'e1', camera: 'entree', label: 'person', start_time: now - 120, has_clip: true }];
    connection.sendMessagePromise = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === 'auth/sign_path') throw new Error('unauthorized');
      return events;
    });
    render(<CameraEventsCard />);
    fireEvent.click(await personTile());
    expect(await screen.findByText('layout.phone.cameras.noClip')).toBeInTheDocument();
  });

  it('un compteur filtre les vignettes, un second appui les rend toutes', async () => {
    const { container } = render(<CameraEventsCard />);
    await personTile();
    const tiles = () => [...container.querySelectorAll('img')].map(i => i.getAttribute('src')!.match(/notifications\/(\w+)/)![1]);
    const counter = () => screen.getByRole('button', { name: 'package 1' });
    expect(tiles()).toEqual(['e1', 'e2']);

    fireEvent.click(counter());
    expect(tiles()).toEqual(['e2']);
    expect(counter()).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'person 1' })).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(counter());
    expect(tiles()).toEqual(['e1', 'e2']);
  });

  it('dit quand Frigate ne répond pas', async () => {
    connection.sendMessagePromise = vi.fn().mockRejectedValue(new Error('unknown command'));
    render(<CameraEventsCard />);
    expect(await screen.findByText('widgets.camera_events.error')).toBeInTheDocument();
  });
});
