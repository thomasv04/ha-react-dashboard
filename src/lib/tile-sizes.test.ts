import { describe, expect, it } from 'vitest';
import { WIDGET_DISPOSITIONS } from '@/widgets';
import type { GridWidget } from '@/context/DashboardLayoutContext';
import { tileSizes } from './tile-sizes';

const names = (w: Parameters<typeof tileSizes>[0]) => tileSizes(w).map(s => `${s.name} ${s.w}x${s.h}`);

describe('tileSizes', () => {
  it('propose les tailles nommées du manifeste', () => {
    expect(names({ type: 'cover', w: 2, h: 3 })).toEqual(['compact 2x2', 'normal 2x3', 'large 3x4']);
  });

  it('met en tête une taille posée à la poignée', () => {
    expect(names({ type: 'cover', w: 5, h: 2 })[0]).toBe('custom 5x2');
  });

  it('écarte ce que la disposition ne supporte pas', () => {
    expect(names({ type: 'thermostat', disposition: 'horizontal', w: 3, h: 3 })).not.toContain('compact 2x2');
  });

  it('sans préréglage : la plus petite et celle d’origine', () => {
    expect(names({ type: 'chip', w: 2, h: 1 })).toEqual(['compact 1x1', 'normal 2x1']);
  });

  it('chaque widget a au moins un autre choix que sa taille, sans doublon', () => {
    for (const [type, dispositions] of Object.entries(WIDGET_DISPOSITIONS)) {
      for (const d of dispositions!) {
        const sizes = names({ type: type as GridWidget['type'], disposition: d.id, ...d.defaultSize.lg }).map(s => s.split(' ')[1]);
        expect(sizes.length, `${type} ${d.id}`).toBeGreaterThan(1);
        expect(new Set(sizes).size, `${type} ${d.id}`).toBe(sizes.length);
      }
    }
  });
});
