import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Data = { behaviourSettings: Record<string, unknown> };

/** Le serveur : une ligne, sa révision, et le refus d'une révision périmée — comme `api.py` et l'add-on. */
const server = { revision: 0, data: undefined as Data | undefined };
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

vi.mock('@/lib/api-base', () => ({
  apiFetch: async (_path: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') return reply(200, { revision: server.revision, data: server.data });
    const { data, expected_revision } = JSON.parse(init.body as string);
    if (expected_revision !== server.revision) return reply(409, { error: 'Conflict' });
    server.data = data;
    return reply(200, { revision: ++server.revision });
  },
}));

import { mergeSettings, useSettingsSync } from './useSettingsSync';

const setup = () =>
  renderHook(() => {
    const [settings, setSettings] = useState<Data>({ behaviourSettings: {} });
    useSettingsSync(settings, setSettings, 'phone');
    return {
      settings: settings.behaviourSettings,
      change: (c: object) => setSettings({ behaviourSettings: { ...settings.behaviourSettings, ...c } }),
    };
  });
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Un autre téléphone enregistre. */
const elsewhere = (c: object) => {
  server.data = { behaviourSettings: { ...server.data!.behaviourSettings, ...c } };
  server.revision++;
};

beforeEach(() => {
  vi.useFakeTimers();
  server.revision = 1;
  server.data = { behaviourSettings: { phoneTabs: ['a'], phoneDoorLock: '' } };
});
afterEach(() => vi.useRealTimers());

describe('useSettingsSync — deux téléphones', () => {
  const both = { phoneTabs: ['a', 'b'], phoneDoorLock: 'lock.entree' };

  it('refusé (409) : garde le réglage de l’autre et renvoie le sien', async () => {
    const { result } = setup();
    await advance(0);
    act(() => result.current.change({ phoneDoorLock: 'lock.entree' }));
    elsewhere({ phoneTabs: ['a', 'b'] });
    await advance(3_500);

    expect(server.data?.behaviourSettings).toEqual(both);
    expect(result.current.settings).toEqual(both);
  });

  it('la relecture périodique n’efface pas un changement pas encore envoyé', async () => {
    const { result } = setup();
    await advance(0); // la première lecture se rend avant que l'horloge avance
    await advance(13_000);
    act(() => result.current.change({ phoneDoorLock: 'lock.entree' }));
    elsewhere({ phoneTabs: ['a', 'b'] });
    await advance(2_000); // la relecture, à 15 s, précède l'envoi
    expect(result.current.settings).toEqual(both);
    await advance(3_500);
    expect(server.data?.behaviourSettings).toEqual(both);
  });

  it('sans rien changé ici, prend la version du serveur', async () => {
    const { result } = setup();
    await advance(0);
    await advance(4_000);
    elsewhere({ phoneTabs: [] });
    await advance(15_000);
    expect(result.current.settings).toEqual({ phoneTabs: [], phoneDoorLock: '' });
  });
});

it('mergeSettings : le même réglage changé des deux côtés, celui d’ici l’emporte', () => {
  expect(mergeSettings({ themeId: 'dark' }, { themeId: 'light' }, { themeId: 'ha' })).toEqual({ themeId: 'light' });
});
