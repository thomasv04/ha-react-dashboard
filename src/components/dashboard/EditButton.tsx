import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Check, Ellipsis, Eye, HelpCircle, LayoutGrid, Loader2, Map as MapIcon, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { PopMenu } from '@/components/ds/PopMenu';
import { useRealAdmin, useIsAdmin, useGuestPreview, setGuestPreview } from '@/hooks/useIsAdmin';
import { useDashboardLayout, useEditMode } from '@/context/DashboardLayoutContext';
import { useWidgetConfig } from '@/context/WidgetConfigContext';
import { usePages } from '@/context/PageContext';
import { useWallPanel } from '@/context/WallPanelContext';
import { useCustomPanels } from '@/context/CustomPanelContext';
import { useDashboardConfig } from '@/hooks/useDashboardConfig';
import { lazyPart } from '@/lib/lazy-part';
import { useI18n } from '@/i18n';
import { useGridSelection } from '@/components/layout/DashboardGrid';
import { isTilePage } from '@/components/shell/page-icon';
import { useTheme } from '@/context/ThemeContext';
import { EDIT_EVENT, type EditRequest } from '@/lib/panel-grid';

const AddWidgetModal = lazyPart(() => import('@/components/layout/AddWidgetModal').then(m => m.AddWidgetModal));
const HelpModal = lazyPart(() => import('@/components/onboarding/HelpModal').then(m => m.HelpModal));

/** Les boutons de l'édition, en haut au centre comme sur l'Echo Show. Le conteneur laisse passer les clics. */
// Centrée comme sur l'Echo à partir de 1024 px, `TopBar` lui faisant la place ; plus étroit, à côté du lanceur.
const EDIT_BAR =
  'fixed left-28 right-6 top-6 z-50 flex flex-wrap items-center gap-3 lg:inset-x-24 lg:justify-center pointer-events-none *:pointer-events-auto';
const PILL =
  'flex h-13 items-center justify-center gap-2 rounded-full bg-[var(--ds-surface-3)] px-4 text-[1.0625rem] font-semibold text-[var(--ds-ink)] active:brightness-125 disabled:opacity-60';

export function EditButton() {
  const { t } = useI18n();
  const { isEditMode, setEditMode, organizing, setOrganizing } = useEditMode();
  const { saveLayout, allLayouts, undo, redo, canUndo, canRedo, removeWidgets, addPanel } = useDashboardLayout();
  const { allWidgetConfigsByPage, editingWidgetId } = useWidgetConfig();
  const { pages, currentPage } = usePages();
  const { config: wpConfig, wallPanelLayout, wallPanelWidgetConfigs } = useWallPanel();
  const { panels: customPanels, dock } = useCustomPanels();
  const selection = useGridSelection();

  const { saveConfig, isSaving } = useDashboardConfig();

  const [showAddModal, setShowAddModal] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const { behaviourSettings } = useTheme();
  const [pinPrompt, setPinPrompt] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinWrong, setPinWrong] = useState(false);
  // ✕ : un premier appui demande confirmation, un second abandonne.
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [menuAt, setMenuAt] = useState<DOMRect | null>(null);
  const closeMenu = useCallback(() => setMenuAt(null), []);

  // Les configurations de widgets ne passent pas par la pile « annuler » : on
  // repère leurs changements en comparant à ce qu'elles étaient en entrant.
  const entryConfigs = useRef(allWidgetConfigsByPage);
  useEffect(() => {
    if (isEditMode) entryConfigs.current = allWidgetConfigsByPage;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- relevé à l'entrée seulement
  }, [isEditMode]);

  useEffect(() => {
    if (!confirmingDiscard) return;
    const id = setTimeout(() => setConfirmingDiscard(false), 4000);
    return () => clearTimeout(id);
  }, [confirmingDiscard]);

  // `realAdmin` : le compte. `isAdmin` : ce qu'on montre — faux en vue invité.
  const realAdmin = useRealAdmin();
  const isAdmin = useIsAdmin();
  const guestView = useGuestPreview();

  const pinThen = useRef<() => void>(() => {});
  /**
   * Ce qui modifie le dashboard, éventuellement derrière un code.
   *
   * Le code est un **garde-fou**, pas une sécurité : il vit côté client, qui
   * peut le lire. Il empêche le geste involontaire sur une tablette murale —
   * la vraie protection des écritures est côté serveur (`adminWrites`).
   */
  const gate = useCallback(
    (then: () => void) => {
      if (!behaviourSettings.editPin) return then();
      pinThen.current = then;
      setPinEntry('');
      setPinWrong(false);
      setPinPrompt(true);
    },
    [behaviourSettings.editPin]
  );

  // Hors édition, un geste isolé (menu d'une tuile) s'enregistre seul : aussitôt,
  // ou quand la fenêtre qu'il a ouverte se referme. Retenu ici : l'état d'avant.
  const [before, setBefore] = useState<{ layouts: unknown; configs: unknown } | null>(null);

  useEffect(() => {
    const onRequest = (e: Event) => {
      if (!isAdmin) return;
      const { what, allowed } = (e as CustomEvent<EditRequest>).detail;
      const run = () => {
        if (what === 'edit') return setEditMode(true);
        setBefore({ layouts: allLayouts, configs: allWidgetConfigsByPage });
        if (what === 'add') setShowAddModal(true);
        else what();
      };
      if (allowed) run();
      else gate(run);
    };
    window.addEventListener(EDIT_EVENT, onRequest);
    return () => window.removeEventListener(EDIT_EVENT, onRequest);
  }, [isAdmin, gate, setEditMode, allLayouts, allWidgetConfigsByPage]);

  const save = () => {
    saveLayout();
    return saveConfig({
      version: 2,
      pages,
      layouts: allLayouts,
      widgetConfigs: allWidgetConfigsByPage,
      wallPanel: {
        config: wpConfig,
        layout: wallPanelLayout,
        widgetConfigs: wallPanelWidgetConfigs,
      },
      customPanels,
      dock,
    });
  };

  useEffect(() => {
    if (!before || showAddModal || editingWidgetId) return;
    setBefore(null);
    if (!isEditMode && (before.layouts !== allLayouts || before.configs !== allWidgetConfigsByPage)) void save();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `save` lit l'état de ce rendu
  }, [before, showAddModal, editingWidgetId, isEditMode, allLayouts, allWidgetConfigsByPage]);

  if (!realAdmin) return null;

  // Aperçu de ce que voit un non-administrateur : reste le seul bouton qui en sort.
  if (guestView)
    return (
      <div className={EDIT_BAR}>
        <button
          onClick={() => setGuestPreview(false)}
          data-testid='guest-view-exit'
          title={t('dashboard.guestViewExit')}
          aria-label={t('dashboard.guestViewExit')}
          className={PILL}
        >
          <Eye size={20} />
          {t('dashboard.guestView')}
        </button>
      </div>
    );

  const submitPin = () => {
    if (pinEntry !== behaviourSettings.editPin) return setPinWrong(true);
    setPinPrompt(false);
    pinThen.current();
  };

  // Sur un refus, on reste en édition : le toast prévient, rien n'est perdu.
  const handleSave = async () => {
    if (await save()) setEditMode(false);
  };

  /**
   * Abandonne l'édition. Sans modification, on sort simplement ; sinon un
   * second appui — que la page rechargée tient pour définitif : la dernière
   * version enregistrée revient, jusque dans les configurations de widgets.
   */
  const handleDiscard = () => {
    const dirty = canUndo || allWidgetConfigsByPage !== entryConfigs.current;
    if (!dirty) return setEditMode(false);
    if (!confirmingDiscard) return setConfirmingDiscard(true);
    window.location.reload();
  };

  const onTiles = !!currentPage && isTilePage(currentPage);

  return (
    <>
      {isEditMode && (
        <div className={EDIT_BAR}>
          {/* Le plan a ses propres outils ; la page Caméras n'a pas de panneaux. */}
          {onTiles && (
            <button onClick={() => (organizing ? addPanel() : setShowAddModal(true))} data-tour='add' className={PILL}>
              <Plus size={20} />
              {organizing ? t('layout.panel.addPanel') : t('dashboard.addWidget')}
            </button>
          )}
          {/* Enregistre et quitte. */}
          <button
            onClick={() => void handleSave()}
            disabled={isSaving}
            data-tour='save'
            title={t('dashboard.doneTooltip')}
            className={PILL}
          >
            {isSaving ? <Loader2 size={20} className='animate-spin' /> : <Check size={20} strokeWidth={3} />}
            {isSaving ? t('dashboard.saving') : t('dashboard.done')}
          </button>
          <button
            onClick={e => setMenuAt(e.currentTarget.getBoundingClientRect())}
            aria-haspopup='menu'
            title={t('dashboard.more')}
            aria-label={t('dashboard.more')}
            className='flex size-13 items-center justify-center rounded-full bg-[var(--ds-surface-3)] text-[var(--ds-ink)] active:brightness-125'
          >
            <Ellipsis size={22} />
          </button>

          {/* Actions groupées — n'apparaissent qu'avec une sélection. */}
          {selection.selected.size > 0 && (
            <div className='flex h-13 items-center gap-3 rounded-full bg-[var(--ds-tile-on)] px-4 text-[var(--ds-tile-on-ink)]'>
              <span className='text-sm font-semibold tabular-nums'>
                {t('dashboard.selectionCount', { value: selection.selected.size })}
              </span>
              <button
                onClick={() => {
                  removeWidgets([...selection.selected]);
                  selection.clear();
                }}
                title={t('dashboard.selectionDelete')}
                aria-label={t('dashboard.selectionDelete')}
                className='touch-target flex size-8 items-center justify-center rounded-full'
              >
                <Trash2 size={16} />
              </button>
              <button
                onClick={selection.clear}
                title={t('dashboard.selectionClear')}
                aria-label={t('dashboard.selectionClear')}
                className='touch-target flex size-8 items-center justify-center rounded-full'
              >
                <X size={16} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Ce que l'Echo n'a pas : à portée, hors de l'écran. */}
      <PopMenu
        anchor={isEditMode ? menuAt : null}
        place='below'
        label={t('dashboard.more')}
        onClose={closeMenu}
        groups={[
          [
            { label: t('dashboard.undo'), Icon: Undo2, onSelect: undo, disabled: !canUndo, keepOpen: true },
            { label: t('dashboard.redo'), Icon: Redo2, onSelect: redo, disabled: !canRedo, keepOpen: true },
          ],
          [
            ...(onTiles
              ? [
                  organizing
                    ? { label: t('dashboard.organizeExit'), Icon: LayoutGrid, onSelect: () => setOrganizing(false) }
                    : { label: t('dashboard.organize'), Icon: MapIcon, onSelect: () => setOrganizing(true) },
                ]
              : []),
            { label: t('help.title'), Icon: HelpCircle, onSelect: () => setShowHelp(true) },
          ],
          [
            // Confirmé par un second appui.
            {
              label: confirmingDiscard ? t('dashboard.discardConfirm') : t('dashboard.discardTooltip'),
              Icon: X,
              onSelect: handleDiscard,
              keepOpen: true,
            },
          ],
        ]}
      />

      {/* Modal ajout de widget */}
      <AnimatePresence>{showAddModal && <AddWidgetModal onClose={() => setShowAddModal(false)} />}</AnimatePresence>

      {/* Aide / documentation */}
      <AnimatePresence>{showHelp && <HelpModal onClose={() => setShowHelp(false)} />}</AnimatePresence>

      {/* Code de verrouillage du mode édition */}
      {pinPrompt && (
        <div
          data-overlay
          className='fixed inset-0 z-[120] flex items-center justify-center bg-black/60'
          onClick={() => setPinPrompt(false)}
        >
          <div
            onClick={e => e.stopPropagation()}
            className='w-[min(90vw,320px)] rounded-[var(--ds-radius-xl)] bg-[var(--ds-surface-1)] text-[var(--ds-ink)] p-4 shadow-[var(--ds-shadow-sheet)]'
          >
            <h3 className='text-[var(--ds-ink)] text-sm font-semibold mb-1'>{t('dashboard.pinTitle')}</h3>
            <p className='text-[var(--ds-ink-muted)] text-xs mb-4'>{t('dashboard.pinDesc')}</p>
            <input
              autoFocus
              type='password'
              inputMode='numeric'
              value={pinEntry}
              onChange={e => {
                setPinEntry(e.target.value);
                setPinWrong(false);
              }}
              onKeyDown={e => e.key === 'Enter' && submitPin()}
              className='w-full bg-[var(--ds-surface-2)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-[var(--ds-ink)] text-center text-lg tracking-[0.5em] font-mono focus:outline-none focus:border-[var(--ds-accent)]'
            />
            {pinWrong && <p className='text-[var(--ds-alert-text)] text-xs mt-2'>{t('dashboard.pinWrong')}</p>}
            <div className='flex gap-2 mt-4'>
              <button
                onClick={() => setPinPrompt(false)}
                className='flex-1 px-3 py-2 rounded-[var(--ds-radius-sm)] bg-[var(--ds-surface-3)] border border-[var(--ds-surface-3)] text-[var(--ds-ink-muted)] text-xs font-semibold transition-colors'
              >
                {t('common.cancel')}
              </button>
              <button
                onClick={submitPin}
                className='flex-1 px-3 py-2 rounded-[var(--ds-radius-sm)] bg-[var(--ds-tile-on)] border border-[var(--ds-accent)] text-[var(--ds-tile-on-ink)] text-xs font-semibold transition-colors'
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
