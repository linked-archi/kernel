/**
 * A style's values in the model, written and read as a diagram element's own are (`ViewManager.setAppearance`):
 * for the styles no diagram element hangs — a style set's named styles and a model concept's own looks
 * (core-vis 0.11, `style-sets.ts` and `concept-styles.ts`) — and for a diagram element's, by `setAppearance`.
 */

import { DataFactory } from 'n3';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import { partIri } from '../rdf-engine/iri.js';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import {
  APPEARANCE_KEYS,
  APPEARANCE_PREDICATES,
  STYLE_KEYS,
  appearanceObject,
  appearanceValue,
  detachedLooks,
  type Appearance,
  type AppearanceChanges,
  type AppearanceKey,
  type LookSources,
} from './appearance.js';
import { shortHash } from './short-hash.js';
import { IRI, T, netChange, nn, quadKey, triple } from './vocabulary.js';

/** The default graph: the model. */
const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;

/**
 * The term a value is written as: an enumeration's member or an IRI (a shape type, the style based on), an
 * `xsd:integer`, an `xsd:anyURI` (a picture), an `xsd:boolean` or a string — `undefined` for a value that is
 * not one of the key's.
 */
export function appearanceTerm<K extends AppearanceKey>(key: K, value: NonNullable<Appearance[K]>): Term | undefined {
  const object = appearanceObject(key, value);
  if (!object) return undefined;
  if ('iri' in object) return nn(object.iri);
  if ('integer' in object) return DataFactory.literal(String(object.integer), nn(NAMESPACES.xsd + 'integer')) as unknown as Term;
  if ('uri' in object) return DataFactory.literal(object.uri, nn(NAMESPACES.xsd + 'anyURI')) as unknown as Term;
  if ('boolean' in object) return DataFactory.literal(String(object.boolean), nn(NAMESPACES.xsd + 'boolean')) as unknown as Term;
  return DataFactory.literal(object.string) as unknown as Term;
}

/** What a style says in the model: its look's values, and the style it is based on. */
export function styleAppearance(store: RdfStore, style: Term): Appearance {
  const appearance: Record<string, unknown> = {};
  for (const key of STYLE_KEYS) {
    const term = store.getQuads(style as NamedNode, nn(APPEARANCE_PREDICATES[key]), null, MODEL_GRAPH)[0]?.object;
    const value = term ? appearanceValue(key, term) : undefined;
    if (value !== undefined) appearance[key] = value;
  }
  return appearance as Appearance;
}

/**
 * What writes `changes` on `style`: a value replaces what the style says of its key, `null` takes it away, and a
 * value that is not one of the key's — a picture's address that is none — changes nothing. Only what differs.
 */
export function styleValuesChange(store: RdfStore, style: NamedNode, changes: AppearanceChanges): { remove: Quad[]; add: Quad[] } {
  const remove: Quad[] = [];
  const add: Quad[] = [];
  for (const key of STYLE_KEYS) {
    const value = changes[key];
    if (value === undefined) continue;
    const term = value === null ? undefined : appearanceTerm(key, value as NonNullable<Appearance[typeof key]>);
    if (value !== null && !term) continue;
    const predicate = nn(APPEARANCE_PREDICATES[key]);
    remove.push(...store.getQuads(style, predicate, null, MODEL_GRAPH));
    if (term) add.push(triple(style, predicate, term));
  }
  return netChange({ remove, add });
}

// ── Based on another style (core-vis 0.11) ──────────────────────────────

/**
 * The styles in the model based on `base` (`arch-vis:basedOn`): diagram elements' own, in IRI order — not a named
 * style's looks for each context, which are based on it as part of it (`baseContextLooks`).
 */
export function stylesBasedOn(store: RdfStore, base: Term): Term[] {
  return store
    .getQuads(null, T.basedOn, base as NamedNode, MODEL_GRAPH)
    .map((q) => q.subject)
    .filter((style) => store.getQuads(style as NamedNode, T.inStyleSet, null, MODEL_GRAPH).length === 0)
    .sort((a, b) => a.value.localeCompare(b.value));
}

/**
 * The looks for each presentation context of `base`, a style a diagram element's may be based on, by context
 * (core-vis 0.11): a named style's — the styles of its set based on it, each for a context — or, for a concept's
 * look for every context, the concept's looks for each. `undefined` when it has none that says something.
 */
export function baseContextLooks(store: RdfStore, base: Term): Record<string, Appearance> | undefined {
  const looks: Record<string, Appearance> = {};
  const add = (style: Term) => {
    const context = store.getQuads(style as NamedNode, T.inPresentationContext, null, MODEL_GRAPH)[0]?.object.value;
    if (!context || looks[context]) return;
    const look = lookOfStyle(store, style);
    if (APPEARANCE_KEYS.some((key) => look[key] !== undefined)) looks[context] = look;
  };
  const set = store.getQuads(base as NamedNode, T.inStyleSet, null, MODEL_GRAPH)[0]?.object;
  if (set) {
    for (const q of store.getQuads(null, T.basedOn, base as NamedNode, MODEL_GRAPH)) {
      if (store.getQuads(q.subject as NamedNode, T.inStyleSet, set as NamedNode, MODEL_GRAPH).length > 0) add(q.subject);
    }
  } else {
    for (const holder of store.getQuads(null, T.conceptStyle, base as NamedNode, MODEL_GRAPH)) {
      for (const q of store.getQuads(holder.subject as NamedNode, T.conceptStyle, null, MODEL_GRAPH)) {
        if (q.object.termType !== 'Literal' && !q.object.equals(base)) add(q.object);
      }
    }
  }
  return Object.keys(looks).length > 0 ? looks : undefined;
}

/**
 * The quads of `base`'s looks for each presentation context (`baseContextLooks`): what a copy holds with the style it
 * is based on, so that a paste that may not stay based on it writes them in — a named style's looks, and a concept's
 * own looks for each context with what names them its looks.
 */
export function baseContextLookQuads(store: RdfStore, base: Term): Quad[] {
  const quads: Quad[] = [];
  const set = store.getQuads(base as NamedNode, T.inStyleSet, null, MODEL_GRAPH)[0]?.object;
  const forContext = (style: Term) => store.getQuads(style as NamedNode, T.inPresentationContext, null, MODEL_GRAPH).length > 0;
  if (set) {
    for (const q of store.getQuads(null, T.basedOn, base as NamedNode, MODEL_GRAPH)) {
      if (forContext(q.subject) && store.getQuads(q.subject as NamedNode, T.inStyleSet, set as NamedNode, MODEL_GRAPH).length > 0) {
        quads.push(...store.getQuads(q.subject as NamedNode, null, null, MODEL_GRAPH));
      }
    }
    return quads;
  }
  for (const holder of store.getQuads(null, T.conceptStyle, base as NamedNode, MODEL_GRAPH)) {
    for (const q of store.getQuads(holder.subject as NamedNode, T.conceptStyle, null, MODEL_GRAPH)) {
      if (q.object.termType === 'Literal' || q.object.equals(base) || !forContext(q.object)) continue;
      quads.push(q, ...store.getQuads(q.object as NamedNode, null, null, MODEL_GRAPH));
    }
  }
  return quads;
}

/**
 * What detaches `style` from the style it is based on (meta's DD-47), so that what hangs it is drawn as it was in
 * every presentation context: unless `keepValues` is false, what the base gave it is written on it — for a style
 * for one context, the base's look for that context first — and it is based on nothing. A style for every context
 * also gives the base's looks for each context to its diagram element's style for that context, made where it has
 * none, wherever nothing drawn before them there sets the value (`appearance.ts`' `detachedLooks`). A style left
 * saying nothing — but what it is and the context it is for — goes, with what hangs it (`arch-vis:style`), as a
 * diagram element's style emptied by `setAppearance` does.
 */
export function detachChange(store: RdfStore, style: Term, keepValues = true): { remove: Quad[]; add: Quad[] } {
  const base = store.getQuads(style as NamedNode, T.basedOn, null, MODEL_GRAPH)[0]?.object.value;
  if (!base) return { remove: [], add: [] };
  const context = store.getQuads(style as NamedNode, T.inPresentationContext, null, MODEL_GRAPH)[0]?.object.value;
  const holders = store.getQuads(null, T.visStyle, style as NamedNode, MODEL_GRAPH).map((q) => q.subject);
  if (holders.length === 0) return looseDetachChange(store, style, keepValues);
  return joined(holders.map((holder) => detachHolderChange(store, holder, (b, c) => b === base && c === context, keepValues)));
}

/**
 * What detaches every style based on one of `bases` from it, as when they go (`detachChange`): diagram element by
 * diagram element, so that one with styles based on several of them is rewritten once.
 */
export function detachAllChange(store: RdfStore, bases: Term | readonly Term[], keepValues = true): { remove: Quad[]; add: Quad[] } {
  const going = new Set((Array.isArray(bases) ? bases : [bases]).map((base: Term) => base.value));
  const holders = new Map<string, Term>();
  const loose: Term[] = [];
  for (const base of going) {
    for (const style of stylesBasedOn(store, nn(base))) {
      const hangers = store.getQuads(null, T.visStyle, style as NamedNode, MODEL_GRAPH).map((q) => q.subject);
      if (hangers.length === 0) loose.push(style);
      for (const holder of hangers) holders.set(holder.value, holder);
    }
  }
  return joined([
    ...[...holders.values()].map((holder) => detachHolderChange(store, holder, (base) => going.has(base), keepValues)),
    ...loose.map((style) => looseDetachChange(store, style, keepValues)),
  ]);
}

/** A style's look's values: what a style based on it takes from it. */
export function lookOfStyle(store: RdfStore, style: Term): Appearance {
  const look = styleAppearance(store, style);
  delete look.basedOn;
  return look;
}

/**
 * What a node or a link is drawn from, read from the store as its info gives it (`LookSources`): its style for every
 * context and for each — with the style each is based on — and what those based-on styles give.
 */
export function holderLooks(store: RdfStore, holder: Term): { every?: Term; contexts: Map<string, Term>; sources: LookSources } {
  let every: Term | undefined;
  const contexts = new Map<string, Term>();
  for (const q of store.getQuads(holder as NamedNode, T.visStyle, null, MODEL_GRAPH)) {
    if (q.object.termType === 'Literal') continue;
    const context = store.getQuads(q.object as NamedNode, T.inPresentationContext, null, MODEL_GRAPH)[0]?.object.value;
    if (context) {
      if (!contexts.has(context)) contexts.set(context, q.object);
    } else every ??= q.object;
  }
  const basedOnLooks: Record<string, Appearance> = {};
  const basedOnContextLooks: Record<string, Record<string, Appearance>> = {};
  const read = (style: Term): Appearance => {
    const look = styleAppearance(store, style);
    if (look.basedOn && !basedOnLooks[look.basedOn]) {
      basedOnLooks[look.basedOn] = lookOfStyle(store, nn(look.basedOn));
      const forContexts = baseContextLooks(store, nn(look.basedOn));
      if (forContexts) basedOnContextLooks[look.basedOn] = forContexts;
    }
    return look;
  };
  const sources: LookSources = {};
  if (every) sources.appearance = read(every);
  if (contexts.size > 0) sources.contextAppearances = Object.fromEntries([...contexts].map(([context, style]) => [context, read(style)]));
  if (Object.keys(basedOnLooks).length > 0) sources.basedOnLooks = basedOnLooks;
  if (Object.keys(basedOnContextLooks).length > 0) sources.basedOnContextLooks = basedOnContextLooks;
  return { ...(every ? { every } : {}), contexts, sources };
}

/**
 * What detaches a node's or a link's styles from the bases `detach` names — given the base and the context the style
 * is for, none for every context: rewritten as `detachedLooks` gives them, or, without `keepValues`, only based on
 * nothing. A style is made for a context where it is given one, and one left saying nothing goes.
 */
function detachHolderChange(
  store: RdfStore,
  holder: Term,
  detach: (base: string, context: string | undefined) => boolean,
  keepValues: boolean,
): { remove: Quad[]; add: Quad[] } {
  const { every, contexts, sources } = holderLooks(store, holder);
  const cut = (look: Appearance | undefined, context: string | undefined): Appearance | undefined =>
    look?.basedOn && detach(look.basedOn, context) ? withoutBase(look) : look;
  const after = keepValues
    ? detachedLooks(sources, detach)
    : {
        appearance: cut(sources.appearance, undefined),
        contextAppearances: Object.fromEntries(Object.entries(sources.contextAppearances ?? {}).map(([c, look]) => [c, cut(look, c) ?? {}])),
      };
  const changes = [rewriteStyleChange(store, holder, every, undefined, after.appearance ?? {})];
  const contextIris = new Set([...contexts.keys(), ...Object.keys(after.contextAppearances ?? {})]);
  for (const context of contextIris) changes.push(rewriteStyleChange(store, holder, contexts.get(context), context, after.contextAppearances?.[context] ?? {}));
  return joined(changes);
}

/**
 * What makes `style` — `holder`'s style for `context`, every context when absent — say `look`'s values and the style
 * it is based on, and no others: made where `holder` has none and `look` says something; left saying nothing, gone
 * with what hangs it. What else it says — a label expression — stays.
 */
function rewriteStyleChange(store: RdfStore, holder: Term, style: Term | undefined, context: string | undefined, look: Appearance): { remove: Quad[]; add: Quad[] } {
  if (!style) {
    if (!STYLE_KEYS.some((key) => look[key] !== undefined)) return { remove: [], add: [] };
    const made = nn(context ? partIri(partIri(holder.value, 'style'), shortHash(context)) : partIri(holder.value, 'style'));
    return {
      remove: [],
      add: [
        triple(holder as NamedNode, T.visStyle, made),
        triple(made, T.rdfType, T.Style),
        ...(context ? [triple(made, T.inPresentationContext, nn(context))] : []),
        ...styleQuads(made, look),
      ],
    };
  }
  const subject = style as NamedNode;
  const current = styleAppearance(store, subject);
  const remove: Quad[] = [];
  const add: Quad[] = [];
  for (const key of STYLE_KEYS) {
    if (current[key] === look[key]) continue;
    const predicate = nn(APPEARANCE_PREDICATES[key]);
    remove.push(...store.getQuads(subject, predicate, null, MODEL_GRAPH));
    const value = look[key];
    const term = value === undefined ? undefined : appearanceTerm(key, value as NonNullable<Appearance[typeof key]>);
    if (term) add.push(triple(subject, predicate, term));
  }
  if (remove.length === 0 && add.length === 0) return { remove, add };
  return withEmptyStyleGone(store, subject, netChange({ remove, add }));
}

/** A style no diagram element hangs, detached: based on nothing, and — unless `keepValues` is false — its base's values written in. */
function looseDetachChange(store: RdfStore, style: Term, keepValues: boolean): { remove: Quad[]; add: Quad[] } {
  const subject = style as NamedNode;
  const pointers = store.getQuads(subject, T.basedOn, null, MODEL_GRAPH);
  if (pointers.length === 0) return { remove: [], add: [] };
  const own = styleAppearance(store, subject);
  const base = keepValues ? lookOfStyle(store, pointers[0]!.object) : ({} as Appearance);
  const add = APPEARANCE_KEYS.filter((key) => own[key] === undefined).flatMap((key) => {
    const value = base[key];
    const term = value === undefined ? undefined : appearanceTerm(key, value as NonNullable<Appearance[typeof key]>);
    return term ? [triple(subject, nn(APPEARANCE_PREDICATES[key]), term)] : [];
  });
  return netChange({ remove: pointers, add });
}

/** `look`'s values and the style it is based on, on `style`, as quads. */
function styleQuads(style: NamedNode, look: Appearance): Quad[] {
  return STYLE_KEYS.flatMap((key) => {
    const value = look[key];
    const term = value === undefined ? undefined : appearanceTerm(key, value as NonNullable<Appearance[typeof key]>);
    return term ? [triple(style, nn(APPEARANCE_PREDICATES[key]), term)] : [];
  });
}

/** A look without the style it is based on. */
function withoutBase(look: Appearance): Appearance {
  const values = { ...look };
  delete values.basedOn;
  return values;
}

/** Several changes as one. */
function joined(changes: ReadonlyArray<{ remove: Quad[]; add: Quad[] }>): { remove: Quad[]; add: Quad[] } {
  return {
    remove: dedupeQuads(changes.flatMap((change) => change.remove)),
    add: dedupeQuads(changes.flatMap((change) => change.add)),
  };
}

/** Quads, each once. */
function dedupeQuads(quads: Quad[]): Quad[] {
  const seen = new Set<string>();
  return quads.filter((q) => {
    const key = quadKey(q);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}


/**
 * `change` with, when it leaves `style` saying nothing but what it is and the context it is for, the style's
 * remaining quads and what hangs it (`arch-vis:style`) removed too.
 */
function withEmptyStyleGone(store: RdfStore, style: NamedNode, change: { remove: Quad[]; add: Quad[] }): { remove: Quad[]; add: Quad[] } {
  const removed = new Set(change.remove.map(quadKey));
  const kept = store.getQuads(style, null, null, MODEL_GRAPH).filter((q) => !removed.has(quadKey(q)));
  const added = change.add.filter((q) => q.subject.value === style.value);
  // A label expression it gives is something it says, as anything but its type and its context is.
  const says = [...kept, ...added].some((q) => q.predicate.value !== IRI.rdfType && q.predicate.value !== IRI.inPresentationContext);
  if (says) return change;
  return {
    remove: [...change.remove, ...kept, ...store.getQuads(null, T.visStyle, style, MODEL_GRAPH)],
    add: change.add.filter((q) => q.subject.value !== style.value),
  };
}
