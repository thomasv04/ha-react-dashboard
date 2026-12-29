import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useHass } from '@hakit/core';
import { Search, X } from 'lucide-react';
import { ScreenHeader } from '@/components/ds/ScreenHeader';
import { useDashboardLayout } from '@/context/DashboardLayoutContext';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import type { WidgetConfig } from '@/types/widget-configs';
import { DEFAULT_WIDGET_CONFIGS, WIDGET_META } from '@/widgets';
import { useBackClose } from '@/hooks/useBackClose';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { MOCK_ENTITIES } from '@/mocks/hassEntities';
import { layoutWidgets } from '@/lib/panel-grid';
import { fold } from '@/components/phone/device-search';
import { cn } from '@/lib/utils';
import { useI18n } from '@/i18n';
import { CATEGORIES, type Category, type WidgetMeta } from './widget-meta';
import { EntityPickerSheet } from './EntityPickerSheet';
import { WidgetCard } from './WidgetCard';

type Entities = Record<string, unknown>;

/**
 * Le temps de la galerie, des entités d'exemple rejoignent celles de HA : sans
 * elles, les vignettes diraient « Entité introuvable ». Les vraies l'emportent.
 * Renvoie les identifiants ajoutés, retirés à la fermeture.
 */
function useSampleEntities(): ReadonlySet<string> {
  const [added] = useState(() => {
    const real = (useHass.getState() as { entities?: Entities }).entities ?? {};
    return new Set(Object.keys(MOCK_ENTITIES).filter(id => !(id in real)));
  });
  useEffect(() => {
    // Une vraie entité est toujours datée : sans date, @hakit écrit une erreur par vignette.
    const now = new Date().toISOString();
    const samples = Object.fromEntries([...added].map(id => [id, { last_changed: now, last_updated: now, ...MOCK_ENTITIES[id] }]));
    useHass.setState(s => ({ entities: { ...samples, ...(s.entities as Entities) } as never }));
    return () =>
      useHass.setState(s => ({
        entities: Object.fromEntries(Object.entries(s.entities as Entities).filter(([id]) => !added.has(id))) as never,
      }));
  }, [added]);
  return added;
}

/** Une vignette de plus toutes les `REVEAL` ms : elles s'affichent une à une, et l'écran s'ouvre sans attendre. */
const REVEAL = 65;

/** Largeur minimale d'une vignette et écart entre elles, en px : quatre par ligne sur une tablette couchée. */
const THUMB_MIN = 190;
const THUMB_GAP = 24;

interface AddWidgetModalProps {
  onClose: () => void;
  /** Le widget ajouté — la colonne d'une page Plan l'y range. */
  onAdded?: (id: string) => void;
}

/**
 * La galerie de widgets, plein écran comme sur l'Echo Show : un appui ajoute, et
 * elle reste ouverte. Un widget lié à un appareil demande d'abord lequel.
 */
export function AddWidgetModal({ onClose, onAdded }: AddWidgetModalProps) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hold = useDialogFocus();
  const setRoot = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node;
      hold(node);
    },
    [hold]
  );
  useBackClose(true, onClose);
  const samples = useSampleEntities();
  const { layout, addWidgetByType } = useDashboardLayout();
  const { updateWidgetConfig } = useWidgetConfig();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [picking, setPicking] = useState<WidgetMeta | null>(null);

  const filtered = useMemo(() => {
    // Sur le texte traduit, accents ignorés : personne ne tape « énergie » avec l'accent.
    const q = fold(search);
    return WIDGET_META.filter(
      meta =>
        (category === 'all' || meta.category === category) &&
        (!q || fold(t(meta.label)).includes(q) || fold(t(meta.description)).includes(q))
    );
  }, [search, category, t]);

  const [grid, setGrid] = useState<HTMLElement | null>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!grid) return;
    const measure = () => setWidth(grid.clientWidth);
    measure();
    const obs = new ResizeObserver(measure);
    obs.observe(grid);
    return () => obs.disconnect();
  }, [grid]);
  const cols = Math.max(2, Math.floor((width + THUMB_GAP) / (THUMB_MIN + THUMB_GAP)));
  const side = (width - THUMB_GAP * (cols - 1)) / cols;

  const [shown, setShown] = useState(1);
  useEffect(() => {
    if (shown >= WIDGET_META.length) return;
    const id = setTimeout(() => setShown(n => n + 1), REVEAL);
    return () => clearTimeout(id);
  }, [shown]);

  // Échap ferme la galerie, comme les autres fenêtres — mais d'abord la feuille ouverte dessus.
  useEffect(() => {
    if (picking) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, picking]);

  const onPage = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of layoutWidgets(layout)) counts.set(w.type, (counts.get(w.type) ?? 0) + 1);
    return counts;
  }, [layout]);

  const add = (meta: WidgetMeta, entityId?: string) => {
    // Dans le premier panneau à l'écran, derrière la galerie : on y retrouve le widget en la fermant.
    const root = rootRef.current?.getRootNode() as Document | ShadowRoot | undefined;
    const inView = [...(root?.querySelectorAll<HTMLElement>('[data-panel-id]') ?? [])].find(p => p.getBoundingClientRect().left >= 0);
    const id = addWidgetByType(meta.type, inView?.dataset.panelId);
    if (!id) return;
    if (entityId) {
      const key = meta.entityConfigKey ?? 'entityId';
      const defaultCfg = (DEFAULT_WIDGET_CONFIGS as Record<string, WidgetConfig>)[meta.type] ?? {};
      // Une card qui agrège (agenda, pièce) attend une liste : y poser la
      // chaîne telle quelle laissait la card vide, avec une entité choisie.
      const isList = Array.isArray((defaultCfg as unknown as Record<string, unknown>)[key]);
      updateWidgetConfig(id, { ...defaultCfg, [key]: isList ? [entityId] : entityId } as WidgetConfig);
    }
    onAdded?.(id);
  };

  return (
    <>
      <motion.div
        key='gallery'
        ref={setRoot}
        data-overlay
        tabIndex={-1}
        role='dialog'
        aria-modal='true'
        aria-label={t('layout.shell.widgetGallery')}
        className='fixed inset-0 z-[60] flex flex-col bg-[linear-gradient(to_bottom,var(--ds-ground)_40%,color-mix(in_srgb,var(--ds-accent)_60%,var(--ds-ground)))] pt-[env(safe-area-inset-top)] text-[var(--ds-ink)] outline-none'
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.13 }}
      >
        <ScreenHeader title={t('layout.shell.widgetGallery')} onClose={onClose} />

        <div className='mx-auto flex min-h-0 w-full max-w-[1280px] flex-1 gap-8 px-6 pt-6 lg:px-12'>
          <nav
            aria-label={t('layout.widgetCategories.label')}
            className='flex w-48 shrink-0 flex-col gap-3 overflow-y-auto scrollbar-none p-1 pb-8 lg:w-64'
          >
            {CATEGORIES.map(cat => (
              <button
                key={cat.id}
                type='button'
                onClick={() => setCategory(cat.id)}
                aria-current={category === cat.id}
                className={cn(
                  'flex h-16 shrink-0 items-center gap-3 rounded-[var(--ds-radius-xl)] px-4 text-left text-base font-semibold',
                  category === cat.id
                    ? 'bg-[var(--ds-ink)] text-[var(--ds-ground)]'
                    : 'bg-[color-mix(in_srgb,var(--ds-surface-3)_85%,transparent)]'
                )}
              >
                <cat.icon size={20} aria-hidden='true' className='shrink-0' />
                <span className='min-w-0'>{t(cat.label)}</span>
              </button>
            ))}
          </nav>

          <div className='flex min-h-0 min-w-0 flex-1 flex-col gap-4 pt-1'>
            <label className='mr-1 flex h-12 shrink-0 items-center gap-3 rounded-full bg-[var(--ds-surface-2)] px-4 text-[var(--ds-ink-muted)] focus-within:outline-2 focus-within:outline-[var(--ds-ink)]'>
              <Search size={18} aria-hidden='true' className='shrink-0' />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t('layout.searchWidget')}
                aria-label={t('layout.searchWidget')}
                className='min-w-0 flex-1 bg-transparent text-base text-[var(--ds-ink)] outline-none placeholder:text-[var(--ds-ink-muted)]'
              />
              {search && (
                <button type='button' onClick={() => setSearch('')} aria-label={t('layout.phone.search.clear')} className='touch-target'>
                  <X size={16} />
                </button>
              )}
            </label>

            {filtered.length === 0 ? (
              <p className='py-12 text-center text-base text-[var(--ds-ink-muted)]'>{t('layout.noResults')}</p>
            ) : (
              <div className='min-h-0 flex-1 overflow-y-auto scrollbar-none p-1 pb-8'>
                <div ref={setGrid} className='grid gap-6' style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                  {width > 0 &&
                    filtered
                      .slice(0, shown)
                      .map((meta, i) => (
                        <WidgetCard
                          key={meta.type}
                          meta={meta}
                          rank={i + 1}
                          side={side}
                          count={onPage.get(meta.type) ?? 0}
                          onAdd={() => (meta.entityDomain ? setPicking(meta) : add(meta))}
                        />
                      ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </motion.div>
      <EntityPickerSheet
        meta={picking}
        samples={samples}
        onClose={() => setPicking(null)}
        onPick={entityId => {
          add(picking!, entityId);
          setPicking(null);
        }}
      />
    </>
  );
}
