/**
 * A model with profiles of its own, on the bundled ArchiMate 4.0 (KReq 4.17, KReq 6.8, KD-36): the canonical shop
 * model, given in its own graph two specializations, a kind of relationship, a profile that is no specialization,
 * and an attribute with its shape — and a descriptor based on its parent's, which the bundled core-vis shapes
 * know from 0.8.0. Validated as a consumer validates: the published shapes and tables, the model whole and then
 * edit by edit.
 */
import { readFile } from 'node:fs/promises';
import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ModelIO, partitionGraphs } from '../import-export/model-io.js';
import { BundledAssetSource } from '../metamodel-manager/asset-sources.js';
import { N3MetamodelLoader } from '../metamodel-manager/metamodel-loader.js';
import { readPermittedPermissions } from '../model-manager/direct-permissions.js';
import { modelQuads } from '../model-manager/model-queries.js';
import { OxigraphRelationshipManager } from '../model-manager/relationship-manager.js';
import { IRI, nn } from '../model-manager/vocabulary.js';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import { N3TtlParser } from '../rdf-engine/ttl-parser.js';
import { OxigraphRdfStore } from '../rdf-engine/rdf-store.js';
import { encodeQuads } from '../rdf-engine/term-codec.js';
import { ValidationEngine, type EngineSetup, type PlainReport } from '../rdf-engine/validation-engine.js';

const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const M = 'https://example.org/acme/shop/';

const PREFIXES = `
  @prefix owl:      <${NAMESPACES.owl}> .
  @prefix rdf:      <${NAMESPACES.rdf}> .
  @prefix rdfs:     <${NAMESPACES.rdfs}> .
  @prefix skos:     <${NAMESPACES.skos}> .
  @prefix sh:       <${NAMESPACES.sh}> .
  @prefix arch:     <${NAMESPACES.arch}> .
  @prefix arch-vis: <${NAMESPACES['arch-vis']}> .
  @prefix am4:      <${AM4}> .
  @prefix am4tax:   <https://meta.linked.archi/archimate4/tax#> .
  @prefix am4not:   <https://meta.linked.archi/archimate4/notation#> .
  @prefix m:        <${M}> .
`;
const parse = (ttl: string) => new Parser().parse(`${PREFIXES}${ttl}`) as unknown as Quad[];

/** The profiles, with no concept of them yet. Every node of the shape is named: model data has no blank nodes. */
const PROFILES = `
  m:Microservice a owl:Class ; rdfs:subClassOf am4:ApplicationComponent ;
    skos:prefLabel "Microservice"@en ; skos:definition "An application component deployed and scaled on its own."@en .
  am4tax:ApplicationDomain skos:narrower m:Microservice .
  m:EdgeService a owl:Class ; rdfs:subClassOf m:Microservice ; skos:prefLabel "Edge service"@en .
  m:StrongFlow a owl:Class ; rdfs:subClassOf am4:Flow ; arch:unqualifiedForm am4:flowsTo ; skos:prefLabel "Strong flow"@en .
  m:Roadmap a owl:Class ; skos:prefLabel "Roadmap"@en .

  m:resilienceLevel a owl:ObjectProperty ; skos:prefLabel "Resilience level"@en ; arch:domainIncludes m:Microservice .
  m:ResilienceLevels a skos:ConceptScheme ; skos:prefLabel "Resilience levels"@en .
  m:High a skos:Concept ; skos:inScheme m:ResilienceLevels ; skos:prefLabel "High"@en .
  m:Medium a skos:Concept ; skos:inScheme m:ResilienceLevels ; skos:prefLabel "Medium"@en .
  m:roadmapPhase a owl:DatatypeProperty ; skos:prefLabel "Roadmap phase"@en ; rdfs:domain m:Roadmap .

  m:MicroserviceShape a sh:NodeShape ; sh:targetClass m:Microservice ; sh:property m:MicroserviceShape-resilienceLevel .
  m:MicroserviceShape-resilienceLevel sh:path m:resilienceLevel ; sh:minCount 1 ; sh:maxCount 1 ;
    sh:in m:MicroserviceShape-levels-1 ; sh:defaultValue m:Medium ;
    sh:message "A microservice has one resilience level, high or medium"@en .
  m:MicroserviceShape-levels-1 rdf:first m:High ; rdf:rest m:MicroserviceShape-levels-2 .
  m:MicroserviceShape-levels-2 rdf:first m:Medium ; rdf:rest rdf:nil .
`;

/** The specialization's look: its parent's, with the stereotype (KReq 3.9). */
const DESCRIPTOR = `
  m:MicroserviceNotation a arch-vis:VisualNotation ;
    arch-vis:notationFor m:Microservice ;
    arch-vis:inNotationSet am4not:ArchiMate40StandardNotation ;
    arch-vis:basedOn am4not:ApplicationComponentNotation ;
    arch-vis:labelExpression m:MicroserviceLabel .
  m:MicroserviceLabel a arch-vis:LabelExpression ; arch-vis:expression "«{type}» {name}" .
`;

/**
 * Concepts of them: a microservice with all it needs, one without a level, a kind of one with a level that is none
 * of the two; a strong flow between two of them, an access to a data object; and what ArchiMate permits no
 * application component — a data object serving it.
 */
const CONCEPTS = `
  m:billing a m:Microservice, m:Roadmap ; skos:prefLabel "Billing"@en ; arch:inModel m:model ;
    m:resilienceLevel m:High ; m:roadmapPhase "2027" ;
    am4:flowsTo m:ledger ; am4:qualifiedFlow m:billing-flows-to-ledger ;
    am4:accesses m:invoices ; am4:qualifiedAccess m:billing-accesses-invoices .
  m:ledger a m:Microservice ; skos:prefLabel "Ledger"@en ; arch:inModel m:model .
  m:gateway a m:EdgeService ; skos:prefLabel "Gateway"@en ; arch:inModel m:model ; m:resilienceLevel m:Low .
  m:invoices a am4:DataObject ; skos:prefLabel "Invoices"@en ; arch:inModel m:model ;
    am4:serves m:gateway ; am4:qualifiedServing m:invoices-serves-gateway .
  m:billing-flows-to-ledger a m:StrongFlow ; arch:inModel m:model ; arch:source m:billing ; arch:target m:ledger .
  m:billing-accesses-invoices a am4:Access ; arch:inModel m:model ; arch:source m:billing ; arch:target m:invoices .
  m:invoices-serves-gateway a am4:Serving ; arch:inModel m:model ; arch:source m:invoices ; arch:target m:gateway .
`;

/** Findings as `focus shape`, sorted; the three the canonical model has are informational. */
const findings = (report: PlainReport) =>
  report.results.map((r) => `${r.severity} ${r.focusNode.replace(M, 'm:')} ${r.sourceShape.replace(M, 'm:').replace(/^https:\/\/meta\.linked\.archi\/archimate4\//, 'am4/')}`).sort();

describe('a model with profiles of its own, validated against the bundled ArchiMate 4.0', () => {
  let store: OxigraphRdfStore;
  let config: EngineSetup;
  let engine: ValidationEngine;
  let canonical: string[];

  /** What a new engine finds, given the model whole: what following the edits must find too. */
  const whole = (): string[] => {
    const fresh = new ValidationEngine();
    try {
      fresh.setup(config);
      fresh.load(encodeQuads(modelQuads(store)));
      return findings(fresh.validate());
    } finally {
      fresh.dispose();
    }
  };
  const add = (ttl: string) => {
    const quads = parse(ttl);
    store.addQuads(quads);
    engine.apply(encodeQuads(quads), []);
  };

  beforeAll(async () => {
    store = await OxigraphRdfStore.create();
    const loader = new N3MetamodelLoader(new N3TtlParser(), store, new BundledAssetSource());
    const core = await loader.loadCoreAssets();
    const loaded = await loader.loadBundledMetamodel('archimate4');
    const text = await readFile(new URL('../../fixtures/interoperability/archimate4-demo.trig', import.meta.url), 'utf8');
    new ModelIO(store).load(text, 'application/trig');

    // As a consumer sets validation up: of the metamodels' documents only, before the model has profiles.
    const graphs = new Set([...(core.coreShapes ?? []), ...(loaded.graphsByRole.shapes ?? [])]);
    const context = store.getQuads().filter((q) => q.graph.termType !== 'DefaultGraph');
    const tables = readPermittedPermissions(store);
    config = {
      shapes: encodeQuads([...graphs].flatMap((graph) => store.getQuads(null, null, null, nn(graph)))),
      hierarchy: encodeQuads(context.filter((q) => q.predicate.value === NAMESPACES.rdfs + 'subClassOf')),
      outsideTypes: encodeQuads(context.filter((q) => q.predicate.value === IRI.rdfType)),
      unqualifiedForms: context.filter((q) => q.predicate.value === NAMESPACES.arch + 'unqualifiedForm').map((q) => [q.subject.value, q.object.value]),
      tables: tables.size ? tables.toPlain() : null,
      sparqlContext: encodeQuads(context),
    };
    engine = new ValidationEngine();
    engine.setup(config);
    engine.load(encodeQuads(modelQuads(store)));
    canonical = findings(engine.validate());
  }, 120_000);

  afterAll(() => {
    engine?.dispose();
    store?.dispose();
  });

  it('starts from the canonical model: its three informational findings', () => {
    expect(canonical).toHaveLength(3);
    expect(canonical.every((f) => f.startsWith('Info '))).toBe(true);
  });

  it('finds nothing in the profiles themselves: classes, properties, a shape and a descriptor are no concepts to check', () => {
    add(PROFILES);
    const report = engine.validate();
    expect(findings(report)).toEqual(canonical);
    expect(findings(report)).toEqual(whole());
  }, 120_000);

  it("reports what the model's own shape asks, and what ArchiMate permits no application component — of a specialization too", () => {
    add(CONCEPTS);
    const report = engine.validate();
    const own = findings(report).filter((f) => !canonical.includes(f));
    expect(own).toEqual([
      // Its level is none of the two; no level at all.
      'Violation m:gateway m:MicroserviceShape-resilienceLevel',
      // A data object serves nothing, an edge service — an application component — no more than another: the
      // triple and the relationship, by the tables.
      'Violation m:invoices am4/shapes#DataObjectUnqualifiedShape',
      'Violation m:invoices-serves-gateway am4/shapes#ServingShape',
      'Violation m:ledger m:MicroserviceShape-resilienceLevel',
      // As of any data object: no one is said to look after it.
      'Warning m:invoices am4/principle-shapes#DataObjectStewardshipShape',
    ]);
    // Nothing else: the strong flow and the access are a flow and an access between application components, which
    // the tables permit — the model's own classes being kinds of ArchiMate's, declared after validation was set up.
    expect(findings(report)).toEqual(whole());
    expect(report.results.find((r) => r.focusNode === `${M}ledger`)?.message).toBe('A microservice has one resilience level, high or medium');
  }, 120_000);

  it('follows an edit to a concept of a profile as to any other: the nodes it can change', () => {
    const quads = parse(`m:ledger m:resilienceLevel m:Medium .`);
    store.addQuads(quads);
    engine.apply(encodeQuads(quads), []);
    const report = engine.validate();
    expect(report.timing.nodes).not.toBe('all');
    expect(findings(report)).not.toContain('Violation m:ledger m:MicroserviceShape-resilienceLevel');
    expect(findings(report)).toEqual(whole());
  }, 120_000);

  it('offers between specializations what ArchiMate offers between their parents', () => {
    const relationships = new OxigraphRelationshipManager(store);
    const offered = (source: string, target: string) => relationships.getValidRelationships(source, target).filter((r) => !r.fallback).map((r) => r.iri).sort();
    const parents = offered(`${AM4}ApplicationComponent`, `${AM4}ApplicationComponent`);
    // A flow, and the model's own kind of flow wherever a flow is offered.
    expect(parents).toEqual(expect.arrayContaining([`${AM4}Flow`, `${M}StrongFlow`]));
    expect(offered(`${M}Microservice`, `${M}EdgeService`)).toEqual(parents);
    expect(offered(`${AM4}DataObject`, `${M}EdgeService`)).toEqual(offered(`${AM4}DataObject`, `${AM4}ApplicationComponent`));
    expect(offered(`${AM4}DataObject`, `${M}EdgeService`)).not.toContain(`${AM4}Serving`);
  });

  it('is saved with the model and read back: the profiles with the concepts, a look of their own with the diagrams', async () => {
    const scratch = await OxigraphRdfStore.create();
    try {
      // Its own store, so that the validated model above stays as it is.
      scratch.addQuads(modelQuads(store));
      scratch.addQuads(parse(DESCRIPTOR));
      const io = new ModelIO(scratch);
      const text = io.serialize(`${M}model`, { format: 'trig' });
      const saved = new Parser({ format: 'application/trig' }).parse(text) as unknown as Quad[];
      const graphs = partitionGraphs(M);
      const graphOf = (subject: string) => [...new Set(saved.filter((q) => q.subject.value === M + subject).map((q) => q.graph.value))];
      for (const own of ['Microservice', 'StrongFlow', 'Roadmap', 'resilienceLevel', 'High', 'MicroserviceShape', 'MicroserviceShape-resilienceLevel', 'MicroserviceShape-levels-1', 'billing']) {
        expect(graphOf(own), own).toEqual([graphs.semantic]);
      }
      // Presentation, as the diagrams are: left out of a file written without them.
      expect(graphOf('MicroserviceNotation')).toEqual([graphs.views]);
      expect(graphOf('MicroserviceLabel')).toEqual([graphs.views]);
      expect(io.serialize(`${M}model`, { format: 'trig', profile: 'no-geometry' })).not.toContain('MicroserviceNotation');

      const reread = await OxigraphRdfStore.create();
      try {
        new ModelIO(reread).load(text, 'application/trig');
        const lines = (s: OxigraphRdfStore) => modelQuads(s).map((q) => `${q.subject.value} ${q.predicate.value} ${q.object.termType}:${q.object.value}`).sort();
        expect(lines(reread)).toEqual(lines(scratch));
      } finally {
        reread.dispose();
      }
    } finally {
      scratch.dispose();
    }
  }, 120_000);

  // The bundled core-vis-shapes are 0.8.0 or later: before that, the shapes took any arch-vis:basedOn for a style's.
  it("finds nothing in a descriptor based on its parent's", () => {
    const before = findings(engine.validate());
    add(DESCRIPTOR);
    const report = engine.validate();
    expect(findings(report)).toEqual(before);
    expect(findings(report)).toEqual(whole());
  }, 120_000);
});
