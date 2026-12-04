/**
 * Style sets (core-vis 0.11): named sets of styles to share — a team's or an organisation's standard looks, such
 * as "To retire" or "Strategic". A model names the sets its diagrams use with `arch-vis:usesStyleSet`. A set's
 * styles say they are in it (`arch-vis:inStyleSet`), have a name (`skos:prefLabel`) and may say what they are for
 * (`skos:definition`); they are for every presentation context and based on no other style. A style's look for one
 * context is another style of the set, for that context and based on it, at most one for each (core-vis-shapes
 * 0.7.0): so the set is complete for each audience. A diagram element takes a named style by basing its own style on
 * it (`arch-vis:basedOn`, written with `ViewManager.setAppearance`): drawn with the named style's values — for a
 * context, its look for that context first — wherever its own style sets none, it follows the named style as it
 * changes.
 *
 * la-gram keeps a set in the model — `{ns}styleset/{uuid}`, its styles `{set}/style/{uuid}`, a style's look for a
 * context `{style}/{hash}` (DD-41) — and reads the sets its model uses that the model holds. A named style deleted,
 * or a whole set, leaves what it gave with the styles based on it (detached, meta's DD-47), so that nothing drawn
 * changes.
 */

import { DataFactory } from 'n3';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { mintIri, partIri, uuid } from '../rdf-engine/iri.js';
import { selectLocalizedLiteral } from '../rdf-engine/localized-text.js';
import { APPEARANCE_KEYS, APPEARANCE_PREDICATES, type Appearance, type AppearanceChanges } from './appearance.js';
import { modelNamespace } from './model-namespace.js';
import { modelNameOf } from './model-queries.js';
import { shortHash } from './short-hash.js';
import { appearanceTerm, baseContextLooks, detachAllChange, lookOfStyle, styleValuesChange } from './style-values.js';
import { IRI, T, dedupe, humanize, langLiteral, localName, netChange, nn, triple } from './vocabulary.js';

/** The default graph: the model. */
const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;

/** One of a style set's named styles. */
export interface NamedStyleInfo {
  iri: string;
  /** Its name, in the language asked for where it has one. */
  name: string;
  /** What it is for (`skos:definition`). */
  definition?: string;
  /** The set it is in. */
  set: string;
  /** Its values for every presentation context. */
  look: Appearance;
  /** Its looks for each presentation context it looks otherwise in, by the context's IRI: over {@link look} there. */
  contextLooks?: Record<string, Appearance>;
}

/** A style set, with its styles. */
export interface StyleSetInfo {
  iri: string;
  name: string;
  /** Its styles, by name. */
  styles: NamedStyleInfo[];
}

/**
 * The style sets `modelIri` uses (`arch-vis:usesStyleSet`) that the model holds, by name, each with its styles by
 * name. A set named but not held — published apart, and not read with the model — is not listed: there is nothing
 * of it to apply.
 */
export function styleSetsOf(store: RdfStore, modelIri: string, language = 'en'): StyleSetInfo[] {
  const sets: StyleSetInfo[] = [];
  for (const q of store.getQuads(nn(modelIri), T.usesStyleSet, null, MODEL_GRAPH)) {
    if (q.object.termType !== 'NamedNode' || store.getQuads(q.object, T.rdfType, T.StyleSet, MODEL_GRAPH).length === 0) continue;
    const styles = store
      .getQuads(null, T.inStyleSet, q.object, MODEL_GRAPH)
      .map((s) => (s.subject.termType === 'NamedNode' ? namedStyleOf(store, s.subject.value, language) : undefined))
      .filter((style): style is NamedStyleInfo => style !== undefined)
      .sort(byName);
    sets.push({ iri: q.object.value, name: nameOf(store, q.object.value, language), styles });
  }
  return sets.sort(byName);
}

/**
 * A named style — one in a style set, for every presentation context — by its IRI, with its looks for each context;
 * `undefined` for a style in no set, or for a style's look for one context, which is part of the style it is based on.
 */
export function namedStyleOf(store: RdfStore, iri: string, language = 'en'): NamedStyleInfo | undefined {
  const style = nn(iri);
  const set = store.getQuads(style, T.inStyleSet, null, MODEL_GRAPH)[0]?.object;
  if (!set || store.getQuads(style, T.inPresentationContext, null, MODEL_GRAPH).length > 0) return undefined;
  const definition = selectLocalizedLiteral(
    store.getQuads(style, T.definition, null, MODEL_GRAPH).map((q) => q.object),
    language,
  )?.value;
  const contextLooks = baseContextLooks(store, style);
  return {
    iri,
    name: nameOf(store, iri, language),
    ...(definition ? { definition } : {}),
    set: set.value,
    look: lookOfStyle(store, style),
    ...(contextLooks ? { contextLooks } : {}),
  };
}

/** The IRI of a named style's look for `context`: `{style}/{hash}` (DD-41). */
export function namedStyleLookIri(styleIri: string, context: string): string {
  return partIri(styleIri, shortHash(context));
}

/** What adds a new style set to the model, named, and used by it: `{ns}styleset/{uuid}`. */
export function newStyleSetChange(store: RdfStore, modelIri: string, name: string, language = 'en'): { iri: string; remove: Quad[]; add: Quad[] } {
  const iri = mintIri(modelNamespace(store, modelIri), 'styleset');
  const set = nn(iri);
  return {
    iri,
    remove: [],
    add: [triple(set, T.rdfType, T.StyleSet), triple(set, T.prefLabel, langLiteral(nameOrDefault(name, 'Styles'), language)), triple(nn(modelIri), T.usesStyleSet, set)],
  };
}

/**
 * What adds a named style to a set, with `look`'s values for every presentation context (not a style it is based
 * on: a set's style is based on none) and, given, its looks for each context: `{set}/style/{uuid}`.
 */
export function newNamedStyleChange(
  setIri: string,
  name: string,
  look: Appearance,
  options: { definition?: string; language?: string; contextLooks?: Record<string, Appearance> } = {},
): { iri: string; remove: Quad[]; add: Quad[] } {
  const language = options.language ?? 'en';
  const iri = partIri(setIri, 'style', uuid());
  const style = nn(iri);
  const add: Quad[] = [
    triple(style, T.rdfType, T.Style),
    triple(style, T.inStyleSet, nn(setIri)),
    triple(style, T.prefLabel, langLiteral(nameOrDefault(name, 'Style'), language)),
  ];
  const definition = options.definition?.trim();
  if (definition) add.push(triple(style, T.definition, langLiteral(definition, language)));
  add.push(...lookQuads(style, look));
  for (const [context, contextLook] of Object.entries(options.contextLooks ?? {})) {
    const values = lookQuads(nn(namedStyleLookIri(iri, context)), contextLook);
    if (values.length > 0) add.push(...contextLookQuads(setIri, iri, context), ...values);
  }
  return { iri, remove: [], add };
}

/** What renames a set or a named style in `language`: its `skos:prefLabel` there replaced. An empty name changes nothing. */
export function renameChange(store: RdfStore, iri: string, name: string, language = 'en'): { remove: Quad[]; add: Quad[] } {
  const text = name.trim();
  if (!text) return { remove: [], add: [] };
  return textChange(store, iri, IRI.prefLabel, text, language);
}

/** What says what a named style is for (`skos:definition`) in `language` — or, `null` or empty, says nothing. */
export function definitionChange(store: RdfStore, iri: string, definition: string | null, language = 'en'): { remove: Quad[]; add: Quad[] } {
  return textChange(store, iri, IRI.definition, definition?.trim() ?? '', language);
}

/**
 * What changes a named style's values — for every presentation context, or, given `context`, its look for that
 * context — as `setAppearance` changes a diagram element's: a value sets it, `null` takes it away. Every diagram
 * element based on it is drawn so. A look for a context is made where it has none, and emptied, goes: drawn there,
 * the style's for every context. Never based on another style: a `basedOn` in `changes` is not written.
 */
export function namedStyleChange(
  store: RdfStore,
  styleIri: string,
  changes: AppearanceChanges,
  context?: string,
): { remove: Quad[]; add: Quad[] } {
  const values: AppearanceChanges = { ...changes };
  delete values.basedOn;
  if (!context) return styleValuesChange(store, nn(styleIri), values);
  const setIri = store.getQuads(nn(styleIri), T.inStyleSet, null, MODEL_GRAPH)[0]?.object.value;
  if (!setIri) return { remove: [], add: [] };
  const current = namedStyleLookOf(store, styleIri, context);
  const look: Record<string, unknown> = { ...(current ? lookOfStyle(store, current) : {}) };
  for (const key of APPEARANCE_KEYS) {
    const value = values[key];
    if (value === undefined) continue;
    if (value === null) delete look[key];
    else if (appearanceTerm(key, value as NonNullable<Appearance[typeof key]>)) look[key] = value;
  }
  const target = (current as NamedNode | undefined) ?? nn(namedStyleLookIri(styleIri, context));
  const valueQuads = lookQuads(target, look as Appearance);
  // Nothing left for that context: the look goes.
  if (valueQuads.length === 0) return current ? removeNamedStyleLookChange(store, styleIri, context) : { remove: [], add: [] };
  const remove = current ? store.getQuads(current as NamedNode, null, null, MODEL_GRAPH).filter((q) => APPEARANCE_PREDICATE_SET.has(q.predicate.value)) : [];
  const add = [...(current ? [] : contextLookQuads(setIri, styleIri, context)), ...valueQuads];
  return netChange({ remove, add });
}

/** What takes a named style's look for `context` away: what is based on the style is drawn there as for every context. */
export function removeNamedStyleLookChange(store: RdfStore, styleIri: string, context: string): { remove: Quad[]; add: Quad[] } {
  const current = namedStyleLookOf(store, styleIri, context);
  return current ? { remove: store.getQuads(current as NamedNode, null, null, MODEL_GRAPH), add: [] } : { remove: [], add: [] };
}

/** What deletes a named style, with its looks for each context: every style based on it keeps what it gave (detached), then it goes. */
export function deleteNamedStyleChange(store: RdfStore, styleIri: string): { remove: Quad[]; add: Quad[] } {
  return deleteNamedStylesChange(store, [styleIri]);
}

/**
 * What deletes a style set: its styles as {@link deleteNamedStyleChange} deletes them — what else is in it, too —
 * the set, and every model's use of it.
 */
export function deleteStyleSetChange(store: RdfStore, setIri: string): { remove: Quad[]; add: Quad[] } {
  return deleteStyleSetsChange(store, [setIri]);
}

/**
 * What deletes named styles together, with their looks for each context: the diagram elements based on any of them
 * detached at once, each keeping what they gave it.
 */
function deleteNamedStylesChange(store: RdfStore, styleIris: readonly string[]): { remove: Quad[]; add: Quad[] } {
  const followers = detachAllChange(store, styleIris.map((iri) => nn(iri)));
  const remove: Quad[] = [...followers.remove];
  for (const iri of styleIris) {
    remove.push(...store.getQuads(nn(iri), null, null, MODEL_GRAPH));
    for (const look of contextLookTerms(store, iri)) remove.push(...store.getQuads(look as NamedNode, null, null, MODEL_GRAPH));
  }
  return netChange({ remove: dedupe(remove), add: followers.add });
}

/** What deletes style sets together: their styles at once, what else is in them, the sets, and every model's use of them. */
function deleteStyleSetsChange(store: RdfStore, setIris: readonly string[], alsoStyles: readonly string[] = []): { remove: Quad[]; add: Quad[] } {
  const members = setIris.flatMap((setIri) => store.getQuads(null, T.inStyleSet, nn(setIri), MODEL_GRAPH).map((q) => q.subject));
  const styles = members.filter((member) => namedStyleOf(store, member.value)).map((member) => member.value);
  const change = deleteNamedStylesChange(store, [...new Set([...styles, ...alsoStyles])]);
  const remove: Quad[] = [...change.remove];
  for (const member of members) remove.push(...store.getQuads(member as NamedNode, null, null, MODEL_GRAPH));
  for (const setIri of setIris) {
    remove.push(...store.getQuads(nn(setIri), null, null, MODEL_GRAPH), ...store.getQuads(null, T.usesStyleSet, nn(setIri), MODEL_GRAPH));
  }
  return netChange({ remove: dedupe(remove), add: change.add });
}

/**
 * Whether a diagram element of `modelIri` drawing `conceptIri` — none for a figure — may be based on `baseIri`
 * (core-vis-shapes 0.7.0's `:BasedOnShape`): a style of a set the model uses, held in it, for every presentation
 * context; or the concept's own look for every context. A paste keeps a `basedOn` only where this holds, and writes
 * what the base gives in where it does not (`clipboard.ts`).
 */
export function mayBaseOn(store: RdfStore, modelIri: string, conceptIri: string | undefined, baseIri: string): boolean {
  const base = nn(baseIri);
  if (store.getQuads(base, T.rdfType, T.Style, MODEL_GRAPH).length === 0) return false;
  if (store.getQuads(base, T.inPresentationContext, null, MODEL_GRAPH).length > 0) return false;
  const set = store.getQuads(base, T.inStyleSet, null, MODEL_GRAPH)[0]?.object;
  if (set) return store.getQuads(nn(modelIri), T.usesStyleSet, set as NamedNode, MODEL_GRAPH).length > 0;
  return !!conceptIri && store.getQuads(nn(conceptIri), T.conceptStyle, base, MODEL_GRAPH).length > 0;
}

// ── Settings › Styles: the model's sets as edited ───────────────────────

/** A named style as edited: its IRI when it is the model's already, its name, its looks for every context and for each. */
export interface StyleEdit {
  iri?: string;
  name: string;
  definition?: string;
  look: Appearance;
  contextLooks?: Record<string, Appearance>;
}

/** A style set as edited: its IRI when it is the model's already, its name, and the styles it is to have. */
export interface StyleSetEdit {
  iri?: string;
  name: string;
  styles: StyleEdit[];
}

/**
 * What makes the style sets `modelIri` uses as `edited` says — one change, as la-gram's *File › Settings… › Styles*
 * applies it. A set or a style of the model's that `edited` leaves out is deleted (what is based on it keeps what it
 * gave: {@link deleteNamedStyleChange}); one without an IRI is made; the others are renamed, said what they are for,
 * and given their looks — for every context and for each — as written, a value not written taken away. A set left
 * with no style goes, or is not made: a set is its styles.
 */
export function styleSetsEditChange(store: RdfStore, modelIri: string, edited: readonly StyleSetEdit[], language = 'en'): { remove: Quad[]; add: Quad[] } {
  const remove: Quad[] = [];
  const add: Quad[] = [];
  const take = (change: { remove: Quad[]; add: Quad[] }) => {
    remove.push(...change.remove);
    add.push(...change.add);
  };
  const current = styleSetsOf(store, modelIri, language);
  const kept = new Set(edited.filter((set) => set.iri && set.styles.length > 0).map((set) => set.iri!));
  // What goes, at once: so that a diagram element based on two of them is detached from both together.
  const goingSets = current.filter((set) => !kept.has(set.iri)).map((set) => set.iri);
  const goingStyles = current
    .filter((set) => kept.has(set.iri))
    .flatMap((set) => {
      const stays = new Set(edited.find((e) => e.iri === set.iri)!.styles.flatMap((s) => (s.iri ? [s.iri] : [])));
      return set.styles.filter((style) => !stays.has(style.iri)).map((style) => style.iri);
    });
  if (goingSets.length > 0 || goingStyles.length > 0) take(deleteStyleSetsChange(store, goingSets, goingStyles));
  for (const set of edited) {
    if (set.styles.length === 0) continue;
    const was = set.iri ? current.find((c) => c.iri === set.iri) : undefined;
    let setIri = was?.iri;
    if (!setIri) {
      const made = newStyleSetChange(store, modelIri, set.name, language);
      setIri = made.iri;
      take(made);
    } else if (set.name.trim() && set.name.trim() !== was!.name) take(renameChange(store, setIri, set.name, language));
    for (const style of set.styles) {
      const before = style.iri ? was?.styles.find((s) => s.iri === style.iri) : undefined;
      if (!before) {
        take(newNamedStyleChange(setIri, style.name, style.look, { language, ...(style.definition ? { definition: style.definition } : {}), ...(style.contextLooks ? { contextLooks: style.contextLooks } : {}) }));
        continue;
      }
      if (style.name.trim() && style.name.trim() !== before.name) take(renameChange(store, before.iri, style.name, language));
      if ((style.definition?.trim() ?? '') !== (before.definition ?? '')) take(definitionChange(store, before.iri, style.definition ?? null, language));
      take(namedStyleChange(store, before.iri, replacing(before.look, style.look)));
      const contexts = new Set([...Object.keys(before.contextLooks ?? {}), ...Object.keys(style.contextLooks ?? {})]);
      for (const context of contexts) {
        const look = style.contextLooks?.[context];
        take(
          look && APPEARANCE_KEYS.some((key) => look[key] !== undefined)
            ? namedStyleChange(store, before.iri, replacing(before.contextLooks?.[context] ?? {}, look), context)
            : removeNamedStyleLookChange(store, before.iri, context),
        );
      }
    }
  }
  return netChange({ remove: dedupe(remove), add: dedupe(add) });
}

/** The changes that make a look `before` into `after`: each value of `after`, and `null` for what it no longer sets. */
function replacing(before: Appearance, after: Appearance): AppearanceChanges {
  const changes: Record<string, unknown> = {};
  for (const key of APPEARANCE_KEYS) {
    if (after[key] !== undefined) {
      if (after[key] !== before[key]) changes[key] = after[key];
    } else if (before[key] !== undefined) changes[key] = null;
  }
  return changes as AppearanceChanges;
}

/** Each look's predicate, as a set. */
const APPEARANCE_PREDICATE_SET = new Set<string>(APPEARANCE_KEYS.map((key) => APPEARANCE_PREDICATES[key]));

/** `look`'s values on `style`, as quads. */
function lookQuads(style: NamedNode, look: Appearance): Quad[] {
  return APPEARANCE_KEYS.flatMap((key) => {
    const value = look[key];
    const term = value === undefined ? undefined : appearanceTerm(key, value as NonNullable<Appearance[typeof key]>);
    return term ? [triple(style, nn(APPEARANCE_PREDICATES[key]), term)] : [];
  });
}

/** What a named style's look for `context` says it is: a style of the set, for that context, based on the style. */
function contextLookQuads(setIri: string, styleIri: string, context: string): Quad[] {
  const look = nn(namedStyleLookIri(styleIri, context));
  return [
    triple(look, T.rdfType, T.Style),
    triple(look, T.inStyleSet, nn(setIri)),
    triple(look, T.inPresentationContext, nn(context)),
    triple(look, T.basedOn, nn(styleIri)),
  ];
}

/** A named style's looks for each context: the styles of its set based on it, each for a context. */
function contextLookTerms(store: RdfStore, styleIri: string): Term[] {
  const set = store.getQuads(nn(styleIri), T.inStyleSet, null, MODEL_GRAPH)[0]?.object;
  if (!set) return [];
  return store
    .getQuads(null, T.basedOn, nn(styleIri), MODEL_GRAPH)
    .map((q) => q.subject)
    .filter(
      (look) =>
        store.getQuads(look as NamedNode, T.inStyleSet, set as NamedNode, MODEL_GRAPH).length > 0 &&
        store.getQuads(look as NamedNode, T.inPresentationContext, null, MODEL_GRAPH).length > 0,
    );
}

/** A named style's look for `context`, `undefined` when it has none. */
function namedStyleLookOf(store: RdfStore, styleIri: string, context: string): Term | undefined {
  return contextLookTerms(store, styleIri).find(
    (look) => store.getQuads(look as NamedNode, T.inPresentationContext, null, MODEL_GRAPH)[0]?.object.value === context,
  );
}

function nameOf(store: RdfStore, iri: string, language: string): string {
  return modelNameOf(store, iri, language) ?? humanize(localName(iri));
}

function nameOrDefault(name: string, fallback: string): string {
  return name.trim() || fallback;
}

function byName(a: { name: string; iri: string }, b: { name: string; iri: string }): number {
  return a.name.localeCompare(b.name) || a.iri.localeCompare(b.iri);
}

/** What replaces `iri`'s `predicate` text in `language` — the others stay — or, empty, takes it away. */
function textChange(store: RdfStore, iri: string, predicate: string, text: string, language: string): { remove: Quad[]; add: Quad[] } {
  const subject = nn(iri);
  const remove = store
    .getQuads(subject, nn(predicate), null, MODEL_GRAPH)
    .filter((q) => q.object.termType === 'Literal' && ((q.object as { language?: string }).language ?? '') === language);
  const add = text ? [triple(subject, nn(predicate), langLiteral(text, language))] : [];
  return netChange({ remove, add });
}
