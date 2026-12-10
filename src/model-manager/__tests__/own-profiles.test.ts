/**
 * A model's own profiles, kept in its graph (KReq 4.17, KD-36): a specialization is a subclass of its type — of an
 * element type or of a relationship type —, a profile's attributes are properties for its class, and what the
 * kernel reads of the metamodels' documents holds for them as for what one of those declares. Each case over a
 * plain store and over the application's, whose metamodel queries do not wait for the model to reach Oxigraph
 * (KD-28).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { ObservableRdfStore } from '../../rdf-engine/observable-store.js';
import type { RdfStore } from '../../rdf-engine/interfaces.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { SparqlViewpointManager } from '../../metamodel-manager/viewpoint-manager.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { classesOfModel, superClassesIn, typeClosure } from '../model-queries.js';
import { PropertyCatalog, type PropertySuggestion } from '../property-catalog.js';
import { nn } from '../vocabulary.js';

const ARCH = NAMESPACES.arch;
const LANG = 'https://example.org/lang#';
const VP = 'https://example.org/lang/viewpoints#';
const EX = 'https://example.org/model/';
const TEAM = 'https://example.org/team#';

const PREFIXES = `
  @prefix owl:  <${NAMESPACES.owl}> .
  @prefix rdf:  <${NAMESPACES.rdf}> .
  @prefix rdfs: <${NAMESPACES.rdfs}> .
  @prefix skos: <${NAMESPACES.skos}> .
  @prefix sh:   <${NAMESPACES.sh}> .
  @prefix xsd:  <${NAMESPACES.xsd}> .
  @prefix arch: <${ARCH}> .
  @prefix lang: <${LANG}> .
  @prefix vp:   <${VP}> .
  @prefix ex:   <${EX}> .
  @prefix team: <${TEAM}> .
`;

/** The core's part of the hierarchy, in its own document as the core ontology is. */
const CORE = `${PREFIXES}
  arch:Element rdfs:subClassOf arch:ModelConcept .
  arch:QualifiedRelationship rdfs:subClassOf arch:ModelConcept .
`;

/** A language: components serve services; its hints name the component's abstract parent. */
const LANGUAGE = `${PREFIXES}
  lang:Structure a owl:Class ; rdfs:subClassOf arch:Element ; arch:isAbstractClass true .
  lang:Component a owl:Class ; rdfs:subClassOf lang:Structure ; skos:prefLabel "Component"@en .
  lang:Service a owl:Class ; rdfs:subClassOf arch:Element ; skos:prefLabel "Service"@en .

  lang:serves a owl:ObjectProperty ; arch:domainIncludes lang:Structure ; arch:rangeIncludes lang:Service .
  lang:Serving a owl:Class ; rdfs:subClassOf arch:QualifiedRelationship ;
    arch:unqualifiedForm lang:serves ; skos:prefLabel "Serving"@en .
  lang:qualifiedServing a owl:ObjectProperty ; rdfs:range lang:Serving ; arch:unqualifiedForm lang:serves .

  lang:associatedWith a owl:ObjectProperty .
  lang:Association a owl:Class ; rdfs:subClassOf arch:QualifiedRelationship ;
    arch:unqualifiedForm lang:associatedWith ; skos:prefLabel "Association"@en .
`;

const VIEWPOINTS = `${PREFIXES}
  vp:Applications a arch:Viewpoint ; skos:prefLabel "Applications"@en ;
    arch:includesConcept lang:Component, lang:Serving .
`;

/** The model's own: two kinds of component, one of the other; a kind of serving; a profile that is no specialization. */
const MODEL = `${PREFIXES}
  ex:Microservice a owl:Class ; rdfs:subClassOf lang:Component ; skos:prefLabel "Microservice"@en .
  ex:EdgeService a owl:Class ; rdfs:subClassOf ex:Microservice ; skos:prefLabel "Edge service"@en .
  ex:StrongServing a owl:Class ; rdfs:subClassOf lang:Serving ;
    arch:unqualifiedForm lang:serves ; skos:prefLabel "Starke Bedienung"@de, "Strong serving"@en .
  ex:Roadmap a owl:Class ; skos:prefLabel "Roadmap"@en .

  ex:billing a ex:Microservice ; arch:inModel ex:model .
  ex:invoices a lang:Service ; arch:inModel ex:model .
`;

/**
 * The profiles' attributes, the model's own properties: one a shape asks a value of, a link, one for the profile
 * that is no specialization, one that says nothing of where it applies, and a link named outside the model's
 * namespace. Two more concepts: a kind of a kind, and one that also has the profile.
 */
const ATTRIBUTES = `${PREFIXES}
  ex:resilience a owl:DatatypeProperty ; arch:domainIncludes ex:Microservice ; rdfs:range xsd:integer ;
    skos:prefLabel "Resilience"@en ; skos:definition "How many instances may fail."@en .
  ex:tier a owl:ObjectProperty ; arch:domainIncludes ex:Microservice ; skos:prefLabel "Tier"@en .
  ex:roadmapPhase a owl:DatatypeProperty ; rdfs:domain ex:Roadmap ; skos:prefLabel "Roadmap phase"@en .
  ex:remark a owl:AnnotationProperty .
  team:ownedBy a owl:ObjectProperty ; arch:domainIncludes ex:Microservice ; skos:prefLabel "Owned by"@en .

  ex:MicroserviceShape a sh:NodeShape ; sh:targetClass ex:Microservice ; sh:property ex:MicroserviceShape-resilience .
  ex:MicroserviceShape-resilience sh:path ex:resilience ; sh:datatype xsd:integer ; sh:minCount 1 .

  ex:gateway a ex:EdgeService ; arch:inModel ex:model .
  ex:plan a lang:Component, ex:Roadmap ; arch:inModel ex:model .
  ex:billing ex:resilience 2 ; team:ownedBy ex:payments .
`;

const quadsOf = (turtle: string) => new Parser().parse(turtle) as unknown as Quad[];

/** The metamodel's documents, each in its own graph, as `N3MetamodelLoader` loads them. */
function withMetamodel(): OxigraphRdfStore {
  const inner = new OxigraphRdfStore();
  inner.load(CORE, { format: 'text/turtle', graph: 'https://meta.linked.archi/core#' });
  inner.load(LANGUAGE, { format: 'text/turtle', graph: LANG });
  inner.load(VIEWPOINTS, { format: 'text/turtle', graph: VP });
  return inner;
}

const STORES: Array<[string, (model?: string) => RdfStore]> = [
  [
    'a plain store',
    (model = MODEL) => {
      const store = withMetamodel();
      store.addQuads(quadsOf(model));
      return store;
    },
  ],
  [
    "the application's store, the model not yet in Oxigraph",
    (model = MODEL) => {
      const store = new ObservableRdfStore(withMetamodel());
      // As a model opened: written to the store's copy, and given to Oxigraph when SPARQL over the model asks.
      store.inBulk(() => store.addQuads(quadsOf(model)));
      expect(store.behind).toBe(true);
      return store;
    },
  ],
];

describe.each(STORES)("a model's own classes — %s", (_name, make) => {
  let store: RdfStore;
  let relationships: OxigraphRelationshipManager;

  beforeEach(() => {
    store = make();
    relationships = new OxigraphRelationshipManager(store);
  });

  const offered = (source: string, target: string) => relationships.getValidRelationships(source, target).map((r) => r.iri);

  it("reads a specialization's superclasses from the model's graph on into the metamodel's documents", () => {
    expect(superClassesIn(store, `${EX}EdgeService`)).toEqual([
      `${EX}EdgeService`,
      `${EX}Microservice`,
      `${LANG}Component`,
      `${LANG}Structure`,
      `${ARCH}Element`,
      `${ARCH}ModelConcept`,
    ]);
    expect(superClassesIn(store, `${EX}Roadmap`)).toEqual([`${EX}Roadmap`]);
    expect(classesOfModel(store).sort()).toEqual([`${EX}EdgeService`, `${EX}Microservice`, `${EX}StrongServing`]);
  });

  it('relates a specialization as its parent type is related', () => {
    // The hints name the component's abstract parent, which only the metamodel's document says it has.
    expect(offered(`${LANG}Component`, `${LANG}Service`)).toContain(`${LANG}Serving`);
    expect(offered(`${EX}Microservice`, `${LANG}Service`)).toContain(`${LANG}Serving`);
    expect(offered(`${EX}EdgeService`, `${LANG}Service`)).toContain(`${LANG}Serving`);
    // And no more than it: a service serves nothing.
    expect(offered(`${LANG}Service`, `${EX}Microservice`)).not.toContain(`${LANG}Serving`);
  });

  it("offers a relationship type the model's graph declares, read as a metamodel's is", () => {
    const found = relationships.getValidRelationships(`${EX}Microservice`, `${LANG}Service`).find((r) => r.iri === `${EX}StrongServing`);
    expect(found).toMatchObject({
      label: 'Strong serving',
      unqualifiedPredicateIri: `${LANG}serves`,
      // Its predicate's hints, as its parent type's are.
      domainTypes: [`${LANG}Structure`],
      rangeTypes: [`${LANG}Service`],
    });
    expect(offered(`${LANG}Service`, `${LANG}Service`)).not.toContain(`${EX}StrongServing`);
    // A profile that is no specialization is no relationship type.
    expect(offered(`${EX}Microservice`, `${LANG}Service`)).not.toContain(`${EX}Roadmap`);
  });

  it("writes a relationship of the model's own type with its class and its direct triple", () => {
    const created = relationships.createQualifiedRelationship({
      typeIri: `${EX}StrongServing`,
      sourceIri: `${EX}billing`,
      targetIri: `${EX}invoices`,
      modelIri: `${EX}model`,
    });
    expect(created).toMatchObject({ classIri: `${EX}StrongServing`, predicateIri: `${LANG}serves` });
    expect(store.getQuads(nn(`${EX}billing`), nn(`${LANG}serves`), nn(`${EX}invoices`))).toHaveLength(1);
    // Reached from its source by its parent type's qualified property.
    expect(store.getQuads(nn(`${EX}billing`), nn(`${LANG}qualifiedServing`), nn(created.iri))).toHaveLength(1);
  });

  it('takes a bare predicate for the most general class that stands for it', () => {
    const created = relationships.createQualifiedRelationship({
      typeIri: `${LANG}serves`,
      sourceIri: `${EX}billing`,
      targetIri: `${EX}invoices`,
    });
    expect(created).toMatchObject({ classIri: `${LANG}Serving`, predicateIri: `${LANG}serves` });
  });

  it('includes a specialization in a viewpoint that names its parent type', () => {
    const viewpoints = new SparqlViewpointManager(store);
    const permitted = viewpoints.getPermittedTypes(`${VP}Applications`);
    // What the viewpoint names first, then the model's own under it, a kind of a kind after its parent.
    expect(permitted.elements).toEqual([`${LANG}Component`, `${EX}Microservice`, `${EX}EdgeService`]);
    expect(permitted.relationships).toEqual([`${LANG}Serving`, `${EX}StrongServing`]);
    expect(viewpoints.getViewpoints()).toEqual([
      expect.objectContaining({ iri: `${VP}Applications`, permittedElements: permitted.elements, permittedRelationships: permitted.relationships }),
    ]);
  });
});

describe.each(STORES)("a model's own properties — %s", (_name, make) => {
  let store: RdfStore;
  let catalog: PropertyCatalog;

  beforeEach(() => {
    store = make(MODEL + ATTRIBUTES);
    catalog = new PropertyCatalog(store, {
      closure: () => typeClosure(store),
      prefixes: () => ({ ex: EX, lang: LANG, team: TEAM }),
      modelNamespace: () => EX,
    });
  });

  const suggestion = (concept: string, property: string): PropertySuggestion | undefined =>
    catalog.suggest(`${EX}${concept}`).find((s) => s.iri === property);

  it("offers a profile's attribute for its class and the classes under it, and for no other type", () => {
    expect(suggestion('billing', `${EX}resilience`)).toMatchObject({
      group: 'type',
      groupLabel: 'For Microservice',
      label: 'Resilience',
      curie: 'ex:resilience',
      description: 'How many instances may fail.',
      // A shape of the model's own asks for a value.
      required: true,
      // Counted over its kind (KD-14): the microservice, the kind of one, and the component that is neither.
      usage: { count: 1, of: 3, over: 'Component' },
    });
    // A kind of microservice.
    expect(suggestion('gateway', `${EX}resilience`)).toMatchObject({ group: 'type', required: true });
    // Used in the model, so offered there as any property is; not as the type's, and not asked of it.
    expect(suggestion('invoices', `${EX}resilience`)).toMatchObject({ group: 'model' });
    expect(suggestion('invoices', `${EX}resilience`)?.required).toBeUndefined();
  });

  it('offers the attribute of a profile that is no specialization where a concept has the profile', () => {
    // By its domain alone: no shape names it.
    expect(suggestion('plan', `${EX}roadmapPhase`)).toMatchObject({ group: 'type', label: 'Roadmap phase' });
    expect(suggestion('billing', `${EX}roadmapPhase`)).toBeUndefined();
    expect(suggestion('invoices', `${EX}roadmapPhase`)).toBeUndefined();
  });

  it('offers one that says nothing of where it applies under More, for any concept', () => {
    expect(suggestion('billing', `${EX}remark`)).toMatchObject({ group: 'more' });
    expect(suggestion('invoices', `${EX}remark`)).toMatchObject({ group: 'more' });
  });

  it('reads what the model declares of a property: its datatype, and whether it links', () => {
    expect(catalog.datatypeOf(`${EX}resilience`)).toBe(`${NAMESPACES.xsd}integer`);
    expect(catalog.takesLinks(`${EX}resilience`)).toBe(false);
    expect(catalog.takesLinks(`${EX}tier`)).toBe(true);
    expect(suggestion('billing', `${EX}tier`)).toMatchObject({ group: 'type', label: 'Tier' });
    expect(suggestion('invoices', `${EX}tier`)).toBeUndefined();
  });

  it("offers a link the model declares by its domain, as a loaded vocabulary's: not as one from outside", () => {
    // Not in the model's namespace, and used: declared by the model, so it is the type's and no other's.
    const own = suggestion('billing', `${TEAM}ownedBy`);
    expect(own).toMatchObject({ group: 'type', label: 'Owned by', usage: { count: 1, of: 3 } });
    expect(own?.outside).toBeUndefined();
    expect(suggestion('invoices', `${TEAM}ownedBy`)).toBeUndefined();
  });
});

describe("a model's own classes, as the model changes", () => {
  it('follows a class given another parent: the closures kept across tasks are read again', () => {
    const store = new ObservableRdfStore(withMetamodel());
    store.inBulk(() => store.addQuads(quadsOf(MODEL)));
    const relationships = new OxigraphRelationshipManager(store);
    const strong = () => relationships.getValidRelationships(`${EX}Microservice`, `${LANG}Service`).find((r) => r.iri === `${EX}StrongServing`);
    expect(strong()).toBeDefined();
    expect(strong()?.fallback).toBeUndefined();

    // Now a kind of association: a fallback, by the closure of the class.
    store.removeQuads(quadsOf(`${PREFIXES} ex:StrongServing rdfs:subClassOf lang:Serving .`));
    store.addQuads(quadsOf(`${PREFIXES} ex:StrongServing rdfs:subClassOf lang:Association .`));
    expect(strong()?.fallback).toBe(true);

    // No longer a relationship type at all.
    store.removeQuads(quadsOf(`${PREFIXES} ex:StrongServing rdfs:subClassOf lang:Association .`));
    expect(strong()).toBeUndefined();
  });

  it('stops offering what a specialization could have once it is no kind of its parent', () => {
    const store = new ObservableRdfStore(withMetamodel());
    store.inBulk(() => store.addQuads(quadsOf(MODEL)));
    const relationships = new OxigraphRelationshipManager(store);
    const serving = () => relationships.getValidRelationships(`${EX}Microservice`, `${LANG}Service`).some((r) => r.iri === `${LANG}Serving`);
    expect(serving()).toBe(true);
    store.removeQuads(quadsOf(`${PREFIXES} ex:Microservice rdfs:subClassOf lang:Component .`));
    expect(serving()).toBe(false);
  });
});
