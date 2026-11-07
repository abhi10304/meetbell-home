// In-page accessibility measurements for bin/site-audit.js, evaluated into a
// real Chrome page over CDP. Own code, no dependencies (first written for the
// 2026-10 accessibility audit of the panel and the site). Exposes window.__a11y.
(function () {
  if (window.__a11y) return;
  function parseColor(s) {
    if (!s) return null;
    s = String(s).trim();
    if (s === 'transparent') return [0, 0, 0, 0];
    let m = s.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    m = s.match(/^color\(srgb\s+([^)]+)\)$/);
    if (m) {
      const parts = m[1].split('/');
      const c = parts[0].trim().split(/\s+/).map(Number);
      const a = parts[1] != null ? Number(parts[1].trim()) : 1;
      return [c[0] * 255, c[1] * 255, c[2] * 255, a];
    }
    // Fallback: let the browser resolve it on a scratch element.
    const probe = document.createElement('span');
    probe.style.color = s;
    document.body.appendChild(probe);
    const r = getComputedStyle(probe).color;
    probe.remove();
    if (r === s) return null;
    return parseColor(r);
  }
  function over(top, bottom) {
    const a = top[3] + bottom[3] * (1 - top[3]);
    if (a === 0) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat([a]);
  }
  function lum(c) {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  }
  function ratio(a, b) {
    const la = lum(a), lb = lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  // The colour painted behind `el`: every ancestor's background composited
  // over the canvas. `image` is true when a background-image (gradient) is in
  // the stack, so the value is an approximation from its base colour.
  function bgOf(el) {
    const chain = [];
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n);
    const rootBg = parseColor(getComputedStyle(document.documentElement).backgroundColor);
    let base = [255, 255, 255, 1];
    let image = false;
    for (let i = chain.length - 1; i >= 0; i--) {
      const cs = getComputedStyle(chain[i]);
      const c = parseColor(cs.backgroundColor);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') image = true;
      if (c && c[3] > 0) base = over(c, base);
    }
    void rootBg;
    return { color: base, image };
  }
  function opacityOf(el) {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  }
  function hex(c) {
    return '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  }
  function desc(el) {
    if (!el || el.nodeType !== 1) return String(el);
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).slice(0, 3);
    if (cls.length) s += '.' + cls.join('.');
    for (const a of ['data-filter', 'data-card-id', 'data-compose-tab', 'role', 'data-export', 'data-tour']) if (el.hasAttribute(a)) s += `[${a}=${el.getAttribute(a)}]`;
    return s;
  }
  function path(el) {
    const parts = [];
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 4; n = n.parentElement, i++) parts.unshift(desc(n));
    return parts.join(' > ');
  }
  function visible(el) {
    if (!el || !el.isConnected) return false;
    if (el.checkVisibility && !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    return true;
  }
  function srOnly(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.clip && cs.clip !== 'auto' && cs.position === 'absolute') return true;
      if (cs.clipPath && cs.clipPath.startsWith('inset(50%')) return true;
    }
    return false;
  }
  function isLarge(cs) {
    const px = parseFloat(cs.fontSize);
    const w = Number(cs.fontWeight) || 400;
    return px >= 24 || (px >= 18.66 && w >= 700);
  }
  function disabledCtl(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.disabled || n.getAttribute('aria-disabled') === 'true') return true;
    }
    return false;
  }
  function textScan(root = document.body) {
    const out = [];
    const seen = new Set();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let t;
    while ((t = walker.nextNode())) {
      const text = t.nodeValue.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const el = t.parentElement;
      if (!el || seen.has(el)) continue;
      seen.add(el);
      if (['SCRIPT', 'STYLE', 'TEMPLATE', 'OPTION', 'TITLE'].includes(el.tagName)) continue;
      if (!visible(el) || srOnly(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden') continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      const rr = range.getBoundingClientRect();
      if (rr.width < 1 || rr.height < 1) continue;
      const fg0 = parseColor(cs.color);
      if (!fg0) continue;
      const op = opacityOf(el);
      if (op < 0.05) continue;
      const bg = bgOf(el);
      const fg = over([fg0[0], fg0[1], fg0[2], fg0[3] * op], bg.color);
      const r = ratio(fg, bg.color);
      const need = isLarge(cs) ? 3 : 4.5;
      out.push({ el: path(el), text: text.slice(0, 60), fg: hex(fg), bg: hex(bg.color), ratio: Math.round(r * 100) / 100, need, size: cs.fontSize, weight: cs.fontWeight, approx: bg.image, disabled: disabledCtl(el), opacity: Math.round(op * 100) / 100 });
    }
    return out;
  }
  function placeholderScan(root = document.body) {
    const out = [];
    root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((el) => {
      if (!visible(el) || el.value) return;
      const c = parseColor(getComputedStyle(el, '::placeholder').color);
      if (!c) return;
      const bg = bgOf(el);
      const fg = over([c[0], c[1], c[2], c[3] * opacityOf(el)], bg.color);
      out.push({ el: path(el), text: el.placeholder.slice(0, 50), fg: hex(fg), bg: hex(bg.color), ratio: Math.round(ratio(fg, bg.color) * 100) / 100, need: 4.5 });
    });
    return out;
  }
  // 1.4.11: a form control's edge (border, or its own fill) against what is
  // around it; an icon's stroke (currentColor) against its background.
  function uiScan(root = document.body) {
    const out = [];
    root.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), select, textarea').forEach((el) => {
      if (!visible(el)) return;
      const cs = getComputedStyle(el);
      const outer = bgOf(el.parentElement).color;
      const own = parseColor(cs.backgroundColor) || [0, 0, 0, 0];
      const fill = over(own, outer);
      const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({ w: parseFloat(cs['border' + s + 'Width']), c: parseColor(cs['border' + s + 'Color']) }));
      let best = ratio(fill, outer);
      for (const s of sides) if (s.w >= 1 && s.c) best = Math.max(best, ratio(over(s.c, outer), outer));
      out.push({ el: path(el), kind: 'control-edge', ratio: Math.round(best * 100) / 100, need: 3, border: sides[0].c ? hex(over(sides[0].c, outer)) : null, outer: hex(outer), disabled: disabledCtl(el) });
    });
    root.querySelectorAll('svg').forEach((svg) => {
      if (!visible(svg)) return;
      const host = svg.closest('button, a, [role=button], [role=tab], summary, .stat-icon, .log-link');
      if (!host) return;
      const cs = getComputedStyle(svg);
      const c = parseColor(cs.color);
      if (!c) return;
      const bg = bgOf(svg.parentElement);
      const fg = over([c[0], c[1], c[2], c[3] * opacityOf(svg)], bg.color);
      // icon with a text label beside it is decorative; only icon-only controls need 3:1
      const label = (host.innerText || '').trim();
      out.push({ el: path(svg.parentElement), kind: label ? 'icon-with-text' : 'icon-only', ratio: Math.round(ratio(fg, bg.color) * 100) / 100, need: label ? 0 : 3, fg: hex(fg), bg: hex(bg.color), disabled: disabledCtl(host) });
    });
    return out;
  }
  const TARGET_SEL = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=menuitem], [role=treeitem], [role=checkbox], [role=switch], [tabindex]:not([tabindex="-1"])';
  function targets(root = document.body) {
    return Array.from(root.querySelectorAll(TARGET_SEL)).filter((el) => visible(el) && getComputedStyle(el).visibility !== 'hidden' && !srOnly(el) && Number(getComputedStyle(el).opacity) > 0.05 && getComputedStyle(el).pointerEvents !== 'none');
  }
  function inlineInText(el) {
    const cs = getComputedStyle(el);
    if (!cs.display.startsWith('inline') || cs.display === 'inline-flex' || cs.display === 'inline-block') return false;
    const p = el.parentElement;
    if (!p) return false;
    const own = (el.innerText || '').trim();
    const all = (p.innerText || '').trim();
    return all.length > own.length + 10;
  }
  function targetScan(root = document.body) {
    const list = targets(root);
    const rects = list.map((el) => el.getBoundingClientRect());
    const out = [];
    list.forEach((el, i) => {
      const r = rects[i];
      // a native checkbox or radio inside a <label>: the label is the target
      let w = r.width, h = r.height;
      if ((el.type === 'checkbox' || el.type === 'radio') && el.closest('label')) {
        const lr = el.closest('label').getBoundingClientRect();
        w = Math.max(w, lr.width);
        h = Math.max(h, lr.height);
      }
      if (el.tagName === 'INPUT' && el.closest('label') && !(el.type === 'checkbox' || el.type === 'radio')) return;
      if (w >= 24 && h >= 24) return;
      if (inlineInText(el)) return;
      // spacing exception: a 24px circle on its centre touches no other target
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let clash = null;
      for (let j = 0; j < list.length; j++) {
        if (j === i) continue;
        const o = rects[j];
        if (list[j].contains(el) || el.contains(list[j])) {
          // a small target nested inside a bigger one (snooze inside chip)
          if (list[j].contains(el)) { clash = desc(list[j]) + ' (encloses it)'; break; }
          continue;
        }
        const nx = Math.max(o.left, Math.min(cx, o.right));
        const ny = Math.max(o.top, Math.min(cy, o.bottom));
        if (Math.hypot(nx - cx, ny - cy) < 12) { clash = desc(list[j]); break; }
        const ow = o.width, oh = o.height;
        if (ow < 24 || oh < 24) {
          const ox = o.left + ow / 2, oy = o.top + oh / 2;
          if (Math.hypot(ox - cx, oy - cy) < 24) { clash = desc(list[j]) + ' (both small)'; break; }
        }
      }
      out.push({ el: path(el), w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10, clash, name: (el.getAttribute('aria-label') || el.innerText || el.title || '').trim().slice(0, 40) });
    });
    return out;
  }
  function focusInfo() {
    const el = document.activeElement;
    if (!el || el === document.body) return { el: 'body' };
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const bgParent = bgOf(el.parentElement || el).color;
    const oc = parseColor(cs.outlineColor);
    const ow = parseFloat(cs.outlineWidth) || 0;
    const hasOutline = cs.outlineStyle !== 'none' && ow > 0 && oc && oc[3] > 0;
    const shadow = cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow : null;
    let outlineRatio = null;
    if (hasOutline) outlineRatio = Math.round(ratio(over(oc, bgParent), bgParent) * 100) / 100;
    // obscured: sample five points; count the ones that hit the element itself
    const pts = [[0.5, 0.5], [0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]];
    let hits = 0, coveredBy = null;
    for (const [fx, fy] of pts) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      if (top && (top === el || el.contains(top) || top.contains(el))) hits++;
      else if (top && !coveredBy) coveredBy = desc(top);
    }
    const inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    return {
      el: path(el),
      name: (el.getAttribute('aria-label') || el.innerText || el.value || el.title || '').trim().slice(0, 50),
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      outline: hasOutline ? `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset}` : null,
      outlineRatio,
      shadow,
      opacity: opacityOf(el),
      visibleNow: visible(el),
      inView,
      hits,
      coveredBy
    };
  }
  function overflowScan() {
    const vw = document.documentElement.clientWidth;
    const out = { docScrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, vw, wide: [] };
    document.querySelectorAll('body *').forEach((el) => {
      if (!visible(el)) return;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) {
        // only report the outermost offender
        const p = el.parentElement;
        if (p) {
          const pr = p.getBoundingClientRect();
          if (pr.right > vw + 1 || pr.left < -1) return;
        }
        // inside a horizontally scrolling box (intended): skip
        for (let n = el.parentElement; n; n = n.parentElement) {
          const cs = getComputedStyle(n);
          if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) && n !== document.body && n !== document.documentElement) return;
        }
        out.wide.push({ el: path(el), left: Math.round(r.left), right: Math.round(r.right) });
      }
    });
    out.wide = out.wide.slice(0, 25);
    return out;
  }
  // Text cut off: overflow hidden/ellipsis where the content is bigger than the box.
  function clipScan(root = document.body) {
    const out = [];
    root.querySelectorAll('*').forEach((el) => {
      if (!visible(el)) return;
      if (!(el.innerText || '').trim()) return;
      if (['INPUT', 'TEXTAREA', 'SELECT', 'svg'].includes(el.tagName)) return;
      const cs = getComputedStyle(el);
      const hidX = /(hidden|clip)/.test(cs.overflowX);
      const hidY = /(hidden|clip)/.test(cs.overflowY);
      if (!hidX && !hidY) return;
      if (srOnly(el)) return;
      const cutX = hidX && el.scrollWidth > el.clientWidth + 2;
      const cutY = hidY && el.scrollHeight > el.clientHeight + 2;
      if (cutX || cutY) out.push({ el: path(el), text: (el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 50), cutX, cutY, ellipsis: cs.textOverflow === 'ellipsis', sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight });
    });
    return out;
  }
  function addTextSpacing() {
    let s = document.getElementById('__ts');
    if (s) return;
    s = document.createElement('style');
    s.id = '__ts';
    s.textContent = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
    document.head.appendChild(s);
  }
  function removeTextSpacing() {
    const s = document.getElementById('__ts');
    if (s) s.remove();
  }
  function headings() {
    return Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')).filter(visible).map((h) => `${h.tagName}${h.getAttribute('aria-level') ? ':' + h.getAttribute('aria-level') : ''} ${h.textContent.trim().slice(0, 50)}`);
  }
  function animations() {
    return document.getAnimations().map((a) => {
      const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {};
      const target = a.effect && a.effect.target;
      return { name: a.animationName || a.transitionProperty || a.constructor.name, target: target ? desc(target) : null, duration: t.duration, iterations: t.iterations, playState: a.playState };
    });
  }
  window.__a11y = { textScan, placeholderScan, uiScan, targetScan, focusInfo, overflowScan, clipScan, addTextSpacing, removeTextSpacing, headings, animations, ratio, parseColor, bgOf, desc, path, visible };
})();
