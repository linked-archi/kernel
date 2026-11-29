import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { encodeQuads } from '../../rdf-engine/term-codec.js';
import { ValidationEngine } from '../../rdf-engine/validation-engine.js';
import { typeClosure } from '../model-queries.js';
import { multiplicityOf, multiplicityProperties } from '../multiplicity.js';
import { PropertyCatalog, type PropertySuggestion } from '../property-catalog.js';

/**
 * A relationship's multiplicity (core 0.8.0, KReq 4.13, KD-18): read under the core's properties and a language's
 * subproperties of them; the catalog offers a language's own where it applies, not the core's (KD-19); and the
 * bundled core and ArchiMate 4.0 shapes check the values in the validation engine.
 */
const ARCH = NAMESPACES.arch;
const L = 'https://example.org/lang#';
const N = 'https://example.org/narrower#';
const M = 'https://example.org/model/';

const DATA = `
@prefix arch: <${ARCH}> .
@prefix l: <${L}> .
@prefix n: <${N}> .
@prefix m: <${M}> .
@prefix owl: <${NAMESPACES.owl}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .
@prefix xsd: <${NAMESPACES.xsd}> .

<${ARCH}> {
  arch:QualifiedRelationship rdfs:subClassOf arch:ModelConcept .
  arch:Association rdfs:subClassOf arch:QualifiedRelationship .
  arch:sourceMultiplicity a owl:DatatypeProperty ; rdfs:domain arch:QualifiedRelationship ; rdfs:range xsd:string .
  arch:targetMultiplicity a owl:DatatypeProperty ; rdfs:domain arch:QualifiedRelationship ; rdfs:range xsd:string .
}
<https://example.org/lang> {
  l:Component rdfs:subClassOf arch:Element .
  l:Flow rdfs:subClassOf arch:QualifiedRelationship .
  l:Note rdfs:subClassOf arch:QualifiedRelationship .
  l:sourceMultiplicity a owl:DatatypeProperty ; rdfs:subPropertyOf arch:sourceMultiplicity ;
    arch:domainIncludes l:Flow ; rdfs:range xsd:string .
  l:targetMultiplicity a owl:DatatypeProperty ; rdfs:subPropertyOf arch:targetMultiplicity ;
    arch:domainIncludes l:Flow ; rdfs:range xsd:string .
  l:priority a owl:DatatypeProperty ; arch:domainIncludes l:Note .
  l:size a owl:DatatypeProperty ; rdfs:domain arch:QualifiedRelationship .
  l:flowSize a owl:DatatypeProperty ; rdfs:subPropertyOf l:size ; arch:domainIncludes l:Flow .
}
<https://example.org/narrower> {
  n:sourceMultiplicity a owl:DatatypeProperty ; rdfs:subPropertyOf l:sourceMultiplicity .
}

m:a a l:Component .
m:b a l:Component .
m:flow a l:Flow ; arch:source m:a ; arch:target m:b ;
  l:sourceMultiplicity "*" ; l:targetMultiplicity "1" .
m:both a l:Flow ; arch:source m:a ; arch:target m:b ;
  l:targetMultiplicity "1..*" ; arch:targetMultiplicity "1..*" .
m:two a l:Flow ; arch:source m:a ; arch:target m:b ;
  l:targetMultiplicity "2", "1" .
m:deep a l:Flow ; arch:source m:a ; arch:target m:b ; n:sourceMultiplicity "0..1" .
m:link a l:Flow ; arch:source m:a ; arch:target m:b ; l:sourceMultiplicity m:a .
m:core a arch:Association ; arch:source m:a ; arch:target m:b ; arch:sourceMultiplicity "1" .
m:bare a l:Flow ; arch:source m:a ; arch:target m:b .
m:note a l:Note ; arch:source m:a ; arch:target m:b .
`;

let store: OxigraphRdfStore;
let catalog: PropertyCatalog;

beforeAll(async () => {
  store = await OxigraphRdfStore.create();
  store.addQuads(new Parser({ format: 'TriG' }).parse(DATA) as unknown as Quad[]);
  const closure = typeClosure(store);
  catalog = new PropertyCatalog(store, {
    closure: () => closure,
    prefixes: () => ({ arch: ARCH, l: L, n: N, m: M }),
    modelNamespace: () => M,
  });
});
afterAll(() => store.dispose());

describe('multiplicityOf (KReq 4.13, KD-18)', () => {
  it("reads a language's subproperties of the core's, at any depth", () => {
    const properties = multiplicityProperties(store);
    expect([...properties.source].sort()).toEqual([`${ARCH}sourceMultiplicity`, `${L}sourceMultiplicity`, `${N}sourceMultiplicity`].sort());
    expect(multiplicityOf(store, `${M}flow`)).toEqual({ source: '*', target: '1' });
    expect(multiplicityOf(store, `${M}deep`)).toEqual({ source: '0..1' });
  });

  it("reads the core's own on a core relationship, and nothing where none is given", () => {
    expect(multiplicityOf(store, `${M}core`)).toEqual({ source: '1' });
    expect(multiplicityOf(store, `${M}bare`)).toEqual({});
  });

  it('gives a value stated under two names once, and several values each once, in order', () => {
    expect(multiplicityOf(store, `${M}both`)).toEqual({ target: '1..*' });
    expect(multiplicityOf(store, `${M}two`)).toEqual({ target: '1, 2' });
  });

  it('leaves out a value that is no literal', () => {
    expect(multiplicityOf(store, `${M}link`)).toEqual({});
  });
});

describe('PropertyCatalog.suggest — multiplicity (KD-19)', () => {
  const find = (suggestions: PropertySuggestion[], iri: string) => suggestions.find((s) => s.iri === iri);

  it("offers a language's own multiplicity for its relationship, by arch:domainIncludes, and not the core's", () => {
    const suggestions = catalog.suggest(`${M}bare`);
    expect(find(suggestions, `${L}sourceMultiplicity`)).toMatchObject({ group: 'type' });
    expect(find(suggestions, `${L}targetMultiplicity`)).toMatchObject({ group: 'type' });
    // The core's is used in the model (m:core, m:both), so it is still offered there — not for the type.
    expect(find(suggestions, `${ARCH}sourceMultiplicity`)?.group).toBe('model');
  });

  it('offers only the narrower term where the broader one is not used in the model', () => {
    const suggestions = catalog.suggest(`${M}bare`);
    expect(find(suggestions, `${L}flowSize`)).toMatchObject({ group: 'type' });
    expect(find(suggestions, `${L}size`)).toBeUndefined();
    // Where the narrower one does not apply, the broader one is offered.
    expect(find(catalog.suggest(`${M}note`), `${L}size`)).toMatchObject({ group: 'type' });
  });

  it("offers the core's for the core's own relationship", () => {
    expect(find(catalog.suggest(`${M}core`), `${ARCH}targetMultiplicity`)).toMatchObject({ group: 'type' });
  });

  it('does not offer an attribute for a type its arch:domainIncludes leaves out', () => {
    expect(find(catalog.suggest(`${M}bare`), `${L}priority`)).toBeUndefined();
    expect(find(catalog.suggest(`${M}note`), `${L}priority`)).toMatchObject({ group: 'type' });
  });
});

describe('the bundled multiplicity shapes, in the validation engine', () => {
  const asset = (path: string) => readFileSync(fileURLToPath(new URL(`../../../assets/${path}`, import.meta.url)), 'utf8');
  const parse = (ttl: string) => new Parser().parse(ttl) as unknown as Quad[];
  const AM4 = 'https://meta.linked.archi/archimate4/onto#';
  const X = 'https://example.org/m/';

  it("reports what the core's shape and ArchiMate 4.0's say, once each, under either property", () => {
    const ontologies = [...parse(asset('core/core-onto.ttl')), ...parse(asset('archimate4/archimate4-onto.ttl'))];
    const shapes = [...parse(asset('core/core-shapes.ttl')), ...parse(asset('archimate4/archimate4-element-shapes.ttl'))];
    const engine = new ValidationEngine();
    engine.setup({
      shapes: encodeQuads(shapes),
      hierarchy: encodeQuads(ontologies.filter((q) => q.predicate.value === `${NAMESPACES.rdfs}subClassOf`)),
      outsideTypes: encodeQuads(ontologies.filter((q) => q.predicate.value === `${NAMESPACES.rdf}type`)),
      unqualifiedForms: [],
      tables: null,
      sparqlContext: encodeQuads(ontologies.filter((q) => q.predicate.value === `${NAMESPACES.rdfs}subPropertyOf`)),
    });
    engine.load(
      encodeQuads(
        parse(`
          @prefix am4: <${AM4}> .
          @prefix arch: <${ARCH}> .
          @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
          @prefix x: <${X}> .
          x:Claim a am4:BusinessObject ; skos:prefLabel "Claim"@en .
          x:Policy a am4:BusinessObject ; skos:prefLabel "Policy"@en .
          x:ok a am4:Association ; arch:source x:Claim ; arch:target x:Policy ;
            am4:sourceMultiplicity "*" ; am4:targetMultiplicity "1" .
          x:reversed a am4:Association ; arch:source x:Claim ; arch:target x:Policy ; am4:sourceMultiplicity "5..2" .
          x:zero a am4:Association ; arch:source x:Claim ; arch:target x:Policy ; am4:targetMultiplicity "0" .
          x:coreTwo a am4:Association ; arch:source x:Claim ; arch:target x:Policy ;
            am4:sourceMultiplicity "1" ; arch:sourceMultiplicity "*" .
          x:notation a am4:Association ; arch:source x:Claim ; arch:target x:Policy ; arch:targetMultiplicity "1-3" .
        `),
      ),
    );
    const multiplicity = engine
      .validate()
      .results.filter((r) => r.sourceShape.endsWith('#MultiplicityShape'))
      .map((r) => r.focusNode.slice(X.length))
      .sort();
    expect(multiplicity).toEqual(['coreTwo', 'notation', 'reversed', 'zero']);
    expect(engine.sparqlFailures.size).toBe(0);
  });
});
