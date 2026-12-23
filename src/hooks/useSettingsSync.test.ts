import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Data = { behaviourSettings: Record<string, unknown> };

/** Le serveur : une ligne, sa révision, et le refus d'une révision périmée — comme `api.py` et l'add-on. */
const server = { revision: 0, data: undefined as Data | undefined, down: false, slowRead: 0 };
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });

vi.mock('@/lib/api-base', () => ({
  apiFetch: async (_path: string, init?: RequestInit) => {
    if (init?.method !== 'PUT') {
      const body = { revision: server.revision, data: server.data };
      if (server.slowRead) await new Promise(r => setTimeout(r, server.slowRead));
      return reply(200, body);
    }
    if (server.down) return reply(500, {});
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
    const push = useSettingsSync(settings, setSettings, 'phone');
    return {
      push,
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
  Object.assign(server, { revision: 1, down: false, slowRead: 0 });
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

  it('refusé (409) : un choix fait pendant la relecture n’est pas perdu', async () => {
    const { result } = setup();
    await advance(0);
    act(() => result.current.change({ phoneDoorLock: 'lock.a' }));
    elsewhere({ phoneTabs: ['a', 'b'] });
    server.slowRead = 1_000;
    await advance(3_500); // refusé, la relecture est en route
    act(() => result.current.change({ phoneDoorLock: 'lock.b' }));
    await advance(1_000);

    const expected = { phoneTabs: ['a', 'b'], phoneDoorLock: 'lock.b' };
    expect(result.current.settings).toEqual(expected);
    expect(server.data?.behaviourSettings).toEqual(expected);
  });

  it('l’envoi immédiat dit si le serveur a enregistré, y compris après un refus (409)', async () => {
    const { result } = setup();
    await advance(0);
    const push = (lock: string) => result.current.push({ behaviourSettings: { ...result.current.settings, phoneDoorLock: lock } });
    let saved: boolean | undefined;

    server.down = true;
    await act(async () => void (saved = await push('lock.a')));
    expect(saved).toBe(false);

    server.down = false;
    elsewhere({ phoneTabs: ['a', 'b'] });
    await act(async () => void (saved = await push('lock.a')));
    expect(saved).toBe(true);
    expect(server.data?.behaviourSettings).toEqual({ phoneTabs: ['a', 'b'], phoneDoorLock: 'lock.a' });

    // Refusé, puis le second envoi échoue.
    elsewhere({ phoneTabs: ['a'] });
    server.slowRead = 1_000;
    act(() => void push('lock.b').then(ok => (saved = ok)));
    await advance(500);
    server.down = true;
    await advance(500);
    expect(saved).toBe(false);
    expect(result.current.settings.phoneDoorLock).not.toBe('lock.b'); // refusé : pas appliqué ici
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
