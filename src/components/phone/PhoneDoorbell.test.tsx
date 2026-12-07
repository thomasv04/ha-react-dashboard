import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const hass = vi.hoisted(() => ({
  callService: vi.fn(),
  settings: { phoneDoorLock: 'lock.porte', doorbellAlert: 'vibrate' as 'ring' | 'vibrate' | 'silent' },
}));

vi.mock('@hakit/core', () => ({
  useHass: (selector: (s: unknown) => unknown) =>
    selector({
      helpers: { callService: hass.callService },
      entities: {
        'camera.sonnette': { state: 'idle', attributes: { friendly_name: 'Sonnette' } },
        'lock.porte': { state: 'locked', attributes: { friendly_name: 'Porte' } },
      },
    }),
}));
vi.mock('@/context/ThemeContext', async importOriginal => ({
  ...(await importOriginal<object>()),
  useTheme: () => ({ behaviourSettings: hass.settings }),
}));
vi.mock('@/components/ui/CameraFeed/components/CameraFeed', () => ({ CameraFeed: () => null }));
vi.mock('@/hooks/useHaUrl', () => ({ useHaUrl: () => (url: string) => url }));
vi.mock('@/lib/sounds', () => ({ playSound: vi.fn() }));

import { PhoneDoorbell } from './PhoneDoorbell';

const vibrate = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vibrate.mockClear();
  hass.callService.mockClear();
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
});
afterEach(() => vi.useRealTimers());

const show = (alert: boolean) =>
  render(<PhoneDoorbell entityId='camera.sonnette' events={[]} alert={alert} onClose={() => {}} onOpenEvent={() => {}} />);

describe("écran d'appel de la sonnette", () => {
  it('vibre en boucle et se tait au toucher', () => {
    show(true);
    expect(vibrate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(vibrate).toHaveBeenCalledTimes(3);
    fireEvent.pointerDown(screen.getByTestId('phone-doorbell'));
    vibrate.mockClear();
    vi.advanceTimersByTime(10_000);
    expect(vibrate).not.toHaveBeenCalledWith([400, 200, 400]);
  });

  it('sans alerte (ouvert par le lien), il ne sonne pas', () => {
    show(false);
    vi.advanceTimersByTime(5000);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('« Ouvrir » demande confirmation avant de déverrouiller', () => {
    show(false);
    fireEvent.click(screen.getByRole('button', { name: /layout.phone.doorbell.open$/ }));
    expect(hass.callService).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'layout.phone.doorbell.unlock' }));
    expect(hass.callService).toHaveBeenCalledWith(expect.objectContaining({ domain: 'lock', service: 'unlock' }));
  });
});
