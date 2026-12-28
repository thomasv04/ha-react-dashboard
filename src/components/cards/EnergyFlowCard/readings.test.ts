import { describe, it, expect } from 'vitest';
import { reading, selfUseRate } from './readings';

describe('reading', () => {
  it('never invents a zero for a missing sensor', () => {
    for (const state of [undefined, '', 'unavailable', 'unknown']) expect(reading(state)).toBeNull();
    expect(reading('0')).toBe(0);
    expect(reading('-12.5')).toBe(-12.5);
  });
});

describe('selfUseRate', () => {
  it('needs both measurements and some consumption', () => {
    expect(selfUseRate(500, null)).toBeNull();
    expect(selfUseRate(null, 100)).toBeNull();
    expect(selfUseRate(0, 0)).toBeNull();
  });
  it('counts what the grid does not supply', () => {
    expect(selfUseRate(500, 125)).toBe(75);
    expect(selfUseRate(500, -200)).toBe(100);
    expect(selfUseRate(500, 900)).toBe(0);
  });
});
