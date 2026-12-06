import { describe, expect, it } from 'vitest';
import { applyPersistent, isUnread, mergeNotifications } from './phone-notifications';

const ha = (id: string, created_at: string) => ({ notification_id: id, title: null, message: id, created_at });

describe('centre de notifications du téléphone', () => {
  it('suit l’abonnement de HA : la liste, puis les ajouts et retraits', () => {
    let state = applyPersistent({}, { type: 'current', notifications: { a: ha('a', '2026-12-06T10:00:00Z') } });
    state = applyPersistent(state, { type: 'added', notifications: { b: ha('b', '2026-12-06T11:00:00Z') } });
    state = applyPersistent(state, { type: 'removed', notifications: { a: ha('a', '2026-12-06T10:00:00Z') } });
    expect(Object.keys(state)).toEqual(['b']);
  });

  it('mêle les deux sources, la plus récente en tête, et compte les non lues', () => {
    const items = mergeNotifications(
      [{ id: 'courrier', title: 'Courrier', message: '', created_at: '2026-12-06T09:00:00Z' }],
      [ha('maj', '2026-12-06T12:00:00Z')]
    );
    expect(items.map(n => [n.id, n.source])).toEqual([
      ['ha:maj', 'system'],
      ['courrier', 'home'],
    ]);
    expect(items.map(n => isUnread(n, Date.parse('2026-12-06T10:00:00Z')))).toEqual([true, false]);
  });
});
