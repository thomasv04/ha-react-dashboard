import { useState, useLayoutEffect, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { DURATION_NORMAL, EASE_OUT } from '@/lib/motion-tokens';
import { X } from 'lucide-react';
import { useI18n } from '@/i18n';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { useEditMode } from '@/context/DashboardLayoutContext';
import { usePages } from '@/context/PageContext';

const TOUR_DONE_KEY = 'ha-dashboard-tour-done';

/** Ce qu'une étape peut demander à l'application avant de pointer son ancre. */
interface TourContext {
  setEditMode: (v: boolean) => void;
  setOrganizing: (v: boolean) => void;
  /** Ouvre une page Plan — celle qui a une maquette d'abord —, si l'on n'y est pas. */
  openPlan: () => void;
}

interface TourStep {
  /** Sélecteur de l'ancre. Une ancre jamais trouvée fait passer à la suivante. */
  anchor: string;
  /** Suffixe de la clé i18n : `tour.steps.<key>.title` / `.body`. */
  key: string;
  /** Met l'interface dans l'état où l'ancre existe (ouvrir le mode édition…). */
  setup?: (ctx: TourContext) => void;
  /**
   * Étape qui suppose le mode édition. Il est réservé aux administrateurs
   * (`EditButton` ne s'affiche pas pour les autres) : sans ce drapeau, la
   * visite l'ouvrait pour n'importe qui via son `setup`.
   */
  adminOnly?: boolean;
}

const enterEdit = (ctx: TourContext) => ctx.setEditMode(true);
/** Le rail, et son bouton d'ajout de page, ne reviennent qu'en rangeant pages et panneaux. */
const organize = (ctx: TourContext) => {
  ctx.setEditMode(true);
  ctx.setOrganizing(true);
};
const leaveEdit = (ctx: TourContext) => ctx.setEditMode(false);
const viewPlan = (ctx: TourContext) => {
  ctx.openPlan();
  ctx.setEditMode(false);
};

export const TOURS: Record<string, TourStep[]> = {
  basics: [
    { anchor: '[data-tour="pages"]', key: 'pages' },
    { anchor: '[data-tour="settings"]', key: 'settings' },
    { anchor: '[data-tour="settings"]', key: 'edit', adminOnly: true },
    { anchor: '[data-panel-id]', key: 'panelButtons', adminOnly: true },
    { anchor: '[data-tour="add"]', key: 'add', setup: enterEdit, adminOnly: true },
    { anchor: '[data-tour="add-page"]', key: 'addPage', setup: organize, adminOnly: true },
    { anchor: '[data-tour="save"]', key: 'save', adminOnly: true },
  ],
  widgets: [
    { anchor: '[data-tour="add"]', key: 'widgetsAdd', setup: enterEdit, adminOnly: true },
    { anchor: '[data-panel-id]', key: 'widgetsResize', adminOnly: true },
    { anchor: '[data-tour="save"]', key: 'widgetsSave', adminOnly: true },
  ],
  panels: [
    { anchor: '[data-tour="settings"]', key: 'panelsCreate', setup: leaveEdit, adminOnly: true },
    { anchor: '[data-tour="pages"]', key: 'panelsDock', adminOnly: true },
  ],
  appearance: [
    { anchor: '[data-tour="settings"]', key: 'appearanceOpen', setup: leaveEdit },
    { anchor: '[data-tour="settings"]', key: 'appearanceWallpanel', adminOnly: true },
  ],
  // Sur un plan en image, ce qui n'existe qu'en 3D — les vues, les onglets — est sauté.
  floorplan: [
    { anchor: '[data-floorplan-plan]', key: 'planModel', setup: viewPlan },
    { anchor: '[data-tour="floorplan-chip"]', key: 'planChips' },
    { anchor: '[data-tour="floorplan-buttons"]', key: 'planButtons' },
    { anchor: '[data-tour="floorplan-settings"]', key: 'planSettings', setup: enterEdit, adminOnly: true },
    { anchor: '[data-tour="floorplan-tools"]', key: 'planTools', adminOnly: true },
    { anchor: '[data-tour="save"]', key: 'planSave', adminOnly: true },
  ],
};

export type TourId = keyof typeof TOURS;

const PAD = 8;
// Taille de la bulle, pour la placer sans qu'elle sorte de l'écran : à revoir
// si son texte ou ses boutons grandissent.
const CARD_W = 360;
const CARD_H = 240;
/** Nombre de frames d'attente avant de déclarer une ancre absente. */
const MAX_FRAMES = 40;

export const START_TOUR_EVENT = 'ha-dashboard:start-tour';

/** Relancer un tour depuis n'importe où (bouton d'aide, réglages). */
export function startTour(id: TourId = 'basics') {
  window.dispatchEvent(new CustomEvent(START_TOUR_EVENT, { detail: id }));
}

export function hasSeenTour(): boolean {
  try {
    return localStorage.getItem(TOUR_DONE_KEY) === 'true';
  } catch {
    return true; // pas de stockage → ne pas harceler à chaque chargement
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(TOUR_DONE_KEY, 'true');
  } catch {
    // ignore
  }
}

type Box = { top: number; left: number; width: number; height: number };

/** En mode carte, le dashboard vit dans une shadow root que `document.querySelector` ne traverse pas. */
function measure(root: ParentNode, selector: string): Box | null {
  const el = root.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

/** Place la carte sous la cible, ou au-dessus si elle déborderait en bas. */
function cardPosition(box: Box): { top: number; left: number } {
  const below = box.top + box.height + PAD + 12;
  const fitsBelow = below + CARD_H < window.innerHeight;
  const top = fitsBelow ? below : Math.max(12, box.top - PAD - 12 - CARD_H);
  const left = Math.min(Math.max(12, box.left + box.width / 2 - CARD_W / 2), window.innerWidth - CARD_W - 12);
  return { top, left };
}

/** `root` : la racine où vit le dashboard — le document, ou la shadow root en mode carte. */
export function TourOverlay({ tourId, root, onClose }: { tourId: TourId; root: ParentNode; onClose: () => void }) {
  const { t } = useI18n();
  const { isEditMode, setEditMode, setOrganizing } = useEditMode();
  const { pages, currentPage, setCurrentPage } = usePages();
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);

  // Un non-administrateur n'a pas de mode édition : les étapes qui en dépendent
  // sont retirées, sinon leur `setup` le lui ouvrirait.
  const isAdmin = useIsAdmin();
  const steps = (TOURS[tourId] ?? TOURS.basics).filter(s => isAdmin || !s.adminOnly);
  const step = steps[index];

  // Un tour qui a ouvert le mode édition le referme en partant — sauf si
  // l'utilisateur y était déjà avant de le lancer.
  const wasEditing = useRef(isEditMode);

  const finish = useCallback(() => {
    markTourSeen();
    if (!wasEditing.current) setEditMode(false);
    onClose();
  }, [onClose, setEditMode]);

  const next = useCallback(() => {
    setIndex(i => {
      if (i >= steps.length - 1) {
        finish();
        return i;
      }
      return i + 1;
    });
  }, [steps.length, finish]);

  // Chaque étape prépare l'interface puis attend que son ancre apparaisse :
  // `setup` déclenche un rendu, l'ancre n'existe pas encore à la frame courante.
  // Après MAX_FRAMES sans ancre, l'étape est sautée plutôt que de bloquer.
  const openPlan = useCallback(() => {
    if (currentPage?.type === 'floorplan') return;
    const plan = pages.find(p => p.type === 'floorplan' && p.floorplan?.model) ?? pages.find(p => p.type === 'floorplan');
    if (plan) setCurrentPage(plan.id);
  }, [pages, currentPage, setCurrentPage]);

  useLayoutEffect(() => {
    if (!step) return;
    step.setup?.({ setEditMode, setOrganizing, openPlan });

    let raf = 0;
    let frames = 0;
    let cancelled = false;

    const poll = () => {
      if (cancelled) return;
      const m = measure(root, step.anchor);
      if (m) setBox(m);
      else if (frames++ < MAX_FRAMES) raf = requestAnimationFrame(poll);
      else next();
    };
    poll();

    // Une ancre mesurée une seule fois se désaligne au premier resize.
    const sync = () => {
      const m = measure(root, step.anchor);
      if (m) setBox(m);
    };
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [root, step, next, setEditMode, setOrganizing, openPlan]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish();
      if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      if (e.key === 'ArrowLeft') setIndex(i => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish, next]);

  if (!step || !box) return null;

  const card = cardPosition(box);
  const isLast = index === steps.length - 1;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key='tour'
        data-testid='tour-overlay'
        data-overlay
        className='fixed inset-0 z-[200]'
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        role='dialog'
        aria-modal='true'
        aria-label={t('tour.title')}
      >
        {/* Découpe : le trou est l'élément lui-même, l'assombrissement vient de
            l'ombre portée étalée — un seul nœud plutôt que quatre volets. */}
        <motion.div
          className='absolute rounded-[var(--ds-radius-lg)] pointer-events-none'
          animate={{ top: box.top - PAD, left: box.left - PAD, width: box.width + PAD * 2, height: box.height + PAD * 2 }}
          transition={{ duration: DURATION_NORMAL, ease: EASE_OUT }}
          style={{ boxShadow: '0 0 0 9999px rgba(0,0,0,0.72)', border: '2px solid rgba(255,255,255,0.55)' }}
        />

        {/* Capteur de clic : cliquer hors de la cible avance le tour. */}
        <div className='absolute inset-0' onClick={next} />

        <motion.div
          className='absolute rounded-[var(--ds-radius-xl)] bg-[var(--ds-sheet)] p-6 text-[var(--ds-ink)] shadow-[var(--ds-shadow-sheet)]'
          data-testid='tour-card'
          animate={{ top: card.top, left: card.left }}
          transition={{ duration: DURATION_NORMAL, ease: EASE_OUT }}
          style={{ width: CARD_W }}
          onClick={e => e.stopPropagation()}
        >
          <button
            onClick={finish}
            className='absolute right-4 top-4 flex size-11 items-center justify-center rounded-full bg-[var(--ds-surface-3)]'
            aria-label={t('common.close')}
          >
            <X size={16} />
          </button>

          <p className='text-sm font-semibold text-[var(--ds-ink-muted)]' data-testid='tour-progress'>
            {index + 1}/{steps.length}
          </p>
          <h3 className='mt-1 pr-12 text-lg font-bold leading-tight'>{t(`tour.steps.${step.key}.title`)}</h3>
          <p className='mt-2 text-base leading-relaxed text-[var(--ds-ink-muted)]'>{t(`tour.steps.${step.key}.body`)}</p>

          <div className='mt-6 flex items-center gap-2'>
            <button onClick={finish} className='h-11 px-2 text-[0.9375rem] font-semibold text-[var(--ds-ink-muted)]'>
              {t('tour.skip')}
            </button>
            <div className='flex-1' />
            {index > 0 && (
              <button
                onClick={() => setIndex(i => i - 1)}
                className='h-11 rounded-full bg-[var(--ds-surface-3)] px-4 text-[0.9375rem] font-semibold'
              >
                {t('tour.previous')}
              </button>
            )}
            <button
              onClick={next}
              data-testid='tour-next'
              className='h-11 rounded-full bg-[var(--ds-tile-on)] px-4 text-[0.9375rem] font-semibold text-[var(--ds-tile-on-ink)]'
            >
              {isLast ? t('tour.done') : t('tour.next')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}

/**
 * Monte le tour : automatiquement au premier lancement, puis à la demande.
 * Le délai laisse le dashboard peindre — les ancres n'existent pas avant.
 */
export function TourHost() {
  const [active, setActive] = useState<{ id: TourId; root: ParentNode } | null>(null);
  // Toujours montée : elle sert à retrouver la racine de l'application, comme dans `QuickBar`.
  const anchorRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const open = (id: TourId) => setActive({ id, root: (anchorRef.current?.getRootNode() ?? document) as Document | ShadowRoot });
    const start = (e: Event) => open(((e as CustomEvent).detail as TourId) ?? 'basics');
    window.addEventListener(START_TOUR_EVENT, start);
    const timer = hasSeenTour() ? undefined : window.setTimeout(() => open('basics'), 1200);
    return () => {
      window.removeEventListener(START_TOUR_EVENT, start);
      if (timer) clearTimeout(timer);
    };
  }, []);

  // `key` : relancer un tour depuis le début même s'il tourne déjà.
  return (
    <>
      <span ref={anchorRef} hidden />
      {active && <TourOverlay key={active.id} tourId={active.id} root={active.root} onClose={() => setActive(null)} />}
    </>
  );
}
