/**
 * A viewpoint the model keeps itself (KReq 4.25, KD-44): stated in the model's graph, naming classes of a metamodel's
 * documents — what a file's own viewpoint definition is once imported. The bundled ArchiMate 4.0 in its documents'
 * graphs; in the model's, three viewpoints and a specialization. Over a plain store and over the application's, the
 * model not yet in Oxigraph.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { ObservableRdfStore } from '../../rdf-engine/observable-store.js';
import type { RdfStore } from '../../rdf-engine/interfaces.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { N3MetamodelLoader } from '../metamodel-loader.js';
import { SparqlViewpointManager } from '../viewpoint-manager.js';
import type { ViewpointInfo } from '../interfaces.js';

const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const EX = 'https://example.org/shop/';
const DESK = `${EX}viewpoint/desk`;
const BARE = `${EX}viewpoint/bare`;
const OLDER = `${EX}viewpoint/older`;

const MODEL = `
  @prefix owl:  <${NAMESPACES.owl}> .
  @prefix rdfs: <${NAMESPACES.rdfs}> .
  @prefix skos: <${NAMESPACES.skos}> .
  @prefix arch: <${NAMESPACES.arch}> .
  @prefix am4:  <${AM4}> .
  @prefix ex:   <${EX}> .

  ex:model a arch:Model ; skos:prefLabel "Shop"@en .

  # A specialization of the model's own, under a type a viewpoint names.
  ex:Microservice a owl:Class ; rdfs:subClassOf am4:ApplicationComponent ; skos:prefLabel "Microservice"@en .

  # Named in two languages, the other one first; an element type and a relationship type.
  <${DESK}> a arch:Viewpoint ;
    skos:prefLabel "Balie"@nl , "Front desk"@en ;
    arch:includesConcept am4:ApplicationComponent , am4:Access .

  # With no name.
  <${BARE}> a arch:Viewpoint ; arch:includesConcept am4:Node .

  # With the two predicates read for older data.
  <${OLDER}> a arch:Viewpoint ; skos:prefLabel "Older"@en ;
    arch:permitsElement am4:Node ; arch:permitsRelationship am4:Serving .
`;

const quadsOf = (turtle: string) => new Parser().parse(turtle) as unknown as Quad[];

const STORES: Array<[string, () => { store: RdfStore; write: (store: RdfStore) => void }]> = [
  ['a plain store', () => ({ store: new OxigraphRdfStore(), write: (store) => store.addQuads(quadsOf(MODEL)) })],
  [
    "the application's store, the model not yet in Oxigraph",
    () => ({
      store: new ObservableRdfStore(new OxigraphRdfStore()),
      // As a model opened: written to the store's copy, and given to Oxigraph when SPARQL over the model asks.
      write: (store) => {
        const observed = store as ObservableRdfStore;
        observed.inBulk(() => observed.addQuads(quadsOf(MODEL)));
        expect(observed.behind).toBe(true);
      },
    }),
  ],
];

describe.each(STORES)('a viewpoint the model keeps itself — %s', (_name, make) => {
  let manager: SparqlViewpointManager;
  let before: ViewpointInfo[];
  let viewpoints: ViewpointInfo[];

  const own = (iri: string) => viewpoints.find((v) => v.iri === iri);

  beforeAll(async () => {
    const { store, write } = make();
    await new N3MetamodelLoader(new N3TtlParser(), store).loadBundledMetamodel('archimate4');
    manager = new SparqlViewpointManager(store);
    before = manager.getViewpoints();
    write(store);
    viewpoints = manager.getViewpoints();
  }, 60_000);

  it("is listed with the metamodel's, the model's own first", () => {
    expect(before.length).toBeGreaterThan(0);
    expect(viewpoints.map((v) => v.iri)).toEqual([BARE, DESK, OLDER, ...before.map((v) => v.iri)]);
  });

  it('is named in the language asked for, English unless another is', () => {
    expect(own(DESK)?.label).toBe('Front desk');
    expect(manager.getViewpoints('nl').find((v) => v.iri === DESK)?.label).toBe('Balie');
    // No Dutch name: the English one.
    expect(manager.getViewpoints('nl').find((v) => v.iri === OLDER)?.label).toBe('Older');
  });

  it('is listed where it has no name, named by the end of its IRI', () => {
    expect(own(BARE)?.label).toBe('bare');
    expect(own(BARE)?.permittedElements[0]).toBe(`${AM4}Node`);
  });

  it("permits the types it names, a metamodel's classes: each of its kind, with what is under it", () => {
    const desk = manager.getPermittedTypes(DESK);
    // The named type, then the model's own class under it.
    expect(desk.elements).toEqual([`${AM4}ApplicationComponent`, `${EX}Microservice`]);
    // A relationship type is no element type, and brings its kinds.
    expect(desk.relationships[0]).toBe(`${AM4}Access`);
    expect(desk.relationships).toContain(`${AM4}ReadAccess`);
    expect(desk.relationships.length).toBeGreaterThan(1);
    expect(own(DESK)).toMatchObject({ permittedElements: desk.elements, permittedRelationships: desk.relationships });
  });

  it('permits what the older predicates name', () => {
    const older = manager.getPermittedTypes(OLDER);
    expect(older.elements).toContain(`${AM4}Node`);
    expect(older.relationships).toEqual([`${AM4}Serving`]);
  });

  it("leaves a metamodel's viewpoint as it was, but for the model's own class under a type it names", () => {
    for (const was of before) {
      const now = viewpoints.find((v) => v.iri === was.iri)!;
      expect(now.label).toBe(was.label);
      expect(now.permittedElements.filter((iri) => iri !== `${EX}Microservice`)).toEqual(was.permittedElements);
      expect(now.permittedRelationships).toEqual(was.permittedRelationships);
      // Where it names the type the specialization is under, it offers the specialization (KReq 4.17).
      expect(now.permittedElements.includes(`${EX}Microservice`)).toBe(was.permittedElements.includes(`${AM4}ApplicationComponent`));
    }
  });
});
