/**
 * Mesure de mise en page, dans la page : défilement horizontal, texte ou bouton coupé, textes
 * superposés, nom raccourci sans version entière, et mots techniques affichés tels quels.
 */
import type { Page } from '@playwright/test';

export interface LayoutDefect {
  kind: 'defilement' | 'hors-ecran' | 'coupe' | 'tronque' | 'superpose' | 'mot';
  what: string;
  where: string;
}

export function auditLayout(page: Page): Promise<LayoutDefect[]> {
  return page.evaluate(() => {
    const out: { kind: LayoutDefect['kind']; what: string; where: string }[] = [];
    // Les calques sans souris comptent aussi dans ce qui est peint.
    const style = document.createElement('style');
    style.textContent = '*{pointer-events:auto!important}';
    document.head.append(style);

    const where = (el: Element) => {
      const tile = el.closest('[data-widget-id]')?.getAttribute('data-widget-id');
      return tile ?? el.closest('[role=dialog]')?.getAttribute('aria-label') ?? el.closest('nav,header,main')?.tagName ?? el.tagName;
    };
    const hidden = (el: Element) => !el.checkVisibility({ opacityProperty: true, visibilityProperty: true });

    const root = document.documentElement;
    if (root.scrollWidth > innerWidth + 1)
      out.push({ kind: 'defilement', what: `${root.scrollWidth} px pour ${innerWidth}`, where: 'page' });

    /** Ce qui dépasse d'un ancêtre qui coupe, ou de l'écran ; `undefined` si tout se voit ou s'atteint en défilant. */
    const clipped = (el: Element, r: DOMRect): 'coupe' | 'tronque' | 'hors-ecran' | undefined => {
      let [x, y] = [true, true];
      for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
        const s = getComputedStyle(e);
        const b = e.getBoundingClientRect();
        if (s.clipPath !== 'none' || (b.width <= 1 && b.height <= 1)) return undefined;
        if (/auto|scroll/.test(s.overflowX)) x = false;
        if (/auto|scroll/.test(s.overflowY)) y = false;
        // Une ligne plus haute que sa boîte ne coupe pas la lettre : trois pixels de marge.
        const cutX = x && /hidden|clip/.test(s.overflowX) && (r.right > b.right + 2 || r.left < b.left - 2);
        const cutY = y && /hidden|clip/.test(s.overflowY) && (r.bottom > b.bottom + 3 || r.top < b.top - 3);
        if (cutX || cutY) return (cutX && s.textOverflow === 'ellipsis') || s.webkitLineClamp !== 'none' ? 'tronque' : 'coupe';
        if (s.position === 'fixed') break;
      }
      if (x && (r.right > innerWidth + 1 || r.left < -1)) return 'hors-ecran';
      return undefined;
    };

    const texts: { el: Element; r: DOMRect; text: string }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement!;
      const text = n.textContent!.trim();
      if (!text || /^(SCRIPT|STYLE|OPTION|TITLE)$/.test(el.tagName) || hidden(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const short = text.slice(0, 40);
      if (/\b(unavailable|unknown|undefined|NaN|null)\b|\[object/i.test(text)) out.push({ kind: 'mot', what: short, where: where(el) });
      const cut = clipped(el, r);
      if (cut === 'tronque') {
        // Raccourci : le texte entier doit se lire ailleurs (infobulle, nom annoncé, fiche).
        const full = el.closest('[title],[aria-label]');
        const said = `${full?.getAttribute('title') ?? ''} ${full?.getAttribute('aria-label') ?? ''}`;
        if (!said.includes(text)) out.push({ kind: cut, what: short, where: where(el) });
      } else if (cut) out.push({ kind: cut, what: short, where: where(el) });
      else texts.push({ el, r, text: short });
    }

    for (const el of document.querySelectorAll('button,a[href],input,select,[role=button],[role=switch],[role=slider]')) {
      const r = el.getBoundingClientRect();
      if (hidden(el) || r.width < 4 || r.height < 4) continue;
      const cut = clipped(el, r);
      if (cut) out.push({ kind: cut, what: `[${el.getAttribute('aria-label') ?? el.textContent!.trim().slice(0, 30)}]`, where: where(el) });
    }

    const seen = texts.filter(t => t.r.bottom > 0 && t.r.top < innerHeight && t.r.right > 0 && t.r.left < innerWidth);
    const opaque = (e: Element) => {
      const s = getComputedStyle(e);
      const alpha = /rgba?\([^)]*[,/]\s*([\d.]+)\)$/.exec(s.backgroundColor)?.[1];
      return (
        s.backgroundImage !== 'none' ||
        /^(IMG|VIDEO|CANVAS)$/.test(e.tagName) ||
        (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && Number(alpha ?? 1) > 0.5)
      );
    };
    for (let i = 0; i < seen.length; i++)
      for (let j = i + 1; j < seen.length; j++) {
        const [a, b] = [seen[i], seen[j]];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const [l, rt] = [Math.max(a.r.left, b.r.left), Math.min(a.r.right, b.r.right)];
        const [t, bt] = [Math.max(a.r.top, b.r.top), Math.min(a.r.bottom, b.r.bottom)];
        // Les interlignes se touchent sans que les lettres se croisent.
        if (rt - l < 4 || bt - t < 6) continue;
        const stack = document.elementsFromPoint((l + rt) / 2, (t + bt) / 2);
        const [ia, ib] = [stack.indexOf(a.el), stack.indexOf(b.el)].sort((m, n) => m - n);
        if (ia < 0 || stack.slice(ia, ib).some(opaque)) continue;
        out.push({ kind: 'superpose', what: `${a.text} | ${b.text}`, where: where(a.el) });
      }
    // Un texte posé à cheval sur la boîte d'un bloc voisin (un remplissage voulu est, lui, en absolu).
    for (const t of seen)
      for (const y of [t.r.top + 4, t.r.bottom - 4]) {
        const stack = document.elementsFromPoint((t.r.left + t.r.right) / 2, y);
        const at = stack.indexOf(t.el);
        const under = at < 0 ? undefined : stack.slice(at + 1).find(opaque);
        if (!under || under.contains(t.el) || getComputedStyle(under).position === 'absolute') continue;
        // La zone tactile invisible (`::after`) d'un bouton dépasse sa boîte sans rien couvrir.
        if (y > under.getBoundingClientRect().bottom || y < under.getBoundingClientRect().top) continue;
        out.push({ kind: 'superpose', what: `${t.text} | bloc voisin`, where: where(t.el) });
        break;
      }
    style.remove();
    return out;
  });
}
