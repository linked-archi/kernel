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
import { classesOfModel, readModelContents, superClassesIn, typeClosure } from '../model-queries.js';
import { PropertyCatalog, type PropertySuggestion } from '../property-catalog.js';
import { relationshipClassOf } from '../cascade.js';
import { IRI, T, conceptTypeAmong, elementTypeAmong, nn, relationshipClassAmong, triple } from '../vocabulary.js';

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

/**
 * Profiles that are no specialization, to give relationships: a store gives a resource's types in an order of its
 * own, so there are several, for one at least to come before the relationship's class. Each with a service of its
 * own for a relationship to end on, and one more component to move a relationship to.
 */
const PROFILES = ['Audited', 'Critical', 'Interim', 'Leased', 'Planned', 'Seasonal'];
const BESIDE = `${PREFIXES}
  ${PROFILES.map((name) => `ex:${name} a owl:Class ; skos:prefLabel "${name}"@en .`).join('\n  ')}
  ${PROFILES.map((name) => `ex:${name.toLowerCase()}-desk a lang:Service ; arch:inModel ex:model .`).join('\n  ')}
  ex:orders a ex:Microservice ; arch:inModel ex:model .
`;

describe.each(STORES)('a relationship typed with a class beside its own (KReq 4.18) — %s', (_name, make) => {
  let store: RdfStore;
  let relationships: OxigraphRelationshipManager;
  /** A serving from billing to each profile's service, typed with that profile's class too. */
  let profiled: Array<{ iri: string; profile: string; target: string }>;

  const typesOf = (iri: string) => store.getQuads(nn(iri), T.rdfType, null).map((q) => q.object.value);
  const stated = (source: string, predicate: string, target: string) => store.getQuads(nn(source), nn(predicate), nn(target)).length;

  beforeEach(() => {
    // The profiles first: a store that gives a resource's types as it met them gives each before the serving's class.
    store = make(BESIDE + MODEL);
    relationships = new OxigraphRelationshipManager(store);
    profiled = PROFILES.map((name) => {
      const target = `${EX}${name.toLowerCase()}-desk`;
      const { iri } = relationships.createQualifiedRelationship({ typeIri: `${LANG}Serving`, sourceIri: `${EX}billing`, targetIri: target, modelIri: `${EX}model` });
      store.addQuads([triple(nn(iri), T.rdfType, nn(`${EX}${name}`))]);
      return { iri, profile: `${EX}${name}`, target };
    });
  });

  it('is read as of its own class and its plain predicate, whichever of its types the store gives first', () => {
    // The case a reader that takes the first type gets wrong: for one of them at least, the profile's class is first.
    const first = profiled.map(({ iri }) => typesOf(iri)[0]);
    expect(first.some((type) => type !== `${LANG}Serving`), 'no profile before the class: the test needs other names').toBe(true);
    for (const { iri, target } of profiled) {
      expect(relationshipClassOf(store, iri)).toBe(`${LANG}Serving`);
      expect(relationships.getRelationship(iri)).toMatchObject({ classIri: `${LANG}Serving`, predicateIri: `${LANG}serves`, targetIri: target });
    }
  });

  it('is listed in the model as of its class, where its profile is under more classes than its class is', () => {
    // The most specific of all its types would be the profile: a reader that counts classes alone takes that one.
    store.addQuads(quadsOf(`${PREFIXES} ex:Seasonal rdfs:subClassOf ex:Temporary . ex:Temporary rdfs:subClassOf ex:Timed . ex:Timed rdfs:subClassOf ex:Marked .`));
    expect(superClassesIn(store, `${EX}Seasonal`).length).toBeGreaterThan(superClassesIn(store, `${LANG}Serving`).length);
    const listed = readModelContents(store, []).relationships;
    for (const { iri } of profiled) {
      expect(listed.find((r) => r.iri === iri)).toMatchObject({ typeIri: `${LANG}Serving`, typeLabel: 'Serving' });
      expect(relationships.getRelationship(iri)).toMatchObject({ classIri: `${LANG}Serving`, predicateIri: `${LANG}serves` });
    }
  });

  it("is of the model's own relationship type where that is its class: a specialization beside every profile", () => {
    const { iri } = relationships.createQualifiedRelationship({ typeIri: `${EX}StrongServing`, sourceIri: `${EX}billing`, targetIri: `${EX}invoices`, modelIri: `${EX}model` });
    store.addQuads(PROFILES.map((name) => triple(nn(iri), T.rdfType, nn(`${EX}${name}`))));
    expect(typesOf(iri)).toHaveLength(PROFILES.length + 1);
    expect(relationships.getRelationship(iri)).toMatchObject({ classIri: `${EX}StrongServing`, predicateIri: `${LANG}serves` });
  });

  it('is reconnected with its plain triple, and keeps both its types', () => {
    for (const { iri, profile, target } of profiled) {
      const moved = relationships.reconnectRelationship(iri, `${EX}orders`, `${EX}invoices`);
      expect(moved).toMatchObject({ classIri: `${LANG}Serving`, predicateIri: `${LANG}serves`, sourceIri: `${EX}orders`, targetIri: `${EX}invoices` });
      // Nothing of it left where it was.
      expect(stated(`${EX}billing`, `${LANG}serves`, target)).toBe(0);
      expect(stated(`${EX}billing`, `${LANG}qualifiedServing`, iri)).toBe(0);
      expect(stated(`${EX}orders`, `${LANG}serves`, `${EX}invoices`)).toBe(1);
      expect(stated(`${EX}orders`, `${LANG}qualifiedServing`, iri)).toBe(1);
      expect(typesOf(iri).sort()).toEqual([profile, `${LANG}Serving`].sort());
    }
  });

  it('is deleted with its plain triple', () => {
    for (const { iri, target } of profiled) {
      expect(relationships.collectRelationshipQuads(iri).some((q) => q.subject.value === `${EX}billing` && q.predicate.value === `${LANG}serves`)).toBe(true);
      relationships.deleteRelationship(iri);
      expect(store.getQuads(nn(iri), null, null)).toEqual([]);
      expect(stated(`${EX}billing`, `${LANG}serves`, target)).toBe(0);
    }
  });

  it('changes its kind and keeps its profile', () => {
    for (const { iri, profile, target } of profiled) {
      const changed = relationships.retypeRelationship(iri, `${LANG}Association`);
      expect(changed).toMatchObject({ classIri: `${LANG}Association`, predicateIri: `${LANG}associatedWith` });
      expect(typesOf(iri).sort()).toEqual([profile, `${LANG}Association`].sort());
      expect(stated(`${EX}billing`, `${LANG}serves`, target)).toBe(0);
      expect(stated(`${EX}billing`, `${LANG}associatedWith`, target)).toBe(1);
    }
  });
});

describe("a relationship's class among its types (KReq 4.18)", () => {
  const SERVING = `${LANG}Serving`;
  const STRONG = `${EX}StrongServing`;
  const FAST = `${EX}FastServing`;
  const ROADMAP = `${EX}Roadmap`;
  /** A hierarchy in which the profile is under more classes than the relationship's class is. */
  const above: Record<string, string[]> = {
    [SERVING]: [SERVING, IRI.QualifiedRelationship, IRI.ModelConcept],
    [STRONG]: [STRONG, SERVING, IRI.QualifiedRelationship, IRI.ModelConcept],
    [FAST]: [FAST, SERVING, IRI.QualifiedRelationship, IRI.ModelConcept],
    [ROADMAP]: [ROADMAP, `${EX}Plan`, `${EX}Document`, `${EX}Record`, `${EX}Thing`],
  };
  const closure = (type: string) => above[type] ?? [type];

  it('is the relationship class, not a class beside it, in whichever order they come', () => {
    expect(relationshipClassAmong([ROADMAP, SERVING], closure)).toBe(SERVING);
    expect(relationshipClassAmong([SERVING, ROADMAP], closure)).toBe(SERVING);
    expect(relationshipClassAmong([IRI.ModelConcept, ROADMAP, IRI.QualifiedRelationship, SERVING], closure)).toBe(SERVING);
  });

  it('is the most specific of its relationship classes, and of two under as many the first by IRI', () => {
    expect(relationshipClassAmong([SERVING, ROADMAP, STRONG], closure)).toBe(STRONG);
    expect(relationshipClassAmong([STRONG, SERVING], closure)).toBe(STRONG);
    // Two kinds of serving, neither under the other: the same answer in either order.
    expect(relationshipClassAmong([STRONG, ROADMAP, FAST], closure)).toBe(FAST);
    expect(relationshipClassAmong([FAST, STRONG], closure)).toBe(FAST);
  });

  it('is the most specific of them all where none is known as a relationship class, in either order', () => {
    expect(relationshipClassAmong([`${EX}Unknown`, ROADMAP], closure)).toBe(ROADMAP);
    expect(relationshipClassAmong([`${EX}Unknown`, `${EX}Other`], closure)).toBe(`${EX}Other`);
    expect(relationshipClassAmong([`${EX}Other`, `${EX}Unknown`], closure)).toBe(`${EX}Other`);
  });

  it('is the first that is not generic where the hierarchy is not given, and the generic class where there is no other', () => {
    expect(relationshipClassAmong([IRI.QualifiedRelationship, ROADMAP, SERVING])).toBe(ROADMAP);
    expect(relationshipClassAmong([SERVING], closure)).toBe(SERVING);
    expect(relationshipClassAmong([IRI.ModelConcept, IRI.QualifiedRelationship], closure)).toBe(IRI.QualifiedRelationship);
    expect(relationshipClassAmong([], closure)).toBeUndefined();
  });
});

describe.each(STORES)('an element typed with a class beside its own (KReq 4.19) — %s', (_name, make) => {
  it('is listed in the model as of its type, where its profile is under more classes than its type is', () => {
    // The largest closure alone takes the profile: it is under five classes, the element's kind of component under four.
    const store = make(`${MODEL}
      ex:Roadmap rdfs:subClassOf ex:Plan . ex:Plan rdfs:subClassOf ex:Document . ex:Document rdfs:subClassOf ex:Record .
      ex:Record rdfs:subClassOf ex:Kept . ex:Kept rdfs:subClassOf ex:Thing .
      ex:billing a ex:Roadmap .
      ex:stray a arch:Element, ex:Unknown, ex:Roadmap ; arch:inModel ex:model .
      ex:loose a arch:Element, ex:Unknown ; arch:inModel ex:model .
    `);
    expect(superClassesIn(store, `${EX}Roadmap`).length).toBeGreaterThan(superClassesIn(store, `${EX}Microservice`).length);
    const listed = (name: string) => readModelContents(store, []).elements.find((e) => e.iri === `${EX}${name}`);
    expect(listed('billing')).toMatchObject({ typeIri: `${EX}Microservice`, typeLabel: 'Microservice' });
    // Of a type no loaded metamodel knows: as of arch:Element, which it has besides, as before; never as of its profile.
    expect(listed('loose')).toMatchObject({ typeIri: IRI.Element });
    expect(listed('stray')).toMatchObject({ typeIri: IRI.Element });
  });
});

describe.each(STORES)("a concept's properties, where it is typed with classes beside its own (KReq 4.19) — %s", (_name, make) => {
  it('are headed with its type, not a class beside it, whichever the store gives first', () => {
    const desk = `${EX}audited-desk`;
    const store = make(`${BESIDE}${MODEL}${ATTRIBUTES}
      ex:audited-desk a ${[...PROFILES, 'Roadmap'].map((name) => `ex:${name}`).join(', ')} .
    `);
    expect(store.getQuads(nn(desk), T.rdfType, null)[0]?.object.value, 'no profile before the type: the test needs other names').not.toBe(`${LANG}Service`);
    const catalog = new PropertyCatalog(store, {
      closure: () => typeClosure(store),
      prefixes: () => ({ ex: EX, lang: LANG, team: TEAM }),
      modelNamespace: () => EX,
    });
    expect(catalog.suggest(desk).find((s) => s.iri === `${EX}roadmapPhase`)).toMatchObject({ group: 'type', groupLabel: 'For Service' });
  });
});

describe("a concept's type, as the model's list gives it (KReq 4.18, 4.19)", () => {
  const above: Record<string, string[]> = {
    [`${LANG}Component`]: [`${LANG}Component`, IRI.Element, IRI.ModelConcept],
    [`${LANG}Serving`]: [`${LANG}Serving`, IRI.QualifiedRelationship, IRI.ModelConcept],
    [IRI.Element]: [IRI.Element, IRI.ModelConcept],
    [IRI.QualifiedRelationship]: [IRI.QualifiedRelationship, IRI.ModelConcept],
    [`${EX}Roadmap`]: [`${EX}Roadmap`, `${EX}Plan`, `${EX}Document`, `${EX}Record`, `${EX}Thing`],
  };
  const closure = (type: string) => above[type] ?? [type];

  it("is a relationship's class or an element's type, never a profile beside it", () => {
    expect(conceptTypeAmong([`${EX}Roadmap`, IRI.QualifiedRelationship, `${LANG}Serving`], closure)).toBe(`${LANG}Serving`);
    expect(conceptTypeAmong([`${EX}Roadmap`, IRI.Element, `${LANG}Component`], closure)).toBe(`${LANG}Component`);
  });

  it("is arch:Element for an element of a type no metamodel knows, and a type of its own where it has no arch:Element", () => {
    expect(conceptTypeAmong([IRI.Element, `${EX}Unknown`, `${EX}Roadmap`], closure)).toBe(IRI.Element);
    expect(conceptTypeAmong([`${EX}Unknown`, `${EX}Other`], closure)).toBe(`${EX}Other`);
    expect(conceptTypeAmong([], closure)).toBeUndefined();
  });
});

describe("an element's type among its types (KReq 4.19)", () => {
  const COMPONENT = `${LANG}Component`;
  const MICRO = `${EX}Microservice`;
  const MONO = `${EX}Monolith`;
  const ROADMAP = `${EX}Roadmap`;
  /** A hierarchy in which the profile is under more classes than the element's type is. */
  const above: Record<string, string[]> = {
    [COMPONENT]: [COMPONENT, `${LANG}Structure`, IRI.Element, IRI.ModelConcept],
    [MICRO]: [MICRO, COMPONENT, `${LANG}Structure`, IRI.Element, IRI.ModelConcept],
    [MONO]: [MONO, COMPONENT, `${LANG}Structure`, IRI.Element, IRI.ModelConcept],
    [ROADMAP]: [ROADMAP, `${EX}Plan`, `${EX}Document`, `${EX}Record`, `${EX}Kept`, `${EX}Thing`],
  };
  const closure = (type: string) => above[type] ?? [type];

  it('is the element type, not a class beside it, in whichever order they come', () => {
    expect(elementTypeAmong([ROADMAP, COMPONENT], closure)).toBe(COMPONENT);
    expect(elementTypeAmong([COMPONENT, ROADMAP], closure)).toBe(COMPONENT);
    expect(elementTypeAmong([IRI.ModelConcept, ROADMAP, IRI.Element, COMPONENT], closure)).toBe(COMPONENT);
  });

  it('is the most specific of its element types, and of two under as many the first by IRI', () => {
    expect(elementTypeAmong([COMPONENT, ROADMAP, MICRO], closure)).toBe(MICRO);
    // Two kinds of component, neither under the other: the same answer in either order.
    expect(elementTypeAmong([MONO, MICRO], closure)).toBe(MICRO);
    expect(elementTypeAmong([MICRO, MONO], closure)).toBe(MICRO);
  });

  it('is the most specific of them all where none is known as an element type, in either order', () => {
    expect(elementTypeAmong([`${EX}Unknown`, ROADMAP], closure)).toBe(ROADMAP);
    expect(elementTypeAmong([`${EX}Unknown`, `${EX}Other`], closure)).toBe(`${EX}Other`);
    expect(elementTypeAmong([IRI.Element, `${EX}Other`, `${EX}Unknown`], closure)).toBe(`${EX}Other`);
  });

  it('is the first that is not generic where the hierarchy is not given, and arch:Element where there is no other', () => {
    expect(elementTypeAmong([IRI.Element, ROADMAP, COMPONENT])).toBe(ROADMAP);
    expect(elementTypeAmong([COMPONENT], closure)).toBe(COMPONENT);
    expect(elementTypeAmong([IRI.ModelConcept, IRI.Element], closure)).toBe(IRI.Element);
    expect(elementTypeAmong([IRI.ModelConcept], closure)).toBe(IRI.ModelConcept);
    expect(elementTypeAmong([], closure)).toBeUndefined();
  });
});
