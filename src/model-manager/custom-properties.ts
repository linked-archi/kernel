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
 * the same concept. An edited value keeps the pair's IRI, as a part is never renamed. A new pair whose IRI an edited
 * one already holds is named by a UUID instead.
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
 * The quads that give `owner` the custom property `name` with `value`, as plain text: none when it has that pair
 * already. Its IRI is the converters' ({@link customPropertyIri}), unless that names another pair now — an edited
 * one — when it is `{owner}/property/{uuid}`.
 */
export function customPropertyQuads(store: RdfStore, owner: string, name: string, value: string): Quad[] {
  let iri = customPropertyIri(owner, name, value);
  const held = store.getQuads(nn(iri), null, null, MODEL_GRAPH).length > 0;
  if (held) {
    const same =
      modelObjects(store, iri, PAIR_NAME).some((n) => n.value === name) && modelObjects(store, iri, PAIR_VALUE).some((v) => v.value === value);
    const linked = modelObjects(store, owner, CUSTOM_PROPERTY).some((p) => p.value === iri);
    if (same) return linked ? [] : [triple(nn(owner), nn(CUSTOM_PROPERTY), nn(iri))];
    iri = partIri(owner, 'property', uuid());
  }
  const pair = nn(iri);
  return [
    triple(nn(owner), nn(CUSTOM_PROPERTY), pair),
    triple(pair, T.rdfType, nn(PROPERTY_VALUE)),
    triple(pair, nn(PAIR_NAME), DataFactory.literal(name) as unknown as Term),
    triple(pair, nn(PAIR_VALUE), DataFactory.literal(value) as unknown as Term),
  ];
}

/** Give `owner` the custom property `name` with `value`; the pair's IRI. */
export function addCustomProperty(store: RdfStore, owner: string, name: string, value: string): string {
  const quads = customPropertyQuads(store, owner, name, value);
  store.addQuads(quads);
  return quads[0]?.object.value ?? customPropertyIri(owner, name, value);
}

/** Replace a pair's value with `value`, as plain text; its IRI stays. */
export function setCustomPropertyValue(store: RdfStore, pairIri: string, value: string): void {
  const stale = store.getQuads(nn(pairIri), nn(PAIR_VALUE), null, MODEL_GRAPH);
  if (stale.length > 0) store.removeQuads(stale);
  store.addQuads([triple(nn(pairIri), nn(PAIR_VALUE), DataFactory.literal(value) as unknown as Term)]);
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
