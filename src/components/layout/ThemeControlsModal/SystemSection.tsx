import { useState, useEffect, useRef } from 'react';
import { Copy, Check, Download, Upload, AlertTriangle, Compass, FileDown, FileUp } from 'lucide-react';
import { startTour } from '@/components/onboarding/TourOverlay';
import { useI18n } from '@/i18n';
import { copyText } from '@/lib/clipboard';
import { apiFetch, isPanelMode } from '@/lib/api-base';
import { useTheme } from '@/context/ThemeContext';
import { useDashboardConfig } from '@/hooks/useDashboardConfig';
import { encodeConfig, decodeConfig, type ConfigSnapshot } from '@/lib/config-string';
import { isUsableSnapshot, previewImport, type ImportPreview as Preview } from '@/lib/import-preview';
import { ConfigHistorySection } from './ConfigHistorySection';
import { ImportPreview } from './ImportPreview';
import { SECTION_HEADING, SETTINGS_CARD } from './typography';
import { BUTTON_PRIMARY, BUTTON_SECONDARY, INPUT } from './controls';
import { cn } from '@/lib/utils';

export function SystemSection() {
  const { t } = useI18n();
  const [ingressPath, setIngressPath] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  // ── Config string state ──
  const { themeId, perfSettings, autoTheme, importSettings } = useTheme();
  const {
    pages,
    allLayouts,
    allWidgetConfigs,
    wallPanelConfig,
    wallPanelLayout,
    wallPanelWidgetConfigs,
    customPanels,
    dock,
    status: configStatus,
    saveConfig,
  } = useDashboardConfig();
  const [exportString, setExportString] = useState('');
  const [importString, setImportString] = useState('');
  const [exportCopied, setExportCopied] = useState(false);
  // `partial` : le tableau de bord est enregistré, pas les réglages. Réessayer ne renvoie qu'eux.
  const [importStatus, setImportStatus] = useState<'idle' | 'busy' | 'success' | 'error' | 'partial'>('idle');
  const [importError, setImportError] = useState('');
  // Le contenu décodé, gardé avec son aperçu : ce qui est confirmé est exactement ce qui a été montré.
  const [pending, setPending] = useState<{ snapshot: ConfigSnapshot; preview: Preview } | null>(null);
  const importTextRef = useRef('');
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // L'URL d'ingress n'a de sens que servi par l'add-on. En carte Lovelace,
    // l'adresse du dashboard est celle du tableau de bord HA lui-même.
    if (isPanelMode()) {
      setLoading(false);
      return;
    }
    apiFetch('/api/system/ingress-url')
      .then(r => r.json())
      .then(data => setIngressPath(data.url ?? null))
      .catch(() => setIngressPath(null))
      .finally(() => setLoading(false));
  }, []);

  const fullUrl = ingressPath ? `${window.location.origin}${ingressPath}` : null;

  const copy = () => {
    if (!fullUrl) return;
    void copyText(fullUrl).then(ok => {
      if (!ok) return;
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  /** La configuration en place : ce qu'on exporte, et ce à quoi un import se compare. */
  const currentSnapshot = (): ConfigSnapshot => ({
    v: 1,
    theme: { themeId, perfSettings, autoTheme },
    dashboard: {
      version: 2,
      pages,
      layouts: allLayouts,
      widgetConfigs: allWidgetConfigs,
      wallPanel: { config: wallPanelConfig, layout: wallPanelLayout, widgetConfigs: wallPanelWidgetConfigs },
      customPanels,
      dock,
    },
  });

  // ── Export ──
  const handleExport = async () => {
    const encoded = await encodeConfig(currentSnapshot());
    setExportString(encoded);
    setExportCopied(false);
  };

  const copyExport = () => {
    void copyText(exportString).then(ok => {
      if (!ok) return;
      setExportCopied(true);
      setTimeout(() => setExportCopied(false), 1800);
    });
  };

  /**
   * Une configuration complète pèse vite plusieurs dizaines de kilo-octets. Le
   * presse-papier tient, mais le trajet jusqu'à un fichier texte ne tient pas
   * toujours : troncature à la lecture, retours à la ligne insérés au collage.
   * Le fichier supprime toute la chaîne de manipulation.
   */
  const downloadExport = () => {
    const url = URL.createObjectURL(new Blob([exportString], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `ha-dashboard-${new Date().toISOString().slice(0, 10)}.hadash`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const changeImportText = (text: string) => {
    importTextRef.current = text;
    setImportString(text);
    setPending(null);
    setImportStatus('idle');
  };

  const failImport = (message: string) => {
    setPending(null);
    setImportStatus('error');
    setImportError(message);
  };

  const loadImportFile = (file: File | undefined) => {
    if (!file) return;
    file.text().then(
      text => changeImportText(text.trim()),
      () => failImport(t('settings.system_section.configImportErrFile'))
    );
  };

  // ── Import ──
  /** Lit la chaîne et montre ce qu'elle changerait. N'enregistre rien. */
  const showImportPreview = async () => {
    setImportStatus('idle');
    const text = importString;
    try {
      const snapshot = await decodeConfig(text);
      if (!isUsableSnapshot(snapshot)) throw new Error('MISSING_DATA');
      const preview = previewImport(currentSnapshot(), snapshot);
      // La chaîne a changé pendant la lecture : cet aperçu n'est plus le sien.
      if (importTextRef.current === text) setPending({ snapshot, preview });
    } catch (err) {
      if (importTextRef.current !== text) return;
      const errorKeys: Record<string, string> = {
        INVALID_PREFIX: t('settings.system_section.configImportErrPrefix'),
        INVALID_BASE64: t('settings.system_section.configImportErrBase64'),
        INVALID_COMPRESSED: t('settings.system_section.configImportErrCompressed'),
        INVALID_JSON: t('settings.system_section.configImportErrJson'),
        INVALID_VERSION: t('settings.system_section.configImportErrVersion'),
        MISSING_DATA: t('settings.system_section.configImportErrMissing'),
      };
      failImport(errorKeys[err instanceof Error ? err.message : ''] ?? t('settings.system_section.configImportErrJson'));
    }
  };

  const cancelImport = () => {
    setPending(null);
    // Les boutons de l'aperçu disparaissent : sans cela, le focus clavier retombe en haut de la page.
    requestAnimationFrame(() => importButtonRef.current?.focus());
  };

  const applyImport = async () => {
    if (!pending) return;
    const settingsOnly = importStatus === 'partial';
    setImportStatus('busy');
    if (!settingsOnly && !(await saveConfig(pending.snapshot.dashboard, { reloads: true }))) {
      failImport(t('dashboard.saveFailed'));
      return;
    }

    if (!(await importSettings(pending.snapshot.theme))) {
      setImportStatus('partial');
      setImportError(t('settings.system_section.configImportPartial'));
      return;
    }

    setImportStatus('success');
    // Le dashboard garde l'ancienne configuration en mémoire : le prochain « Terminer » l'aurait réécrite.
    window.location.reload();
  };

  const block = cn(SETTINGS_CARD, 'flex flex-col gap-3');
  const note = 'text-[0.9375rem] leading-relaxed text-[var(--ds-ink-muted)]';
  const area = cn(INPUT, 'h-auto resize-none py-3 font-mono text-sm');

  return (
    <div className='flex flex-col gap-3'>
      {/* ── Version réellement chargée ── */}
      {/* `__BUILD_VERSION__` vient de `config.yaml` au moment du build, donc du
          commit tagué. Ce champ lisait `RELEASE_NOTES[0]`, tenu à la main : un
          build 2.1.4 s'annonçait 2.1.3 et faisait croire à une mise à jour HACS
          qui n'était jamais arrivée. */}
      <section className={cn(SETTINGS_CARD, 'flex items-baseline justify-between gap-3')}>
        <span className={SECTION_HEADING}>{t('settings.system_section.buildVersion')}</span>
        <code data-testid='build-version' className='font-mono text-lg text-[var(--ds-ink)]'>
          {__BUILD_VERSION__}
        </code>
      </section>

      {/* ── Visite guidée ── */}
      <section className={block}>
        <h3 className={SECTION_HEADING}>{t('tour.title')}</h3>
        <p className={note}>{t('tour.replayDesc')}</p>
        <button onClick={() => startTour('basics')} className={cn(BUTTON_SECONDARY, 'self-start')}>
          <Compass size={18} /> {t('tour.replay')}
        </button>
      </section>

      {/* ── Ingress URL ── */}
      <section className={block}>
        <h3 className={SECTION_HEADING}>{t('settings.system_section.ingressTitle')}</h3>
        <p className={note}>{t('settings.system_section.ingressDesc')}</p>

        {loading ? (
          <p className={note}>{t('settings.system_section.ingressLoading')}</p>
        ) : fullUrl ? (
          <div className='flex items-center gap-2'>
            <div className={cn(INPUT, 'flex min-w-0 flex-1 items-center')}>
              <span className='block truncate font-mono text-sm'>{fullUrl}</span>
            </div>
            <button onClick={copy} className={cn(BUTTON_PRIMARY, 'shrink-0')}>
              {copied ? <Check size={18} /> : <Copy size={18} />}
              {copied ? t('settings.system_section.ingressCopied') : t('settings.system_section.ingressCopy')}
            </button>
          </div>
        ) : (
          <p className={cn(note, 'italic')}>{t('settings.system_section.ingressNotAvailable')}</p>
        )}
      </section>

      {/* ── Export config ── */}
      <section className={block}>
        <h3 className={SECTION_HEADING}>{t('settings.system_section.configExportTitle')}</h3>
        <p className={note}>{t('settings.system_section.configExportDesc')}</p>

        <button onClick={handleExport} className={cn(BUTTON_PRIMARY, 'self-start')}>
          <Download size={18} />
          {t('settings.system_section.configExportBtn')}
        </button>

        {exportString && (
          <div className='flex flex-col gap-2'>
            <textarea
              ref={textareaRef}
              readOnly
              value={exportString}
              rows={4}
              aria-label={t('settings.system_section.configExportTitle')}
              className={area}
              onClick={() => textareaRef.current?.select()}
            />
            <div className='flex items-center gap-2 self-end'>
              <button onClick={downloadExport} className={BUTTON_SECONDARY}>
                <FileDown size={18} />
                {t('settings.system_section.configExportDownload')}
              </button>
              <button onClick={copyExport} className={BUTTON_PRIMARY}>
                {exportCopied ? <Check size={18} /> : <Copy size={18} />}
                {exportCopied ? t('settings.system_section.configExportCopied') : t('settings.system_section.configExportCopy')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ── Import config ── */}
      <section className={block}>
        <h3 className={SECTION_HEADING}>{t('settings.system_section.configImportTitle')}</h3>
        <p className={note}>{t('settings.system_section.configImportDesc')}</p>

        <textarea
          value={importString}
          onChange={e => changeImportText(e.target.value)}
          aria-label={t('settings.system_section.configImportTitle')}
          disabled={importStatus === 'busy'}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault();
            loadImportFile(e.dataTransfer.files[0]);
          }}
          rows={4}
          placeholder={t('settings.system_section.configImportPlaceholder')}
          className={area}
        />

        {/* Le champ natif reste caché : son rendu par défaut jure avec le reste
            des réglages, mais c'est bien lui qui ouvre le sélecteur. */}
        <label
          className={cn(
            BUTTON_SECONDARY,
            'cursor-pointer self-start has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--ds-ink)]'
          )}
        >
          <FileUp size={18} />
          {t('settings.system_section.configImportFile')}
          <input
            type='file'
            accept='.hadash,.txt'
            className='sr-only'
            disabled={importStatus === 'busy'}
            onChange={e => {
              loadImportFile(e.target.files?.[0]);
              // Sans cela, rechoisir le même fichier corrigé ne déclenche rien.
              e.target.value = '';
            }}
          />
        </label>

        {(importStatus === 'error' || importStatus === 'partial') && (
          <div role='alert' className='flex items-center gap-2 text-[0.9375rem] text-[var(--ds-alert-text)]'>
            <AlertTriangle size={16} className='shrink-0' />
            {importError}
          </div>
        )}

        {importStatus === 'success' && (
          <div className='flex items-center gap-2 text-[0.9375rem] text-[var(--ds-good-text)]'>
            <Check size={16} />
            {t('settings.system_section.configImportSuccess')}
          </div>
        )}

        {pending && importStatus !== 'success' && importStatus !== 'partial' && (
          <ImportPreview preview={pending.preview} busy={importStatus === 'busy'} onConfirm={applyImport} onCancel={cancelImport} />
        )}

        {pending && importStatus === 'partial' && (
          <button onClick={applyImport} className={cn(BUTTON_PRIMARY, 'self-start')}>
            <Upload size={18} />
            {t('settings.system_section.configImportRetrySettings')}
          </button>
        )}

        {!pending && (
          <button
            ref={importButtonRef}
            onClick={showImportPreview}
            disabled={!importString.trim() || configStatus === 'loading'}
            className={cn(BUTTON_PRIMARY, 'self-start')}
          >
            <Upload size={18} />
            {t('settings.system_section.configImportBtn')}
          </button>
        )}
      </section>

      {/* ── Historique de configuration ── */}
      <ConfigHistorySection />
    </div>
  );
}
