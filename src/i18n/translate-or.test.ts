import { expect, test } from 'vitest';
import { getZoneLabel } from '@/components/cards/PersonStatus/zone';
import { isMissingState, readableState } from './translate-or';

const t = (key: string) => key;

test('un état absent perd son mot anglais et son unité', () => {
  expect(readableState('unavailable°C', t)).toBe('common.unavailable');
  expect(readableState('unknown %', t)).toBe('common.unknown');
  expect(readableState('Salon 21 °C', t)).toBe('Salon 21 °C');
  expect(isMissingState('unavailable')).toBe(true);
  expect(isMissingState('off')).toBe(false);
});

test('une zone se lit en français, ou à son propre nom', () => {
  expect(getZoneLabel('not_home', t)).toBe('widgets.person.away');
  expect(getZoneLabel('Home', t)).toBe('widgets.person.home');
  expect(getZoneLabel('Travail', t)).toBe('Travail');
  expect(getZoneLabel('unavailable', t)).toBe('common.unavailable');
});
