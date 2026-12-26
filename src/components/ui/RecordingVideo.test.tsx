import { createRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendMessagePromise = vi.hoisted(() => vi.fn());
const connection = vi.hoisted(() => ({ sendMessagePromise }));

vi.mock('@hakit/core', () => ({ useHass: (selector: (s: unknown) => unknown) => selector({ connection }) }));
const resolveUrl = vi.hoisted(() => (url: string) => url);
vi.mock('@/hooks/useHaUrl', () => ({ useHaUrl: () => resolveUrl }));

import { RecordingVideo } from './RecordingVideo';

const RETRY = 'layout.phone.cameras.retry';
const PHOTO = 'layout.phone.cameras.viewPhoto';
const SLOW = 'layout.phone.cameras.slowVideo';

const view = (props: Partial<React.ComponentProps<typeof RecordingVideo>> = {}) =>
  render(<RecordingVideo instance='frigate' eventId='e1' videoRef={createRef()} muted failedText='échec' {...props} />);
const button = (name: string) => screen.queryByRole('button', { name });
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  sendMessagePromise.mockReset().mockImplementation(async (msg: { path: string }) => ({ path: `${msg.path}?authSig=x` }));
  // Sans MediaSource (jsdom), la vidéo lit le HLS elle-même, comme Safari.
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('maybe');
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('RecordingVideo : la vidéo tarde ou échoue', () => {
  it('propose de réessayer et de voir la photo après huit secondes, et s’efface quand la vidéo arrive', async () => {
    const { container } = view({ controls: true });
    await wait(7000);
    expect(screen.queryByText(SLOW)).toBeNull();
    await wait(1500);
    expect(screen.getByText(SLOW)).toBeInTheDocument();
    expect(button(RETRY)).toBeInTheDocument();
    expect(button(PHOTO)).toBeInTheDocument();
    // La roue d'attente du navigateur ne tourne pas derrière le message.
    expect(container.querySelector('video')).not.toHaveAttribute('controls');

    fireEvent.loadedData(container.querySelector('video')!);
    expect(screen.queryByText(SLOW)).toBeNull();
    expect(button(RETRY)).toBeNull();
    expect(container.querySelector('video')).toHaveAttribute('controls');
  });

  it('ne dit rien quand la vidéo est arrivée à temps', async () => {
    const { container } = view();
    fireEvent.loadedData(container.querySelector('video')!);
    await wait(20_000);
    expect(button(RETRY)).toBeNull();
  });

  it('« Réessayer » redemande une adresse signée et efface l’échec', async () => {
    sendMessagePromise.mockRejectedValueOnce(new Error('coupé'));
    const { container } = view();
    await wait(0);
    expect(screen.getByText('échec')).toBeInTheDocument();

    fireEvent.click(button(RETRY)!);
    expect(screen.queryByText('échec')).toBeNull();
    await act(() => vi.dynamicImportSettled());
    await wait(0);
    expect(sendMessagePromise).toHaveBeenCalledTimes(2);
    expect(container.querySelector('video')).toHaveAttribute('src', '/api/frigate/frigate/vod/event/e1/index.m3u8?authSig=x');
  });

  it('« Voir la photo » montre la capture et arrête la vidéo ; « Réessayer » y revient', async () => {
    const { container } = view();
    const video = container.querySelector('video')!;
    await act(() => vi.dynamicImportSettled());
    await wait(0);
    expect(video).toHaveAttribute('src');
    fireEvent.error(video);

    fireEvent.click(button(PHOTO)!);
    const photo = screen.getByRole('img');
    expect(photo).toHaveAttribute('src', '/api/frigate/notifications/e1/snapshot.jpg');
    expect(video).not.toHaveAttribute('src');
    // Captures coupées dans Frigate : la vignette prend la place.
    fireEvent.error(photo);
    expect(photo).toHaveAttribute('src', '/api/frigate/notifications/e1/thumbnail.jpg');

    fireEvent.click(button(RETRY)!);
    expect(screen.queryByRole('img')).toBeNull();
    await wait(0);
    expect(sendMessagePromise).toHaveBeenCalledTimes(2);
  });

  it('l’enregistrement continu n’a pas de photo : seulement « Réessayer »', async () => {
    sendMessagePromise.mockRejectedValue(new Error('coupé'));
    view({ eventId: undefined, camera: 'entree', start: 1000 });
    await wait(0);
    expect(button(RETRY)).toBeInTheDocument();
    expect(button(PHOTO)).toBeNull();
  });
});
