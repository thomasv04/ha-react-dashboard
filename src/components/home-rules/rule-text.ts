import { useMemo } from 'react';
import { useHass } from '@hakit/core';
import { ArrowUpToLine, BedDouble, Clock, EyeOff, LayoutGrid, LogOut, Moon, Sunrise, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useDashboardLayout } from '@/context/DashboardLayoutContext';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { usePages, type Page } from '@/context/PageContext';
import { useTheme } from '@/context/ThemeContext';
import { phoneHomePage } from '@/components/phone/PhoneShell';
import { sortPages } from '@/components/shell/page-icon';
import { friendlyName } from '@/lib/ha-service';
import { WIDGET_META } from '@/widgets';
import type { HomeRule, RuleCondition, RuleConditionKind } from '@/lib/home-rules';
import { useI18n } from '@/i18n';

type T = ReturnType<typeof useI18n>['t'];
const META = new Map(WIDGET_META.map(m => [m.type, m]));
type Entities = Record<string, { state: string; attributes?: Record<string, unknown> } | undefined>;

export const CONDITION_KINDS: RuleConditionKind[] = ['time', 'sun', 'presence', 'state'];

export type ActionSlot = 'pin' | 'hide' | 'page' | 'actions';
export const ACTION_SLOTS: ActionSlot[] = ['pin', 'hide', 'page', 'actions'];
export const ACTION_ICONS: Record<ActionSlot, LucideIcon> = { pin: ArrowUpToLine, hide: EyeOff, page: LayoutGrid, actions: Zap };

/** L'icône d'un moment, d'après l'exemple dont il est parti. Toujours dans le gris des cards. */
export const TEMPLATE_ICONS: Record<string, LucideIcon> = { morning: Sunrise, evening: Moon, night: BedDouble, away: LogOut, blank: Clock };

/** Une action est-elle posée sur le moment ? Une liste vide compte comme absente. */
export function hasAction(rule: HomeRule, slot: ActionSlot): boolean {
  if (slot === 'page') return !!rule.page;
  if (slot === 'actions') return rule.actions !== undefined;
  return rule[slot].length > 0;
}

/** La première lettre en capitale : les bouts de phrase commencent en minuscule. */
export const capitalize = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** Les jours, en clair : « en semaine », « le week-end », ou leur liste. */
function daysText(days: readonly number[], t: T, tArray: (k: string) => string[]): string {
  const sorted = [...days].sort();
  if (!sorted.length || sorted.length === 7) return '';
  if (sorted.join() === '1,2,3,4,5') return t('layout.homeRules.conditions.time.weekdays');
  if (sorted.join() === '0,6') return t('layout.homeRules.conditions.time.weekend');
  const names = tArray('layout.homeRules.daysLong');
  // Du lundi au dimanche, comme on les lit.
  return [...sorted.filter(d => d > 0), ...sorted.filter(d => d === 0)].map(d => names[d]).join(', ');
}

export function offsetText(offset: number, t: T): string {
  if (offset === 0) return '';
  return t(offset < 0 ? 'layout.homeRules.conditions.sun.before' : 'layout.homeRules.conditions.sun.after', { n: Math.abs(offset) });
}

/** Une condition en bout de phrase, à lire après « Quand » : « le soleil est couché », « en semaine, de 06:30 à 09:00 »… */
export function conditionText(c: RuleCondition, t: T, tArray: (k: string) => string[], entities: Entities): string {
  const name = (id: string) => friendlyName(entities[id] as never) ?? id;
  switch (c.kind) {
    case 'time': {
      const days = daysText(c.days, t, tArray);
      return t(days ? 'layout.homeRules.conditions.time.textDays' : 'layout.homeRules.conditions.time.text', {
        from: c.from,
        to: c.to,
        days,
      });
    }
    case 'sun': {
      const text = t(c.period === 'day' ? 'layout.homeRules.conditions.sun.textDay' : 'layout.homeRules.conditions.sun.textNight');
      const offset = offsetText(c.offset, t);
      return offset ? `${text} (${offset})` : text;
    }
    case 'presence':
      if (c.person === 'anyone')
        return t(c.home ? 'layout.homeRules.conditions.presence.textAnyoneHome' : 'layout.homeRules.conditions.presence.textNobody');
      return t(c.home ? 'layout.homeRules.conditions.presence.textHome' : 'layout.homeRules.conditions.presence.textAway', {
        name: name(c.person),
      });
    case 'state':
      return t(c.negate ? 'layout.homeRules.conditions.state.textNot' : 'layout.homeRules.conditions.state.text', {
        name: c.entityId ? name(c.entityId) : '…',
        state: c.state || '…',
      });
  }
}

/** Les cards d'une page, dans l'ordre de ses panneaux : leur nom, et leur sorte (« Volets roulants ») quand elle dit autre chose. */
export function useWidgetNames(pageId: string | undefined) {
  const { t } = useI18n();
  const { allLayouts } = useDashboardLayout();
  const { allWidgetConfigsByPage } = useWidgetConfig();
  const entityNames = useHass(s => s.entities);
  return useMemo(() => {
    const widgets = pageId ? (allLayouts[pageId]?.panels.flatMap(p => p.widgets) ?? []) : [];
    const configs = (pageId ? allWidgetConfigsByPage[pageId] : undefined) ?? {};
    const names = new Map(
      widgets.map(w => {
        const config = (configs[w.id] ?? {}) as { name?: string; title?: string; entityId?: string };
        const label = META.get(w.type)?.label;
        const kind = label ? t(label) : w.type;
        const own = config.name || config.title || (config.entityId ? friendlyName(entityNames[config.entityId]) : undefined);
        // Sans nom à elle, la card s'appelle comme sa sorte : on ne la répète pas dessous.
        return [w.id, { name: own || kind, kind: own && own !== kind ? kind : '' }] as const;
      })
    );
    return {
      ids: widgets.map(w => w.id),
      nameOf: (id: string) => names.get(id)?.name ?? id,
      kindOf: (id: string) => names.get(id)?.kind ?? '',
    };
  }, [pageId, allLayouts, allWidgetConfigsByPage, entityNames, t]);
}

/** La page que Maison montre sous ce moment : la sienne, sinon celle du téléphone, sinon la première. */
export function useRulePage(rule: HomeRule | undefined): Page | undefined {
  const { pages } = usePages();
  const { behaviourSettings } = useTheme();
  const id =
    phoneHomePage(pages, rule?.page ?? '') ??
    phoneHomePage(pages, behaviourSettings.phoneHomePage) ??
    sortPages(pages).find(p => p.type !== 'floorplan')?.id;
  return pages.find(p => p.id === id);
}

/** Ce que chaque action posée met dans un trou de la phrase : « Volets, Lumières », le nom d'une page… */
export function useActionValues(rule: HomeRule): Record<ActionSlot, string> {
  const { t } = useI18n();
  const { pages } = usePages();
  const page = useRulePage(rule);
  const { nameOf } = useWidgetNames(page?.id);
  const actionNames = useHass(s => (rule.actions ?? []).map(id => friendlyName(s.entities[id]) ?? id).join(', '));
  return {
    pin: rule.pin.map(nameOf).join(', '),
    hide: rule.hide.map(nameOf).join(', '),
    page: pages.find(p => p.id === rule.page)?.label ?? rule.page ?? '',
    actions: actionNames || t('layout.homeRules.actions.actions.none'),
  };
}

/** Un moment en deux phrases courtes : « Soleil couché, quelqu'un est là. Volets, Lumières en haut. » */
export function useRuleSummary(rule: HomeRule): string {
  const { t, tArray } = useI18n();
  const entities = useHass(s => s.entities);
  const values = useActionValues(rule);
  const when = rule.when.length
    ? rule.when.map(c => conditionText(c, t, tArray, entities)).join(', ')
    : t('layout.homeRules.sentence.always');
  const effects = ACTION_SLOTS.filter(slot => hasAction(rule, slot))
    .map(slot => t(`layout.homeRules.actions.${slot}.summary`, { names: values[slot] }))
    .join(', ');
  return `${capitalize(when)}.${effects ? ` ${capitalize(effects)}.` : ''}`;
}
