/**
 * The palette of a model with profiles of its own (KReq 4.17, KD-36): the bundled ArchiMate 4.0 in its documents'
 * graphs, and in the model's graph two kinds of application component — one with a descriptor based on its parent's
 * (KReq 3.9, KD-35), one with nothing of its own —, a kind of flow, and a profile that is no specialization. Over a
 * plain store and over the application's, the model not yet in Oxigraph.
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
import { SparqlPaletteGenerator } from '../palette-generator.js';
import { labelExpressionIn } from '../notation.js';
import type { ElementTypeInfo, LoadedMetamodel, PaletteDefinition, PaletteOptions } from '../interfaces.js';

const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const AM4_TAX = 'https://meta.linked.archi/archimate4/tax#';
const AM4_NOTATION = 'https://meta.linked.archi/archimate4/notation#';
const AM4_CONTEXTS = 'https://meta.linked.archi/archimate4/presentation-contexts#';
const STANDARD_SET = `${AM4_NOTATION}ArchiMate40StandardNotation`;
const EX = 'https://example.org/model/';

const MODEL = `
  @prefix owl:      <${NAMESPACES.owl}> .
  @prefix rdfs:     <${NAMESPACES.rdfs}> .
  @prefix skos:     <${NAMESPACES.skos}> .
  @prefix arch:     <${NAMESPACES.arch}> .
  @prefix arch-vis: <${NAMESPACES['arch-vis']}> .
  @prefix am4:      <${AM4}> .
  @prefix am4tax:   <${AM4_TAX}> .
  @prefix am4not:   <${AM4_NOTATION}> .
  @prefix am4pc:    <${AM4_CONTEXTS}> .
  @prefix ex:       <${EX}> .

  # A specialization with a place in the palette and a look of its own, built on its parent's.
  ex:Microservice a owl:Class ; rdfs:subClassOf am4:ApplicationComponent ;
    skos:prefLabel "Microservice"@en ;
    skos:definition "An application component deployed and scaled on its own."@en .
  am4tax:ApplicationDomain skos:narrower ex:Microservice .

  ex:MicroserviceNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor ex:Microservice ;
    arch-vis:inNotationSet am4not:ArchiMate40StandardNotation ;
    arch-vis:basedOn am4not:ApplicationComponentNotation ;
    arch-vis:labelExpression ex:MicroserviceLabel, ex:MicroserviceLabelForExecutives .
  ex:MicroserviceLabel a arch-vis:LabelExpression ; arch-vis:expression "«{type}» {name}" .
  ex:MicroserviceLabelForExecutives a arch-vis:LabelExpression ;
    arch-vis:expression "{name}" ; arch:inPresentationContext am4pc:ExecutiveContext .

  # One with nothing of its own.
  ex:Queue a owl:Class ; rdfs:subClassOf am4:ApplicationComponent ; skos:prefLabel "Queue"@en .

  # A kind of flow, drawn as a flow with a wider line.
  ex:StrongFlow a owl:Class ; rdfs:subClassOf am4:Flow ;
    arch:unqualifiedForm am4:flowsTo ; skos:prefLabel "Strong flow"@en .
  ex:StrongFlowNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor ex:StrongFlow ;
    arch-vis:inNotationSet am4not:ArchiMate40StandardNotation ;
    arch-vis:basedOn am4not:FlowNotation ;
    arch-vis:lineWidth 3 .

  # A profile that is no specialization: a class a concept is also typed with.
  ex:Roadmap a owl:Class ; skos:prefLabel "Roadmap"@en .

  ex:billing a ex:Microservice, ex:Roadmap ; skos:prefLabel "Billing"@en ; arch:inModel ex:model .
`;

const quadsOf = (turtle: string) => new Parser().parse(turtle) as unknown as Quad[];

/** What la-gram says of the loaded metamodels: their order, their documents, which give them their types. */
function optionsFor(loaded: LoadedMetamodel): PaletteOptions {
  return {
    metamodelIris: [loaded.metamodelIri],
    ...(loaded.notationSetIri ? { defaultNotationSetIris: [loaded.notationSetIri] } : {}),
    metamodels: [
      {
        iri: loaded.metamodelIri,
        label: loaded.info.name,
        documents: loaded.assets.map((a) => a.documentIri),
        conceptDocuments: loaded.assets.filter((a) => a.via === 'arch:modelConcepts').map((a) => a.documentIri),
      },
    ],
  };
}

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

describe.each(STORES)("the palette of a model with profiles of its own — %s", (_name, make) => {
  let generator: SparqlPaletteGenerator;
  let options: PaletteOptions;
  let before: PaletteDefinition;
  let palette: PaletteDefinition;

  const elementsOf = (p: PaletteDefinition): ElementTypeInfo[] => p.elementGroups.flatMap((g) => g.elements);
  const element = (iri: string, p: PaletteDefinition = palette) => elementsOf(p).find((e) => e.iri === iri);
  const relationship = (iri: string, p: PaletteDefinition = palette) => p.relationshipTypes.find((r) => r.iri === iri);

  beforeAll(async () => {
    const { store, write } = make();
    const loaded = await new N3MetamodelLoader(new N3TtlParser(), store).loadBundledMetamodel('archimate4');
    generator = new SparqlPaletteGenerator(store);
    options = optionsFor(loaded);
    before = generator.generatePalette(undefined, options);
    write(store);
    palette = generator.generatePalette(undefined, options);
  }, 60_000);

  it('lists a specialization where the model places it, with its own name and definition', () => {
    const microservice = element(`${EX}Microservice`);
    expect(microservice).toMatchObject({
      label: 'Microservice',
      definition: 'An application component deployed and scaled on its own.',
      group: 'Application Domain',
      isAbstract: false,
    });
    expect(microservice?.group).toBe(element(`${AM4}ApplicationComponent`)?.group);
  });

  it('draws it as the descriptor it is based on, with what its own adds', () => {
    const parent = element(`${AM4}ApplicationComponent`);
    const microservice = element(`${EX}Microservice`);
    expect(parent?.style).toBeDefined();
    // Every value of the parent's default style, and the picture: the descriptor says none of them.
    const { labelExpressions, ...look } = microservice?.style ?? {};
    expect(look).toEqual(parent?.style);
    expect(microservice?.renderingMode).toBe(parent?.renderingMode);
    expect(microservice?.iconSymbol).toEqual(parent?.iconSymbol);
    expect(microservice?.prefVisNotation).toEqual(parent?.prefVisNotation);
    // Its own label expressions: the stereotype, and the name alone for one audience.
    expect(labelExpressionIn(labelExpressions, `${AM4_CONTEXTS}ArchitectContext`)).toBe('«{type}» {name}');
    expect(labelExpressionIn(labelExpressions, `${AM4_CONTEXTS}ExecutiveContext`)).toBe('{name}');
    expect(labelExpressionIn(labelExpressions, undefined)).toBe('«{type}» {name}');
    // The parent's stays as published.
    expect(parent?.style).toEqual(element(`${AM4}ApplicationComponent`, before)?.style);
  });

  it('lists one the model places nowhere under Other, drawn as its parent', () => {
    const queue = element(`${EX}Queue`);
    expect(queue).toMatchObject({ label: 'Queue', group: 'Other' });
    expect(queue?.style).toEqual(element(`${AM4}ApplicationComponent`)?.style);
    expect(palette.notationIndex?.[`${EX}Queue`]).toMatchObject({
      source: 'active-superclass',
      matchedClassIri: `${AM4}ApplicationComponent`,
      notationSetIri: STANDARD_SET,
    });
  });

  it("gives the canvas the specialization's own entry", () => {
    const entry = palette.notationIndex?.[`${EX}Microservice`];
    // Found for the class itself, in the published set the model's descriptor is in — not through its parent.
    expect(entry).toMatchObject({ source: 'active', notationSetIri: STANDARD_SET, matchedClassIri: `${EX}Microservice` });
    expect(entry?.style).toEqual(element(`${EX}Microservice`)?.style);
    expect(entry?.renderingMode).toBe(element(`${EX}Microservice`)?.renderingMode);
  });

  it('offers a kind of relationship with its parent’s ends, category and line, and what its own descriptor says', () => {
    const flow = relationship(`${AM4}Flow`);
    const strong = relationship(`${EX}StrongFlow`);
    expect(strong).toMatchObject({
      label: 'Strong flow',
      unqualifiedPredicateIri: `${AM4}flowsTo`,
      category: flow?.category,
      domainTypes: flow?.domainTypes,
      rangeTypes: flow?.rangeTypes,
    });
    expect(flow?.category).toBeDefined();
    expect(strong?.relationshipStyle).toEqual({ ...flow?.relationshipStyle, lineWidth: 3 });
    expect(flow?.relationshipStyle).toEqual(relationship(`${AM4}Flow`, before)?.relationshipStyle);
    // A bare am4:flowsTo triple is a Flow, not the model's kind of it.
    expect(palette.notationIndex?.[`${AM4}flowsTo`]).toEqual(palette.notationIndex?.[`${AM4}Flow`]);
    expect(palette.notationIndex?.[`${EX}StrongFlow`]?.relationshipStyle).toEqual(strong?.relationshipStyle);
  });

  it('lists no profile that is no specialization, and no concept of the model', () => {
    expect(element(`${EX}Roadmap`)).toBeUndefined();
    expect(relationship(`${EX}Roadmap`)).toBeUndefined();
    expect(element(`${EX}billing`)).toBeUndefined();
    expect(palette.notationIndex?.[`${EX}Roadmap`]).toBeUndefined();
  });

  it('adds only them: every published type as before, and nothing said of the metamodel', () => {
    const own = new Set([`${EX}Microservice`, `${EX}Queue`, `${EX}StrongFlow`]);
    expect(elementsOf(palette).filter((e) => !own.has(e.iri))).toEqual(elementsOf(before));
    expect(palette.relationshipTypes.filter((r) => !own.has(r.iri))).toEqual(before.relationshipTypes);
    expect(palette.elementGroups.map((g) => g.category)).toEqual([...before.elementGroups.map((g) => g.category), 'Other']);
    // The model's own classes are no metamodel's: none is counted as one its classification leaves out.
    expect(before.completeness).toBeUndefined();
    expect(palette.completeness).toBeUndefined();
  });

  it('includes them in a viewpoint that names their parent', () => {
    const viewpoints = `${AM4.replace('onto#', 'viewpoints#')}`;
    const all = elementsOf(palette).map((e) => e.iri);
    // A viewpoint of the bundle that names Application Component, whichever it is.
    const quads = (generator as unknown as { store: RdfStore }).store.getQuads(null, null, null, null);
    const naming = quads.find(
      (q) => q.predicate.value === `${NAMESPACES.arch}includesConcept` && q.object.value === `${AM4}ApplicationComponent` && q.subject.value.startsWith(viewpoints),
    );
    expect(naming, 'a bundled viewpoint naming Application Component').toBeDefined();
    const filtered = elementsOf(generator.filterByViewpoint(palette, naming!.subject.value)).map((e) => e.iri);
    expect(filtered.length).toBeLessThan(all.length);
    expect(filtered).toEqual(expect.arrayContaining([`${AM4}ApplicationComponent`, `${EX}Microservice`, `${EX}Queue`]));
  });
});
