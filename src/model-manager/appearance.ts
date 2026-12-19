/**
 * How one thing drawn in a view looks — an element's placement, a figure, a
 * relationship's line, a line from a note — set on its own core-vis style
 * (`arch-vis:style`): the look of that one diagram object.
 * Each value absent leaves the notation's choice, or la-gram's.
 *
 * | key | core-vis | value |
 * | --- | --- | --- |
 * | `fillColor`, `lineColor`, `fontColor` | `arch-vis:fillColor` … | a CSS colour; its alpha its opacity |
 * | `gradient` | `arch-vis:gradient` (0.7) | `arch-vis:GradientTop`, `GradientLeft`, `GradientRight`, `GradientBottom` |
 * | `iconColor` | `arch-vis:iconColor` (0.7) | a CSS colour: the glyph's |
 * | `lineStyle` | `arch-vis:lineStyle` | a line from a note's: `arch-vis:SolidLine`, `DashedLine`, `DottedLine` |
 * | `sourceDecor`, `targetDecor` | `arch-vis:sourceDecor`, `targetDecor` | a line from a note's ends: `arch-vis:NoDecoration`, `OpenArrowhead`, … |
 * | `shapeType` | `arch-vis:shapeType` | the shape an element's placement is drawn as: one of its notation's alternatives (`arch-vis:alternativeStyle`) |
 * | `renderingMode` | `arch-vis:renderingMode` | `arch-vis:ShapeWithBadge`, `IconCentric`, `ShapeOnly`: the figure an element's placement is drawn as (the Figure tab) |
 * | `lineWidth` | `arch-vis:lineWidth` (0.7) | a positive integer |
 * | `borderStyle` | `arch-vis:borderStyle` | `arch-vis:SolidLine`, `DashedLine`, `DottedLine` |
 * | `fontName` | `arch-vis:fontName` | a font family |
 * | `fontSize` | `arch-vis:fontSize` | a positive integer, in the diagram's units |
 * | `fontStyle` | `arch-vis:fontStyle` (0.7) | `bold`, `italic`, `underline`, separated by spaces |
 * | `textAlignment` | `arch-vis:textAlignment` (0.7) | `arch-vis:AlignLeft`, `AlignCenter`, `AlignRight` |
 * | `textPosition` | `arch-vis:textPosition` (0.7) | `arch-vis:PositionTop`, `PositionMiddle`, `PositionBottom` |
 * | `labelAnchor` | `arch-vis:labelAnchor` (0.7) | where along a line its text sits: `arch-vis:AnchorSource`, `AnchorMiddle`, `AnchorTarget` |
 * | `image` | `arch-vis:image` (0.7) | a picture drawn in a node: an http(s) URL or a `data:image/…` URI, an `xsd:anyURI` |
 * | `imagePosition` | `arch-vis:imagePosition` (0.7) | where: an `arch-vis:IconPlacement` — `TopLeft` … `BottomRight`, or `Fill` |
 * | `iconSymbol` | `arch-vis:iconSymbol` | a placement's own picture in place of its notation's glyph — with `IconCentric`, drawn as the figure; an `xsd:anyURI` as `image` |
 * | `useElementPicture` | `arch-vis:useElementPicture` (0.8) | `true`: its icon is its element's picture for the presentation shown — its badge in box-with-badge, its figure in icon mode; an `xsd:boolean` |
 * | `basedOn` | `arch-vis:basedOn` (0.11) | the style its values are taken from where it sets none — a style set's named style, or its concept's own look — by IRI |
 *
 * ## Looks to share, and a concept's own (core-vis 0.11)
 *
 * `basedOn` is not a value of the look but where the values it does not set come from, so it is one of the
 * {@link STYLE_KEYS} — what a style says — and none of the {@link APPEARANCE_KEYS}, the look's values. A
 * diagram element is drawn with {@link drawnLook}: value by value, its style for the presentation shown, then
 * the style that one is based on; its style for every presentation, then the style that one is based on; its
 * concept's own look for the presentation shown — and, under all of them, its notation.
 *
 * ## A colour's alpha
 *
 * core-vis says a colour is a CSS colour string, its alpha CSS's (0–1), but
 * the ArchiMate converter wrote the exchange format's alpha as it is before
 * core-vis 0.7 said so — a percentage, `rgba(255,247,179,100)` — or out of
 * 255. CSS reads any alpha above 1 as opaque, so {@link cssColour} reads one
 * above 1 as meant: a percentage up to 100, else out of 255. la-gram writes
 * `#rrggbb`, or `#rrggbbaa` when a colour is not opaque, which no reader can
 * take two ways.
 */

import { NAMESPACES } from '../rdf-engine/namespaces.js';

const VIS = NAMESPACES['arch-vis'];

export type TextAlignment = 'left' | 'center' | 'right';
export type TextPosition = 'top' | 'middle' | 'bottom';
export type BorderStyle = 'SolidLine' | 'DashedLine' | 'DottedLine';
/** What an end of a line is drawn with (core-vis's `arch-vis:Decoration`s). */
export type LineDecoration =
  | 'NoDecoration'
  | 'OpenArrowhead'
  | 'ClosedArrowhead'
  | 'HollowArrowhead'
  | 'HollowDiamond'
  | 'FilledDiamond'
  | 'HalfArrowhead'
  | 'CircleDot';
const DECORATION_NAMES: readonly LineDecoration[] = [
  'NoDecoration',
  'OpenArrowhead',
  'ClosedArrowhead',
  'HollowArrowhead',
  'HollowDiamond',
  'FilledDiamond',
  'HalfArrowhead',
  'CircleDot',
];

/** How an element is drawn: a shape with its glyph as a badge, the glyph as the figure, or the shape alone. */
export type FigureMode = 'ShapeWithBadge' | 'IconCentric' | 'ShapeOnly';
/** The side a fill shades from — its colour there, white at the opposite side. */
export type Gradient = 'top' | 'left' | 'right' | 'bottom';
/** Where along a line its text sits: near its source end, at its middle, near its target end. */
export type LabelAnchor = 'source' | 'middle' | 'target';
/** Where a node's picture is drawn: a corner, the middle of a side, its centre — or filling it. */
export type ImagePosition =
  | 'TopLeft'
  | 'TopCenter'
  | 'TopRight'
  | 'MiddleLeft'
  | 'Center'
  | 'MiddleRight'
  | 'BottomLeft'
  | 'BottomCenter'
  | 'BottomRight'
  | 'Fill';
export const IMAGE_POSITIONS: readonly ImagePosition[] = [
  'TopLeft',
  'TopCenter',
  'TopRight',
  'MiddleLeft',
  'Center',
  'MiddleRight',
  'BottomLeft',
  'BottomCenter',
  'BottomRight',
  'Fill',
];

export interface Appearance {
  fillColor?: string;
  /** None when absent: the fill all one colour. */
  gradient?: Gradient;
  lineColor?: string;
  fontColor?: string;
  lineWidth?: number;
  borderStyle?: BorderStyle;
  /** The colour of an element's glyph — its badge, or its icon — drawn as published when absent. */
  iconColor?: string;
  fontName?: string;
  fontSize?: number;
  /** `bold`, `italic`, `underline`, separated by spaces, in that order. */
  fontStyle?: string;
  textAlignment?: TextAlignment;
  textPosition?: TextPosition;
  /** The figure an element's placement is drawn as, in place of its notation's (the Figure tab). */
  renderingMode?: FigureMode;
  /** The shape it is drawn as, by IRI — a figure's, or one of its notation's alternatives (the Figure tab). */
  shapeType?: string;
  /** A line from a note's style — a relationship's is its notation's, which says what it is. */
  lineStyle?: BorderStyle;
  /** What a line from a note is drawn with at its start, and at its end. */
  sourceDecor?: LineDecoration;
  targetDecor?: LineDecoration;
  /** Where along a line its text sits — at its middle when absent; a text moved by hand stays where it was put. */
  labelAnchor?: LabelAnchor;
  /** A picture drawn in a node: an http(s) URL or a `data:image/…` URI. */
  image?: string;
  /** Where the picture is drawn; its top left when absent. */
  imagePosition?: ImagePosition;
  /** A placement's own picture in place of its notation's glyph: with `renderingMode` `IconCentric`, the figure itself. */
  iconSymbol?: string;
  /** Its icon is its element's picture for the presentation shown — its badge, or its figure — followed, not copied (core-vis 0.8). */
  useElementPicture?: boolean;
  /**
   * The style it takes its values from where it sets none, followed as that one changes (core-vis 0.11): a style
   * set's named style, or the look for every presentation of the concept it draws — by IRI. Not a value of the
   * look: in {@link STYLE_KEYS}, not in {@link APPEARANCE_KEYS}.
   */
  basedOn?: string;
}

export type AppearanceKey = keyof Appearance;

/** Changes to an appearance: a value sets it, `null` takes it back to the default, absent leaves it. */
export type AppearanceChanges = { [K in AppearanceKey]?: Appearance[K] | null };

/** A look's values, in the order the Appearance tab lists them — not `basedOn`, which says where they come from. */
export const APPEARANCE_KEYS: readonly AppearanceKey[] = [
  'fillColor',
  'gradient',
  'lineColor',
  'lineWidth',
  'borderStyle',
  'iconColor',
  'textAlignment',
  'textPosition',
  'fontName',
  'fontSize',
  'fontStyle',
  'fontColor',
  'renderingMode',
  'shapeType',
  'lineStyle',
  'sourceDecor',
  'targetDecor',
  'labelAnchor',
  'image',
  'imagePosition',
  'iconSymbol',
  'useElementPicture',
];

/** What a style says: its look's values, and the style it is based on (core-vis 0.11). */
export const STYLE_KEYS: readonly AppearanceKey[] = [...APPEARANCE_KEYS, 'basedOn'];

const ENUMERATIONS = {
  borderStyle: { SolidLine: VIS + 'SolidLine', DashedLine: VIS + 'DashedLine', DottedLine: VIS + 'DottedLine' },
  textAlignment: { left: VIS + 'AlignLeft', center: VIS + 'AlignCenter', right: VIS + 'AlignRight' },
  textPosition: { top: VIS + 'PositionTop', middle: VIS + 'PositionMiddle', bottom: VIS + 'PositionBottom' },
  gradient: { top: VIS + 'GradientTop', left: VIS + 'GradientLeft', right: VIS + 'GradientRight', bottom: VIS + 'GradientBottom' },
  renderingMode: { ShapeWithBadge: VIS + 'ShapeWithBadge', IconCentric: VIS + 'IconCentric', ShapeOnly: VIS + 'ShapeOnly' },
  lineStyle: { SolidLine: VIS + 'SolidLine', DashedLine: VIS + 'DashedLine', DottedLine: VIS + 'DottedLine' },
  sourceDecor: Object.fromEntries(DECORATION_NAMES.map((name) => [name, VIS + name])) as Record<LineDecoration, string>,
  targetDecor: Object.fromEntries(DECORATION_NAMES.map((name) => [name, VIS + name])) as Record<LineDecoration, string>,
  labelAnchor: { source: VIS + 'AnchorSource', middle: VIS + 'AnchorMiddle', target: VIS + 'AnchorTarget' },
  imagePosition: Object.fromEntries(IMAGE_POSITIONS.map((name) => [name, VIS + name])) as Record<ImagePosition, string>,
} as const satisfies Partial<Record<AppearanceKey, Record<string, string>>>;

/** Each key's predicate. */
export const APPEARANCE_PREDICATES: Record<AppearanceKey, string> = {
  fillColor: VIS + 'fillColor',
  gradient: VIS + 'gradient',
  lineColor: VIS + 'lineColor',
  fontColor: VIS + 'fontColor',
  iconColor: VIS + 'iconColor',
  lineWidth: VIS + 'lineWidth',
  borderStyle: VIS + 'borderStyle',
  fontName: VIS + 'fontName',
  fontSize: VIS + 'fontSize',
  fontStyle: VIS + 'fontStyle',
  textAlignment: VIS + 'textAlignment',
  textPosition: VIS + 'textPosition',
  renderingMode: VIS + 'renderingMode',
  shapeType: VIS + 'shapeType',
  lineStyle: VIS + 'lineStyle',
  sourceDecor: VIS + 'sourceDecor',
  targetDecor: VIS + 'targetDecor',
  labelAnchor: VIS + 'labelAnchor',
  image: VIS + 'image',
  imagePosition: VIS + 'imagePosition',
  iconSymbol: VIS + 'iconSymbol',
  useElementPicture: VIS + 'useElementPicture',
  basedOn: VIS + 'basedOn',
};

/** How a value is written: an enumeration's member (an IRI), an integer, a boolean, or a string. */
export function appearanceObject(
  key: AppearanceKey,
  value: NonNullable<Appearance[AppearanceKey]>,
): { iri: string } | { integer: number } | { string: string } | { uri: string } | { boolean: boolean } | undefined {
  if (key === 'useElementPicture') return typeof value === 'boolean' ? { boolean: value } : undefined;
  if (isEnumeration(key)) {
    const iri = (ENUMERATIONS[key] as Record<string, string>)[String(value)];
    return iri ? { iri } : undefined;
  }
  if (key === 'shapeType' || key === 'basedOn') {
    const iri = String(value).trim();
    return /^[a-z][\w+.-]*:/i.test(iri) ? { iri } : undefined;
  }
  if (key === 'lineWidth' || key === 'fontSize') {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 1 ? { integer: n } : undefined;
  }
  if (key === 'fontStyle') {
    const style = fontStyleOf(String(value));
    return style ? { string: style } : undefined;
  }
  if (key === 'image' || key === 'iconSymbol') {
    const uri = imageUri(String(value));
    return uri ? { uri } : undefined;
  }
  const text = String(value).trim();
  return text ? { string: text } : undefined;
}

/** A value as read from a style: `undefined` for what is not one of the key's. */
export function appearanceValue<K extends AppearanceKey>(key: K, term: { termType: string; value: string }): Appearance[K] | undefined {
  const value = term.value.trim();
  if (isEnumeration(key)) {
    const members = ENUMERATIONS[key] as Record<string, string>;
    return Object.keys(members).find((member) => members[member] === value) as Appearance[K] | undefined;
  }
  if (key === 'shapeType' || key === 'basedOn') return (term.termType === 'NamedNode' ? value : undefined) as Appearance[K] | undefined;
  if (key === 'lineWidth' || key === 'fontSize') {
    const n = Number(value);
    return (Number.isFinite(n) && n > 0 ? n : undefined) as Appearance[K] | undefined;
  }
  if (key === 'fontStyle') return fontStyleOf(value) as Appearance[K] | undefined;
  if (key === 'image' || key === 'iconSymbol') return (term.termType === 'Literal' ? imageUri(value) : undefined) as Appearance[K] | undefined;
  if (key === 'useElementPicture') {
    const flag = value === 'true' || value === '1' ? true : value === 'false' || value === '0' ? false : undefined;
    return (term.termType === 'Literal' ? flag : undefined) as Appearance[K] | undefined;
  }
  if (key === 'fillColor' || key === 'lineColor' || key === 'fontColor' || key === 'iconColor') {
    return (value ? cssColour(value) : undefined) as Appearance[K] | undefined;
  }
  return (value || undefined) as Appearance[K] | undefined;
}

function isEnumeration(key: AppearanceKey): key is keyof typeof ENUMERATIONS {
  return key in ENUMERATIONS;
}

/**
 * A picture's address as drawn: an http(s) URL, or a `data:` URI of an image —
 * `undefined` for anything else (a `javascript:` or a `file:` URI, a relative
 * path), which is neither written nor drawn.
 */
export function imageUri(value: string | undefined): string | undefined {
  const uri = value?.trim();
  if (!uri) return undefined;
  if (/^data:image\/[a-z0-9.+-]+[;,]/i.test(uri)) return uri;
  try {
    const url = new URL(uri);
    return url.protocol === 'https:' || url.protocol === 'http:' ? uri : undefined;
  } catch {
    return undefined;
  }
}

const FONT_STYLES = ['bold', 'italic', 'underline'] as const;

/** A font style's keywords, known ones only, in order; `undefined` for plain. */
export function fontStyleOf(style: string | undefined): string | undefined {
  const words = new Set((style ?? '').toLowerCase().split(/\s+/));
  const kept = FONT_STYLES.filter((word) => words.has(word));
  return kept.length > 0 ? kept.join(' ') : undefined;
}

/** Whether a font style has a keyword. */
export function hasFontStyle(style: string | undefined, word: (typeof FONT_STYLES)[number]): boolean {
  return (style ?? '').split(/\s+/).includes(word);
}

// ── Colours ─────────────────────────────────────────────────────────────

/** A colour's red, green and blue (0–255) and alpha (0–1); `undefined` for what la-gram cannot read. */
export function parseColour(colour: string | undefined): { r: number; g: number; b: number; a: number } | undefined {
  const value = colour?.trim().toLowerCase();
  if (!value) return undefined;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
    const byte = (i: number) => parseInt(full.slice(i * 2, i * 2 + 2), 16);
    return { r: byte(0), g: byte(1), b: byte(2), a: full.length === 8 ? round3(byte(3) / 255) : 1 };
  }
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*([\d.]+)\s*(%?)\s*)?\)$/.exec(value);
  if (!rgb) return undefined;
  const channel = (i: number) => Math.min(255, Number(rgb[i]));
  return { r: channel(1), g: channel(2), b: channel(3), a: alphaOf(rgb[4], rgb[5] === '%') };
}

/**
 * An `rgba()` alpha as meant: CSS's 0–1, a percentage — the exchange format's,
 * written as it is, up to 100 — or out of 255 beyond it.
 */
function alphaOf(text: string | undefined, percent: boolean): number {
  if (text === undefined) return 1;
  const n = Number(text);
  if (!Number.isFinite(n)) return 1;
  if (percent) return clamp01(n / 100);
  if (n <= 1) return clamp01(n);
  return clamp01(n <= 100 ? n / 100 : n / 255);
}

/**
 * A colour as CSS should draw it: `#rrggbb`, or `#rrggbbaa` when it is not
 * opaque — its alpha read as meant (see the module's notes). A colour la-gram
 * cannot read (a name: `red`) is kept as it is.
 */
export function cssColour(colour: string): string {
  const parts = parseColour(colour);
  if (!parts) return colour.trim();
  return withAlpha(hexOf(parts), parts.a);
}

/** A colour as `#rrggbb`, what a colour picker shows; `undefined` for what la-gram cannot read. */
export function hexColour(colour: string | undefined): string | undefined {
  const parts = parseColour(colour);
  return parts ? hexOf(parts) : undefined;
}

/** A colour's opacity, 0–1: 1 for an opaque one, or one la-gram cannot read. */
export function colourAlpha(colour: string | undefined): number {
  return parseColour(colour)?.a ?? 1;
}

/** `#rrggbb` at `alpha` (0–1): itself when opaque, else `#rrggbbaa`. */
export function withAlpha(hex: string, alpha: number): string {
  const base = hexColour(hex) ?? hex;
  const a = clamp01(alpha);
  return a >= 1 ? base : `${base}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
}

function hexOf(parts: { r: number; g: number; b: number }): string {
  return `#${[parts.r, parts.g, parts.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Whether two appearances say the same — the style each is based on too. */
export function sameAppearance(a: Appearance | undefined, b: Appearance | undefined): boolean {
  return STYLE_KEYS.every((key) => (a?.[key] ?? undefined) === (b?.[key] ?? undefined));
}

/** The look a style — a notation's, a thing's own — says, from whatever of the keys it has. */
export function lookOf(style: object | undefined): Appearance {
  const look: Record<string, unknown> = {};
  if (!style) return look as Appearance;
  for (const key of APPEARANCE_KEYS) {
    // A notation's shape type is the shape's local name, not a placement's IRI; its icon is its glyph,
    // not a placement's own picture: neither a look to take over — nor whether a placement shows its element's picture.
    if (key === 'shapeType' || key === 'iconSymbol' || key === 'useElementPicture') continue;
    const value = (style as Record<string, unknown>)[key];
    if (value !== undefined && value !== null) look[key] = value;
  }
  return look as Appearance;
}

/** An appearance with nothing set is none — one based on a style says something. */
export function appearanceOrNone(appearance: Appearance): Appearance | undefined {
  return STYLE_KEYS.some((key) => appearance[key] !== undefined) ? appearance : undefined;
}

/** A look's values alone: what `appearance` sets of the {@link APPEARANCE_KEYS}, without the style it is based on. */
export function lookValues(appearance: Appearance | undefined): Appearance {
  const values: Record<string, unknown> = {};
  for (const key of APPEARANCE_KEYS) if (appearance?.[key] !== undefined) values[key] = appearance[key];
  return values as Appearance;
}

/**
 * What a style says once it is no longer based on another (core-vis 0.11's detaching): its own values, and the
 * values of the style it was based on where it sets none — so it looks as it did — with no `basedOn`.
 */
export function detachedLook(appearance: Appearance, base: Appearance | undefined): Appearance {
  return { ...lookValues(base), ...lookValues(appearance) };
}

/** What a diagram element is drawn from, besides its notation: as a node's or a link's info gives it. */
export interface LookSources {
  /** Its style for every presentation context. */
  appearance?: Appearance;
  /** Its style for each presentation context it has one for. */
  contextAppearances?: Record<string, Appearance>;
  /** The looks for every presentation context of the styles its styles are based on (`basedOn`), by their IRIs. */
  basedOnLooks?: Record<string, Appearance>;
  /**
   * Their looks for each presentation context (core-vis 0.11), by the based-on style's IRI, then the context's: a
   * named style's — the styles of its set based on it, each for a context — or its concept's own looks for each.
   */
  basedOnContextLooks?: Record<string, Record<string, Appearance>>;
  /** The style each overlay lays over it (core-vis 0.13's `arch-vis:styleFor`), by the overlay's IRI: a highlight. */
  overlayAppearances?: Record<string, Appearance>;
}

/**
 * What a style based on `base` takes from it, drawn for `context`: the base's look for that context over its look
 * for every context — for no context, the latter alone. Empty for no base.
 */
export function baseLook(sources: LookSources, base: string | undefined, context?: string): Appearance {
  if (!base) return {};
  return { ...lookValues(sources.basedOnLooks?.[base]), ...lookValues(context ? sources.basedOnContextLooks?.[base]?.[context] : undefined) };
}

/**
 * The look a diagram element is drawn with for `context` — or for no presentation context — over its notation,
 * which the caller draws under it (core-vis 0.11's order, `arch-vis:style`). Value by value, the first that
 * says it:
 *
 * 1. its style for `context`; then the style that one is based on, its look for `context`, then for every context;
 * 2. its style for every context; then the style that one is based on, the same way ({@link baseLook}).
 *
 * A named style, or its concept's own look, is drawn only where one of its styles is based on it. `undefined` when
 * nothing sets a value. Never `basedOn`: what it names is read already.
 *
 * `overlays` are the overlays drawn (core-vis 0.13; KD-48), which is the caller's choice and not in the model. The style
 * each lays over the diagram element comes before all of the above, then the style that one is based on; of several
 * overlays, the first given first. An overlay not given is not drawn: its style is left out.
 */
export function drawnLook(sources: LookSources, context?: string, overlays: readonly string[] = []): Appearance | undefined {
  const own = sources.appearance;
  const forContext = context ? sources.contextAppearances?.[context] : undefined;
  // From the last to win to the first: each layer's values over those under it.
  const layers = [baseLook(sources, own?.basedOn, context), own, baseLook(sources, forContext?.basedOn, context), forContext];
  for (const overlay of [...overlays].reverse()) {
    const laidOver = sources.overlayAppearances?.[overlay];
    if (laidOver) layers.push(baseLook(sources, laidOver.basedOn, context), laidOver);
  }
  const look: Record<string, unknown> = {};
  for (const layer of layers) Object.assign(look, lookValues(layer));
  return appearanceOrNone(look as Appearance);
}

/**
 * A diagram element's styles with the bases `detach` says go — given the base and the context the style is for, none
 * for every context — written into them (meta's DD-47), so that it is drawn as before for every presentation context:
 * a style based on one takes its values where it sets none — for a
 * context, the base's look for that context first ({@link baseLook}) — and is based on nothing. The base of its
 * style for every context gives its looks for each context to its style for that context, made where it has none,
 * wherever nothing drawn before them there sets the value. What a paste into another model, which does not have the
 * style, writes (`placement-copy.ts`), and what deleting a style writes in the store (`style-values.ts`'
 * `detachAllChange`).
 */
export function detachedLooks(
  sources: LookSources,
  detach: (base: string, context: string | undefined) => boolean,
): { appearance?: Appearance; contextAppearances?: Record<string, Appearance> } {
  const own = sources.appearance;
  const goesEvery = own?.basedOn && detach(own.basedOn, undefined) ? own.basedOn : undefined;
  const appearance = goesEvery ? appearanceOrNone(detachedLook(own!, baseLook(sources, goesEvery))) : own;
  const ownValues = lookValues(own);
  const contextIris = new Set([
    ...Object.keys(sources.contextAppearances ?? {}),
    ...(goesEvery ? Object.keys(sources.basedOnContextLooks?.[goesEvery] ?? {}) : []),
  ]);
  const contextAppearances: Record<string, Appearance> = {};
  for (const context of [...contextIris].sort()) {
    const style = sources.contextAppearances?.[context];
    const goes = style?.basedOn && detach(style.basedOn, context) ? style.basedOn : undefined;
    const look: Record<string, unknown> = goes ? { ...baseLook(sources, goes, context), ...lookValues(style) } : { ...style };
    // What its style for every context took from its base for this context, where nothing before it says it.
    if (goesEvery) {
      const kept = goes ? {} : baseLook(sources, style?.basedOn, context);
      const given = lookValues(sources.basedOnContextLooks?.[goesEvery]?.[context]);
      for (const key of APPEARANCE_KEYS) {
        if (given[key] === undefined || look[key] !== undefined || kept[key] !== undefined || ownValues[key] !== undefined) continue;
        look[key] = given[key];
      }
    }
    const result = appearanceOrNone(look as Appearance);
    if (result) contextAppearances[context] = result;
  }
  return {
    ...(appearance ? { appearance } : {}),
    ...(Object.keys(contextAppearances).length > 0 ? { contextAppearances } : {}),
  };
}
