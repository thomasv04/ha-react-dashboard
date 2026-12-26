import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

const marie = {
  state: 'not_home',
  attributes: { friendly_name: 'Marie' } as Record<string, unknown>,
  last_changed: undefined as string | undefined,
};
vi.mock('@hakit/core', () => ({
  useHass: (selector: (s: unknown) => unknown) => selector({ entities: { 'person.marie': marie }, helpers: {} }),
}));

import { PhonePresence } from './PhoneHomeTop';

/** La ligne sous le nom. */
const status = () => {
  const { container } = render(<PhonePresence />);
  return container.querySelector('section')!.textContent;
};

afterEach(() => (marie.last_changed = undefined));

describe('présence au téléphone (#130)', () => {
  it.each([undefined, '', 'pas une date'])('affiche « Absent » seul quand la date vaut %j', date => {
    marie.last_changed = date;
    expect(status()).toMatch(/widgets\.person\.away$/);
  });

  it('dit toujours depuis quand, avec une date lisible', () => {
    marie.last_changed = new Date(Date.now() - 2 * 3_600_000 - 5_000).toISOString();
    expect(status()).toContain('layout.phone.presence.since');
  });
});
