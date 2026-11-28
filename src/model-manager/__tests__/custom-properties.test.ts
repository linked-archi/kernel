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
  customPropertyOwners,
  customPropertyRename,
  customPropertyRenameInModel,
  removeCustomProperty,
  renameCustomProperty,
  renameCustomPropertyInModel,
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

  it('are added as a converter adds an exchange file’s: with its property ID, without a name or a value it lacks', () => {
    // The ArchiMate converter's pair for this property of the payment platform's merchant, quad for quad.
    const merchant = 'https://example.org/la/model/payment-platform/element/id-ba-merchant';
    const quads = customPropertyQuads(store, merchant, 'leanixUrl', 'https://leanix.example.com/factsheet/id-ba-merchant', 'prop-def-1');
    const pair = `${merchant}/property/668bb284d477cc80c084`;
    expect(quads.map((q) => [q.subject.value, q.predicate.value, q.object.value])).toEqual([
      [merchant, CUSTOM_PROPERTY, pair],
      [pair, NAMESPACES.rdf + 'type', `${NAMESPACES.schema}PropertyValue`],
      [pair, `${NAMESPACES.schema}propertyID`, 'prop-def-1'],
      [pair, PAIR_NAME, 'leanixUrl'],
      [pair, PAIR_VALUE, 'https://leanix.example.com/factsheet/id-ba-merchant'],
    ]);
    store.addQuads(quads);
    expect(customPropertyQuads(store, merchant, 'leanixUrl', 'https://leanix.example.com/factsheet/id-ba-merchant', 'prop-def-1')).toEqual([]);
    // No value: none written, and the digest says so (`-;`).
    const empty = customPropertyQuads(store, merchant, 'note', undefined, 'prop-def-9');
    expect(empty.map((q) => q.predicate.value)).not.toContain(PAIR_VALUE);
    expect(empty[0]!.object.value).toBe(customPropertyIri(merchant, 'note', undefined, 'prop-def-9'));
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

  it('are renamed, every value of the name, keeping each pair’s IRI and its value as written', () => {
    renameCustomProperty(store, `${M}c1`, 'Tier', '  Level ');
    expect(customPropertiesOf(store, `${M}c1`)).toEqual([
      { iri: `${M}c1-tier`, name: 'Level', value: '1', language: 'en', propertyId: 'prop-tier' },
      { iri: `${M}c1-owner`, name: 'Owner', value: 'Team A' },
    ]);
    // The new name plain text, as the converters write it; the old one gone.
    const names = store.getQuads(nn(`${M}c1-tier`), nn(PAIR_NAME), null);
    expect(names.map((q) => [q.object.value, (q.object as { language?: string }).language])).toEqual([['Level', '']]);
    // Several values of the name, all of them; another concept's of the same name unchanged.
    addCustomProperty(store, `${M}c1`, 'Owner', 'Team B');
    renameCustomProperty(store, `${M}c1`, 'Owner', 'Steward');
    expect(customPropertiesOf(store, `${M}c1`).map((p) => `${p.name}=${p.value}`)).toEqual(['Level=1', 'Steward=Team A', 'Steward=Team B']);
    expect(customPropertiesOf(store, `${M}c2`).map((p) => p.name)).toEqual(['Owner']);
    // An unnamed pair, `''`, is given a name.
    store.addQuads(new Parser().parse(`<${M}c3> <${CUSTOM_PROPERTY}> <${M}c3-x> . <${M}c3-x> <${PAIR_VALUE}> "v" .`) as unknown as Quad[]);
    renameCustomProperty(store, `${M}c3`, '', 'Named');
    expect(customPropertiesOf(store, `${M}c3`)).toEqual([{ iri: `${M}c3-x`, name: 'Named', value: 'v' }]);
  });

  it('are not renamed to nothing nor to their name; a value the new name has already is not had twice', () => {
    expect(customPropertyRename(store, `${M}c1`, 'Owner', '   ')).toEqual({ removed: [], added: [] });
    expect(customPropertyRename(store, `${M}c1`, 'Owner', ' Owner ')).toEqual({ removed: [], added: [] });
    // c2 has Owner = Team A; its owner = Team A, renamed Owner, goes — and its owner = Team C is renamed.
    addCustomProperty(store, `${M}c2`, 'owner', 'Team A');
    const other = addCustomProperty(store, `${M}c2`, 'owner', 'Team C');
    const change = customPropertyRename(store, `${M}c2`, 'owner', 'Owner');
    renameCustomProperty(store, `${M}c2`, 'owner', 'Owner');
    expect(customPropertiesOf(store, `${M}c2`)).toEqual([
      { iri: `${M}c2-owner`, name: 'Owner', value: 'Team A' },
      { iri: other, name: 'Owner', value: 'Team C' },
    ]);
    expect(change.removed.filter((q) => q.predicate.value === PAIR_VALUE).map((q) => q.object.value)).toEqual(['Team A']);
  });

  it('are renamed for their concept alone: a pair something else links to stays, and the concept has a copy', () => {
    store.addQuads(new Parser().parse(`<${M}c3> <${CUSTOM_PROPERTY}> <${M}c1-tier> .`) as unknown as Quad[]);
    renameCustomProperty(store, `${M}c3`, 'Tier', 'Level');
    expect(customPropertiesOf(store, `${M}c1`).find((p) => p.iri === `${M}c1-tier`)?.name).toBe('Tier');
    const copy = customPropertyIri(`${M}c3`, 'Level', '1', 'prop-tier');
    expect(customPropertiesOf(store, `${M}c3`)).toEqual([{ iri: copy, name: 'Level', value: '1', language: 'en', propertyId: 'prop-tier' }]);
    expect(store.getQuads(nn(`${M}c3`), nn(CUSTOM_PROPERTY), nn(`${M}c1-tier`))).toHaveLength(0);
    expect(store.getQuads(nn(copy), nn(NAMESPACES.rdf + 'type'), nn(`${NAMESPACES.schema}PropertyValue`))).toHaveLength(1);
  });

  it('are renamed across the model on everything that has them, a shared pair once', () => {
    expect(customPropertyOwners(store, 'Owner')).toEqual([`${M}a1`, `${M}c1`, `${M}c2`]);
    expect(customPropertyOwners(store, 'Release')).toEqual([`${M}model`]);
    // c3 shares c1's pair; c2 has Team A by the new name already.
    store.addQuads(new Parser().parse(`<${M}c3> <${CUSTOM_PROPERTY}> <${M}c1-owner> .`) as unknown as Quad[]);
    const kept = addCustomProperty(store, `${M}c2`, 'Steward', 'Team A');
    renameCustomPropertyInModel(store, 'Owner', ' Steward ');
    expect(customPropertyOwners(store, 'Owner')).toEqual([]);
    expect(customPropertyOwners(store, 'Steward')).toEqual([`${M}a1`, `${M}c1`, `${M}c2`, `${M}c3`]);
    expect(customPropertiesOf(store, `${M}c1`)[0]).toEqual({ iri: `${M}c1-owner`, name: 'Steward', value: 'Team A' });
    expect(customPropertiesOf(store, `${M}c3`)).toEqual([{ iri: `${M}c1-owner`, name: 'Steward', value: 'Team A' }]);
    expect(customPropertiesOf(store, `${M}a1`)).toEqual([{ iri: `${M}a1-owner`, name: 'Steward', value: 'Team Z' }]);
    expect(customPropertiesOf(store, `${M}c2`)).toEqual([{ iri: kept, name: 'Steward', value: 'Team A' }]);
    expect(quadsOf(`${M}c2-owner`)).toHaveLength(0);
    // The model's own, of another name, untouched.
    expect(customPropertiesOf(store, `${M}model`)[0]?.name).toBe('Release');
  });

  it('are renamed across the model but for what else links to a pair, which keeps it', () => {
    store.addQuads(new Parser().parse(`<${M}c9> <${NAMESPACES.prov}wasDerivedFrom> <${M}c2-owner> .`) as unknown as Quad[]);
    renameCustomPropertyInModel(store, 'Owner', 'Steward');
    expect(customPropertiesOf(store, `${M}c2`)).toEqual([
      { iri: customPropertyIri(`${M}c2`, 'Steward', 'Team A'), name: 'Steward', value: 'Team A' },
    ]);
    expect(store.getQuads(nn(`${M}c2-owner`), nn(PAIR_NAME), null).map((q) => q.object.value)).toEqual(['Owner']);
  });

  it('are renamed by a change undone as its inverse: the model as it was', () => {
    const snapshot = () =>
      store
        .getQuads(null, null, null)
        .filter((q) => q.graph.termType === 'DefaultGraph')
        .map((q) => `${q.subject.value} ${q.predicate.value} ${q.object.termType}:${q.object.value}@${(q.object as { language?: string }).language ?? ''}`)
        .sort();
    store.addQuads(new Parser().parse(`<${M}c3> <${CUSTOM_PROPERTY}> <${M}c1-tier> . <${M}c9> <${NAMESPACES.prov}wasDerivedFrom> <${M}a1-owner> .`) as unknown as Quad[]);
    addCustomProperty(store, `${M}c2`, 'Steward', 'Team A');
    const before = snapshot();
    for (const change of [
      customPropertyRenameInModel(store, 'Owner', 'Steward'),
      customPropertyRename(store, `${M}c3`, 'Tier', 'Level'),
      customPropertyRename(store, `${M}c1`, 'Owner', 'Steward'),
    ]) {
      store.removeQuads(change.removed);
      store.addQuads(change.added);
      expect(snapshot()).not.toEqual(before);
      store.removeQuads(change.added);
      store.addQuads(change.removed);
      expect(snapshot()).toEqual(before);
    }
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
    // The link to a pair is no property of its own: schema:additionalProperty only by a custom property's name.
    expect(suggestions.filter((s) => s.iri === CUSTOM_PROPERTY).every((s) => s.customName !== undefined)).toBe(true);
    // A custom property is the model's own, suggested by type, not as from outside.
    expect(custom.some((s) => s.outside)).toBe(false);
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
