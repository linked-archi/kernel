/**
 * Custom properties: a name and a value that no vocabulary declares, kept as the Linked.Archi converters keep one
 * (KReq 4.10, KD-12). The concept has a `schema:PropertyValue` through `schema:additionalProperty`, with a
 * `schema:name` and a `schema:value`, both plain text — the value in its language where its source wrote it in one
 * (KD-39):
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
 * and an absent one as `-;`; then, for a value in a language, the language. So a pair added for a name and a value is
 * the resource a converter writes for them on the same concept, and the same text in two languages is two pairs. An
 * edited value, or a new name, keeps the pair's IRI, as a part is never renamed. A new pair whose IRI an edited one
 * already holds is named by a UUID instead.
 *
 * A pair has each value its source gave its property — a text in two languages, three texts (KD-42) — as a
 * `schema:value` of its own, and is named by one of them: the one its source keeps where it keeps one, a file's last.
 * A value that is an amount in a currency is a part of the pair, `{pair}/value/{digest}`, a `schema:MonetaryAmount`
 * with the amount as its `schema:value` and the currency as its `schema:currency`; it goes where its pair goes
 * (KD-43):
 *
 * ```turtle
 * <…/web-shop/property/{digest}> schema:value <…/web-shop/property/{digest}/value/{digest}> .
 * <…/web-shop/property/{digest}/value/{digest}> a schema:MonetaryAmount ;
 *     schema:value "450.50" ;
 *     schema:currency "EUR" .
 * ```
 *
 * A custom property can be made a property of its own — `dcterms:creator`, or `m:costCenter` — and a property's values
 * custom properties again, on one concept or across the model (KReq 4.12, KD-15): {@link customPropertyConversion},
 * {@link customPropertyFromProperty}.
 *
 * A model may define a property for its custom properties (KReq 4.27, KD-47): a property of its own that no class has,
 * with the identifier its source gave it, as an ArchiMate exchange file's property definition of no profile is kept.
 * A pair is one of its values when it says that identifier as its `schema:propertyID` and one of the definition's
 * names as its name: {@link definedCustomProperties}, {@link definedPropertyId}.
 *
 * ```turtle
 * <…/attribute/prop-review> a rdf:Property ;
 *     dcterms:identifier "prop-review" ;
 *     skos:prefLabel "Review date"@en .
 * <…/web-shop/property/{digest}> a schema:PropertyValue ;
 *     schema:propertyID "prop-review" ;
 *     schema:name "Review date" ;
 *     schema:value "2027-01-31" .
 * ```
 */

import { DataFactory } from 'n3';
import type { NamedNode, Quad, Term } from '@rdfjs/types';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { isPartNamed, partIri, uuid } from '../rdf-engine/iri.js';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import { keyDigest, partKey } from './short-hash.js';
import { IRI, T, nn, triple } from './vocabulary.js';

/** The predicate a concept has its custom properties through. */
export const CUSTOM_PROPERTY = NAMESPACES.schema + 'additionalProperty';
/** The class of a custom property's pair. */
export const PROPERTY_VALUE = NAMESPACES.schema + 'PropertyValue';
/** A pair's name, its value and the source's identifier for its property. */
export const PAIR_NAME = NAMESPACES.schema + 'name';
export const PAIR_VALUE = NAMESPACES.schema + 'value';
export const PAIR_PROPERTY_ID = NAMESPACES.schema + 'propertyID';
/** The class of a value that is an amount in a currency, and what says the currency (KD-43). */
export const MONETARY_AMOUNT = NAMESPACES.schema + 'MonetaryAmount';
export const AMOUNT_CURRENCY = NAMESPACES.schema + 'currency';

const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;
const XSD_STRING = NAMESPACES.xsd + 'string';

/** One value of a custom property (KD-42). */
export interface CustomPropertyValue {
  /** The value as text: for an amount in a currency, the amount. */
  value: string;
  /** Its language, when it has one. */
  language?: string;
  /** Its datatype, when it is not a plain string. */
  datatype?: string;
  /** Its currency, when it is an amount written with one — `EUR` (KD-43). */
  currency?: string;
}

/** A custom property of a concept. */
export interface CustomProperty {
  /** The pair's IRI. */
  iri: string;
  /** Its `schema:name`; empty when it has none. */
  name: string;
  /** Its `schema:value` as text — the first of {@link values} —; empty when it has none. */
  value: string;
  /** That value's language, when it has one. */
  language?: string;
  /** That value's datatype, when it is not a plain string. */
  datatype?: string;
  /** That value's currency, when it is an amount written with one (KD-43). */
  currency?: string;
  /**
   * Each value the pair has (KD-42), one in no language first, then by language, by text, by datatype and by
   * currency; none for a pair without a value.
   */
  values: CustomPropertyValue[];
  /** Its `schema:propertyID`, when the source gave one. */
  propertyId?: string;
}

/** A language as a literal carries it — trimmed, in lower case —, or none. */
function languageTag(language: string | undefined): string | undefined {
  return language?.trim().toLowerCase() || undefined;
}

/** The language a value is written in, or none. */
function languageOf(term: Term | undefined): string | undefined {
  return term?.termType === 'Literal' ? (term as { language?: string }).language || undefined : undefined;
}

/**
 * The IRI the converters give a pair on `owner` that says these things: `{owner}/property/{digest}`
 * (`PartIri.propertyValue`). A value's `language` is part of what the pair says, after the rest (KD-39): the same
 * text in two languages is two pairs. A value in none is keyed without it, as the converters key every pair.
 */
export function customPropertyIri(
  owner: string,
  name?: string,
  value?: string,
  propertyId?: string,
  description?: string,
  language?: string,
): string {
  const tag = value === undefined ? undefined : languageTag(language);
  const said = [propertyId, name, value, description, ...(tag ? [tag] : [])];
  return partIri(owner, 'property', keyDigest(partKey(owner, 'property', ...said)));
}

function modelObjects(store: RdfStore, subject: string, predicate: string): Term[] {
  return store.getQuads(nn(subject), nn(predicate), null, MODEL_GRAPH).map((q) => q.object);
}

/** A digest or a UUID: what names a part that holds a value. */
const VALUE_KEY = /[0-9a-f]{20}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/**
 * Whether `term` is the part of the pair `pairIri` that holds one of its values — an amount with its currency (KD-43):
 * a resource named under the pair, `{pair}/value/{key}`. Any other resource a pair has as a value is a link to
 * something of its own, and is left where it is.
 */
export function isCustomPropertyValuePart(pairIri: string, term: Term): boolean {
  return term.termType === 'NamedNode' && isPartNamed(pairIri, term.value, 'value', VALUE_KEY);
}

/**
 * The IRI of the part of the pair `pairIri` that holds the amount `value` in `currency` (KD-43):
 * `{pair}/value/{digest}`, the digest DD-41's of the pair, `value`, the amount and the currency.
 */
export function customPropertyValueIri(pairIri: string, value: string, currency: string): string {
  return partIri(pairIri, 'value', keyDigest(partKey(pairIri, 'value', value, currency)));
}

/** What a literal says: its text, its language, its datatype unless a plain string. A link says its address. */
function written(term: Term | undefined): CustomPropertyValue {
  const language = languageOf(term);
  const datatype = term?.termType === 'Literal' && !language ? (term as { datatype?: { value: string } }).datatype?.value : undefined;
  return {
    value: term?.value ?? '',
    ...(language ? { language } : {}),
    ...(datatype && datatype !== XSD_STRING ? { datatype } : {}),
  };
}

/** A value of the pair `pairIri` as its term says it: text, or the amount and the currency its part holds. */
function valueOf(store: RdfStore, pairIri: string, term: Term): CustomPropertyValue {
  if (!isCustomPropertyValuePart(pairIri, term)) return written(term);
  const amounts = modelObjects(store, term.value, PAIR_VALUE).sort((a, b) => a.value.localeCompare(b.value));
  const currency = modelObjects(store, term.value, AMOUNT_CURRENCY).map((c) => c.value).sort()[0];
  return { ...written(amounts[0]), ...(currency ? { currency } : {}) };
}

function byValue(a: CustomPropertyValue, b: CustomPropertyValue): number {
  return (
    (a.language ?? '').localeCompare(b.language ?? '') ||
    a.value.localeCompare(b.value) ||
    (a.datatype ?? '').localeCompare(b.datatype ?? '') ||
    (a.currency ?? '').localeCompare(b.currency ?? '')
  );
}

/** Whether two values say the same: text, language, datatype and currency. */
function sameValue(a: CustomPropertyValue, b: CustomPropertyValue): boolean {
  return byValue(a, b) === 0;
}

/** Each value of the pair `pairIri` with the term that says it, in the order {@link CustomProperty.values} has. */
function pairValues(store: RdfStore, pairIri: string): Array<{ term: Term; says: CustomPropertyValue }> {
  return modelObjects(store, pairIri, PAIR_VALUE)
    .map((term) => ({ term, says: valueOf(store, pairIri, term) }))
    .sort((a, b) => byValue(a.says, b.says) || a.term.value.localeCompare(b.term.value));
}

/**
 * A pair's own statements with those of each part that holds a value of it (KD-43): what goes when the pair goes.
 */
export function customPropertyPairQuads(store: RdfStore, pairIri: string): Quad[] {
  const quads = store.getQuads(nn(pairIri), null, null, MODEL_GRAPH);
  const parts = quads.filter((q) => q.predicate.value === PAIR_VALUE && isCustomPropertyValuePart(pairIri, q.object));
  return [...quads, ...parts.flatMap((q) => store.getQuads(q.object as NamedNode, null, null, MODEL_GRAPH))];
}

/**
 * A concept's custom properties, by name and then by value — a pair of several by its first (KD-42) —; one text in
 * several languages by language, one amount in several currencies by currency, then by IRI.
 */
export function customPropertiesOf(store: RdfStore, owner: string): CustomProperty[] {
  const found: CustomProperty[] = [];
  for (const pair of modelObjects(store, owner, CUSTOM_PROPERTY)) {
    // Model data has no blank nodes (KReq 4.5), and a literal is no pair.
    if (pair.termType !== 'NamedNode') continue;
    const name = modelObjects(store, pair.value, PAIR_NAME)[0];
    const id = modelObjects(store, pair.value, PAIR_PROPERTY_ID)[0];
    const values = pairValues(store, pair.value).map((v) => v.says);
    found.push({
      iri: pair.value,
      name: name?.value ?? '',
      ...(values[0] ?? { value: '' }),
      values,
      ...(id ? { propertyId: id.value } : {}),
    });
  }
  return found.sort(
    (a, b) =>
      a.name.localeCompare(b.name) ||
      a.value.localeCompare(b.value) ||
      (a.language ?? '').localeCompare(b.language ?? '') ||
      (a.currency ?? '').localeCompare(b.currency ?? '') ||
      a.iri.localeCompare(b.iri),
  );
}

/**
 * A property the model defines for its custom properties (KReq 4.27, KD-47): one of the model's own that no class
 * has — an `rdf:Property` in the model's graph with neither `rdfs:domain` nor `arch:domainIncludes`, and no property
 * of a kind that is offered for itself (`owl:DatatypeProperty`, `owl:AnnotationProperty`, `owl:ObjectProperty`,
 * KReq 4.17) — that keeps the identifier its source gave it (`dcterms:identifier`) and has a name.
 */
export interface DefinedCustomProperty {
  /** The definition's IRI. */
  iri: string;
  /** Its identifier — its first, as text —: what a custom property of it says as its `schema:propertyID`. */
  identifier: string;
  /**
   * Its names — its `skos:prefLabel`s, else its `rdfs:label`s —, each once: one in English first, then one in no
   * language, then by language and by text.
   */
  names: string[];
  /** What it says it is (`skos:definition`): in English, else in no language, else its first by language. */
  description?: string;
}

/** The model's triples by pattern: what {@link definedCustomPropertiesIn} reads. */
export type ModelQuads = (subject: Term | null, predicate: Term | null, object: Term | null) => Iterable<Quad>;

const RDF_PROPERTY = NAMESPACES.rdf + 'Property';
/** The kinds of property that are offered for themselves, with a statement of their own as a value (KReq 4.17). */
const OWL_PROPERTY_KINDS = new Set(['DatatypeProperty', 'AnnotationProperty', 'ObjectProperty'].map((kind) => NAMESPACES.owl + kind));
const DOMAIN_PREDICATES = [NAMESPACES.rdfs + 'domain', NAMESPACES.arch + 'domainIncludes'];

/** Text by its code points' order — an identifier's, whatever the language of the computer. */
const asText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Texts in the order they are preferred in: English, then no language, then by language; each language by text. */
function preferred(terms: Iterable<Term>): string[] {
  const rank = (language: string) => (language === 'en' ? 0 : language.startsWith('en-') ? 1 : language === '' ? 2 : 3);
  const said = [...terms]
    .filter((term) => term.termType === 'Literal' && term.value.trim() !== '')
    .map((term) => ({ text: term.value, language: (languageOf(term) ?? '').toLowerCase() }))
    .sort((a, b) => rank(a.language) - rank(b.language) || asText(a.language, b.language) || asText(a.text, b.text));
  return [...new Set(said.map((s) => s.text))];
}

/**
 * The properties the model defines for its custom properties ({@link DefinedCustomProperty}), by identifier and then by
 * IRI, read from the model's triples by pattern — for a reader that has them at hand, as the property catalog has
 * (KD-22).
 */
export function definedCustomPropertiesIn(quads: ModelQuads): DefinedCustomProperty[] {
  const objects = (subject: Term, predicate: string) => [...quads(subject, nn(predicate), null)].map((q) => q.object);
  const found: DefinedCustomProperty[] = [];
  const seen = new Set<string>();
  for (const { subject } of quads(null, T.rdfType, nn(RDF_PROPERTY))) {
    // Model data has no blank nodes (KReq 4.5).
    if (subject.termType !== 'NamedNode' || seen.has(subject.value)) continue;
    seen.add(subject.value);
    if (objects(subject, IRI.rdfType).some((type) => OWL_PROPERTY_KINDS.has(type.value))) continue;
    if (DOMAIN_PREDICATES.some((predicate) => objects(subject, predicate).length > 0)) continue;
    const identifier = objects(subject, IRI.dctermsIdentifier)
      .filter((term) => term.termType === 'Literal' && term.value !== '')
      .map((term) => term.value)
      .sort(asText)[0];
    if (identifier === undefined) continue;
    const names = [IRI.prefLabel, IRI.rdfsLabel].map((predicate) => preferred(objects(subject, predicate))).find((said) => said.length > 0);
    if (!names) continue;
    const description = preferred(objects(subject, IRI.definition))[0];
    found.push({ iri: subject.value, identifier, names, ...(description ? { description } : {}) });
  }
  return found.sort((a, b) => asText(a.identifier, b.identifier) || asText(a.iri, b.iri));
}

/** The properties the model defines for its custom properties ({@link DefinedCustomProperty}), by identifier and then by IRI. */
export function definedCustomProperties(store: RdfStore): DefinedCustomProperty[] {
  return definedCustomPropertiesIn((subject, predicate, object) =>
    store.getQuads(subject as NamedNode | null, predicate as NamedNode | null, object as NamedNode | null, MODEL_GRAPH),
  );
}

/**
 * The identifier of the property the model defines by `name` for its custom properties (KReq 4.27, KD-47): what a
 * custom property added by that name says as its `schema:propertyID` ({@link customPropertyQuads}), so that it is a
 * value of that definition and not of another by the same name. Of two definitions that share the name, the first by
 * identifier. `undefined` when the model defines none by it: the name is then a custom property's alone.
 */
export function definedPropertyId(store: RdfStore, name: string): string | undefined {
  return definedCustomProperties(store).find((definition) => definition.names.includes(name))?.identifier;
}

/**
 * The quads that give `owner` the custom property `name` with `value`, as plain text — and, from a source that
 * identifies its properties (an ArchiMate exchange file's `propertyDefinitionRef`), its `schema:propertyID`; from one
 * that writes a value in a `language` (the file's `xml:lang`), the value in it (KD-39); from one that writes an amount
 * with its `currency`, the value as a part of the pair that holds both (KD-43): none when it has that pair already.
 * A name or a value the source lacks is left out, as the converters leave it out. Its IRI is the converters'
 * ({@link customPropertyIri}), unless that names another pair now — an edited one — when it is
 * `{owner}/property/{uuid}`. A property of several values is named by one of them, and has the others through
 * {@link customPropertyValueQuads} (KD-42).
 */
export function customPropertyQuads(
  store: RdfStore,
  owner: string,
  name: string | undefined,
  value: string | undefined,
  propertyId?: string,
  language?: string,
  currency?: string,
): Quad[] {
  const tag = value === undefined ? undefined : languageTag(language);
  const unit = value === undefined ? undefined : currency?.trim() || undefined;
  let iri = customPropertyIri(owner, name, value, propertyId, undefined, tag);
  if (store.getQuads(nn(iri), null, null, MODEL_GRAPH).length > 0) {
    const says = (predicate: string, text: string | undefined) => {
      const objects = modelObjects(store, iri, predicate);
      return text === undefined ? objects.length === 0 : objects.some((o) => o.value === text);
    };
    // The same text in another language, or in none, is another value; so is the same amount in another currency.
    const valued =
      value === undefined
        ? says(PAIR_VALUE, value)
        : pairValues(store, iri).some((v) => v.says.value === value && v.says.language === tag && v.says.currency === unit);
    const same = says(PAIR_NAME, name) && valued && says(PAIR_PROPERTY_ID, propertyId);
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
    ...(value === undefined ? [] : valueQuads(iri, { value, ...(tag ? { language: tag } : {}), ...(unit ? { currency: unit } : {}) })),
  ];
}

/** The term of a value that is text: in its language, else of its datatype, else plain. */
function valueTerm(says: CustomPropertyValue): Term {
  const language = languageTag(says.language);
  if (language) return DataFactory.literal(says.value, language) as unknown as Term;
  const typed = says.datatype && says.datatype !== XSD_STRING ? DataFactory.namedNode(says.datatype) : undefined;
  return (typed ? DataFactory.literal(says.value, typed) : DataFactory.literal(says.value)) as unknown as Term;
}

/** The quads that say one value of the pair `pairIri`: text, or an amount in a currency as a part of the pair (KD-43). */
function valueQuads(pairIri: string, says: CustomPropertyValue): Quad[] {
  const pair = nn(pairIri);
  const currency = says.currency?.trim();
  if (!currency) return [triple(pair, nn(PAIR_VALUE), valueTerm(says))];
  const part = nn(customPropertyValueIri(pairIri, says.value, currency));
  return [
    triple(pair, nn(PAIR_VALUE), part),
    triple(part, T.rdfType, nn(MONETARY_AMOUNT)),
    triple(part, nn(PAIR_VALUE), valueTerm({ value: says.value, datatype: says.datatype })),
    triple(part, nn(AMOUNT_CURRENCY), DataFactory.literal(currency) as unknown as Term),
  ];
}

/**
 * The quads that give the pair `pairIri` each of `values` it does not say yet (KD-42): a text in its language or of
 * its datatype, an amount in its currency (KD-43). A property its source gives several values — a text in two
 * languages, three texts — is one pair with each; the pair keeps its IRI, which one of its values named.
 */
export function customPropertyValueQuads(store: RdfStore, pairIri: string, values: readonly CustomPropertyValue[]): Quad[] {
  const said = pairValues(store, pairIri).map((v) => v.says);
  const quads: Quad[] = [];
  for (const value of values) {
    const says: CustomPropertyValue = {
      value: value.value,
      ...(languageTag(value.language) ? { language: languageTag(value.language) } : {}),
      ...(!languageTag(value.language) && value.datatype && value.datatype !== XSD_STRING ? { datatype: value.datatype } : {}),
      ...(value.currency?.trim() ? { currency: value.currency.trim() } : {}),
    };
    if (said.some((v) => sameValue(v, says))) continue;
    said.push(says);
    quads.push(...valueQuads(pairIri, says));
  }
  return quads;
}

/** Give the pair `pairIri` each of `values` it does not say yet ({@link customPropertyValueQuads}). */
export function addCustomPropertyValues(store: RdfStore, pairIri: string, values: readonly CustomPropertyValue[]): void {
  const quads = customPropertyValueQuads(store, pairIri, values);
  if (quads.length > 0) store.addQuads(quads);
}

/** Give `owner` the custom property `name` with `value` ({@link customPropertyQuads}); the pair's IRI. */
export function addCustomProperty(
  store: RdfStore,
  owner: string,
  name: string | undefined,
  value: string | undefined,
  propertyId?: string,
  language?: string,
  currency?: string,
): string {
  const quads = customPropertyQuads(store, owner, name, value, propertyId, language, currency);
  store.addQuads(quads);
  return quads[0]?.object.value ?? customPropertyIri(owner, name, value, propertyId, undefined, language);
}

/**
 * Replace a value of a pair with `value`; the pair's IRI stays. The value replaced is `of`, where the pair has it,
 * else the first it has ({@link CustomProperty.value}), and its other values stay (KD-42). The new text is in the
 * language the value was in (KD-39), else plain. Of an amount in a currency the amount is replaced, and its currency
 * and its part stay (KD-43). A pair with no value, or without `of`, is given `value`.
 */
export function setCustomPropertyValue(
  store: RdfStore,
  pairIri: string,
  value: string,
  of?: Pick<CustomPropertyValue, 'value' | 'language' | 'currency'>,
): void {
  const values = pairValues(store, pairIri);
  const wanted = of && { value: of.value, language: languageTag(of.language), currency: of.currency?.trim() || undefined };
  const stale = wanted
    ? values.find((v) => v.says.value === wanted.value && v.says.language === wanted.language && v.says.currency === wanted.currency)
    : values[0];
  const pair = nn(pairIri);
  if (!stale) {
    store.addQuads([triple(pair, nn(PAIR_VALUE), DataFactory.literal(value) as unknown as Term)]);
    return;
  }
  if (isCustomPropertyValuePart(pairIri, stale.term)) {
    // The amount, of its datatype where the new text is one of it.
    const part = stale.term as NamedNode;
    const amounts = store.getQuads(part, nn(PAIR_VALUE), null, MODEL_GRAPH);
    const datatype = stale.says.datatype && fitsDatatype(value.trim(), stale.says.datatype) ? stale.says.datatype : undefined;
    if (amounts.length > 0) store.removeQuads(amounts);
    store.addQuads([triple(part, nn(PAIR_VALUE), valueTerm({ value, datatype }))]);
    return;
  }
  store.removeQuads(store.getQuads(pair, nn(PAIR_VALUE), stale.term as NamedNode, MODEL_GRAPH));
  store.addQuads([triple(pair, nn(PAIR_VALUE), DataFactory.literal(value, stale.says.language) as unknown as Term)]);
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
 * What a property takes, for a custom property's values written as its own (KReq 4.12, KD-15): as a consumer reads it
 * from the property's shape for the concept's type, else from its vocabulary.
 */
export interface ConversionTarget {
  /** Its values are resources: a value that is an absolute IRI (`https://…`, `urn:…`) is written as one. */
  links?: boolean;
  /** Its datatype (`xsd:decimal`): a value is written of it when it is one of the datatype's ({@link fitsDatatype}). */
  datatype?: string;
  /** The values it takes one of (`sh:in`): a value is the one it is, or names — by value or label, in any case. */
  choices?: ReadonlyArray<{ value: string; label?: string; isIri?: boolean }>;
  /** The language text with none is written in (documentation text in English); none, plain text. */
  language?: string;
}

/** A conversion of a custom property ({@link customPropertyConversion}): the change, and the values it leaves. */
export interface CustomPropertyConversion extends CustomPropertyRename {
  /**
   * The values that stay custom properties, as the property does not take them — `abc` for a number, a value not in its
   * list, a pair without a value — each by its concept and its pair.
   */
  kept: Array<{ owner: string; pair: string; value: string }>;
}

/**
 * The change that makes `owner`'s custom property `name` — each of its pairs by that name — the property `predicate`
 * (KReq 4.12, KD-15): each value written as `predicate`'s, as `target` says it takes one, and the pair taken away —
 * unless something else links to it, when only the concept's link goes. A value it does not take stays a custom
 * property (`kept`). A value the concept has by `predicate` already is not added twice. Nothing for
 * `schema:additionalProperty` or RDF's own.
 */
export function customPropertyConversion(
  store: RdfStore,
  owner: string,
  name: string,
  predicate: string,
  target: ConversionTarget = {},
): CustomPropertyConversion {
  return conversionChange(store, [owner], name, predicate, target);
}

/** The same across the model: on everything that has the custom property `name` ({@link customPropertyOwners}). */
export function customPropertyConversionInModel(
  store: RdfStore,
  name: string,
  predicate: string,
  target: ConversionTarget = {},
): CustomPropertyConversion {
  return conversionChange(store, customPropertyOwners(store, name), name, predicate, target);
}

/** Make `owner`'s custom property `name` the property `predicate` ({@link customPropertyConversion}); the values kept. */
export function convertCustomProperty(
  store: RdfStore,
  owner: string,
  name: string,
  predicate: string,
  target: ConversionTarget = {},
): CustomPropertyConversion['kept'] {
  const change = customPropertyConversion(store, owner, name, predicate, target);
  apply(store, change);
  return change.kept;
}

/** Make the custom property `name` the property `predicate` across the model ({@link customPropertyConversionInModel}). */
export function convertCustomPropertyInModel(
  store: RdfStore,
  name: string,
  predicate: string,
  target: ConversionTarget = {},
): CustomPropertyConversion['kept'] {
  const change = customPropertyConversionInModel(store, name, predicate, target);
  apply(store, change);
  return change.kept;
}

/**
 * Everything in the model with a value of `predicate`: its elements, relationships and views, and the model itself,
 * sorted by IRI — not a custom property's pair, a provenance record (`prov:` types) or a part of a diagram
 * (`arch-vis:` types), whose statements are no concept's properties.
 */
export function propertyOwners(store: RdfStore, predicate: string): string[] {
  const owners = new Set<string>();
  for (const q of store.getQuads(null, nn(predicate), null, MODEL_GRAPH)) {
    if (q.subject.termType === 'NamedNode' && isConcept(store, q.subject.value)) owners.add(q.subject.value);
  }
  return [...owners].sort();
}

/**
 * The change that makes `owner`'s values of `predicate` its custom property `name` (KReq 4.12, KD-15): each value a pair,
 * named as {@link customPropertyQuads} names one, the value as written — text with its language or datatype, and a
 * link its address, as text — and the statement taken away. A value the concept has by that name already is not had
 * twice. Nothing when `name`, trimmed, is empty, or for `schema:additionalProperty` or RDF's own.
 */
export function customPropertyFromProperty(store: RdfStore, owner: string, predicate: string, name: string): CustomPropertyRename {
  return fromPropertyChange(store, [owner], predicate, name);
}

/** The same across the model: on everything that has a value of `predicate` ({@link propertyOwners}). */
export function customPropertyFromPropertyInModel(store: RdfStore, predicate: string, name: string): CustomPropertyRename {
  return fromPropertyChange(store, propertyOwners(store, predicate), predicate, name);
}

/** Make `owner`'s values of `predicate` its custom property `name` ({@link customPropertyFromProperty}). */
export function makeCustomProperty(store: RdfStore, owner: string, predicate: string, name: string): void {
  apply(store, customPropertyFromProperty(store, owner, predicate, name));
}

/** Make the values of `predicate` the custom property `name` across the model ({@link customPropertyFromPropertyInModel}). */
export function makeCustomPropertyInModel(store: RdfStore, predicate: string, name: string): void {
  apply(store, customPropertyFromPropertyInModel(store, predicate, name));
}

/** Whether a property can be converted to or from: not the custom properties' own link, nor RDF's (`rdf:type`). */
function convertible(predicate: string): boolean {
  return Boolean(predicate) && predicate !== CUSTOM_PROPERTY && !predicate.startsWith(NAMESPACES.rdf);
}

/** Whether `iri` is a concept of the model — typed, and no pair, provenance record or diagram part. */
function isConcept(store: RdfStore, iri: string): boolean {
  const types = modelObjects(store, iri, T.rdfType.value);
  const notConcepts = [NAMESPACES.prov, NAMESPACES['arch-vis']];
  return types.length > 0 && !types.some((t) => t.value === PROPERTY_VALUE || notConcepts.some((ns) => t.value.startsWith(ns)));
}

/** What a value says, as a pair has it: its text, its language, its datatype unless a plain string, its currency. */
function saysOf(value: string, language?: string, datatype?: string, currency?: string): string {
  return JSON.stringify([value, language ?? '', datatype && datatype !== XSD_STRING ? datatype : '', currency ?? '']);
}

/** Whether two terms are the same: kind, text, language and datatype. */
function sameTerm(a: Term, b: Term): boolean {
  const lit = (t: Term) => (t.termType === 'Literal' ? `${(t as { language?: string }).language ?? ''}^${(t as { datatype?: { value: string } }).datatype?.value ?? ''}` : '');
  return a.termType === b.termType && a.value === b.value && lit(a) === lit(b);
}

const RDF_LANG_STRING = NAMESPACES.rdf + 'langString';
/** An absolute IRI as typed: a scheme and `//`, or a URN. */
const ABSOLUTE_IRI = /^(?:[A-Za-z][A-Za-z0-9+.-]*:\/\/\S+|urn:\S+:\S+)$/i;

/**
 * A custom property's value as the property `target` describes takes it; `undefined`, one it does not take — an
 * amount in a currency among them, which a statement of the property has no place for (KD-43).
 */
function convertedTerm(p: CustomPropertyValue, target: ConversionTarget): Term | undefined {
  const text = p.value;
  if (text === '' || p.currency) return undefined;
  const typed = (value: string, datatype?: string) =>
    (datatype ? DataFactory.literal(value, DataFactory.namedNode(datatype)) : DataFactory.literal(value)) as unknown as Term;
  const datatype = target.datatype && target.datatype !== XSD_STRING && target.datatype !== RDF_LANG_STRING ? target.datatype : undefined;
  if (target.choices) {
    const wanted = text.trim().toLowerCase();
    const choice = target.choices.find((c) => c.value.toLowerCase() === wanted || c.label?.trim().toLowerCase() === wanted);
    if (!choice) return undefined;
    return choice.isIri ? nn(choice.value) : typed(choice.value, datatype);
  }
  if (target.links && !p.language && !p.datatype && ABSOLUTE_IRI.test(text.trim())) return nn(text.trim());
  if (datatype) return fitsDatatype(text.trim(), datatype) ? typed(text.trim(), datatype) : undefined;
  // Text: in its own language, else of its own datatype, else in the language given — text in a language needs one.
  const language = p.language ?? (p.datatype ? undefined : target.language || undefined);
  if (language) return DataFactory.literal(text, language) as unknown as Term;
  if (target.datatype === RDF_LANG_STRING) return undefined;
  return typed(text, p.datatype);
}

/** The conversion of `name` on `owners` to `predicate`, each pair once ({@link customPropertyConversion}). */
function conversionChange(
  store: RdfStore,
  owners: readonly string[],
  name: string,
  predicate: string,
  target: ConversionTarget,
): CustomPropertyConversion {
  const change: CustomPropertyConversion = { removed: [], added: [], kept: [] };
  if (!convertible(predicate)) return change;
  const converted = new Set(owners);
  const gone = new Set<string>();
  const added: Array<{ owner: string; term: Term }> = [];
  for (const owner of owners) {
    const has = store.getQuads(nn(owner), nn(predicate), null, MODEL_GRAPH).map((q) => q.object);
    for (const p of customPropertiesOf(store, owner).filter((p) => p.name === name)) {
      // A pair is converted whole: each of its values a statement (KD-42). With one the property does not take, it
      // stays as it is, and so does a pair without a value.
      const terms = p.values.map((value) => convertedTerm(value, target));
      if (terms.length === 0 || terms.some((term) => !term)) {
        const left = p.values.filter((_, i) => !terms[i]);
        for (const value of left.length > 0 ? left : [p]) change.kept.push({ owner, pair: p.iri, value: value.value });
        continue;
      }
      const pair = nn(p.iri);
      change.removed.push(...store.getQuads(nn(owner), nn(CUSTOM_PROPERTY), pair, MODEL_GRAPH));
      for (const term of terms as Term[]) {
        if (has.some((o) => sameTerm(o, term)) || added.some((a) => a.owner === owner && sameTerm(a.term, term))) continue;
        added.push({ owner, term });
        change.added.push(triple(nn(owner), nn(predicate), term));
      }
      // The pair goes once — unless something besides the concepts converted links to it.
      const elsewhere = store.getQuads(null, null, pair, MODEL_GRAPH).some((q) => !converted.has(q.subject.value));
      if (!elsewhere && !gone.has(p.iri)) {
        gone.add(p.iri);
        change.removed.push(...customPropertyPairQuads(store, p.iri));
      }
    }
  }
  return change;
}

/** The custom property `name` made of `predicate`'s values on `owners` ({@link customPropertyFromProperty}). */
function fromPropertyChange(store: RdfStore, owners: readonly string[], predicate: string, name: string): CustomPropertyRename {
  const target = name.trim();
  const change: CustomPropertyRename = { removed: [], added: [] };
  if (!target || !convertible(predicate)) return change;
  const minted = new Set<string>();
  for (const owner of owners) {
    const held = new Set(
      customPropertiesOf(store, owner)
        .filter((p) => p.name === target)
        .flatMap((p) => p.values.map((v) => saysOf(v.value, v.language, v.datatype, v.currency))),
    );
    for (const q of store.getQuads(nn(owner), nn(predicate), null, MODEL_GRAPH)) {
      if (q.object.termType !== 'NamedNode' && q.object.termType !== 'Literal') continue;
      change.removed.push(q);
      // A link's address, as text; a literal as written.
      const value = q.object.termType === 'NamedNode' ? (DataFactory.literal(q.object.value) as unknown as Term) : q.object;
      const language = (value as { language?: string }).language || undefined;
      const datatype = language ? undefined : (value as { datatype?: { value: string } }).datatype?.value;
      const says = saysOf(value.value, language, datatype);
      if (held.has(says)) continue;
      held.add(says);
      let iri = customPropertyIri(owner, target, value.value, undefined, undefined, language);
      if (minted.has(iri) || store.getQuads(nn(iri), null, null, MODEL_GRAPH).length > 0) iri = partIri(owner, 'property', uuid());
      minted.add(iri);
      const pair = nn(iri);
      change.added.push(
        triple(nn(owner), nn(CUSTOM_PROPERTY), pair),
        triple(pair, T.rdfType, nn(PROPERTY_VALUE)),
        triple(pair, nn(PAIR_NAME), DataFactory.literal(target) as unknown as Term),
        triple(pair, nn(PAIR_VALUE), value),
      );
    }
  }
  return change;
}

const INTEGER = /^[+-]?\d+$/;
const ZONE = '(?:Z|[+-]\\d{2}:\\d{2})?';
/** The lexical forms of the XSD datatypes la-gram's fields write, and those like them. */
const LEXICAL: Record<string, RegExp> = {
  integer: INTEGER,
  long: INTEGER,
  int: INTEGER,
  short: INTEGER,
  byte: INTEGER,
  nonNegativeInteger: /^\+?\d+$|^-0+$/,
  unsignedLong: /^\+?\d+$/,
  unsignedInt: /^\+?\d+$/,
  unsignedShort: /^\+?\d+$/,
  unsignedByte: /^\+?\d+$/,
  positiveInteger: /^\+?0*[1-9]\d*$/,
  nonPositiveInteger: /^-\d+$|^[+-]?0+$/,
  negativeInteger: /^-0*[1-9]\d*$/,
  decimal: /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/,
  double: /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[+-]?INF|NaN)$/,
  float: /^(?:[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[+-]?INF|NaN)$/,
  boolean: /^(?:true|false|1|0)$/,
  date: new RegExp(`^-?\\d{4,}-\\d{2}-\\d{2}${ZONE}$`),
  dateTime: new RegExp(`^-?\\d{4,}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?${ZONE}$`),
  time: new RegExp(`^\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?${ZONE}$`),
  gYear: new RegExp(`^-?\\d{4,}${ZONE}$`),
  gYearMonth: new RegExp(`^-?\\d{4,}-\\d{2}${ZONE}$`),
  anyURI: /^\S*$/,
};

/**
 * Whether `text` is written as a value of the XSD `datatype` is (`300` an `xsd:decimal`, `2026-11-29` an `xsd:date`):
 * by its lexical form, not its range — `300` is taken as an `xsd:byte` too. A datatype other than these is taken as
 * fitting, to be judged by validation.
 */
export function fitsDatatype(text: string, datatype: string): boolean {
  if (!datatype.startsWith(NAMESPACES.xsd)) return true;
  const form = LEXICAL[datatype.slice(NAMESPACES.xsd.length)];
  return form ? form.test(text) : true;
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
  // What a pair says, besides its name: each of its values, as written.
  const says = (p: CustomProperty) => JSON.stringify(p.values.map((v) => saysOf(v.value, v.language, v.datatype, v.currency)));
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
      if (!elsewhere) change.removed.push(...customPropertyPairQuads(store, iri));
      continue;
    }
    if (!elsewhere) {
      change.removed.push(...store.getQuads(pair, nn(PAIR_NAME), null, MODEL_GRAPH));
      change.added.push(named(pair));
      continue;
    }
    for (const owner of keep) {
      let copy = customPropertyIri(owner, target, p.value, p.propertyId, undefined, p.language);
      if (store.getQuads(nn(copy), null, null, MODEL_GRAPH).length > 0) copy = partIri(owner, 'property', uuid());
      change.removed.push(...links(owner, pair));
      change.added.push(triple(nn(owner), nn(CUSTOM_PROPERTY), nn(copy)));
      for (const q of store.getQuads(pair, null, null, MODEL_GRAPH)) {
        if (q.predicate.value === PAIR_NAME) continue;
        // A value held by a part of the pair is the copy's by a part of its own (KD-43).
        if (q.predicate.value === PAIR_VALUE && isCustomPropertyValuePart(iri, q.object)) change.added.push(...valueQuads(copy, valueOf(store, iri, q.object)));
        else change.added.push(triple(nn(copy), q.predicate, q.object));
      }
      change.added.push(named(nn(copy)));
    }
  }
  return change;
}

/**
 * Exactly the quads {@link removeCustomProperty} removes: `owner`'s link to the pair, and the pair itself — with each
 * part that holds a value of it (KD-43) — unless something else links to it as well.
 */
export function collectCustomProperty(store: RdfStore, owner: string, pairIri: string): Quad[] {
  const pair = nn(pairIri);
  const links = store.getQuads(nn(owner), nn(CUSTOM_PROPERTY), pair, MODEL_GRAPH);
  if (links.length === 0) return [];
  const shared = store.getQuads(null, null, pair, MODEL_GRAPH).some((q) => q.subject.value !== owner);
  return shared ? links : [...links, ...customPropertyPairQuads(store, pairIri)];
}

/** Take a custom property from `owner` ({@link collectCustomProperty}). */
export function removeCustomProperty(store: RdfStore, owner: string, pairIri: string): void {
  const quads = collectCustomProperty(store, owner, pairIri);
  if (quads.length > 0) store.removeQuads(quads);
}
