import React, { type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useI18n } from '@/i18n';
import { reloadIfStaleBundle } from '@/lib/stale-bundle';

interface Props {
  children: ReactNode;
  /** Optional label shown in the fallback card */
  label?: string;
  /**
   * Clé i18n du message affiché à la place du contenu. Permet de distinguer
   * « widget indisponible » (une case de la grille) de « panneau indisponible »
   * (toute une vue), sans dupliquer la frontière d'erreur.
   */
  messageKey?: string;
}

interface State {
  hasError: boolean;
}

/**
 * Repli affiché quand le contenu a planté.
 *
 * Composant de fonction et non JSX inline dans `render()` : une classe React ne
 * peut pas appeler de hook, or le message doit être traduit.
 */
function ErrorFallback({ label, messageKey, onRetry }: { label?: string; messageKey: string; onRetry: () => void }) {
  const { t } = useI18n();
  // Une seule ligne, comme une tuile d'appareil : elle tient dans une case
  // d'une rangée (80 px), là où l'ancienne colonne icône / texte / bouton débordait.
  return (
    <div
      role='alert'
      className='flex h-full min-h-0 items-center gap-3 overflow-hidden rounded-[var(--ds-radius-lg)] bg-[var(--ds-surface-1)] p-3 text-[var(--ds-ink)]'
    >
      <span className='flex size-10 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_srgb,var(--ds-alert)_18%,transparent)] text-[var(--ds-alert-text)]'>
        <AlertTriangle size={18} aria-hidden='true' />
      </span>
      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-semibold'>{t(messageKey)}</p>
        {label && <p className='truncate text-xs text-[var(--ds-ink-muted)]'>{label}</p>}
      </div>
      <button
        onClick={onRetry}
        title={t('common.retry')}
        aria-label={t('common.retry')}
        className='touch-target flex size-10 shrink-0 items-center justify-center rounded-full bg-[var(--ds-surface-3)]'
      >
        <RotateCcw size={16} />
      </button>
    </div>
  );
}

/**
 * Frontière d'erreur de rendu.
 *
 * Utilisée autour de chaque widget de la grille, mais aussi autour des
 * panneaux personnalisés, des modales « more info » et de la barre d'activité :
 * une exception dans l'un de ces trois-là démontait tout l'arbre React et
 * laissait un écran blanc, alors que le reste du dashboard aurait très bien pu
 * continuer à fonctionner.
 */
export class WidgetErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error(`[WidgetErrorBoundary] ${this.props.label ?? 'Widget'} crashed:`, error, info.componentStack);
    if (reloadIfStaleBundle(error)) window.location.reload();
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          label={this.props.label}
          messageKey={this.props.messageKey ?? 'common.widgetUnavailable'}
          // Une erreur passagère — entité absente le temps d'une reconnexion,
          // flux vidéo coupé — se règle en refaisant le rendu. Sans ce bouton,
          // il fallait recharger toute la page.
          onRetry={() => this.setState({ hasError: false })}
        />
      );
    }
    return this.props.children;
  }
}
