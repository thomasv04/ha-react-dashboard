/**
 * Mesure de lisibilité et d'accès, dans la page : tailles de texte, contrastes, cibles.
 * Le fond d'un texte est ce qui est peint sous son centre, pas la couleur déclarée :
 * une tuile posée sur un remplissage voisin compte pour ce qu'on voit.
 */
import type { Page } from '@playwright/test';

export interface Defect {
  kind: 'taille' | 'contraste' | 'icone' | 'champ' | 'cible' | 'ecart';
  value: number;
  what: string;
  where: string;
}

export function audit(page: Page): Promise<Defect[]> {
  return page.evaluate(() => {
    type RGBA = [number, number, number, number];
    const out: { kind: Defect['kind']; value: number; what: string; where: string }[] = [];
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const cache = new Map<string, RGBA>();
    const rgba = (color: string): RGBA => {
      let c = cache.get(color);
      if (!c) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        c = [d[0], d[1], d[2], d[3] / 255];
        cache.set(color, c);
      }
      return c;
    };
    const over = (a: RGBA, b: RGBA): RGBA => [0, 1, 2].map(i => a[i] * a[3] + b[i] * (1 - a[3])).concat(1) as RGBA;
    const lum = (c: RGBA) => {
      const [r, g, b] = [c[0], c[1], c[2]].map(v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: RGBA, b: RGBA) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
      return (x + 0.05) / (y + 0.05);
    };
    const opacity = (el: Element | null) => {
      let o = 1;
      for (; el; el = el.parentElement) o *= Number(getComputedStyle(el).opacity);
      return o;
    };
    // Les calques sans souris comptent aussi dans ce qui est peint.
    const style = document.createElement('style');
    style.textContent = '*{pointer-events:auto!important}';
    document.head.append(style);

    /** Couleur peinte sous (x, y), sans `self` ; `null` si l'élément est caché ou posé sur une image. */
    const paint = (self: Element, x: number, y: number, skipSelf = false): RGBA | null => {
      const stack = document.elementsFromPoint(x, y);
      const at = stack.findIndex(e => e === self || self.contains(e));
      if (at < 0) return null;
      // Recouvert par autre chose que ses propres ancêtres.
      for (const e of stack.slice(0, at))
        if (!e.contains(self) && rgba(getComputedStyle(e).backgroundColor)[3] * opacity(e) > 0.5) return null;
      const layers: RGBA[] = [];
      for (const e of stack.slice(at)) {
        if (e !== self && self.contains(e)) continue;
        if (e === self && skipSelf) continue;
        const s = getComputedStyle(e);
        if (/^(IMG|VIDEO|CANVAS)$/.test(e.tagName) || s.backgroundImage !== 'none') return null;
        const c = [...rgba(s.backgroundColor)] as RGBA;
        c[3] *= opacity(e);
        if (c[3] > 0) layers.push(c);
        if (c[3] >= 0.999) break;
      }
      return layers.reduceRight<RGBA>((base, c) => over(c, base), [255, 255, 255, 1]);
    };

    const owner = (el: Element) => {
      const names: string[] = [];
      const key = Object.keys(el).find(k => k.startsWith('__reactFiber'));
      let f = key ? (el as unknown as Record<string, { _debugOwner?: unknown }>)[key] : null;
      while (f && names.length < 3) {
        const o = f._debugOwner as { type?: { name?: string; displayName?: string; render?: { name?: string } } } | undefined;
        if (!o) break;
        const n = o.type?.displayName || o.type?.name || o.type?.render?.name;
        if (n) names.push(n);
        f = o as never;
      }
      return `${names.join('<')} ${el.tagName.toLowerCase()} ${(el.getAttribute('class') ?? '').slice(0, 110)}`;
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      return el.checkVisibility({ visibilityProperty: true }) && opacity(el) > 0.02;
    };
    const disabled = (el: Element) => !!el.closest(':disabled,[aria-disabled=true],[inert]');
    const name = (el: Element) =>
      (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.getAttribute('title') || '')
        .trim()
        .slice(0, 40);
    const seen = new Set<Element>();
    const all = [...document.querySelectorAll('body *')];

    for (const el of all) {
      if (!visible(el) || el.closest('style,script')) continue;
      const s = getComputedStyle(el);
      const text = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent!.trim());
      const field = el.matches(
        'input:not([type=range],[type=checkbox],[type=radio],[type=color],[type=file],[type=hidden]),textarea,select'
      );
      if (text.length || (field && !el.matches('select'))) {
        const svgScale = el instanceof SVGElement && el.ownerSVGElement ? ((el as SVGGraphicsElement).getScreenCTM()?.a ?? 1) : 1;
        const size = parseFloat(s.fontSize) * svgScale;
        if (size < 11.99) out.push({ kind: 'taille', value: +size.toFixed(1), what: name(el), where: owner(el) });
        if (disabled(el)) continue;
        let r = el.getBoundingClientRect();
        if (text.length) {
          const range = document.createRange();
          range.selectNodeContents(text[0]);
          r = range.getClientRects()[0] ?? r;
        }
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const bg = paint(el, x, y);
        if (bg) {
          const empty = field && !(el as HTMLInputElement).value;
          const ps = empty ? getComputedStyle(el, '::placeholder') : s;
          const ink = [...rgba(el instanceof SVGElement ? s.fill : ps.color)] as RGBA;
          ink[3] *= opacity(el) * (empty ? Number(ps.opacity) : 1);
          const c = contrast(over(ink, bg), bg);
          const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
          if (c < (large ? 3 : 4.5) - 0.01) out.push({ kind: 'contraste', value: +c.toFixed(2), what: name(el), where: owner(el) });
        }
      }
      if (el.tagName === 'svg' && !disabled(el) && el.getBoundingClientRect().width <= 80) {
        const r = el.getBoundingClientRect();
        const x = r.x + r.width / 2;
        const y = r.y + r.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const shape = el.querySelector('path,circle,rect,line,polyline,polygon') ?? el;
        const ss = getComputedStyle(shape);
        const color = ss.stroke !== 'none' ? ss.stroke : ss.fill;
        const bg = paint(el, x, y);
        if (bg && color !== 'none' && !color.startsWith('url')) {
          const ink = [...rgba(color)] as RGBA;
          ink[3] *= opacity(el);
          const c = contrast(over(ink, bg), bg);
          if (c < 2.99)
            out.push({ kind: 'icone', value: +c.toFixed(2), what: name(el.closest('button,a,[role=button]') ?? el), where: owner(el) });
        }
      }
      if (field && !disabled(el)) {
        // Le contour ou le remplissage du champ, le sien ou celui de son enveloppe, contre ce qui l'entoure.
        let best = 0;
        for (let box: Element | null = el, i = 0; box && i < 3; box = box.parentElement, i++) {
          const r = box.getBoundingClientRect();
          if (r.height > 80 && box !== el) break;
          const outer = box.parentElement && paint(box, r.x + r.width / 2, r.y + r.height / 2, true);
          if (!outer) continue;
          const bs = getComputedStyle(box);
          const fill = [...rgba(bs.backgroundColor)] as RGBA;
          best = Math.max(best, contrast(over(fill, outer), outer));
          if (parseFloat(bs.borderBottomWidth) > 0) best = Math.max(best, contrast(over(rgba(bs.borderBottomColor), outer), outer));
          if (bs.boxShadow !== 'none') {
            const m = bs.boxShadow.match(/(?:rgba?|oklab|color|oklch)\([^)]*\)|#\w+/g) ?? [];
            for (const c of m) if (/0px 0px 0px [1-9]/.test(bs.boxShadow)) best = Math.max(best, contrast(over(rgba(c), outer), outer));
          }
        }
        if (best && best < 2.99) out.push({ kind: 'champ', value: +best.toFixed(2), what: name(el), where: owner(el) });
      }
    }

    style.remove();
    // Cibles : la zone tactile compte `::after` (.touch-target) et l'étiquette qui entoure un champ.
    const CLICK =
      'button,a[href],select,textarea,input:not([type=hidden],[type=file]),[role=button],[role=switch],[role=tab],[role=checkbox],[role=radio],[role=option],[role=menuitem],[role=slider]';
    const boxes: { el: Element; r: DOMRect }[] = [];
    for (const el of document.querySelectorAll(CLICK)) {
      if (!el.checkVisibility({ visibilityProperty: true }) || disabled(el)) continue;
      const hit = el.matches('input') ? (el.closest('label') ?? el) : el;
      if (seen.has(hit)) continue;
      seen.add(hit);
      let r = hit.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const top = document.elementFromPoint(cx, cy);
      if (!top || !(hit.contains(top) || top.contains(hit))) continue;
      const a = getComputedStyle(hit, '::after');
      if (a.content !== 'none' && a.position === 'absolute') {
        const w = Math.max(r.width, parseFloat(a.width) || 0);
        const h = Math.max(r.height, parseFloat(a.height) || 0);
        r = new DOMRect(cx - w / 2, cy - h / 2, w, h);
      }
      boxes.push({ el: hit, r });
      const min = Math.min(r.width, r.height);
      if (min < 43.5)
        out.push({
          kind: 'cible',
          value: +min.toFixed(0),
          what: `${name(hit)} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`,
          where: owner(hit),
        });
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const dx = Math.max(a.r.left - b.r.right, b.r.left - a.r.right);
        const dy = Math.max(a.r.top - b.r.bottom, b.r.top - a.r.bottom);
        const gap = Math.max(dx, dy);
        if (gap < 7.5 && gap > -44)
          out.push({ kind: 'ecart', value: +gap.toFixed(0), what: `${name(a.el)} | ${name(b.el)}`, where: owner(b.el) });
      }
    return out;
  });
}
