import { act, render, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';

const mockUseCamera = vi.fn();

vi.mock('@hakit/core', () => ({
  useCamera: (entityId: string) => mockUseCamera(entityId),
  useHass: (selector: (s: { entities: Record<string, unknown>; connection: unknown }) => unknown) =>
    selector({
      entities: {
        'camera.living_room': {},
        'camera.kitchen': {},
        'camera.unknown': {},
        'camera.front_door': {},
        'camera.couloir_snapshot': {
          attributes: { entity_picture: '/api/camera_proxy/camera.couloir_snapshot?token=xyz' },
        },
      },
      connection: { socket: { url: 'ws://ha:8123/api/websocket' } },
    }),
}));

/** hls.js, coupé par défaut ; `hls.supported` le rend utilisable, et `hls.fail()` lève une erreur fatale. */
const hls = vi.hoisted(() => ({ supported: false, starts: 0, fail: () => {} }));
vi.mock('hls.js', () => ({
  default: class {
    static isSupported = () => hls.supported;
    static Events = { ERROR: 'error' };
    constructor() {
      hls.starts++;
    }
    on(_event: string, cb: (e: string, data: { fatal: boolean }) => void) {
      hls.fail = () => cb('error', { fatal: true });
    }
    loadSource() {}
    attachMedia() {}
    startLoad() {}
    destroy() {}
  },
}));

const { CameraFeed } = await import('../components/CameraFeed');
const { ThemeContext } = await import('@/context/ThemeContext');

describe('CameraFeed', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('affiche une vidéo HLS quand stream.url est disponible', () => {
    mockUseCamera.mockReturnValue({
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    const onProtocol = vi.fn();
    const { container } = render(<CameraFeed entityId='camera.living_room' streamMode='hls' onProtocol={onProtocol} />);
    expect(container.querySelector('video')).toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('affiche un flux MJPEG quand shouldRenderMJPEG est true', () => {
    mockUseCamera.mockReturnValue({
      attributes: { access_token: 'abc' },
      stream: { url: undefined, loading: false, error: undefined },
      mjpeg: { url: 'https://ha/api/camera_proxy_stream/camera.kitchen?token=abc', shouldRenderMJPEG: true },
      poster: { url: undefined },
    });
    const onProtocol = vi.fn();
    const { container } = render(<CameraFeed entityId='camera.kitchen' onProtocol={onProtocol} />);
    const img = container.querySelector('img');
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://ha/api/camera_proxy_stream/camera.kitchen?token=abc');
    expect(onProtocol).toHaveBeenCalledWith('MJPEG');
  });

  it('ne demande pas de flux MJPEG sans jeton (sinon `token=undefined`, 403)', () => {
    mockUseCamera.mockReturnValue({
      attributes: {},
      stream: { url: undefined, loading: false, error: undefined },
      mjpeg: { url: '/api/camera_proxy_stream/camera.kitchen?token=undefined', shouldRenderMJPEG: true },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.kitchen' />);
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('affiche une icône si aucune source disponible', () => {
    mockUseCamera.mockReturnValue({
      stream: { url: undefined, loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.unknown' />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelector('video')).not.toBeInTheDocument();
  });

  it('fonctionne sans prop onProtocol', () => {
    mockUseCamera.mockReturnValue({
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    expect(() => render(<CameraFeed entityId='camera.living_room' />)).not.toThrow();
  });

  it('utilise HLS même si frontend_stream_types inclut web_rtc', () => {
    mockUseCamera.mockReturnValue({
      frontend_stream_types: ['hls', 'web_rtc'],
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.front_door' streamMode='hls' />);
    expect(container.querySelector('video')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="webrtc-feed"]')).not.toBeInTheDocument();
  });

  it('caméras légères : une image fixe, ni vidéo ni flux', () => {
    const { container } = render(
      <ThemeContext.Provider value={{ perfSettings: { lowQualityCamera: true } } as never}>
        <CameraFeed entityId='camera.couloir_snapshot' streamMode='hls' />
      </ThemeContext.Provider>
    );
    expect(container.querySelector('video')).not.toBeInTheDocument();
    expect(container.querySelector('img')?.getAttribute('src')).toContain('/api/camera_proxy/camera.couloir_snapshot?token=xyz&_t=');
    expect(mockUseCamera).not.toHaveBeenCalled();
  });
});

describe('HLS — cible de l’observateur de visibilité', () => {
  afterEach(() => vi.clearAllMocks());

  it('garde la <video> montée avant que l’URL du flux ne soit résolue', () => {
    // Au premier rendu, `camera/stream` n'a pas encore répondu. Si la <video>
    // n'existe pas à ce moment, l'IntersectionObserver se pose sur `null` et
    // n'est jamais recréé : hls.js ne s'attache plus et la caméra reste grise.
    mockUseCamera.mockReturnValue({
      attributes: { access_token: 'abc' },
      stream: { url: undefined, loading: true, error: undefined },
      mjpeg: { url: 'https://ha/api/camera_proxy_stream/camera.front_door?token=abc' },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.front_door' streamMode='hls' />);

    expect(container.querySelector('video')).toBeInTheDocument();
    // Le repli MJPEG s'affiche par-dessus en attendant.
    expect(container.querySelector('img')).toBeInTheDocument();
  });

  it('coupe le repli MJPEG quand la card est inactive (page masquée)', () => {
    // Régression : le repli tournait même écran éteint, soit deux images par
    // seconde demandées sans fin à la caméra par Home Assistant.
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    mockUseCamera.mockReturnValue({
      attributes: { access_token: 'abc' },
      stream: { url: undefined, loading: true, error: undefined },
      mjpeg: { url: 'https://ha/api/camera_proxy_stream/camera.front_door?token=abc' },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.front_door' streamMode='hls' />);
    hidden.mockRestore();

    expect(container.querySelector('img[src*="camera_proxy_stream"]')).not.toBeInTheDocument();
  });

  it('redemande une URL de flux à chaque réactivation', () => {
    // Régression : Home Assistant démonte le flux après quelques minutes sans
    // requête. Rattacher hls.js sur l'URL gardée en cache — au retour sur
    // l'onglet, ou quand la card revient à l'écran — donnait des 404 en boucle
    // sur `master_playlist.m3u8` et une caméra définitivement grise.
    const refresh = vi.fn().mockResolvedValue(undefined);
    mockUseCamera.mockReturnValue({
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined, refresh },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    render(<CameraFeed entityId='camera.front_door' streamMode='hls' />);

    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe('HLS — voile de chargement', () => {
  afterEach(() => vi.clearAllMocks());

  it('affiche un indicateur tant que la première image n’est pas décodée', () => {
    mockUseCamera.mockReturnValue({
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.living_room' streamMode='hls' />);

    // Une <video> noire est indiscernable d'une caméra en panne.
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();
  });

  it('affiche l’image d’attente sous le voile, puis la retire quand le direct arrive', () => {
    mockUseCamera.mockReturnValue({
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.living_room' streamMode='hls' posterEntity='camera.couloir_snapshot' />);

    // L'attribut `entity_picture` de l'entité choisie, préfixé par la base HA.
    expect(container.querySelector('img')).toHaveAttribute('src', 'http://ha:8123/api/camera_proxy/camera.couloir_snapshot?token=xyz');
    // Le loader reste : l'image fixe ne doit pas laisser croire au direct.
    expect(container.querySelector('.animate-spin')).toBeInTheDocument();

    fireEvent.loadedData(container.querySelector('video')!);

    expect(container.querySelector('img')).not.toBeInTheDocument();
    expect(container.querySelector('.animate-spin')).not.toBeInTheDocument();
  });

  it('en repli MJPEG, retente le HLS et y revient dès qu’il donne une image', async () => {
    vi.useFakeTimers();
    hls.supported = true;
    hls.starts = 0;
    try {
      const refresh = vi.fn().mockResolvedValue(undefined);
      mockUseCamera.mockReturnValue({
        attributes: { access_token: 'abc' },
        stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined, refresh },
        mjpeg: { url: 'https://ha/api/camera_proxy_stream/camera.kitchen?token=abc', shouldRenderMJPEG: false },
        poster: { url: undefined },
      });
      const onProtocol = vi.fn();
      const { container } = render(<CameraFeed entityId='camera.kitchen' streamMode='hls' onProtocol={onProtocol} />);
      await act(() => vi.advanceTimersByTimeAsync(100));
      expect(hls.starts).toBe(1);

      act(() => hls.fail());
      expect(onProtocol).toHaveBeenLastCalledWith('MJPEG');
      expect(container.querySelector('img[src*="camera_proxy_stream"]')).toBeInTheDocument();

      // Une adresse neuve à chaque essai : l'ancienne répond 404. Le MJPEG reste affiché en attendant.
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(hls.starts).toBe(2);
      expect(refresh).toHaveBeenCalledTimes(2);
      expect(container.querySelector('img[src*="camera_proxy_stream"]')).toBeInTheDocument();

      // Raté encore : il réessaie une minute plus tard.
      act(() => hls.fail());
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(hls.starts).toBe(3);

      fireEvent.loadedData(container.querySelector('video')!);
      expect(onProtocol).toHaveBeenLastCalledWith('HLS');
      expect(container.querySelector('img[src*="camera_proxy_stream"]')).not.toBeInTheDocument();
      await act(() => vi.advanceTimersByTimeAsync(120_000));
      expect(hls.starts).toBe(3);
    } finally {
      hls.supported = false;
      vi.useRealTimers();
    }
  });

  it('retire l’indicateur une fois la vidéo prête', () => {
    mockUseCamera.mockReturnValue({
      stream: { url: 'https://ha/api/hls/token/master_playlist.m3u8', loading: false, error: undefined },
      mjpeg: { url: undefined, shouldRenderMJPEG: false },
      poster: { url: undefined },
    });
    const { container } = render(<CameraFeed entityId='camera.living_room' streamMode='hls' />);

    fireEvent.loadedData(container.querySelector('video')!);

    expect(container.querySelector('.animate-spin')).not.toBeInTheDocument();
  });
});
