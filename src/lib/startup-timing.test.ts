import { beforeEach, describe, expect, it } from 'vitest';
import { markStartup, markStartupCached, readStartupRuns, resetStartupForTest } from './startup-timing';

describe('relevé du démarrage', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStartupForTest();
  });

  it('garde chaque jalon une fois, et enregistre le relevé à la première card et à la config', () => {
    markStartup('card', 1200.4);
    markStartup('card', 5000);
    markStartup('bundle', 1500);
    markStartup('widget', 1800);
    expect(readStartupRuns()).toEqual([]);
    markStartupCached();
    markStartup('config', 2100);

    const [run] = readStartupRuns();
    expect(run.marks).toEqual({ card: 1200, bundle: 1500, widget: 1800, config: 2100 });
    expect(run.cold).toBe(true);
    expect(run.cached).toBe(true);
  });

  it('ne garde que les dix derniers, le plus récent d’abord', () => {
    for (let i = 0; i < 12; i++) {
      resetStartupForTest();
      markStartup('widget', i);
      markStartup('config', i);
    }
    const runs = readStartupRuns();
    expect(runs).toHaveLength(10);
    expect(runs[0].marks.widget).toBe(11);
  });

  it('un dashboard ouvert depuis une autre vue de HA n’est pas un démarrage', () => {
    markStartup('card', 120_000);
    markStartup('widget', 120_300);
    markStartup('config', 120_400);
    expect(readStartupRuns()[0].cold).toBe(false);
  });
});
