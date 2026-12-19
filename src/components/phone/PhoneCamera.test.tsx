import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { FrigateEvent } from '@/lib/frigate';

const sendMessagePromise = vi.hoisted(() => vi.fn(async (msg: { path: string }) => ({ path: `${msg.path}?authSig=x` })));

vi.mock('@hakit/core', () => ({
  useHass: (selector?: (s: unknown) => unknown) => {
    const state = { entities: {}, connection: { sendMessagePromise } };
    return selector ? selector(state) : state;
  },
}));
vi.mock('@/components/ui/CameraFeed/components/CameraFeed', () => ({ CameraFeed: () => null }));
vi.mock('@/hooks/useHaUrl', () => ({ useHaUrl: () => (url: string) => url }));

import { PhoneCamera } from './PhoneCamera';

const event = {
  id: '1797704911.266586-0f4p4n',
  camera: 'sonnette',
  label: 'person',
  start_time: 1797704911,
  end_time: 1797704914,
  has_clip: true,
  has_snapshot: true,
} as FrigateEvent;

describe('écran d’une caméra du téléphone', () => {
  it('lit le clip d’un événement en HLS signé, pas en clip.mp4 (l’iPhone exige des réponses 206)', async () => {
    const { container } = render(
      <PhoneCamera
        entityId='camera.sonnette'
        events={[event]}
        initialEventId={event.id}
        frigate={{ instance: 'frigate', camera: 'sonnette' }}
        onBack={() => {}}
      />
    );
    await waitFor(() =>
      expect(sendMessagePromise).toHaveBeenCalledWith({
        type: 'auth/sign_path',
        path: `/api/frigate/frigate/vod/event/${event.id}/index.m3u8`,
        expires: 3600,
      })
    );
    expect(container.querySelector('video[src*="clip.mp4"]')).toBeNull();
  });
});
