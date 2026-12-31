import DOMPurify from 'dompurify';

/** HTML assaini. Seul `RichText` l'utilise : un nouvel afficheur passe par lui. */
export default function SafeHtml({ value, className }: { value: string; className?: string }) {
  return <div className={className} dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(value) }} />;
}
