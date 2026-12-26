import { useFormats } from '@/hooks/useFormats';
import type { WidgetFieldDef } from '@/types/widget-fields';

/** État d'une case de réglage : la valeur choisie, sinon ce que fait la card sans elle. */
export function useSwitchValue(): (field: WidgetFieldDef, config: Record<string, unknown>) => boolean {
  const { hour12 } = useFormats();
  return (field, config) => {
    const fallback = field.onByDefault === 'regional-hour12' ? hour12 : (field.onByDefault ?? false);
    return (config[field.key] as boolean | undefined) ?? fallback;
  };
}
