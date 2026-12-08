import { useMemo } from 'react';
import { useHass } from '@hakit/core';
import { useTheme } from '@/context/ThemeContext';
import { useNow } from '@/hooks/useNow';
import { homeView, ruleEntityIds, type Entities, type HomeView } from '@/lib/home-rules';

const NONE: HomeView = { active: [], pin: [], hide: [] };

/**
 * Ce que les règles « Maison selon le moment » font de Maison, maintenant.
 * Réévalué à la minute et quand change une entité que lisent les règles : les
 * autres mises à jour de Home Assistant ne coûtent rien. `enabled` : faux hors
 * du téléphone, où les règles ne s'appliquent pas.
 */
export function useHomeView(enabled = true): HomeView {
  const { behaviourSettings } = useTheme();
  const rules = enabled ? behaviourSettings.phoneHomeRules : [];
  const now = useNow();
  const ids = useHass(s => (rules.length ? ruleEntityIds(rules, s.entities ?? {}).join(',') : ''));
  // En texte : une liste neuve à chaque mise à jour de HA re-rendrait Maison pour rien.
  const key = useHass(s =>
    ids
      ? ids
          .split(',')
          .map(id => {
            const e = s.entities?.[id];
            return id === 'sun.sun' ? `${e?.attributes?.next_rising}|${e?.attributes?.next_setting}` : (e?.state ?? '');
          })
          .join('\n')
      : ''
  );
  const minute = Math.floor(now.getTime() / 60_000);

  return useMemo(() => {
    if (!rules.length) return NONE;
    return homeView(rules, new Date(minute * 60_000), (useHass.getState().entities ?? {}) as Entities);
    // `key` et `minute` : ce dont dépend l'évaluation, lue dans le store au moment voulu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rules, key, minute]);
}
