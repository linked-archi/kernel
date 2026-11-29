import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { typeClosure } from '../model-queries.js';
import { IDENTIFYING_VALUES, PropertyCatalog, compareProperties, type PropertySuggestion } from '../property-catalog.js';

/**
 * What the property catalog says of each suggestion beyond its group (KD-9): how many of the model's concepts of
 * the type have it, which values they have, and whether a shape for the type asks for a value; the order in a group
 * (KD-10); and a property's datatype from its range. The rest of `suggest` is tested in la-gram, through its
 * application (KD-4).
 */
const EX = 'https://example.org/lang#';
const O = 'https://example.org/other#';
const M = 'https://example.org/model/';

const DATA = `
@prefix ex: <${EX}> .
@prefix m: <${M}> .
@prefix arch: <${NAMESPACES.arch}> .
@prefix owl: <${NAMESPACES.owl}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .
@prefix sh: <${NAMESPACES.sh}> .
@prefix xsd: <${NAMESPACES.xsd}> .
@prefix skos: <${NAMESPACES.skos}> .
@prefix o: <${O}> .

<https://example.org/lang> {
  ex:Component rdfs:subClassOf arch:Element .
  ex:Actor rdfs:subClassOf arch:Element .
  ex:version a owl:DatatypeProperty ; rdfs:domain ex:Component ; rdfs:range xsd:integer .
  ex:criticality a owl:DatatypeProperty ; rdfs:domain ex:Component ; rdfs:range rdfs:Literal .
  ex:lifecycle a owl:DatatypeProperty ; rdfs:domain ex:Component .
  ex:runsOn a owl:ObjectProperty ; rdfs:domain ex:Component ; rdfs:range ex:Component .
  o:alpha a owl:DatatypeProperty ; rdfs:domain ex:Component .
  ex:Serving arch:unqualifiedForm ex:serves .
  ex:zeta a owl:DatatypeProperty ; rdfs:domain ex:Component ; rdfs:label "A name before all others"@en .
  <https://example.org/unprefixed#beta> a owl:DatatypeProperty ; rdfs:domain ex:Component ; rdfs:label "Beta"@en .
  ex:ComponentShape a sh:NodeShape ; sh:targetClass ex:Component ;
    sh:property ex:criticalityShape, ex:lifecycleShape .
  ex:criticalityShape sh:path ex:criticality ; sh:minCount 1 .
  ex:lifecycleShape sh:path ex:lifecycle ; sh:minCount 0 .
}

m:model a arch:Model ; m:owner "The architects" .
m:c1 a ex:Component ; m:owner "Team A" ; m:cost "10" ; ex:lifecycle "live" ; skos:note "Legacy"@en ; ex:runsOn m:c3 .
m:c2 a ex:Component ; m:owner "Team B" ; m:owner "Team C" ; ex:version "2"^^xsd:integer ; skos:note "Legacy"@en, "Alt"@de .
m:c3 a ex:Component ; m:owner "Team A" ; ex:runsOn m:c3 .
m:c4 a ex:Component .
m:c1 <https://schema.org/about> <https://example.org/topics/payments> ; ex:serves m:c2 .
<https://example.org/tool> a <${NAMESPACES.prov}SoftwareAgent> ; <https://schema.org/name> "la-gram" ; <https://schema.org/softwareVersion> "1.0" .
m:edit-1 a <${NAMESPACES.prov}Activity> ; <https://example.org/ext#note> "an edit" .
m:a1 a ex:Actor ; m:cost "90" ; m:team "Payments" .
`;

let store: OxigraphRdfStore;
let catalog: PropertyCatalog;

beforeAll(async () => {
  store = await OxigraphRdfStore.create();
  store.addQuads(new Parser({ format: 'TriG' }).parse(DATA) as unknown as Quad[]);
  const closure = typeClosure(store);
  catalog = new PropertyCatalog(store, {
    closure: () => closure,
    prefixes: () => ({ ex: EX, o: O, m: M, skos: NAMESPACES.skos }),
    modelNamespace: () => M,
  });
});
afterAll(() => store.dispose());

const find = (suggestions: PropertySuggestion[], iri: string) => suggestions.find((s) => s.iri === iri);

describe('PropertyCatalog.suggest — usage and required (KD-9)', () => {
  it('counts the concepts of the same type that have a property, the concept itself among them', () => {
    const suggestions = catalog.suggest(`${M}c4`);
    // Two values on one concept count it once; the model resource's owner is not counted.
    expect(find(suggestions, `${M}owner`)).toMatchObject({ group: 'model', usage: { count: 3, of: 4 } });
    expect(find(suggestions, `${M}cost`)?.usage).toEqual({ count: 1, of: 4 });
    expect(find(suggestions, `${EX}version`)).toMatchObject({ group: 'type', usage: { count: 1, of: 4 } });
    // Used in the model, but only on an Actor: offered, with no usage.
    expect(find(suggestions, `${M}team`)).toMatchObject({ group: 'model' });
    expect(find(suggestions, `${M}team`)?.usage).toBeUndefined();
  });

  it('offers a link by a property no loaded vocabulary declares, as the model uses it; not a link drawn', () => {
    const suggestions = catalog.suggest(`${M}c4`);
    // schema:about, typed as an IRI with an address as its value on one component.
    expect(find(suggestions, 'https://schema.org/about')).toMatchObject({
      group: 'model',
      usage: { count: 1, of: 4 },
      values: [{ value: 'https://example.org/topics/payments', isIri: true, count: 1 }],
    });
    // On an Actor too, which no actor has: offered, with no usage.
    expect(find(catalog.suggest(`${M}a1`), 'https://schema.org/about')).toMatchObject({ group: 'model' });
    expect(find(catalog.suggest(`${M}a1`), 'https://schema.org/about')?.usage).toBeUndefined();
    // No actor has it: what the model's concepts have is proposed, counted over the model.
    expect(find(catalog.suggest(`${M}a1`), 'https://schema.org/about')).toMatchObject({
      values: [{ value: 'https://example.org/topics/payments', isIri: true, count: 1 }],
      valuesInModel: true,
    });
    // Where the type has it, the type's, as before.
    expect(find(suggestions, 'https://schema.org/about')?.valuesInModel).toBeUndefined();
    // The model's own property, used on another type only, proposes nothing.
    expect(find(suggestions, `${M}team`)?.values).toBeUndefined();
    // A relationship's direct statement is drawn on the canvas, not added here.
    expect(find(suggestions, `${EX}serves`)).toBeUndefined();
    // A provenance record's statements — the tool's version, an edit's note — are no concept's.
    for (const iri of ['https://schema.org/name', 'https://schema.org/softwareVersion', 'https://example.org/ext#note']) {
      expect(find(suggestions, iri), iri).toBeUndefined();
    }
    // From outside the loaded vocabularies, so for any type; the model's own, a documentation property and a
    // vocabulary's are not.
    expect(find(suggestions, 'https://schema.org/about')?.outside).toBe(true);
    expect(find(catalog.suggest(`${M}a1`), 'https://schema.org/about')?.outside).toBe(true);
    for (const iri of [`${M}owner`, `${M}team`, `${NAMESPACES.skos}note`, `${EX}version`, `${EX}lifecycle`]) {
      expect(find(suggestions, iri)?.outside, iri).toBeUndefined();
    }
    // Its value is a link, as the model has it; one no vocabulary declares, whose values are text, is text.
    expect(catalog.takesLinks('https://schema.org/about')).toBe(true);
    expect(catalog.takesLinks(`${M}owner`)).toBe(false);
    expect(catalog.takesLinks('https://schema.org/neverUsed')).toBe(false);
  });

  it('counts by the concept’s own type', () => {
    const suggestions = catalog.suggest(`${M}a1`);
    expect(find(suggestions, `${M}team`)?.usage).toEqual({ count: 1, of: 1 });
    expect(find(suggestions, `${M}cost`)?.usage).toEqual({ count: 1, of: 1 });
    expect(find(suggestions, `${M}owner`)?.usage).toBeUndefined();
  });

  it('marks what a shape for the type asks a value of, and only that', () => {
    const suggestions = catalog.suggest(`${M}c4`);
    expect(find(suggestions, `${EX}criticality`)).toMatchObject({ group: 'type', required: true });
    expect(find(suggestions, `${EX}lifecycle`)?.required).toBeUndefined(); // sh:minCount 0
    expect(find(suggestions, `${EX}version`)?.required).toBeUndefined(); // no shape
    expect(find(catalog.suggest(`${M}a1`), `${EX}criticality`)).toBeUndefined(); // not the Actor's
  });

  it('proposes the values the concepts of the type have, the most used first, each as it is written', () => {
    const suggestions = catalog.suggest(`${M}c4`);
    // Team A on two components; the model resource's owner is no component's.
    expect(find(suggestions, `${M}owner`)?.values).toEqual([
      { value: 'Team A', count: 2 },
      { value: 'Team B', count: 1 },
      { value: 'Team C', count: 1 },
    ]);
    expect(find(suggestions, `${EX}version`)?.values).toEqual([{ value: '2', datatype: `${NAMESPACES.xsd}integer`, count: 1 }]);
    expect(find(suggestions, `${NAMESPACES.skos}note`)?.values).toEqual([
      { value: 'Legacy', language: 'en', count: 2 },
      { value: 'Alt', language: 'de', count: 1 },
    ]);
    expect(find(suggestions, `${EX}runsOn`)?.values).toEqual([{ value: `${M}c3`, isIri: true, count: 2 }]);
    // None of the type has it: nothing to propose.
    expect(find(suggestions, `${EX}criticality`)?.values).toBeUndefined();
    expect(find(suggestions, `${M}team`)?.values).toBeUndefined();
  });

  it('lists a group by prefixed name, as shown, whatever the names; an IRI no prefix covers after them', () => {
    const suggestions = catalog.suggest(`${M}c4`);
    const of = (group: string) => suggestions.filter((s) => s.group === group).map((s) => s.curie);
    // ex:zeta is named "A name before all others"; the required and the most used are not put first.
    expect(of('type')).toEqual([
      'ex:criticality',
      'ex:lifecycle',
      'ex:runsOn',
      'ex:version',
      'ex:zeta',
      'o:alpha',
      'https://example.org/unprefixed#beta',
    ]);
    expect(of('model')).toEqual(['m:cost', 'm:owner', 'm:team', 'skos:note', 'https://schema.org/about']);
    expect(catalog.curie(`${EX}runsOn`)).toBe('ex:runsOn');
    expect(catalog.curie('https://example.org/unprefixed#beta')).toBe('https://example.org/unprefixed#beta');
  });

  it('orders by prefixed name, then by name, then by IRI: compareProperties', () => {
    const p = (curie: string, label: string, iri = curie) => ({ iri, curie, label });
    const sorted = [
      p('https://x.org/a', 'A'),
      p('schema:additionalProperty', 'Owner', 'https://schema.org/additionalProperty'),
      p('schema:additionalProperty', 'Cost', 'https://schema.org/additionalProperty'),
      p('dc:title', 'Title', 'http://purl.org/dc/elements/1.1/title'),
      p('dcterms:created', 'Created', 'http://purl.org/dc/terms/created'),
      p('ad:justification', 'Justification', 'https://meta.linked.archi/arch-decision#justification'),
      p('ad:hasDecisionGoal', 'Zz goal', 'https://meta.linked.archi/arch-decision#hasDecisionGoal'),
    ]
      .sort(compareProperties)
      .map((x) => `${x.curie} ${x.label}`);
    expect(sorted).toEqual([
      'ad:hasDecisionGoal Zz goal',
      'ad:justification Justification',
      'dc:title Title',
      'dcterms:created Created',
      'schema:additionalProperty Cost',
      'schema:additionalProperty Owner',
      'https://x.org/a A',
    ]);
  });
});

describe('PropertyCatalog.datatypeOf', () => {
  it('is the datatype the range names, and nothing for text in general, a class or no range', () => {
    expect(catalog.datatypeOf(`${EX}version`)).toBe(`${NAMESPACES.xsd}integer`);
    expect(catalog.datatypeOf(`${EX}criticality`)).toBeUndefined();
    expect(catalog.datatypeOf(`${EX}runsOn`)).toBeUndefined();
    expect(catalog.datatypeOf(`${EX}lifecycle`)).toBeUndefined();
  });
});

describe('PropertyCatalog.suggest — counted over the concept’s kind (KD-14)', () => {
  const KIND = `
@prefix ex: <${EX}> .
@prefix m: <${M}> .
@prefix arch: <${NAMESPACES.arch}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .

<https://example.org/lang> {
  ex:Grouping rdfs:subClassOf arch:Element ; arch:isAbstractClass true .
  ex:Component rdfs:subClassOf ex:Grouping .
  ex:Microservice rdfs:subClassOf ex:Component .
  ex:Device rdfs:subClassOf ex:Grouping .
}

m:c1 a ex:Component ; m:owner "Team A" .
m:c2 a ex:Component .
m:s1 a ex:Microservice ; m:owner "Team A" ; m:replicas "3" .
m:d1 a ex:Device ; m:owner "Ops" .
`;
  let kindStore: OxigraphRdfStore;
  let kindCatalog: PropertyCatalog;
  beforeAll(async () => {
    kindStore = await OxigraphRdfStore.create();
    kindStore.addQuads(new Parser({ format: 'TriG' }).parse(KIND) as unknown as Quad[]);
    const closure = typeClosure(kindStore);
    kindCatalog = new PropertyCatalog(kindStore, { closure: () => closure, prefixes: () => ({ ex: EX, m: M }), modelNamespace: () => M });
  });
  afterAll(() => kindStore.dispose());

  it('counts a subtype’s concepts as the type’s: a Microservice is a Component', () => {
    const suggestions = kindCatalog.suggest(`${M}c2`);
    expect(find(suggestions, `${M}owner`)).toMatchObject({ usage: { count: 2, of: 3 }, values: [{ value: 'Team A', count: 2 }] });
    expect(find(suggestions, `${M}owner`)?.usage?.over).toBeUndefined();
    expect(find(suggestions, `${M}replicas`)?.usage).toEqual({ count: 1, of: 3 });
  });

  it('counts a subtype’s concept among its parent type’s, which it names; not an abstract grouping’s', () => {
    // The Device is under the same grouping, which no concept can be of: not counted.
    expect(find(kindCatalog.suggest(`${M}s1`), `${M}owner`)).toMatchObject({
      usage: { count: 2, of: 3, over: 'Component' },
      values: [{ value: 'Team A', count: 2 }],
    });
    expect(find(kindCatalog.suggest(`${M}d1`), `${M}owner`)?.usage).toEqual({ count: 1, of: 1 });
  });
});

describe('PropertyCatalog.suggest — values that identify their concepts are not proposed (KD-16)', () => {
  const EACH = `
@prefix ex: <${EX}> .
@prefix m: <${M}> .
@prefix arch: <${NAMESPACES.arch}> .
@prefix rdfs: <${NAMESPACES.rdfs}> .
@prefix schema: <${NAMESPACES.schema}> .

<https://example.org/lang> { ex:Component rdfs:subClassOf arch:Element . }

m:c1 a ex:Component ; m:cost "100" ; m:code "A" ; m:team "Team A" ; schema:additionalProperty m:p1 .
m:c2 a ex:Component ; m:cost "200" ; m:code "B" ; m:team "Team A" ; schema:additionalProperty m:p2 .
m:c3 a ex:Component ; m:cost "300" ; m:code "C" ; m:team "Team B" ; schema:additionalProperty m:p3 .
m:c4 a ex:Component ; m:cost "400" ; m:code "D" ; m:team "Team C" ; schema:additionalProperty m:p4 .
m:c5 a ex:Component ; m:cost "500" ; m:team "Team D" ; schema:additionalProperty m:p5 .
m:c6 a ex:Component .
m:p1 a schema:PropertyValue ; schema:name "Budget" ; schema:value "1" .
m:p2 a schema:PropertyValue ; schema:name "Budget" ; schema:value "2" .
m:p3 a schema:PropertyValue ; schema:name "Budget" ; schema:value "3" .
m:p4 a schema:PropertyValue ; schema:name "Budget" ; schema:value "4" .
m:p5 a schema:PropertyValue ; schema:name "Budget" ; schema:value "5" .
`;
  let eachStore: OxigraphRdfStore;
  let eachCatalog: PropertyCatalog;
  beforeAll(async () => {
    eachStore = await OxigraphRdfStore.create();
    eachStore.addQuads(new Parser({ format: 'TriG' }).parse(EACH) as unknown as Quad[]);
    const closure = typeClosure(eachStore);
    eachCatalog = new PropertyCatalog(eachStore, { closure: () => closure, prefixes: () => ({ ex: EX, m: M }), modelNamespace: () => M });
  });
  afterAll(() => eachStore.dispose());

  it(`proposes none when ${IDENTIFYING_VALUES} or more concepts each have a value of their own; still counts them`, () => {
    const suggestions = eachCatalog.suggest(`${M}c6`);
    expect(find(suggestions, `${M}cost`)).toMatchObject({ usage: { count: 5, of: 6 }, values: [] });
    expect(suggestions.find((s) => s.customName === 'Budget')).toMatchObject({ usage: { count: 5, of: 6 }, values: [] });
    // Fewer: each proposed. Two sharing one: every one proposed, the shared first.
    expect(find(suggestions, `${M}code`)?.values?.map((v) => v.value)).toEqual(['A', 'B', 'C', 'D']);
    expect(find(suggestions, `${M}team`)?.values?.map((v) => v.value)).toEqual(['Team A', 'Team B', 'Team C', 'Team D']);
  });
});
