import { useEffect, useRef } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
import { useI18n } from '@/i18n';
import type { ImportPreview as Preview } from '@/lib/import-preview';
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from './controls';

/** Ce qu'un import va changer, à confirmer ou annuler : rien n'est enregistré tant qu'on n'a pas confirmé. */
export function ImportPreview({
  preview,
  busy,
  onConfirm,
  onCancel,
}: {
  preview: Preview;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const { pages, cards, settings, dropped } = preview;
  const ref = useRef<HTMLDivElement>(null);
  // L'aperçu remplace le bouton « Importer » : le focus l'y suit, et un lecteur d'écran l'annonce.
  useEffect(() => ref.current?.focus(), []);

  const names = (list: string[]) => list.map(n => `« ${n} »`).join(', ');
  const rows: { label: string; count: number; value?: string; detail?: string }[] = [
    { label: t('settings.system_section.importPagesAdded'), count: pages.added.length, detail: names(pages.added) },
    { label: t('settings.system_section.importPagesReplaced'), count: pages.replaced.length, detail: names(pages.replaced) },
    { label: t('settings.system_section.importPagesRemoved'), count: pages.removed.length, detail: names(pages.removed) },
    {
      label: t('settings.system_section.importPagesOrder'),
      count: pages.reordered.length,
      value: t('settings.system_section.importPagesOrderChanged'),
      detail: names(pages.reordered),
    },
    { label: t('settings.system_section.importCardsAdded'), count: cards.added },
    { label: t('settings.system_section.importCardsReplaced'), count: cards.replaced },
    { label: t('settings.system_section.importCardsRemoved'), count: cards.removed },
    {
      label: t('settings.system_section.importSettings'),
      count: settings.length,
      detail: settings.map(s => t(`settings.system_section.importSetting_${s}`)).join(', '),
    },
  ].filter(row => row.count > 0);

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role='group'
      aria-labelledby='import-preview-title'
      className='flex flex-col gap-3 rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-3)] p-4 text-[0.9375rem] text-[var(--ds-ink)] outline-none'
    >
      <h4 id='import-preview-title' className='text-lg font-semibold'>
        {t('settings.system_section.importPreviewTitle')}
      </h4>
      <p className='leading-relaxed'>{t(`settings.system_section.${rows.length ? 'importPreviewIntro' : 'importPreviewSame'}`)}</p>

      {rows.length > 0 && (
        <dl className='flex flex-col gap-2'>
          {rows.map(row => (
            <div key={row.label} className='flex flex-wrap items-baseline gap-x-2'>
              <dt>{row.label}</dt>
              <dd className='min-w-0 break-words'>
                <strong className='tabular-nums'>{row.value ?? row.count}</strong>
                {row.detail && ` · ${row.detail}`}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {dropped > 0 && (
        <p className='flex items-center gap-2'>
          <AlertTriangle size={16} className='shrink-0' />
          {t('settings.system_section.importDropped')} : {dropped}
        </p>
      )}

      {rows.length > 0 && <p className='leading-relaxed'>{t('settings.system_section.importPreviewUndo')}</p>}

      <div className='flex flex-wrap items-center gap-2'>
        <button onClick={onConfirm} disabled={busy} className={BUTTON_PRIMARY}>
          <Check size={18} />
          {t('settings.system_section.configImportConfirmBtn')}
        </button>
        <button onClick={onCancel} disabled={busy} className={`${BUTTON_SECONDARY} bg-[var(--ds-surface-1)]`}>
          <X size={18} />
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
