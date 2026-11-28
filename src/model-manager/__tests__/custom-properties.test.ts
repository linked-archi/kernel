import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { collectElementQuads } from '../cascade.js';
import {
  CUSTOM_PROPERTY,
  PAIR_NAME,
  PAIR_VALUE,
  addCustomProperty,
  collectCustomProperty,
  customPropertiesOf,
  customPropertyIri,
  customPropertyQuads,
  removeCustomProperty,
  setCustomPropertyValue,
} from '../custom-properties.js';
import { typeClosure } from '../model-queries.js';
import { PropertyCatalog } from '../property-catalog.js';
import { nn } from '../vocabulary.js';

/**
 * Custom properties (KReq 4.10, KD-12): a name and a value no vocabulary declares, as the converters write them — a
 * `schema:PropertyValue` through `schema:additionalProperty`, named `{concept}/property/{digest}`.
 */
const EX = 'https://example.org/lang#';
const M = 'https://example.org/m/';

const DATA = `
@prefix ex: <${EX}> .
@prefix m: <${M}> .
@prefix arch: <${NAMESPACES.arch}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .
@prefix schema: <${NAMESPACES.schema}> .

<https://example.org/lang> {
  ex:Component rdfs:subClassOf arch:Element .
  ex:Actor rdfs:subClassOf arch:Element .
}

m:model a arch:Model ; schema:additionalProperty m:model-pair .
m:model-pair a schema:PropertyValue ; schema:name "Release" ; schema:value "2026.1" .
m:c1 a ex:Component ; schema:additionalProperty m:c1-owner, m:c1-tier .
m:c1-owner a schema:PropertyValue ; schema:name "Owner" ; schema:value "Team A" .
m:c1-tier a schema:PropertyValue ; schema:name "Tier" ; schema:value "1"@en ; schema:propertyID "prop-tier" .
m:c2 a ex:Component ; schema:additionalProperty m:c2-owner .
m:c2-owner a schema:PropertyValue ; schema:name "Owner" ; schema:value "Team A" .
m:c3 a ex:Component .
m:a1 a ex:Actor ; schema:additionalProperty m:a1-owner .
m:a1-owner a schema:PropertyValue ; schema:name "Owner" ; schema:value "Team Z" .
`;

let store: OxigraphRdfStore;
let catalog: PropertyCatalog;

beforeEach(async () => {
  store = await OxigraphRdfStore.create();
  store.addQuads(new Parser({ format: 'TriG' }).parse(DATA) as unknown as Quad[]);
  const closure = typeClosure(store);
  catalog = new PropertyCatalog(store, {
    closure: () => closure,
    prefixes: () => ({ ex: EX, m: M, schema: NAMESPACES.schema, dcterms: NAMESPACES.dcterms }),
    modelNamespace: () => M,
  });
});
afterEach(() => store.dispose());

const quadsOf = (subject: string) => store.getQuads(nn(subject), null, null);

describe('customPropertyIri', () => {
  it('is the IRI the converters give a pair: the digest of the concept, `property` and what the pair says', () => {
    // From the ArchiMate converter's output for an Archi property with a property definition.
    const merchant = 'https://example.org/la/model/payment-platform/element/id-ba-merchant';
    expect(customPropertyIri(merchant, 'leanixUrl', 'https://leanix.example.com/factsheet/id-ba-merchant', 'prop-def-1')).toBe(
      `${merchant}/property/668bb284d477cc80c084`,
    );
    expect(customPropertyIri(merchant, 'costCenter', 'Payments', 'prop-def-2')).toBe(`${merchant}/property/de7722206a77e250c70d`);
    // Under a `#`, joined with `-`, as every part.
    expect(customPropertyIri('https://example.org/v#node-1', 'a', 'b')).toMatch(/^https:\/\/example\.org\/v#node-1-property-[0-9a-f]{20}$/);
  });
});

describe('a concept’s custom properties', () => {
  it('are read as written, by name then value: the name, the value, its language, the source’s identifier', () => {
    expect(customPropertiesOf(store, `${M}c1`)).toEqual([
      { iri: `${M}c1-owner`, name: 'Owner', value: 'Team A' },
      { iri: `${M}c1-tier`, name: 'Tier', value: '1', language: 'en', propertyId: 'prop-tier' },
    ]);
    expect(customPropertiesOf(store, `${M}c3`)).toEqual([]);
  });

  it('are added as the converters write them, as plain text, and not twice', () => {
    const iri = addCustomProperty(store, `${M}c3`, 'Cost center', 'https://example.org/not-a-link');
    expect(iri).toBe(customPropertyIri(`${M}c3`, 'Cost center', 'https://example.org/not-a-link'));
    expect(customPropertiesOf(store, `${M}c3`)).toEqual([{ iri, name: 'Cost center', value: 'https://example.org/not-a-link' }]);
    const value = store.getQuads(nn(iri), nn(PAIR_VALUE), null)[0]!.object;
    expect(value.termType).toBe('Literal');
    expect((value as { datatype: { value: string } }).datatype.value).toBe(`${NAMESPACES.xsd}string`);
    expect(store.getQuads(nn(iri), nn(NAMESPACES.rdf + 'type'), nn(`${NAMESPACES.schema}PropertyValue`))).toHaveLength(1);
    expect(customPropertyQuads(store, `${M}c3`, 'Cost center', 'https://example.org/not-a-link')).toEqual([]);
  });

  it('keep their IRI when a value is edited; a new pair the edited one’s IRI would name is named by a UUID', () => {
    const first = addCustomProperty(store, `${M}c3`, 'Owner', 'Team A');
    setCustomPropertyValue(store, first, 'Team B');
    expect(customPropertiesOf(store, `${M}c3`)).toEqual([{ iri: first, name: 'Owner', value: 'Team B' }]);
    const second = addCustomProperty(store, `${M}c3`, 'Owner', 'Team A');
    expect(second).not.toBe(first);
    expect(second).toMatch(new RegExp(`^${M}c3/property/[0-9a-f-]{36}$`));
    expect(customPropertiesOf(store, `${M}c3`).map((p) => p.value)).toEqual(['Team A', 'Team B']);
  });

  it('are removed with their pair, exactly the quads collected; a pair something else links to stays', () => {
    const collected = collectCustomProperty(store, `${M}c1`, `${M}c1-owner`);
    expect(collected).toHaveLength(4);
    removeCustomProperty(store, `${M}c1`, `${M}c1-owner`);
    expect(quadsOf(`${M}c1-owner`)).toHaveLength(0);
    expect(store.getQuads(nn(`${M}c1`), nn(CUSTOM_PROPERTY), null).map((q) => q.object.value)).toEqual([`${M}c1-tier`]);
    // Shared — a file can say so — the link goes, the pair stays.
    store.addQuads(new Parser().parse(`<${M}c3> <${CUSTOM_PROPERTY}> <${M}c2-owner> .`) as unknown as Quad[]);
    expect(collectCustomProperty(store, `${M}c3`, `${M}c2-owner`)).toHaveLength(1);
  });

  it('go with their concept when it is deleted from the model', () => {
    const removed = collectElementQuads(store, `${M}c1`).map((q) => q.subject.value);
    expect(removed).toContain(`${M}c1-owner`);
    expect(removed).toContain(`${M}c1-tier`);
    expect(removed).not.toContain(`${M}c2-owner`);
  });
});

describe('PropertyCatalog and custom properties', () => {
  it('offers the model’s by name, counted over the type, with their values; not a pair’s own statements', () => {
    const suggestions = catalog.suggest(`${M}c3`);
    const custom = suggestions.filter((s) => s.customName !== undefined);
    // The model resource's pair is the tool's, not a concept's.
    expect(custom.map((s) => s.customName)).toEqual(['Owner', 'Tier']);
    expect(custom[0]).toMatchObject({
      iri: CUSTOM_PROPERTY,
      label: 'Owner',
      curie: 'schema:additionalProperty',
      group: 'model',
      usage: { count: 2, of: 3 },
      values: [{ value: 'Team A', count: 2 }],
    });
    expect(custom[1]).toMatchObject({ usage: { count: 1, of: 3 }, values: [{ value: '1', language: 'en', count: 1 }] });
    // On an Actor: Owner is used by its type, with its value; Tier is used by none of it.
    const actor = catalog.suggest(`${M}a1`).filter((s) => s.customName !== undefined);
    expect(actor.find((s) => s.customName === 'Owner')?.values).toEqual([{ value: 'Team Z', count: 1 }]);
    expect(actor.find((s) => s.customName === 'Tier')?.usage).toBeUndefined();
    expect(suggestions.some((s) => s.iri === PAIR_NAME || s.iri === PAIR_VALUE)).toBe(false);
  });

  it('takes anything typed that is no CURIE with a known prefix and no IRI as a custom property’s name, as typed', () => {
    expect(catalog.resolve('  Cost center (EUR) ')).toEqual({
      iri: CUSTOM_PROPERTY,
      curie: 'schema:additionalProperty',
      label: 'Cost center (EUR)',
      customName: 'Cost center (EUR)',
    });
    expect(catalog.resolve('owner')?.customName).toBe('owner');
    expect(catalog.resolve('unknown:thing')?.customName).toBe('unknown:thing');
    expect(catalog.resolve('dcterms:source')).toMatchObject({ iri: `${NAMESPACES.dcterms}source`, curie: 'dcterms:source' });
    expect(catalog.resolve('m:owner')).toMatchObject({ iri: `${M}owner` });
    expect(catalog.resolve('https://example.org/p')?.customName).toBeUndefined();
    expect(catalog.resolve('   ')).toBeUndefined();
  });
});
