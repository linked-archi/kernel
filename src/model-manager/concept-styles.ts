/**
 * A model concept's own looks (core-vis 0.11's `arch-vis:conceptStyle`): an element's, a relationship's, a
 * view's — as distinct from its type's notation and from a diagram element's own style. Given as its names and
 * pictures for an audience are (`context-names.ts`, `element-pictures.ts`): at most one for every presentation
 * context, and one for each (`arch:inPresentationContext` on the style) — together a style of its own, complete
 * for each audience, as a named style and its looks for each context are (`style-sets.ts`).
 *
 * Its looks are kept for its diagram elements to take, never drawn by themselves: a diagram element whose style is
 * based on its look for every context — its saved look (`arch-vis:basedOn`) — is drawn with them, for a context its
 * look for that context first (`drawnLook`). So a system keeps a look of its own, and is drawn as its type is until
 * one of its diagram elements is given it. Its look for every context is what is based on: made with its first look
 * for a context, it stays, saying nothing of its own, while the concept has one.
 *
 * A concept's look is based on no other style and is in no style set (core-vis-shapes 0.7.0). la-gram names it after
 * the concept — `{concept}/style`, `{concept}/style/{hash}` for a context (DD-41) — so that a merge can match it; one
 * another tool wrote as a blank node is named so when it changes. A look for a context emptied or taken away goes,
 * and what is based on the saved look follows; the look as a whole deleted leaves what it gave with the styles based
 * on it (`deleteConceptLookChange`, `detachAllChange`).
 */

import { DataFactory } from 'n3';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { isPartNamed, partIri } from '../rdf-engine/iri.js';
import { APPEARANCE_KEYS, APPEARANCE_PREDICATES, lookValues, type Appearance, type AppearanceChanges } from './appearance.js';
import { shortHash } from './short-hash.js';
import { appearanceTerm, detachAllChange, lookOfStyle, styleAppearance } from './style-values.js';
import { IRI, T, netChange, nn, triple } from './vocabulary.js';

/** The default graph: the model. */
const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;

/** A presentation context's key in a look's name: `shortHash`'s 8 hex digits. */
const CONTEXT_KEY = /[0-9a-f]{8}/;

/** What a look's style says as a style: its values — and what a concept's look never says, a base or a set. */
const STYLE_PREDICATES = new Set<string>([...APPEARANCE_KEYS.map((key) => APPEARANCE_PREDICATES[key]), IRI.basedOn, IRI.inStyleSet]);

/** One look a concept has of its own. */
export interface ConceptLook {
  /** The presentation context it is for; for every context when absent — the saved look. */
  context?: string;
  /** The style that holds it. */
  iri: string;
  /** Its values. */
  look: Appearance;
}

/** Every look `iri` has of its own: for every context first, then by context. */
export function conceptLooksOf(store: RdfStore, iri: string): ConceptLook[] {
  const looks: ConceptLook[] = [];
  for (const q of store.getQuads(nn(iri), T.conceptStyle, null, MODEL_GRAPH)) {
    if (q.object.termType === 'Literal') continue;
    const context = store.getQuads(q.object as NamedNode, T.inPresentationContext, null, MODEL_GRAPH)[0]?.object.value;
    looks.push({ iri: q.object.value, look: lookOfStyle(store, q.object), ...(context ? { context } : {}) });
  }
  return looks.sort((a, b) => (a.context ? 1 : 0) - (b.context ? 1 : 0) || (a.context ?? '').localeCompare(b.context ?? ''));
}

/** `iri`'s look for `context` — for every context, its saved look, when absent; `undefined` when it has none. */
export function conceptLookFor(store: RdfStore, iri: string, context: string | undefined): ConceptLook | undefined {
  return conceptLooksOf(store, iri).find((look) => look.context === context);
}

/** `iri`'s saved look: its look for every context, which its diagram elements take by basing their style on it. */
export function savedLookOf(store: RdfStore, iri: string): ConceptLook | undefined {
  return conceptLookFor(store, iri, undefined);
}

/** `iri`'s looks for each presentation context, by context — what a diagram element based on its saved look is drawn with there. */
export function contextLooksOf(store: RdfStore, iri: string): Record<string, Appearance> | undefined {
  const looks: Record<string, Appearance> = {};
  for (const look of conceptLooksOf(store, iri)) {
    if (look.context && APPEARANCE_KEYS.some((key) => look.look[key] !== undefined)) looks[look.context] = look.look;
  }
  return Object.keys(looks).length > 0 ? looks : undefined;
}

/** The IRI of `iri`'s look for `context` — for every context when absent: `{iri}/style`, `{iri}/style/{hash}`. */
export function conceptStyleIri(iri: string, context: string | undefined): string {
  return context ? partIri(iri, 'style', shortHash(context)) : partIri(iri, 'style');
}

/**
 * What changes `iri`'s look for `context` — for every context when absent — by `changes`, as `setAppearance`
 * changes a diagram element's: a value sets it, `null` takes it away. Made when it has none — a look for a context
 * with the saved look, saying nothing, where the concept has none, as what its diagram elements are based on. One
 * another tool wrote as a blank node is named after the concept, keeping what it said. A look for a context emptied
 * goes ({@link removeConceptLookChange}); the saved look emptied stays, saying nothing, while the concept has a look
 * for a context, and goes otherwise, the styles based on it then based on nothing. Never based on another style: a
 * `basedOn` in `changes` is not written.
 */
export function conceptStyleChange(
  store: RdfStore,
  iri: string,
  context: string | undefined,
  changes: AppearanceChanges,
): { remove: Quad[]; add: Quad[] } {
  const concept = nn(iri);
  const current = lookTerm(store, iri, context);
  const style = current?.termType === 'NamedNode' ? (current as NamedNode) : nn(conceptStyleIri(iri, context));
  // What it says now, and what it will say.
  const said = current ? store.getQuads(current as NamedNode, null, null, MODEL_GRAPH) : [];
  const values: Record<string, unknown> = { ...lookValues(current ? styleAppearance(store, current) : undefined) };
  for (const key of APPEARANCE_KEYS) {
    const value = changes[key];
    if (value === undefined) continue;
    if (value === null) delete values[key];
    else if (appearanceTerm(key, value as NonNullable<Appearance[typeof key]>)) values[key] = value;
  }
  // Anything else it says — another tool's — stays with it; never a style it is based on, or a set.
  const others = said.filter(
    (q) => !STYLE_PREDICATES.has(q.predicate.value) && q.predicate.value !== IRI.rdfType && q.predicate.value !== IRI.inPresentationContext,
  );
  const remove: Quad[] = current ? [...store.getQuads(concept, T.conceptStyle, current as NamedNode, MODEL_GRAPH), ...said] : [];
  const valueQuads = APPEARANCE_KEYS.flatMap((key) => {
    const value = values[key];
    const term = value === undefined ? undefined : appearanceTerm(key, value as NonNullable<Appearance[typeof key]>);
    return term ? [triple(style, nn(APPEARANCE_PREDICATES[key]), term)] : [];
  });
  const add: Quad[] = [];
  // A blank node another tool wrote, named now: what was based on it is based on the named one.
  const renamed = () => {
    if (!current || current.termType === 'NamedNode') return;
    for (const q of store.getQuads(null, T.basedOn, current as unknown as NamedNode, MODEL_GRAPH)) {
      remove.push(q);
      add.push(triple(q.subject, T.basedOn, style));
    }
  };
  if (valueQuads.length === 0 && others.length === 0) {
    // Nothing left to say.
    if (!current) return { remove: [], add: [] };
    if (context) return removeConceptLookChange(store, iri, context);
    // The saved look, what a look for a context is drawn through: kept, saying nothing, while there is one.
    if (conceptLooksOf(store, iri).some((look) => look.context)) {
      add.push(triple(concept, T.conceptStyle, style), triple(style, T.rdfType, T.Style));
      renamed();
      return netChange({ remove, add });
    }
    // No look left: what was based on it follows it to nothing.
    const followers = detachAllChange(store, current, false);
    return netChange({ remove: [...remove, ...followers.remove], add: followers.add });
  }
  add.push(
    triple(concept, T.conceptStyle, style),
    triple(style, T.rdfType, T.Style),
    ...(context ? [triple(style, T.inPresentationContext, nn(context))] : []),
    ...valueQuads,
    ...others.map((q) => triple(style, q.predicate, q.object)),
  );
  // A look for a context is drawn through the saved look, which a diagram element is based on: made where it has none.
  if (context && !lookTerm(store, iri, undefined)) {
    const saved = nn(conceptStyleIri(iri, undefined));
    add.push(triple(concept, T.conceptStyle, saved), triple(saved, T.rdfType, T.Style));
  }
  renamed();
  // A look that keeps its name changes only in what differs.
  return netChange({ remove, add });
}

/**
 * What takes `iri`'s look for `context` away: what is based on its saved look is drawn there with the saved look's
 * values, as it is where the concept has no look for a context. The saved look goes with it when it was the last
 * look for a context and the saved look says nothing — the styles based on it then based on nothing.
 */
export function removeConceptLookChange(store: RdfStore, iri: string, context: string): { remove: Quad[]; add: Quad[] } {
  const current = lookTerm(store, iri, context);
  if (!current) return { remove: [], add: [] };
  const remove: Quad[] = [...store.getQuads(nn(iri), T.conceptStyle, current as NamedNode, MODEL_GRAPH), ...store.getQuads(current as NamedNode, null, null, MODEL_GRAPH)];
  const add: Quad[] = [];
  const saved = lookTerm(store, iri, undefined);
  const lastForAContext = !conceptLooksOf(store, iri).some((look) => look.context && look.context !== context);
  if (saved && lastForAContext && saysNothing(store, saved)) {
    const followers = detachAllChange(store, saved, false);
    remove.push(...store.getQuads(nn(iri), T.conceptStyle, saved as NamedNode, MODEL_GRAPH), ...store.getQuads(saved as NamedNode, null, null, MODEL_GRAPH), ...followers.remove);
    add.push(...followers.add);
  }
  return netChange({ remove, add });
}

/**
 * What deletes `iri`'s own look as a whole — for every context and for each: the styles based on it keep what it
 * gave them, in every context (detached, meta's DD-47), so its diagram elements look as they did; then it goes.
 */
export function deleteConceptLookChange(store: RdfStore, iri: string): { remove: Quad[]; add: Quad[] } {
  const saved = lookTerm(store, iri, undefined);
  const followers = saved ? detachAllChange(store, saved) : { remove: [], add: [] };
  const remove: Quad[] = [...followers.remove];
  for (const q of store.getQuads(nn(iri), T.conceptStyle, null, MODEL_GRAPH)) {
    remove.push(q);
    if (q.object.termType !== 'Literal') remove.push(...store.getQuads(q.object as NamedNode, null, null, MODEL_GRAPH));
  }
  return netChange({ remove, add: followers.add });
}

/**
 * The quads of `iri`'s own looks that no other concept names as its look: what goes with the concept when it is
 * deleted (`cascade.ts`, `ViewManager.collectViewQuads`). Its `arch-vis:conceptStyle` statements are its own
 * triples, collected with them.
 */
export function conceptStyleQuads(store: RdfStore, iri: string): Quad[] {
  const quads: Quad[] = [];
  for (const q of store.getQuads(nn(iri), T.conceptStyle, null, MODEL_GRAPH)) {
    if (q.object.termType === 'Literal' || store.getQuads(null, T.conceptStyle, q.object as NamedNode, MODEL_GRAPH).length > 1) continue;
    quads.push(...store.getQuads(q.object as NamedNode, null, null, MODEL_GRAPH));
  }
  return quads;
}

/** Whether `style` is `iri`'s own look by its name, either way a part is joined: `{iri}/style`, `{iri}/style/{hash}`. */
export function isConceptStyleNamed(iri: string, style: string): boolean {
  return isPartNamed(iri, style, 'style', CONTEXT_KEY);
}

/** Whether a style says nothing but what it is and the context it is for. */
function saysNothing(store: RdfStore, style: Term): boolean {
  return store
    .getQuads(style as NamedNode, null, null, MODEL_GRAPH)
    .every((q) => q.predicate.value === IRI.rdfType || q.predicate.value === IRI.inPresentationContext);
}

/** The style that holds `iri`'s look for `context` — a named one first, should another tool have written two. */
function lookTerm(store: RdfStore, iri: string, context: string | undefined): Term | undefined {
  const found = store
    .getQuads(nn(iri), T.conceptStyle, null, MODEL_GRAPH)
    .map((q) => q.object)
    .filter((style) => style.termType !== 'Literal')
    .filter((style) => store.getQuads(style as NamedNode, T.inPresentationContext, null, MODEL_GRAPH)[0]?.object.value === context);
  return found.find((style) => style.termType === 'NamedNode' && isConceptStyleNamed(iri, style.value)) ?? found[0];
}
