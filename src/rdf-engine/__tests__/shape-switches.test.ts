import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DataFactory, Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { describe, expect, it } from 'vitest';
import { NAMESPACES } from '../namespaces.js';
import { switchShapesOff, switchableShapes } from '../shape-switches.js';
import { encodeQuads } from '../term-codec.js';
import { ValidationEngine } from '../validation-engine.js';

const asset = (path: string) => readFileSync(fileURLToPath(new URL(`../../../assets/${path}`, import.meta.url)), 'utf8');
const parse = (ttl: string, graph?: string) =>
  new Parser()
    .parse(ttl)
    .map((q) => (graph ? DataFactory.quad(q.subject, q.predicate, q.object, DataFactory.namedNode(graph)) : q)) as unknown as Quad[];
const iris = (quads: readonly Quad[]) => switchableShapes(quads).map((s) => s.iri);
const AM4PSH = 'https://meta.linked.archi/archimate4/principle-shapes#';
const CORE_SHAPES = 'https://meta.linked.archi/core-shapes#';
const SH = NAMESPACES.sh;

describe('which shapes are advice, and may be switched off', () => {
  it('every principle shape of ArchiMate 4.0 and 3.2, by label, with its severity and definition', () => {
    const am4 = switchableShapes(parse(asset('archimate4/archimate4-principle-shapes.ttl')));
    expect(am4).toHaveLength(21);
    expect(am4.find((s) => s.iri === `${AM4PSH}SinglePointOfFailureShape`)).toMatchObject({
      label: 'Single Point of Failure',
      severity: 'Info',
      definition: expect.stringContaining('exactly one technology active structure element'),
      // Its SPARQL-based constraint's message, as written.
      messages: ['Service {$this} is provided by only one technology element ({?infra}). Consider redundancy for critical infrastructure services.'],
    });
    expect(am4.map((s) => s.label)).toEqual([...am4.map((s) => s.label)].sort((a, b) => a.localeCompare(b)));
    // One without a label is named by its local name.
    expect(am4.find((s) => s.iri.endsWith('#CompositionMultipleParentWarning'))!.label).toBe('Composition with Multiple Parents');
    expect(switchableShapes(parse(asset('archimate3/archimate3.2-principle-shapes.ttl')))).toHaveLength(23);
  });

  it('no relationship shape, and none of the core rules: a shape with no severity reports Violations', () => {
    expect(iris(parse(asset('archimate4/archimate4-relationship-shapes.ttl')))).toEqual([]);
    const core = iris(parse(asset('core/core-shapes.ttl')));
    expect(core).toContain(`${CORE_SHAPES}ViewDeclaresViewpointShape`);
    // With no label, named from its IRI in words.
    const viewRule = switchableShapes(parse(asset('core/core-shapes.ttl'))).find((s) => s.iri.endsWith('#ViewDeclaresViewpointShape'))!;
    expect(viewRule.label).toBe('View Declares Viewpoint');
    // Its property shape's message: what its findings say.
    expect(viewRule.messages).toEqual([
      'Every View must declare exactly one arch:viewConformsToViewpoint, and the value must be an arch:Viewpoint.',
    ]);
    expect(core).toContain(`${CORE_SHAPES}ViewpointCompletenessShape`);
    expect(core).not.toContain(`${CORE_SHAPES}MultiplicityShape`);
  });

  it('not a Warning shape whose property shape names no severity, nor a shape without a target', () => {
    const shapes = parse(`
      @prefix sh: <${SH}> .
      @prefix ex: <https://example.org/s#> .
      ex:Advice a sh:NodeShape ; sh:targetClass ex:Thing ; sh:severity sh:Warning ;
        sh:property [ sh:path ex:p ; sh:minCount 1 ; sh:severity sh:Info ] .
      ex:Mixed a sh:NodeShape ; sh:targetClass ex:Thing ; sh:severity sh:Warning ;
        sh:property [ sh:path ex:p ; sh:minCount 1 ] .
      ex:Deep a sh:NodeShape ; sh:targetClass ex:Thing ; sh:severity sh:Info ;
        sh:property [ sh:path ex:p ; sh:severity sh:Info ; sh:property [ sh:path ex:q ; sh:minCount 1 ] ] .
      ex:Nested a sh:NodeShape ; sh:severity sh:Warning ; sh:property [ sh:path ex:p ; sh:severity sh:Warning ] .
      ex:Rule a sh:NodeShape ; sh:targetClass ex:Thing ; sh:severity sh:Violation .
      ex:Unnamed a sh:NodeShape ; sh:targetClass ex:Thing ; sh:severity sh:Info ; sh:sparql [ sh:select "SELECT $this WHERE {}" ] .
    `);
    expect(switchableShapes(shapes)).toEqual([
      { iri: 'https://example.org/s#Advice', label: 'Advice', severity: 'Warning', messages: [] },
      { iri: 'https://example.org/s#Unnamed', label: 'Unnamed', severity: 'Info', messages: [] },
    ]);
  });
});

describe('switching shapes off', () => {
  it('adds sh:deactivated true beside each switchable shape named, in its graph, and passes over the rest', () => {
    const graph = 'https://meta.linked.archi/archimate4/principle-shapes#';
    const shapes = parse(asset('archimate4/archimate4-principle-shapes.ttl'), graph);
    expect(switchShapesOff(shapes, [])).toBe(shapes);
    expect(switchShapesOff(shapes, ['https://example.org/nothing#Loaded'])).toBe(shapes);
    const off = switchShapesOff(shapes, [`${AM4PSH}SinglePointOfFailureShape`, `${CORE_SHAPES}MultiplicityShape`]);
    const added = off.slice(shapes.length);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({
      subject: { value: `${AM4PSH}SinglePointOfFailureShape` },
      predicate: { value: `${SH}deactivated` },
      object: { value: 'true', datatype: { value: `${NAMESPACES.xsd}boolean` } },
      graph: { value: graph },
    });
  });

  it('leaves the advice out of what both engines report — the SHACL library and the SPARQL-based constraints', () => {
    const ontologies = [...parse(asset('core/core-onto.ttl')), ...parse(asset('archimate4/archimate4-onto.ttl'))];
    const shapes = [...parse(asset('core/core-shapes.ttl')), ...parse(asset('archimate4/archimate4-principle-shapes.ttl'))];
    const data = parse(`
      @prefix am4: <https://meta.linked.archi/archimate4/onto#> .
      @prefix arch: <https://meta.linked.archi/core#> .
      @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
      @prefix x: <https://example.org/m/> .
      x:server a am4:Node ; skos:prefLabel "Server"@en .
      x:hosting a am4:Service ; skos:prefLabel "Hosting"@en .
      x:server am4:realizes x:hosting .
      x:view a arch:View ; skos:prefLabel "A view without a viewpoint"@en .
    `);
    const findings = (off: string[]) => {
      const engine = new ValidationEngine();
      engine.setup({
        shapes: encodeQuads(switchShapesOff(shapes, off)),
        hierarchy: encodeQuads(ontologies.filter((q) => q.predicate.value === `${NAMESPACES.rdfs}subClassOf`)),
        outsideTypes: encodeQuads(ontologies.filter((q) => q.predicate.value === `${NAMESPACES.rdf}type`)),
        unqualifiedForms: [],
        tables: null,
        sparqlContext: encodeQuads(ontologies.filter((q) => q.predicate.value === `${NAMESPACES.rdfs}subClassOf`)),
      });
      engine.load(encodeQuads(data));
      return engine.validate().results;
    };
    const spof = `${AM4PSH}SinglePointOfFailureShape`;
    const view = `${CORE_SHAPES}ViewDeclaresViewpointShape`;
    // The SPARQL-based principle, reported by its shape; the core's SHACL Core rule, by its property shape's message.
    const isSpof = (r: { sourceShape: string }) => r.sourceShape === spof;
    const isView = (r: { message: string; focusNode: string }) =>
      r.focusNode === 'https://example.org/m/view' && r.message.includes('arch:viewConformsToViewpoint');
    const before = findings([]);
    expect(before.filter(isSpof)).toHaveLength(1);
    expect(before.filter(isView)).toHaveLength(1);
    const spofOff = findings([spof]);
    expect(spofOff.filter(isSpof)).toEqual([]);
    expect(spofOff.filter(isView)).toHaveLength(1);
    expect(spofOff).toHaveLength(before.length - 1);
    const bothOff = findings([spof, view]);
    expect(bothOff.filter(isView)).toEqual([]);
    expect(bothOff).toHaveLength(before.length - 2);
  });
});
