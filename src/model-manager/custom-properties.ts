/**
 * Custom properties: a name and a value that no vocabulary declares, kept as the Linked.Archi converters keep one
 * (KReq 4.10, KD-12). The concept has a `schema:PropertyValue` through `schema:additionalProperty`, with a
 * `schema:name` and a `schema:value`, both plain text:
 *
 * ```turtle
 * m:web-shop schema:additionalProperty <…/web-shop/property/{digest}> .
 * <…/web-shop/property/{digest}> a schema:PropertyValue ;
 *     schema:name "Cost center" ;
 *     schema:value "4711" .
 * ```
 *
 * The pair is a part of its concept and is named as the converters' `PartIri.propertyValue` names it:
 * `{concept}/property/{digest}`. The digest is DD-41's ({@link keyDigest}) of the concept, `property`, and what the
 * pair says — its `schema:propertyID`, name, value and description — each written as its length, `:`, itself and `;`,
 * and an absent one as `-;`. So a pair added for a name and a value is the resource a converter writes for them on
 * the same concept. An edited value, or a new name, keeps the pair's IRI, as a part is never renamed. A new pair whose
 * IRI an edited one already holds is named by a UUID instead.
 */

import { DataFactory } from 'n3';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { partIri, uuid } from '../rdf-engine/iri.js';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import { keyDigest } from './short-hash.js';
import { T, nn, triple } from './vocabulary.js';

/** The predicate a concept has its custom properties through. */
export const CUSTOM_PROPERTY = NAMESPACES.schema + 'additionalProperty';
/** The class of a custom property's pair. */
export const PROPERTY_VALUE = NAMESPACES.schema + 'PropertyValue';
/** A pair's name, its value and the source's identifier for its property. */
export const PAIR_NAME = NAMESPACES.schema + 'name';
export const PAIR_VALUE = NAMESPACES.schema + 'value';
export const PAIR_PROPERTY_ID = NAMESPACES.schema + 'propertyID';

const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;
const XSD_STRING = NAMESPACES.xsd + 'string';

/** A custom property of a concept. */
export interface CustomProperty {
  /** The pair's IRI. */
  iri: string;
  /** Its `schema:name`; empty when it has none. */
  name: string;
  /** Its `schema:value` as text; empty when it has none. */
  value: string;
  /** The value's language, when it has one. */
  language?: string;
  /** The value's datatype, when it is not a plain string. */
  datatype?: string;
  /** Its `schema:propertyID`, when the source gave one. */
  propertyId?: string;
}

/** A part's key as the converters write it (`PartIri.encode`): each part as its length, `:`, itself and `;`, an absent one `-;`. */
function encodeKey(...parts: Array<string | undefined>): string {
  return parts.map((p) => (p === undefined ? '-;' : `${p.length}:${p};`)).join('');
}

/**
 * The IRI the converters give a pair on `owner` that says these things: `{owner}/property/{digest}`
 * (`PartIri.propertyValue`).
 */
export function customPropertyIri(owner: string, name?: string, value?: string, propertyId?: string, description?: string): string {
  return partIri(owner, 'property', keyDigest(encodeKey(owner, 'property', propertyId, name, value, description)));
}

function modelObjects(store: RdfStore, subject: string, predicate: string): Term[] {
  return store.getQuads(nn(subject), nn(predicate), null, MODEL_GRAPH).map((q) => q.object);
}

/** A concept's custom properties, by name and then by value. */
export function customPropertiesOf(store: RdfStore, owner: string): CustomProperty[] {
  const found: CustomProperty[] = [];
  for (const pair of modelObjects(store, owner, CUSTOM_PROPERTY)) {
    // Model data has no blank nodes (KReq 4.5), and a literal is no pair.
    if (pair.termType !== 'NamedNode') continue;
    const name = modelObjects(store, pair.value, PAIR_NAME)[0];
    const value = modelObjects(store, pair.value, PAIR_VALUE)[0];
    const id = modelObjects(store, pair.value, PAIR_PROPERTY_ID)[0];
    const language = value?.termType === 'Literal' ? (value as { language?: string }).language || undefined : undefined;
    const written = value?.termType === 'Literal' && !language ? (value as { datatype?: { value: string } }).datatype?.value : undefined;
    found.push({
      iri: pair.value,
      name: name?.value ?? '',
      value: value?.value ?? '',
      ...(language ? { language } : {}),
      ...(written && written !== XSD_STRING ? { datatype: written } : {}),
      ...(id ? { propertyId: id.value } : {}),
    });
  }
  return found.sort((a, b) => a.name.localeCompare(b.name) || a.value.localeCompare(b.value));
}

/**
 * The quads that give `owner` the custom property `name` with `value`, as plain text — and, from a source that
 * identifies its properties (an ArchiMate exchange file's `propertyDefinitionRef`), its `schema:propertyID`: none
 * when it has that pair already. A name or a value the source lacks is left out, as the converters leave it out. Its
 * IRI is the converters' ({@link customPropertyIri}), unless that names another pair now — an edited one — when it is
 * `{owner}/property/{uuid}`.
 */
export function customPropertyQuads(
  store: RdfStore,
  owner: string,
  name: string | undefined,
  value: string | undefined,
  propertyId?: string,
): Quad[] {
  let iri = customPropertyIri(owner, name, value, propertyId);
  if (store.getQuads(nn(iri), null, null, MODEL_GRAPH).length > 0) {
    const says = (predicate: string, text: string | undefined) => {
      const objects = modelObjects(store, iri, predicate);
      return text === undefined ? objects.length === 0 : objects.some((o) => o.value === text);
    };
    const same = says(PAIR_NAME, name) && says(PAIR_VALUE, value) && says(PAIR_PROPERTY_ID, propertyId);
    const linked = modelObjects(store, owner, CUSTOM_PROPERTY).some((p) => p.value === iri);
    if (same) return linked ? [] : [triple(nn(owner), nn(CUSTOM_PROPERTY), nn(iri))];
    iri = partIri(owner, 'property', uuid());
  }
  const pair = nn(iri);
  const text = (predicate: string, literal: string | undefined) =>
    literal === undefined ? [] : [triple(pair, nn(predicate), DataFactory.literal(literal) as unknown as Term)];
  return [
    triple(nn(owner), nn(CUSTOM_PROPERTY), pair),
    triple(pair, T.rdfType, nn(PROPERTY_VALUE)),
    ...text(PAIR_PROPERTY_ID, propertyId),
    ...text(PAIR_NAME, name),
    ...text(PAIR_VALUE, value),
  ];
}

/** Give `owner` the custom property `name` with `value` ({@link customPropertyQuads}); the pair's IRI. */
export function addCustomProperty(store: RdfStore, owner: string, name: string | undefined, value: string | undefined, propertyId?: string): string {
  const quads = customPropertyQuads(store, owner, name, value, propertyId);
  store.addQuads(quads);
  return quads[0]?.object.value ?? customPropertyIri(owner, name, value, propertyId);
}

/** Replace a pair's value with `value`, as plain text; its IRI stays. */
export function setCustomPropertyValue(store: RdfStore, pairIri: string, value: string): void {
  const stale = store.getQuads(nn(pairIri), nn(PAIR_VALUE), null, MODEL_GRAPH);
  if (stale.length > 0) store.removeQuads(stale);
  store.addQuads([triple(nn(pairIri), nn(PAIR_VALUE), DataFactory.literal(value) as unknown as Term)]);
}

/** The quads a rename takes away and adds ({@link customPropertyRename}). */
export interface CustomPropertyRename {
  removed: Quad[];
  added: Quad[];
}

/**
 * The change that renames `owner`'s custom property `name` — each of its pairs by that name, `''` for those without
 * one — `to`, as plain text (KReq 4.11, KD-12): a pair's `schema:name` replaced and its IRI kept, as a value edited
 * keeps it. A pair something else links to as well stays as it is for that, and `owner` has a copy of it by the new
 * name instead, named as {@link customPropertyQuads} names a pair. A pair that would then say what another of
 * `owner`'s says — the same name and the same value — is taken away: the concept has it once. Nothing when `to`,
 * trimmed, is empty or is `name`.
 */
export function customPropertyRename(store: RdfStore, owner: string, name: string, to: string): CustomPropertyRename {
  return renameChange(store, [owner], name, to);
}

/** Rename `owner`'s custom property `name` `to` ({@link customPropertyRename}). */
export function renameCustomProperty(store: RdfStore, owner: string, name: string, to: string): void {
  apply(store, customPropertyRename(store, owner, name, to));
}

/**
 * Everything in the model with a custom property `name` (`''`, a pair without a name): its elements, relationships
 * and views, and the model itself, sorted by IRI.
 */
export function customPropertyOwners(store: RdfStore, name: string): string[] {
  const owners = new Set<string>();
  for (const link of store.getQuads(null, nn(CUSTOM_PROPERTY), null, MODEL_GRAPH)) {
    if (link.object.termType !== 'NamedNode') continue;
    if ((modelObjects(store, link.object.value, PAIR_NAME)[0]?.value ?? '') === name) owners.add(link.subject.value);
  }
  return [...owners].sort();
}

/**
 * The change that renames the custom property `name` `to` across the model (KReq 4.11): on everything that has it
 * ({@link customPropertyOwners}), as {@link customPropertyRename} renames it on one. A pair several of them share is
 * renamed once, for all of them; only something outside them that links to it — not as a custom property — keeps it
 * as it is.
 */
export function customPropertyRenameInModel(store: RdfStore, name: string, to: string): CustomPropertyRename {
  return renameChange(store, customPropertyOwners(store, name), name, to);
}

/** Rename the custom property `name` `to` across the model ({@link customPropertyRenameInModel}). */
export function renameCustomPropertyInModel(store: RdfStore, name: string, to: string): void {
  apply(store, customPropertyRenameInModel(store, name, to));
}

function apply(store: RdfStore, { removed, added }: CustomPropertyRename): void {
  if (removed.length > 0) store.removeQuads(removed);
  if (added.length > 0) store.addQuads(added);
}

/**
 * The rename of `name` `to` on `owners`, each pair once: for each owner, its pairs by the name are kept — renamed — or,
 * saying what one it has by the new name says, dropped. A pair kept is renamed where it is unless something other
 * than the owners links to it, when each owner keeping it has a copy instead; a pair every owner drops goes, unless
 * something else links to it, when only the owners' links go.
 */
function renameChange(store: RdfStore, owners: readonly string[], name: string, to: string): CustomPropertyRename {
  const target = to.trim();
  const change: CustomPropertyRename = { removed: [], added: [] };
  if (!target || target === name) return change;
  // What a pair says, besides its name: its value, as written.
  const says = (p: CustomProperty) => JSON.stringify([p.value, p.language ?? '', p.datatype ?? '']);
  const pairs = new Map<string, { property: CustomProperty; keep: string[]; drop: string[] }>();
  for (const owner of owners) {
    const own = customPropertiesOf(store, owner);
    const held = new Set(own.filter((p) => p.name === target).map(says));
    for (const p of own.filter((p) => p.name === name)) {
      const entry = pairs.get(p.iri) ?? { property: p, keep: [], drop: [] };
      pairs.set(p.iri, entry);
      if (held.has(says(p))) entry.drop.push(owner);
      else {
        held.add(says(p));
        entry.keep.push(owner);
      }
    }
  }
  const renamed = new Set(owners);
  const named = (pair: NamedNode) => triple(pair, nn(PAIR_NAME), DataFactory.literal(target) as unknown as Term);
  const links = (owner: string, pair: NamedNode) => store.getQuads(nn(owner), nn(CUSTOM_PROPERTY), pair, MODEL_GRAPH);
  for (const [iri, { property: p, keep, drop }] of pairs) {
    const pair = nn(iri);
    const elsewhere = store.getQuads(null, null, pair, MODEL_GRAPH).some((q) => !renamed.has(q.subject.value));
    for (const owner of drop) change.removed.push(...links(owner, pair));
    if (keep.length === 0) {
      if (!elsewhere) change.removed.push(...store.getQuads(pair, null, null, MODEL_GRAPH));
      continue;
    }
    if (!elsewhere) {
      change.removed.push(...store.getQuads(pair, nn(PAIR_NAME), null, MODEL_GRAPH));
      change.added.push(named(pair));
      continue;
    }
    for (const owner of keep) {
      let copy = customPropertyIri(owner, target, p.value, p.propertyId);
      if (store.getQuads(nn(copy), null, null, MODEL_GRAPH).length > 0) copy = partIri(owner, 'property', uuid());
      change.removed.push(...links(owner, pair));
      change.added.push(triple(nn(owner), nn(CUSTOM_PROPERTY), nn(copy)));
      for (const q of store.getQuads(pair, null, null, MODEL_GRAPH)) {
        if (q.predicate.value !== PAIR_NAME) change.added.push(triple(nn(copy), q.predicate, q.object));
      }
      change.added.push(named(nn(copy)));
    }
  }
  return change;
}

/**
 * Exactly the quads {@link removeCustomProperty} removes: `owner`'s link to the pair, and the pair itself unless
 * something else links to it as well.
 */
export function collectCustomProperty(store: RdfStore, owner: string, pairIri: string): Quad[] {
  const pair = nn(pairIri);
  const links = store.getQuads(nn(owner), nn(CUSTOM_PROPERTY), pair, MODEL_GRAPH);
  if (links.length === 0) return [];
  const shared = store.getQuads(null, null, pair, MODEL_GRAPH).some((q) => q.subject.value !== owner);
  return shared ? links : [...links, ...store.getQuads(pair, null, null, MODEL_GRAPH)];
}

/** Take a custom property from `owner` ({@link collectCustomProperty}). */
export function removeCustomProperty(store: RdfStore, owner: string, pairIri: string): void {
  const quads = collectCustomProperty(store, owner, pairIri);
  if (quads.length > 0) store.removeQuads(quads);
}
