/**
 * Generates dark-mode overrides for the colour utility classes used in src/.
 *
 *   node scripts/generate-dark-css.cjs          -> rewrites the generated block in src/app/globals.css
 *
 * Hand-written rules in globals.css (the "Storefront dark mode" section) win: a class that already
 * has an `html.dark .<class>` rule there is skipped. Everything else is mapped by colour:
 * light backgrounds become dark plum-grey surfaces (tints keep their hue), dark text becomes light,
 * light borders become dark. Saturated mid-tone colours (buttons, plum) are kept as they are.
 * Run it again after adding new colour classes.
 */
const fs = require('fs');
const path = require('path');
const twColors = require('tailwindcss/colors');

const ROOT = path.join(__dirname, '..');
const CSS_FILE = path.join(ROOT, 'src/app/globals.css');
const START = '/* ===== Generated dark mode (scripts/generate-dark-css.cjs) ===== */';
const END = '/* ===== End generated dark mode ===== */';

// ---------- collect classes ----------
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(e.name)) out.push(p);
  }
  return out;
}

const TOKEN =
  /(?<![\w\-:[\]/])((?:(?:hover|focus|focus-visible|focus-within|active|disabled|group-hover|placeholder):)*)(bg|text|border(?:-[lrtbxy])?|ring|divide|outline|fill|stroke|placeholder)-(\[#[0-9a-fA-F]{3,8}\]|white|black|[a-z]+-\d{2,3})(?:\/(\d{1,3}))?(?![\w\-[\]])/g;

const used = new Map(); // className -> {variants, prop, color, alpha}
for (const f of walk(path.join(ROOT, 'src'))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(TOKEN)) {
    const cls = m[0];
    if (used.has(cls)) continue;
    used.set(cls, { variants: m[1] ? m[1].slice(0, -1).split(':') : [], prop: m[2], color: m[3], alpha: m[4] ? Number(m[4]) / 100 : 1 });
  }
}

// ---------- classes that already have hand-written rules ----------
const css = fs.readFileSync(CSS_FILE, 'utf8');
const manual = css.includes(START) ? css.slice(0, css.indexOf(START)) + css.slice(css.indexOf(END) + END.length) : css;
const covered = new Set();
for (const m of manual.matchAll(/html\.dark\s+\.((?:\\.|[\w-])+)/g)) covered.add(m[1].replace(/\\(.)/g, '$1'));

// ---------- colour helpers ----------
function resolve(color) {
  if (color === 'white') return '#ffffff';
  if (color === 'black') return '#000000';
  if (color.startsWith('[#')) return color.slice(1, -1);
  const [name, shade] = color.split('-');
  const v = twColors[name] && twColors[name][shade];
  return typeof v === 'string' && v.startsWith('#') ? v : null;
}
function hexToRgb(hex) {
  let h = hex.slice(1);
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
function rgbToHsl([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [270, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}
function hsl(h, s, l, a) {
  const c = (n) => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 10;
  return a < 1 ? `hsl(${Math.round(h)} ${c(s)}% ${c(l)}% / ${a})` : `hsl(${Math.round(h)} ${c(s)}% ${c(l)}%)`;
}

const NEUTRAL_HUE = 270; // plum-grey neutrals, matching the storefront dark palette

/** Returns the dark-mode colour, or null to keep the light one. */
function mapColor(kind, hex, alpha) {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  const neutral = s < 0.2 || (l > 0.95 && s < 0.6);
  if (kind === 'bg') {
    if (hex.toLowerCase() === '#ffffff') return alpha < 0.85 ? null : hsl(NEUTRAL_HUE, 0.24, 0.12, alpha);
    if (l >= 0.88) return neutral ? hsl(NEUTRAL_HUE, 0.2, 0.12 + (1 - l) * 0.9, alpha) : hsl(h, Math.min(s, 0.55) * 0.55, 0.17 + (1 - l) * 0.5, alpha);
    if (l >= 0.72) return neutral ? hsl(NEUTRAL_HUE, 0.16, 0.24, alpha) : hsl(h, Math.min(s, 0.6) * 0.6, 0.24, alpha);
    return null;
  }
  if (kind === 'text') {
    if (l >= 0.6) return null;
    if (neutral) return hsl(NEUTRAL_HUE, 0.14, Math.min(0.92, 0.93 - l * 0.45), alpha);
    return hsl(h, Math.min(0.85, s), Math.max(0.7, Math.min(0.8, 0.72 + (0.5 - l) * 0.2)), alpha);
  }
  // border / ring / divide / outline
  if (l >= 0.7) return neutral ? hsl(NEUTRAL_HUE, 0.15, 0.25, alpha) : hsl(h, Math.min(s, 0.5) * 0.6, 0.3, alpha);
  if (l < 0.2 && neutral) return hsl(NEUTRAL_HUE, 0.14, 0.85, alpha);
  return null;
}

const esc = (cls) => cls.replace(/[^a-zA-Z0-9_-]/g, (c) => '\\' + c);
const PSEUDO = { hover: ':hover', focus: ':focus', 'focus-visible': ':focus-visible', 'focus-within': ':focus-within', active: ':active', disabled: ':disabled' };

const rules = [];
for (const [cls, t] of [...used.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  if (covered.has(cls)) continue;
  const hex = resolve(t.color);
  if (!hex) continue;
  const kind = t.prop === 'bg' ? 'bg' : ['text', 'fill', 'stroke', 'placeholder'].includes(t.prop) ? 'text' : 'line';
  let value = mapColor(kind, hex, t.alpha);
  const hasState = t.variants.some((v) => PSEUDO[v] || v === 'group-hover');
  // A state colour must still beat the dark base colour on the same element, so keep it explicitly.
  if (!value && hasState) value = t.alpha < 1 ? hsl(...rgbToHsl(hexToRgb(hex)), t.alpha) : hex;
  if (!value) continue;

  let sel = `html.dark .${esc(cls)}`;
  if (t.variants.includes('group-hover')) sel = `html.dark .group:hover .${esc(cls)}`;
  for (const v of t.variants) if (PSEUDO[v]) sel += PSEUDO[v];
  if (t.variants.includes('placeholder') || t.prop === 'placeholder') sel += '::placeholder';

  let decl;
  switch (t.prop) {
    case 'bg': decl = `background-color: ${value}`; break;
    case 'text': case 'placeholder': decl = `color: ${value}`; break;
    case 'fill': decl = `fill: ${value}`; break;
    case 'stroke': decl = `stroke: ${value}`; break;
    case 'ring': decl = `--tw-ring-color: ${value}`; break;
    case 'outline': decl = `outline-color: ${value}`; break;
    case 'divide': sel += ' > :not([hidden]) ~ :not([hidden])'; decl = `border-color: ${value}`; break;
    default: decl = `border-color: ${value}`;
  }
  rules.push(`${sel} { ${decl}; }`);
}

const block = `${START}\n${rules.join('\n')}\n${END}`;
const next = css.includes(START)
  ? css.slice(0, css.indexOf(START)) + block + css.slice(css.indexOf(END) + END.length)
  : css.trimEnd() + '\n\n' + block + '\n';
fs.writeFileSync(CSS_FILE, next);
console.log(`${used.size} colour classes found, ${covered.size} hand-written, ${rules.length} generated rules.`);
