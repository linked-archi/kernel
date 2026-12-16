import { DataFactory, Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ObservableRdfStore } from '../../rdf-engine/observable-store.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { typeClosure } from '../model-queries.js';
import { PropertyCatalog } from '../property-catalog.js';

/**
 * How the catalog reads the model (KD-22): by pattern — the concept's peers' statements, not the model whole — from
 * the copy of the model the store keeps where it keeps one, and what it reads of the model whole kept until the next
 * write. The same suggestions either way, edit after edit.
 */
const EX = 'https://example.org/lang#';
const M = 'https://example.org/model/';
const SCHEMA = NAMESPACES.schema;

const DATA = `
@prefix ex: <${EX}> .
@prefix m: <${M}> .
@prefix arch: <${NAMESPACES.arch}> .
@prefix owl: <${NAMESPACES.owl}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .
@prefix skos: <${NAMESPACES.skos}> .
@prefix schema: <${SCHEMA}> .
@prefix prov: <${NAMESPACES.prov}> .
@prefix dcterms: <${NAMESPACES.dcterms}> .
@prefix xsd: <${NAMESPACES.xsd}> .

<https://example.org/lang> {
  ex:Component rdfs:subClassOf arch:Element .
  ex:Actor rdfs:subClassOf arch:Element .
  ex:version a owl:DatatypeProperty ; rdfs:domain ex:Component .
}

m:model a arch:Model ; m:owner "The architects" ; dcterms:modified "2026-11-30T10:00:00Z"^^xsd:dateTime ;
  schema:additionalProperty m:model-cc .
m:model-cc a schema:PropertyValue ; schema:name "Budget" ; schema:value "1M" .
m:c1 a ex:Component ; m:owner "Team A" ; skos:note "Legacy"@en ; ex:version "2" ;
  schema:additionalProperty m:c1-cc ; prov:wasGeneratedBy m:edit-1 .
m:c1-cc a schema:PropertyValue ; schema:name "Cost center" ; schema:value "CC-1" .
m:c2 a ex:Component ; m:owner "Team B" ; schema:additionalProperty m:c2-cc .
m:c2-cc a schema:PropertyValue ; schema:name "Cost center" ; schema:value "CC-2" .
m:c3 a ex:Component .
m:a1 a ex:Actor ; m:team "Payments" ; <https://schema.org/about> <https://example.org/topics/payments> .
m:edit-1 a prov:Activity ; <https://example.org/ext#note> "an edit" .
`;

const CONCEPTS = ['c1', 'c2', 'c3', 'a1', 'model'].map((c) => M + c);

/** A catalog over a store, the store a plain one or one that keeps a copy of the model and tells of every write. */
async function catalogOver(observable: boolean) {
  const inner = await OxigraphRdfStore.create();
  const store = observable ? new ObservableRdfStore(inner) : inner;
  store.addQuads(new Parser({ format: 'TriG' }).parse(DATA) as unknown as Quad[]);
  const context = {
    closure: () => typeClosure(store),
    prefixes: () => ({ ex: EX, m: M, schema: SCHEMA, skos: NAMESPACES.skos }),
    modelNamespace: () => M,
  };
  return { store, catalog: new PropertyCatalog(store, context), fresh: () => new PropertyCatalog(store, context), dispose: () => inner.dispose() };
}

const open: Array<() => void> = [];
afterEach(() => {
  for (const dispose of open.splice(0)) dispose();
});

const { namedNode, literal, quad } = DataFactory;
const t = (s: string, p: string, o: ReturnType<typeof namedNode> | ReturnType<typeof literal>) =>
  quad(namedNode(M + s), namedNode(p), o) as unknown as Quad;

describe('how the catalog reads the model (KD-22)', () => {
  it('from the copy of the model the store keeps, the same suggestions as from any store', async () => {
    const plain = await catalogOver(false);
    const observed = await catalogOver(true);
    open.push(plain.dispose, observed.dispose);
    for (const concept of CONCEPTS) expect(observed.catalog.suggest(concept), concept).toEqual(plain.catalog.suggest(concept));
    // What it says, read either way: the concepts' custom property by name, counted over the type; the model
    // resource's own neither counted nor offered; a provenance record's statement not offered.
    const forC3 = observed.catalog.suggest(M + 'c3');
    expect(forC3.find((s) => s.customName === 'Cost center')).toMatchObject({ usage: { count: 2, of: 3 } });
    expect(forC3.find((s) => s.customName === 'Budget')).toBeUndefined();
    expect(forC3.find((s) => s.iri === 'https://example.org/ext#note')).toBeUndefined();
    expect(forC3.find((s) => s.iri === M + 'owner')).toMatchObject({ group: 'model', usage: { count: 2, of: 3 } });
  });

  it('edit after edit: what it keeps of the model is read again after each write, as a new catalog reads it', async () => {
    const plain = await catalogOver(false);
    const observed = await catalogOver(true);
    open.push(plain.dispose, observed.dispose);
    const edits: Array<{ add?: Quad[]; remove?: Quad[] }> = [
      // A value for a property only an actor had: now used on a component.
      { add: [t('c3', M + 'team', literal('Platform'))] },
      // A custom property on another component.
      { add: [t('c3', SCHEMA + 'additionalProperty', namedNode(M + 'c3-cc')), t('c3-cc', SCHEMA + 'name', literal('Cost center')), t('c3-cc', SCHEMA + 'value', literal('CC-1'))] },
      // A pair given to the model resource instead: no longer a concept's.
      { add: [t('model', SCHEMA + 'additionalProperty', namedNode(M + 'c2-cc'))], remove: [t('c2', SCHEMA + 'additionalProperty', namedNode(M + 'c2-cc'))] },
      // A concept made a provenance record, its statements no longer offered.
      { add: [t('a1', NAMESPACES.rdf + 'type', namedNode(NAMESPACES.prov + 'Agent'))] },
      // A link by a property from outside, and a stamp.
      { add: [t('c2', 'https://schema.org/about', namedNode('https://example.org/topics/billing')), t('c2', NAMESPACES.dcterms + 'modified', literal('2026-11-30T11:00:00Z', namedNode(NAMESPACES.xsd + 'dateTime')))] },
      { remove: [t('c1', M + 'owner', literal('Team A'))] },
      // A property the model defines for its custom properties, which no concept has: offered by name (KReq 4.27).
      {
        add: [
          t('attribute/prop-review', NAMESPACES.rdf + 'type', namedNode(NAMESPACES.rdf + 'Property')),
          t('attribute/prop-review', NAMESPACES.dcterms + 'identifier', literal('prop-review')),
          t('attribute/prop-review', NAMESPACES.skos + 'prefLabel', literal('Review date', 'en')),
        ],
      },
    ];
    for (const [i, edit] of edits.entries()) {
      for (const { store } of [plain, observed]) {
        if (edit.remove) store.removeQuads(edit.remove);
        if (edit.add) store.addQuads(edit.add);
      }
      for (const concept of CONCEPTS) {
        const kept = observed.catalog.suggest(concept);
        expect(kept, `edit ${i}, ${concept}`).toEqual(observed.fresh().suggest(concept));
        expect(kept, `edit ${i}, ${concept}`).toEqual(plain.catalog.suggest(concept));
      }
    }
    expect(observed.catalog.suggest(M + 'c3').find((s) => s.customName === 'Review date')).toMatchObject({ defined: true, group: 'model' });
  });

  it('the model whole is read once, until a write', async () => {
    const observed = await catalogOver(true);
    open.push(observed.dispose);
    const copy = (observed.store as ObservableRdfStore).modelGraph();
    const read = vi.spyOn(copy, 'getPredicates');
    observed.catalog.suggest(M + 'c1');
    observed.catalog.suggest(M + 'c2');
    observed.catalog.suggest(M + 'a1');
    expect(read).toHaveBeenCalledTimes(1);
    observed.store.addQuads([t('c3', M + 'owner', literal('Team C'))]);
    observed.catalog.suggest(M + 'c1');
    expect(read).toHaveBeenCalledTimes(2);
  });
});
