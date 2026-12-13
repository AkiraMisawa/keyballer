// The keymap view model: what to draw for one layer of a view file.
// The view file is written by the build (scripts/keyballer_view.py).

import { LocalizedError, translate, type Lang } from '../i18n/core';
import {
  ballModeWord,
  basicLegend,
  isLayerFunction,
  layerActionWord,
  modMask,
  MOD_FUNCTIONS,
  MOD_TAPS,
  modifierKey,
  modsWord,
  NO_ACTION,
  shiftedBase,
  TRANSPARENT,
  withMods,
  wordedLegend,
  type Layout,
  type Mod,
  type Os,
} from './keycodes';

export interface ViewKey {
  index: number;
  matrix: [number, number];
  present: boolean;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  rx?: number;
  ry?: number;
}

export interface ViewLayer {
  name: string | null;
  ball: string | null;
  keys: string[];
}

export interface ViewCombo {
  /** The combo's name: its key array in keymap.c (edited QMK views), or its node in a ZMK .keymap file. */
  name?: string;
  keys: string[];
  positions: (number | null)[];
  output: string;
  line: number;
  /** A ZMK combo's `layers`: it fires only when the highest active layer is one of them. Without, on every layer. */
  layers?: number[];
}

/**
 * What the configuration says about a keycode (keyballer.json views[...].labels): a name in each
 * language for one the app cannot know, and, for one that the keymap's code makes do something
 * else on one OS, the keycode whose legend it gets there ("ALT_T(KC_Q)": { mac: "LGUI_T(KC_Q)" }).
 */
export interface Label {
  en?: string;
  ja?: string;
  mac?: string;
  windows?: string;
}

export interface ViewFile {
  schema: 1;
  layout: string;
  keys: ViewKey[];
  balls: { x: number; y: number; d: number }[];
  layers: ViewLayer[];
  labels: Record<string, Label>;
  defines: Record<string, string>;
  combos: ViewCombo[];
  code: Record<string, number[]>;
  keyboard?: string;
  keymap?: string;
  /** Where keymap.c is: its path, and the repository and commit it was built from. */
  source?: { path: string; repository?: string; commit?: string };
  /**
   * What a ZMK build was made from, for the editor (scripts/zmk_view.py, build_zmk.py): the .keymap
   * file with its SHA-256, and every layer node with the behaviour each binding refers to.
   */
  zmk?: {
    keymap?: { path: string; sha256: string };
    layers?: { node: string; status?: string; refs: string[] }[];
  };
}

/** How legends are written. It changes the labels only, never the firmware. */
export interface Display {
  lang: Lang;
  os: Os;
  layout: Layout;
}

/** Centre: tap; bottom: hold; top: a second line such as the shifted character. */
export interface Legend {
  tap: string;
  hold?: string;
  top?: string;
}

export type KeyKind = 'normal' | 'modifier' | 'layer' | 'transparent' | 'none' | 'unknown';

export interface DrawnKey {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  rx: number;
  ry: number;
  /** The key's centre on the drawing, after rotation. */
  cx: number;
  cy: number;
  /** The keycode as written in the keymap. */
  keycode: string;
  kind: KeyKind;
  legend: Legend;
  /** The layer a layer key reaches. */
  target?: number;
  /** For a transparent key: what the base layer has there. */
  fallsTo?: Legend;
  /** Held to reach the layer being drawn. */
  held: boolean;
  /** Lines of the keymap source that change what this key does. */
  code?: number[];
}

export interface DrawnBall {
  x: number;
  y: number;
  d: number;
  /** What the ball does on this layer, when the configuration says. */
  mode?: string;
}

export interface DrawnCombo {
  positions: number[];
  output: Legend;
  line: number;
}

export interface DrawnLayer {
  keys: DrawnKey[];
  balls: DrawnBall[];
  combos: DrawnCombo[];
}

/**
 * Whether a combo fires on this layer. QMK's combos fire from the base layer's keys
 * (COMBO_ONLY_FROM_LAYER 0), so they are drawn there. A ZMK combo is a set of positions that fires
 * on its `layers`, or on every layer without them (app/src/combo.c, combo_active_on_layer).
 */
export function comboFiresOn(view: ViewFile, combo: ViewCombo, layer: number): boolean {
  if (!view.zmk) return layer === 0;
  return !combo.layers?.length || combo.layers.includes(layer);
}

/**
 * The layers typed for a combo (`combo layers 3 0 2`): `all` for every layer (null), or layer
 * numbers from the tabs, by spaces or commas; undefined when it is neither.
 */
export function parseLayerList(text: string, count: number): number[] | null | undefined {
  const typed = text.trim().toLowerCase();
  if (typed === 'all') return null;
  const words = typed.split(/[\s,]+/).filter(Boolean);
  if (words.length === 0 || !words.every((w) => /^(0|[1-9][0-9]?)$/.test(w) && Number(w) < count)) return undefined;
  return [...new Set(words.map(Number))].sort((a, b) => a - b);
}

/** ZMK keeps a combo's layers as bits of 32. */
const isLayerList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((l) => Number.isInteger(l) && l >= 0 && l < 32);

/** A combo as the screen reads one: its keys, positions and output. */
function isCombo(value: unknown): value is ViewCombo {
  const c = value as Partial<ViewCombo> | null;
  return (
    !!c &&
    typeof c === 'object' &&
    Array.isArray(c.keys) &&
    c.keys.every((k) => typeof k === 'string') &&
    Array.isArray(c.positions) &&
    c.positions.every((p) => p === null || Number.isInteger(p)) &&
    typeof c.output === 'string'
  );
}

/** Checks the shape of a fetched view file; throws a readable error when it is not one. */
export function parseView(value: unknown): ViewFile {
  const v = value as Partial<ViewFile> | null;
  if (!v || v.schema !== 1 || !Array.isArray(v.keys) || !Array.isArray(v.layers) || v.layers.length === 0) {
    throw new LocalizedError('keymap.err.format');
  }
  return {
    ...v,
    balls: v.balls ?? [],
    labels: v.labels ?? {},
    defines: v.defines ?? {},
    combos: (Array.isArray(v.combos) ? v.combos : []).filter(isCombo).map(({ layers, ...c }) => (isLayerList(layers) ? { ...c, layers } : c)),
    code: v.code ?? {},
  } as ViewFile;
}

/** A keycode without spaces, as the view file's `code` keys are written. */
const norm = (code: string) => code.replace(/\s+/g, '');

// ---- keycode expressions ------------------------------------------------

interface Expr {
  name: string;
  args: Expr[];
}

/** `LT(3, KC_K)` → { name: 'LT', args: [{ name: '3' }, { name: 'KC_K' }] } */
export function parseKeycode(text: string): Expr {
  let at = 0;
  const s = text.replace(/\s+/g, '');
  const read = (): Expr => {
    const start = at;
    while (at < s.length && s[at] !== '(' && s[at] !== ',' && s[at] !== ')') at++;
    const name = s.slice(start, at);
    const args: Expr[] = [];
    if (s[at] === '(') {
      at++;
      while (at < s.length && s[at] !== ')') {
        args.push(read());
        if (s[at] === ',') at++;
      }
      at++;
    }
    return { name, args };
  };
  return read();
}

// ---- legends --------------------------------------------------------------

interface Context {
  view: ViewFile;
  display: Display;
}

/** A keycode as the firmware's code compares it: through the keymap's #define aliases, without spaces. */
function canonical(view: ViewFile, keycode: string): string {
  let code = norm(keycode);
  for (let depth = 0; depth < 8 && view.defines[code] !== undefined; depth++) code = norm(view.defines[code]);
  return code;
}

/**
 * The keycode a key is drawn as on the display's OS: the one a label gives for that OS, when the
 * keymap's code makes it act as another there, or else the keycode itself. A label on the name
 * written in the keymap comes first, then one on any name for the same keycode (TH_KANA for
 * LALT_T(KC_LNG1)), as `case TH_KANA:` in the code catches both.
 */
function shownAs(view: ViewFile, keycode: string, os: Os): string {
  const code = canonical(view, keycode);
  const same = Object.entries(view.labels).filter(([k]) => canonical(view, k) === code).map(([, l]) => l);
  for (const label of [view.labels[keycode], ...same]) {
    const as = label?.[os];
    if (typeof as === 'string' && as.trim()) return as;
  }
  return keycode;
}

/** Describes a keycode written in the keymap, as it acts on the display's OS. */
function describeKey(keycode: string, ctx: Context): Described {
  return describe(parseKeycode(shownAs(ctx.view, keycode, ctx.display.os)), ctx);
}

/** A layer's configured name, or L<n>. */
export function layerName(view: ViewFile, n: number, lang: Lang): string {
  return view.layers[n]?.name ?? translate(lang, 'legend.layer', { n });
}

/** A layer argument: a number, or an enum name that QMK keeps as written (`_SYM` → SYM). */
function layerArg(ctx: Context, arg: Expr): { target?: number; name: string } {
  const n = Number(arg.name);
  return Number.isInteger(n)
    ? { target: n, name: layerName(ctx.view, n, ctx.display.lang) }
    : { name: arg.name.replace(/^_+/, '') };
}

interface Described {
  kind: KeyKind;
  legend: Legend;
  target?: number;
  /** The layer this key reaches while held. */
  holds?: number;
}

/** Modifiers stacked by functions such as S(), C() and LCA(), and the key inside them. */
function collectMods(expr: Expr): { mods: Mod[]; base: Expr } {
  const mods: Mod[] = [];
  let base = expr;
  while (MOD_FUNCTIONS[base.name] && base.args.length === 1) {
    mods.push(...MOD_FUNCTIONS[base.name]);
    base = base.args[0];
  }
  return { mods, base };
}

function describe(expr: Expr, ctx: Context, depth = 0): Described {
  const { name, args } = expr;
  const { os, layout } = ctx.display;

  if (TRANSPARENT.has(name)) return { kind: 'transparent', legend: { tap: '▽' } };
  if (NO_ACTION.has(name)) return { kind: 'none', legend: { tap: '—' } };

  // A name the configuration gives a label (custom keycodes such as SCRSHOT_AREA). A label may
  // give only the keycode a key acts as on one OS (shownAs), and no name.
  const label = ctx.view.labels[name];
  const named = label?.[ctx.display.lang] ?? label?.en ?? label?.ja;
  if (named && args.length === 0) return { kind: 'normal', legend: { tap: named } };

  const worded = wordedLegend(name, ctx.display.lang);
  if (worded && args.length === 0) return { kind: 'normal', legend: worded };

  // An alias the keymap #defines (TH_EISU → LALT_T(KC_LNG2)).
  const alias = ctx.view.defines[name];
  if (alias && args.length === 0 && depth < 8) return describe(parseKeycode(alias), ctx, depth + 1);

  const mod = modifierKey(name);
  if (mod) return { kind: 'modifier', legend: { tap: modsWord([mod], os) } };

  const basic = basicLegend(name, layout);
  if (basic !== undefined) return { kind: 'normal', legend: { tap: basic } };

  const shifts = shiftedBase(name);
  if (shifts) {
    const ch = basicLegend(shifts, layout, true);
    return { kind: 'normal', legend: { tap: ch ?? withMods(['shift'], basicLegend(shifts, layout) ?? name, os) } };
  }

  if (MOD_FUNCTIONS[name] && args.length === 1) {
    const { mods, base } = collectMods(expr);
    let rest = mods;
    let key = describe(base, ctx, depth + 1).legend.tap;
    if (mods.includes('shift')) {
      const ch = basicLegend(base.name, layout, true);
      if (ch !== undefined) {
        key = ch;
        rest = mods.filter((m) => m !== 'shift');
      }
    }
    return { kind: 'normal', legend: { tap: withMods(rest, key, os) } };
  }

  if (MOD_TAPS[name] && args.length === 1) {
    const tap = describe(args[0], ctx, depth + 1).legend.tap;
    return { kind: 'normal', legend: { tap, hold: modsWord(MOD_TAPS[name], os) } };
  }

  if (name === 'LT' && args.length === 2) {
    const { target, name: layer } = layerArg(ctx, args[0]);
    return {
      kind: 'layer',
      ...(target === undefined ? {} : { target, holds: target }),
      legend: { tap: describe(args[1], ctx, depth + 1).legend.tap, hold: layer },
    };
  }

  if (isLayerFunction(name) && args.length === 1) {
    const { target, name: layer } = layerArg(ctx, args[0]);
    const top = layerActionWord(name, ctx.display.lang);
    const held = name === 'MO' || name === 'TT';
    return {
      kind: 'layer',
      ...(target === undefined ? {} : { target }),
      ...(held && target !== undefined ? { holds: target } : {}),
      legend: top ? { tap: layer, top } : { tap: layer },
    };
  }

  if (name === 'OSM' && args.length === 1) {
    const mods = modMask(args[0].name);
    return {
      kind: 'modifier',
      legend: { tap: modsWord(mods, os), top: translate(ctx.display.lang, 'legend.oneShot') },
    };
  }

  return { kind: 'unknown', legend: { tap: name } };
}

/** The legend one keycode gets on this view's keycaps (for the key picker). */
export function legendOf(view: ViewFile, keycode: string, display: Display): Legend {
  return describeKey(keycode, { view, display }).legend;
}

// ---- drawing ---------------------------------------------------------------

/** A point turned by r degrees (clockwise on screen) about (rx, ry), as KLE rotates keys. */
export function rotate(x: number, y: number, r: number, rx: number, ry: number): [number, number] {
  if (!r) return [x, y];
  const a = (r * Math.PI) / 180;
  const dx = x - rx;
  const dy = y - ry;
  return [rx + dx * Math.cos(a) - dy * Math.sin(a), ry + dx * Math.sin(a) + dy * Math.cos(a)];
}

/**
 * How a layer is reached: the layers under it while it is on (lowest first) and the keys held on
 * them, as positions in the view's key list. A layer no key holds sits on the base layer alone.
 */
function reach(described: Described[][], layer: number): { under: number[]; held: Set<number> } {
  for (let from = 0; from < layer; from++) {
    const keys = described[from]
      .map((d, index) => (d.holds === layer ? index : -1))
      .filter((index) => index >= 0);
    if (keys.length === 0) continue;
    const below = from === 0 ? { under: [], held: new Set<number>() } : reach(described, from);
    return { under: [...below.under, from], held: new Set([...below.held, ...keys]) };
  }
  return { under: layer === 0 ? [] : [0], held: new Set() };
}

export function drawLayer(view: ViewFile, layer: number, display: Display): DrawnLayer {
  const ctx: Context = { view, display };
  const described = view.layers
    .slice(0, layer + 1)
    .map((l) => view.keys.map((k) => describeKey(l.keys[k.index] ?? 'KC_NO', ctx)));
  const { under, held } = reach(described, layer);
  const codes = view.layers[layer]?.keys ?? [];
  const keys: DrawnKey[] = [];
  for (const [at, k] of view.keys.entries()) {
    if (!k.present) continue;
    const keycode = codes[k.index] ?? 'KC_NO';
    const d = described[layer][at];
    // A transparent key does what the highest layer under it does there.
    const below = d.kind === 'transparent'
      ? [...under].reverse().map((l) => described[l][at]).find((x) => x.kind !== 'transparent')
      : undefined;
    const fallsTo = below?.legend;
    const code = view.code[norm(keycode)];
    const [x, y, w, h, r, rx, ry] = [k.x ?? 0, k.y ?? 0, k.w ?? 1, k.h ?? 1, k.r ?? 0, k.rx ?? 0, k.ry ?? 0];
    const [cx, cy] = rotate(x + w / 2, y + h / 2, r, rx, ry);
    keys.push({
      index: k.index,
      x,
      y,
      w,
      h,
      r,
      rx,
      ry,
      cx,
      cy,
      keycode,
      kind: d.kind,
      legend: d.legend,
      held: held.has(at),
      ...(d.target === undefined ? {} : { target: d.target }),
      ...(fallsTo ? { fallsTo } : {}),
      ...(code ? { code } : {}),
    });
  }

  const mode = view.layers[layer]?.ball;
  const balls = view.balls.map((b) => (mode ? { ...b, mode: ballModeWord(mode, display.lang) } : { ...b }));

  const combos: DrawnCombo[] = [];
  for (const c of view.combos) {
    if (!comboFiresOn(view, c, layer) || c.positions.some((p) => p === null)) continue;
    combos.push({
      positions: c.positions as number[],
      output: describeKey(c.output, ctx).legend,
      line: c.line,
    });
  }
  return { keys, balls, combos };
}

export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * The key an arrow press moves to: the nearest key at least half a unit away in
 * that direction, preferring keys straight ahead (sideways distance counts double).
 */
export function nextKey(drawn: DrawnLayer, from: number, direction: Direction): number | null {
  const start = drawn.keys.find((k) => k.index === from);
  if (!start) return null;
  let best: number | null = null;
  let bestScore = Infinity;
  for (const k of drawn.keys) {
    if (k.index === from) continue;
    const dx = k.cx - start.cx;
    const dy = k.cy - start.cy;
    const ahead = direction === 'right' ? dx : direction === 'left' ? -dx : direction === 'down' ? dy : -dy;
    const aside = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (ahead < 0.5) continue;
    const score = ahead + 2 * aside;
    if (score < bestScore) {
      bestScore = score;
      best = k.index;
    }
  }
  return best;
}
