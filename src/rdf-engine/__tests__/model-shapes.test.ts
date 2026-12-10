/**
 * The shapes a model holds of its own (KReq 6.8, KD-36): which of its statements they are (`model-shapes.ts`), and
 * the validation engine validating against them, as the model has them now, with the metamodels' shapes. And the
 * class hierarchy the relationship tables are checked by: the model's own classes are in it whenever they are
 * declared (KReq 4.17).
 */
import { DataFactory, Parser, Store as N3Store } from 'n3';
import type { Quad, Term } from '@rdfjs/types';
import { describe, expect, it } from 'vitest';
import { NAMESPACES } from '../namespaces.js';
import { encodeQuads } from '../term-codec.js';
import { ValidationEngine, type EngineSetup, type PlainReport } from '../validation-engine.js';
import { mayChangeModelShapes, sameModelShapes, shapesOfModel, type ModelShapes } from '../model-shapes.js';
import { TablePermissions } from '../../model-manager/direct-permissions.js';

const { namedNode, literal, quad } = DataFactory;
const X = 'https://example.org/x#';
const M = 'https://example.org/m/';
const SH = NAMESPACES.sh;
const RDF = NAMESPACES.rdf;
const ARCH = NAMESPACES.arch;

const PREFIXES = `
  @prefix sh: <${SH}> .
  @prefix rdf: <${RDF}> .
  @prefix rdfs: <${NAMESPACES.rdfs}> .
  @prefix owl: <${NAMESPACES.owl}> .
  @prefix skos: <${NAMESPACES.skos}> .
  @prefix arch: <${ARCH}> .
  @prefix x: <${X}> .
  @prefix m: <${M}> .
`;
const parse = (ttl: string) => new Parser().parse(`${PREFIXES}${ttl}`) as unknown as Quad[];
const m = (name: string) => namedNode(M + name);
const t = (s: string, p: string, o: Term) => quad(m(s), namedNode(p), o as never) as unknown as Quad;

/** A metamodel's shapes: a concept needs a name. Its property shape is named, as a model's own are. */
const SHAPES = `
  x:ConceptShape a sh:NodeShape ; sh:targetClass x:Concept ; sh:property x:ConceptShape-name .
  x:ConceptShape-name sh:path skos:prefLabel ; sh:minCount 1 ; sh:message "A concept needs a name" .
`;

/** A profile of the model's own: a kind of concept, its attribute, and three of them. */
const PROFILE = `
  m:Micro a owl:Class ; rdfs:subClassOf x:Concept ; skos:prefLabel "Microservice"@en .
  m:level a owl:DatatypeProperty ; arch:domainIncludes m:Micro ; skos:prefLabel "Level"@en .
  m:a a m:Micro ; skos:prefLabel "A"@en ; m:level "high" .
  m:b a m:Micro ; skos:prefLabel "B"@en .
  m:c a m:Micro ; m:level "medium" .
  m:plain a x:Concept ; skos:prefLabel "Plain"@en .
`;

/** Its shape, as a model holds one: every node named. A microservice has a level, one of two. */
const SHAPE = `
  m:MicroShape a sh:NodeShape ; sh:targetClass m:Micro ; sh:property m:MicroShape-level .
  m:MicroShape-level sh:path m:level ; sh:minCount 1 ; sh:in m:levels-1 ; sh:message "A microservice has a level, high or low" .
  m:levels-1 rdf:first "high" ; rdf:rest m:levels-2 .
  m:levels-2 rdf:first "low" ; rdf:rest rdf:nil .
`;

/** The same shape as a Turtle file may write it, with blank nodes. */
const SHAPE_WITH_BLANK_NODES = `
  m:MicroShape a sh:NodeShape ; sh:targetClass m:Micro ;
    sh:property [ sh:path m:level ; sh:minCount 1 ; sh:in ( "high" "low" ) ; sh:message "A microservice has a level, high or low" ] .
`;

const reading = (ttl: string, described: (node: Term) => boolean = () => false): ModelShapes => {
  const store = new N3Store(parse(ttl) as never);
  return shapesOfModel((s, p, o) => store.getQuads(s as never, p as never, o as never, null) as unknown as Quad[], described);
};
const subjects = (shapes: ModelShapes) => [...new Set(shapes.quads.map((q) => q.subject.value.replace(M, 'm:').replace(X, 'x:')))].sort();

describe("the shapes a model holds: which of its statements (model-shapes.ts)", () => {
  it('takes a shape with all it is written with, and nothing it only names', () => {
    const shapes = reading(PROFILE + SHAPE);
    expect(subjects(shapes)).toEqual(['m:MicroShape', 'm:MicroShape-level', 'm:levels-1', 'm:levels-2']);
    // Every statement of those nodes, and no other: the class, the property and the concepts are the model's data.
    expect(shapes.quads).toHaveLength(parse(SHAPE).length);
    expect([...shapes.nodes].sort()).toEqual([`${M}MicroShape`, `${M}MicroShape-level`, `${M}levels-1`, `${M}levels-2`]);
  });

  it('takes one written with blank nodes whole too', () => {
    const shapes = reading(PROFILE + SHAPE_WITH_BLANK_NODES);
    expect(shapes.quads).toHaveLength(parse(SHAPE_WITH_BLANK_NODES).length);
    expect(shapes.quads.filter((q) => q.subject.termType === 'BlankNode').length).toBeGreaterThan(0);
    expect(subjects(shapes)).toContain('m:MicroShape');
    expect(subjects(shapes)).not.toContain('m:Micro');
  });

  it('starts at a node typed a shape, or at one that names what it targets', () => {
    // No type: its target makes it a shape. No target: its type does — a shape another names.
    const shapes = reading(`
      m:ByTarget sh:targetSubjectsOf m:level ; sh:node m:Nested .
      m:Nested a sh:NodeShape ; sh:property m:Nested-name .
      m:Nested-name sh:path skos:prefLabel ; sh:maxCount 1 .
      m:NotAShape skos:prefLabel "Named, and no shape"@en ; rdfs:seeAlso m:ByTarget .
    `);
    expect(subjects(shapes)).toEqual(['m:ByTarget', 'm:Nested', 'm:Nested-name']);
  });

  it('takes the groups, the members of a list of shapes and a SPARQL-based constraint a shape is written with', () => {
    const shapes = reading(`
      m:S a sh:NodeShape ; sh:targetClass m:Micro ; sh:or m:or-1 ; sh:sparql m:S-query ; sh:property m:S-level .
      m:or-1 rdf:first m:S-either ; rdf:rest m:or-2 .
      m:or-2 rdf:first m:S-or ; rdf:rest rdf:nil .
      m:S-either sh:class m:Micro .
      m:S-or sh:class x:Concept .
      m:S-query sh:select "SELECT $this WHERE { $this ?p ?o }" ; sh:prefixes m:Prefixes .
      m:Prefixes sh:declare m:Prefix-m .
      m:Prefix-m sh:prefix "m" ; sh:namespace "${M}" .
      m:S-level sh:path m:level ; sh:group m:Group ; sh:defaultValue m:Medium .
      m:Group a sh:PropertyGroup ; rdfs:label "Resilience"@en ; sh:order 1 .
      m:Medium a skos:Concept ; skos:prefLabel "Medium"@en .
    `);
    expect(subjects(shapes)).toEqual([
      'm:Group', 'm:Prefix-m', 'm:Prefixes', 'm:S', 'm:S-either', 'm:S-level', 'm:S-or', 'm:S-query', 'm:or-1', 'm:or-2',
    ]);
  });

  it('reads nothing the model says of a node a loaded shapes document describes', () => {
    const described = (node: Term) => node.value === `${X}ConceptShape` || node.value === `${X}ConceptShape-name`;
    // Typed here again, switched off, weakened, and named from a shape of the model's own.
    const shapes = reading(
      `${SHAPE}
      x:ConceptShape a sh:NodeShape ; sh:deactivated true ; sh:targetClass m:Micro .
      x:ConceptShape-name sh:minCount 0 .
      m:MicroShape sh:node x:ConceptShape .`,
      described,
    );
    expect(subjects(shapes)).toEqual(['m:MicroShape', 'm:MicroShape-level', 'm:levels-1', 'm:levels-2']);
    // The model's own shape still names it: the reference is the model's statement.
    expect(shapes.quads.some((q) => q.predicate.value === `${SH}node` && q.object.value === `${X}ConceptShape`)).toBe(true);
  });

  it('is none for a model without shapes', () => {
    const shapes = reading(PROFILE);
    expect(shapes.quads).toEqual([]);
    expect(shapes.nodes.size).toBe(0);
  });

  it('says which statements may change them: a SHACL term, a list, a shape type, or one of a node they are written with', () => {
    const shapes = reading(PROFILE + SHAPE);
    const none = reading(PROFILE);
    expect(mayChangeModelShapes(t('New', `${SH}targetClass`, m('Micro')), none)).toBe(true);
    expect(mayChangeModelShapes(t('New', `${RDF}type`, namedNode(`${SH}NodeShape`)), none)).toBe(true);
    expect(mayChangeModelShapes(t('cell', `${RDF}first`, literal('x')), none)).toBe(true);
    expect(mayChangeModelShapes(t('cell', `${RDF}rest`, namedNode(`${RDF}nil`)), none)).toBe(true);
    expect(mayChangeModelShapes(t('MicroShape', NAMESPACES.rdfs + 'label', literal('Microservices', 'en')), shapes)).toBe(true);
    // A concept's own statements, and a class's: no shape's.
    expect(mayChangeModelShapes(t('b', M + 'level', literal('low')), shapes)).toBe(false);
    expect(mayChangeModelShapes(t('b', `${RDF}type`, m('Micro')), shapes)).toBe(false);
    expect(mayChangeModelShapes(t('Micro', NAMESPACES.rdfs + 'subClassOf', namedNode(`${X}Concept`)), shapes)).toBe(false);
    expect(mayChangeModelShapes(t('MicroShape', NAMESPACES.rdfs + 'label', literal('Microservices', 'en')), none)).toBe(false);
  });

  it('tells the same statements read twice from others', () => {
    expect(sameModelShapes(reading(PROFILE + SHAPE), reading(SHAPE))).toBe(true);
    expect(sameModelShapes(reading(PROFILE), reading(''))).toBe(true);
    expect(sameModelShapes(reading(SHAPE), reading(SHAPE.replace('sh:minCount 1', 'sh:minCount 2')))).toBe(false);
    expect(sameModelShapes(reading(SHAPE), reading(SHAPE.replace('"low"', '"low"@en')))).toBe(false);
    expect(sameModelShapes(reading(SHAPE), reading(''))).toBe(false);
  });
});

function setup(shapes = SHAPES, more: Partial<EngineSetup> = {}): EngineSetup {
  return { shapes: encodeQuads(parse(shapes)), hierarchy: [], outsideTypes: [], unqualifiedForms: [], tables: null, ...more };
}

/** Findings as `focus shape component`, sorted. */
const findings = (report: PlainReport) =>
  report.results
    .map((r) => `${r.focusNode.replace(M, 'm:')} ${r.sourceShape.replace(M, 'm:').replace(X, 'x:')} ${(r.sourceConstraintComponent ?? '').replace(SH, '')}`)
    .sort();

/** An engine that follows the edits, and what a new engine given the same model whole finds after each. */
function editing(config: EngineSetup, model: string) {
  const quads = new Map<string, Quad>();
  const key = (q: Quad) => `${q.subject.value} ${q.predicate.value} ${q.object.termType}:${q.object.value}`;
  for (const q of parse(model)) quads.set(key(q), q);
  const engine = new ValidationEngine();
  engine.setup(config);
  engine.load(encodeQuads([...quads.values()]));
  return {
    engine,
    edit(added: Quad[], removed: Quad[] = []) {
      for (const q of removed) quads.delete(key(q));
      for (const q of added) quads.set(key(q), q);
      engine.apply(encodeQuads(added), encodeQuads(removed));
    },
    validate(): { report: PlainReport; whole: PlainReport } {
      const whole = new ValidationEngine();
      whole.setup(config);
      whole.load(encodeQuads([...quads.values()]));
      return { report: engine.validate(), whole: whole.validate() };
    },
  };
}

const WITH_SHAPE = ['m:b m:MicroShape-level MinCountConstraintComponent', 'm:c m:MicroShape-level InConstraintComponent', 'm:c x:ConceptShape-name MinCountConstraintComponent'];
const WITHOUT_SHAPE = ['m:c x:ConceptShape-name MinCountConstraintComponent'];

describe("validation against the shapes the model holds (KReq 6.8)", () => {
  it("reports what a model's own shape asks, with what the metamodels' ask of its own kind of concept", () => {
    const engine = new ValidationEngine();
    engine.setup(setup());
    engine.load(encodeQuads(parse(PROFILE + SHAPE)));
    const report = engine.validate();
    // b has no level, c's is none of the two; and c, a kind of concept by the model's own class, has no name.
    expect(findings(report)).toEqual(WITH_SHAPE);
    expect(report.conforms).toBe(false);
    expect(report.results.find((r) => r.sourceShape === `${M}MicroShape-level`)?.message).toBe('A microservice has a level, high or low');
  });

  it('reports the same of a shape written with blank nodes', () => {
    const engine = new ValidationEngine();
    engine.setup(setup());
    engine.load(encodeQuads(parse(PROFILE + SHAPE_WITH_BLANK_NODES)));
    const report = engine.validate();
    expect(report.results.map((r) => `${r.focusNode.replace(M, 'm:')} ${(r.sourceConstraintComponent ?? '').replace(SH, '')}`).sort()).toEqual([
      'm:b MinCountConstraintComponent',
      'm:c InConstraintComponent',
      'm:c MinCountConstraintComponent',
    ]);
  });

  it('is the same whichever comes first, the model or the metamodels', () => {
    const engine = new ValidationEngine();
    engine.load(encodeQuads(parse(PROFILE + SHAPE)));
    engine.setup(setup());
    expect(findings(engine.validate())).toEqual(WITH_SHAPE);
    // The metamodels given again — one loaded or dropped — and the model's shapes are still read.
    engine.setup(setup());
    expect(findings(engine.validate())).toEqual(WITH_SHAPE);
  });

  it('follows them as the model changes: a shape added, changed, taken away', () => {
    const model = editing(setup(), PROFILE);
    expect(findings(model.validate().report)).toEqual(WITHOUT_SHAPE);

    model.edit(parse(SHAPE));
    let { report, whole } = model.validate();
    expect(findings(report)).toEqual(WITH_SHAPE);
    expect(findings(report)).toEqual(findings(whole));
    // New shapes: the whole model is validated against them.
    expect(report.timing.nodes).toBe('all');

    // No longer required: b has none, and that is fine.
    model.edit([], [t('MicroShape-level', `${SH}minCount`, literal('1', namedNode(NAMESPACES.xsd + 'integer')))]);
    ({ report, whole } = model.validate());
    expect(findings(report)).toEqual(['m:c m:MicroShape-level InConstraintComponent', 'm:c x:ConceptShape-name MinCountConstraintComponent']);
    expect(findings(report)).toEqual(findings(whole));
    expect(report.timing.nodes).toBe('all');

    // A third level, by a cell put into the list.
    model.edit(
      [t('levels-2', `${RDF}rest`, m('levels-3')), t('levels-3', `${RDF}first`, literal('medium')), t('levels-3', `${RDF}rest`, namedNode(`${RDF}nil`))],
      [t('levels-2', `${RDF}rest`, namedNode(`${RDF}nil`))],
    );
    ({ report, whole } = model.validate());
    expect(findings(report)).toEqual(WITHOUT_SHAPE);
    expect(findings(report)).toEqual(findings(whole));

    model.edit([], [...parse(SHAPE).filter((q) => !(q.predicate.value === `${SH}minCount`) && !(q.subject.value === `${M}levels-2` && q.predicate.value === `${RDF}rest`)),
      t('levels-2', `${RDF}rest`, m('levels-3')), t('levels-3', `${RDF}first`, literal('medium')), t('levels-3', `${RDF}rest`, namedNode(`${RDF}nil`))]);
    ({ report, whole } = model.validate());
    expect(findings(report)).toEqual(WITHOUT_SHAPE);
    expect(findings(report)).toEqual(findings(whole));
  });

  it('validates an edit that is no shape’s as before: the nodes it can change, the shapes as they are', () => {
    const model = editing(setup(), PROFILE + SHAPE);
    model.validate();
    model.edit([t('b', M + 'level', literal('low'))]);
    let { report, whole } = model.validate();
    expect(report.timing.nodes).not.toBe('all');
    expect(findings(report)).toEqual(['m:c m:MicroShape-level InConstraintComponent', 'm:c x:ConceptShape-name MinCountConstraintComponent']);
    expect(findings(report)).toEqual(findings(whole));

    // A value the model's shape does not take, on one concept: found there, the others left as they were.
    model.edit([t('a', M + 'level', literal('extreme'))], [t('a', M + 'level', literal('high'))]);
    ({ report, whole } = model.validate());
    expect(report.timing.nodes).not.toBe('all');
    expect(findings(report)).toContain('m:a m:MicroShape-level InConstraintComponent');
    expect(findings(report)).toEqual(findings(whole));
  });

  it("does not let a model switch off or weaken a metamodel's rule", () => {
    const engine = new ValidationEngine();
    engine.setup(setup());
    engine.load(
      encodeQuads(
        parse(`${PROFILE}${SHAPE}
          x:ConceptShape a sh:NodeShape ; sh:deactivated true .
          x:ConceptShape-name sh:minCount 0 .
          m:MicroShape sh:node x:ConceptShape .
        `),
      ),
    );
    // c still needs a name; and by sh:node, under the model's own shape too.
    expect(findings(engine.validate())).toEqual([...WITH_SHAPE, 'm:c m:MicroShape NodeConstraintComponent'].sort());
  });

  it("reads no shape in what the model says of a resource the metamodels' documents type", () => {
    // The metamodels' class, made a shape by the model: not the model's to make one. A shape of its own for it is.
    const engine = new ValidationEngine();
    engine.setup(setup(SHAPES, { outsideTypes: encodeQuads(parse(`x:Concept a owl:Class .`)) }));
    engine.load(
      encodeQuads(
        parse(`${PROFILE}
          x:Concept a sh:NodeShape ; sh:property m:Concept-level .
          m:Concept-level sh:path m:level ; sh:minCount 1 ; sh:message "Every concept has a level" .
        `),
      ),
    );
    expect(findings(engine.validate())).toEqual(WITHOUT_SHAPE);

    engine.load(
      encodeQuads(
        parse(`${PROFILE}
          m:ConceptShape a sh:NodeShape ; sh:targetClass x:Concept ; sh:property m:Concept-level .
          m:Concept-level sh:path m:level ; sh:minCount 1 ; sh:message "Every concept has a level" .
        `),
      ),
    );
    expect(findings(engine.validate())).toEqual([...WITHOUT_SHAPE, 'm:b m:Concept-level MinCountConstraintComponent', 'm:plain m:Concept-level MinCountConstraintComponent'].sort());
  });

  it('keeps a shape of the model’s own for SHACL, whatever its form: the tables answer for the metamodels’ alone', () => {
    // In the form of a generated relationship shape — an sh:or and nothing else, on a relationship class the tables
    // cover — but the model's own, and stricter than the tables: only a microservice serves.
    const tables = new TablePermissions(new Map([[`${X}serves`, new Map([[`${X}Concept`, new Set([`${X}Concept`])]])]]), new Set([`${X}Concept`]));
    const engine = new ValidationEngine();
    engine.setup(
      setup(SHAPES, {
        hierarchy: encodeQuads(parse(`x:Serving rdfs:subClassOf arch:QualifiedRelationship .`)),
        unqualifiedForms: [[`${X}Serving`, `${X}serves`]],
        tables: tables.toPlain(),
      }),
    );
    engine.load(
      encodeQuads(
        parse(`${PROFILE}
          m:OnlyMicroservicesServe a sh:NodeShape ; sh:targetClass x:Serving ; sh:or m:alternatives .
          m:alternatives rdf:first m:FromMicro ; rdf:rest rdf:nil .
          m:FromMicro sh:property m:FromMicro-source .
          m:FromMicro-source sh:path arch:source ; sh:class m:Micro .
          m:r1 a x:Serving ; arch:source m:a ; arch:target m:plain .
          m:r2 a x:Serving ; arch:source m:plain ; arch:target m:a .
        `),
      ),
    );
    expect(findings(engine.validate())).toEqual([...WITHOUT_SHAPE, 'm:r2 m:OnlyMicroservicesServe OrConstraintComponent'].sort());
  });

  it("runs a SPARQL-based constraint of the model's own, the metamodels having none", () => {
    const model = editing(setup(), PROFILE);
    expect(findings(model.validate().report)).toEqual(WITHOUT_SHAPE);
    model.edit(
      parse(`
        m:NamedShape a sh:NodeShape ; sh:targetClass m:Micro ; sh:sparql m:NamedShape-query .
        m:NamedShape-query sh:message "A microservice named {?name} is no microservice" ; sh:prefixes m:Prefixes ;
          sh:select """SELECT $this ?name WHERE { $this skos:prefLabel ?name . FILTER(STR(?name) = "B") }""" .
        m:Prefixes sh:declare m:Prefix-skos .
        m:Prefix-skos sh:prefix "skos" ; sh:namespace "${NAMESPACES.skos}" .
      `),
    );
    const { report, whole } = model.validate();
    expect(report.results.find((r) => r.sourceShape === `${M}NamedShape`)).toMatchObject({
      focusNode: `${M}b`,
      message: 'A microservice named B is no microservice',
    });
    expect(findings(report)).toEqual(findings(whole));
    expect([...model.engine.sparqlFailures]).toEqual([]);

    // Taken away again: nothing of it left.
    model.edit([], parse(`m:NamedShape sh:sparql m:NamedShape-query .`));
    expect(findings(model.validate().report)).toEqual(WITHOUT_SHAPE);
  });
});

describe("the relationship tables, checked by the data's class hierarchy (KReq 4.17)", () => {
  /** The shapes a relationship matrix generates, which the tables answer for: a component serves a service. */
  const TABLE_SHAPES = `
    x:ServingShape a sh:NodeShape ; sh:targetClass x:Serving ; sh:message "Serving is not permitted between these" ;
      sh:or ( [ sh:property [ sh:path arch:source ; sh:class x:Component ] ; sh:property [ sh:path arch:target ; sh:class x:Service ] ] ) .
    x:ComponentServes a sh:NodeShape ; sh:targetClass x:Component ;
      sh:property [ sh:path x:serves ; sh:or ( [ sh:class x:Service ] ) ; sh:message "A component serves services only" ] .
  `;
  const HIERARCHY = `
    x:Component rdfs:subClassOf arch:Element .
    x:Service rdfs:subClassOf arch:Element .
    x:Serving rdfs:subClassOf arch:QualifiedRelationship .
  `;
  const tables = new TablePermissions(new Map([[`${X}serves`, new Map([[`${X}Component`, new Set([`${X}Service`])]])]]), new Set([`${X}Component`, `${X}Service`]));
  const config = (): EngineSetup =>
    setup(TABLE_SHAPES, { hierarchy: encodeQuads(parse(HIERARCHY)), unqualifiedForms: [[`${X}Serving`, `${X}serves`]], tables: tables.toPlain() });
  const MODEL = `
    m:cmp a x:Component . m:svc a x:Service .
    m:ok a x:Serving ; arch:source m:cmp ; arch:target m:svc .
    m:cmp x:serves m:svc .
  `;
  /** The model's own kinds, and relationships of and between them: two the tables permit, two they do not. */
  const OWN = `
    m:Micro rdfs:subClassOf x:Component .
    m:Strong rdfs:subClassOf x:Serving .
    m:micro a m:Micro .
    m:r1 a x:Serving ; arch:source m:micro ; arch:target m:svc .
    m:micro x:serves m:svc .
    m:r2 a m:Strong ; arch:source m:svc ; arch:target m:micro .
    m:micro x:serves m:cmp .
  `;
  const NOT_PERMITTED = ['m:micro x:ComponentServes OrConstraintComponent', 'm:r2 x:ServingShape OrConstraintComponent'];

  it('knows the classes the model declares: a specialization is related as its parent, a kind of relationship checked as its parent', () => {
    const engine = new ValidationEngine();
    engine.setup(config());
    engine.load(encodeQuads(parse(MODEL + OWN)));
    const report = engine.validate();
    // The tables answered: nothing of these is left to SHACL.
    expect(report.results.every((r) => r.message !== '')).toBe(true);
    expect(findings(report)).toEqual(NOT_PERMITTED);
  });

  it('knows them when they are declared after the metamodels were given, and follows a class given another parent', () => {
    const model = editing(config(), MODEL);
    expect(findings(model.validate().report)).toEqual([]);

    model.edit(parse(OWN));
    let { report, whole } = model.validate();
    expect(findings(report)).toEqual(NOT_PERMITTED);
    expect(findings(report)).toEqual(findings(whole));

    // No kind of component any more: what it could do as one is not permitted either.
    model.edit([], parse(`m:Micro rdfs:subClassOf x:Component .`));
    ({ report, whole } = model.validate());
    expect(findings(report)).toEqual(['m:r1 x:ServingShape OrConstraintComponent', 'm:r2 x:ServingShape OrConstraintComponent']);
    expect(findings(report)).toEqual(findings(whole));

    // A kind of service now: served, and serving nothing.
    model.edit(parse(`m:Micro rdfs:subClassOf x:Service .`));
    ({ report, whole } = model.validate());
    expect(findings(report)).toEqual(['m:r1 x:ServingShape OrConstraintComponent', 'm:r2 x:ServingShape OrConstraintComponent']);
    expect(findings(report)).toEqual(findings(whole));
  });
});
