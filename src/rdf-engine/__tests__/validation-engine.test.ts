/**
 * After an edit, the engine validates only the nodes whose findings it can change (Task 22), and finds what a whole
 * validation finds. A triple by a predicate nothing reads — an edit's stamps on the model, the activity of the edit
 * — changes at most its own ends' findings, however many concepts point to the model (KD-21).
 */
import { DataFactory, Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { describe, expect, it, vi } from 'vitest';
import { NAMESPACES } from '../namespaces.js';
import { encodeQuads } from '../term-codec.js';
import { ValidationEngine, type EngineSetup, type PlainReport } from '../validation-engine.js';

const { namedNode, literal, quad } = DataFactory;
const X = 'https://example.org/x#';
const ARCH = NAMESPACES.arch;
const SKOS = NAMESPACES.skos;
const DCTERMS = NAMESPACES.dcterms;
const PROV = NAMESPACES.prov;
const XSD = NAMESPACES.xsd;
const parse = (ttl: string) => new Parser().parse(ttl) as unknown as Quad[];
const x = (name: string) => namedNode(X + name);
const t = (s: string, p: string, o: ReturnType<typeof namedNode> | ReturnType<typeof literal>) =>
  quad(x(s), namedNode(p), o) as unknown as Quad;

const PREFIXES = `
  @prefix sh: <${NAMESPACES.sh}> .
  @prefix rdf: <${NAMESPACES.rdf}> .
  @prefix skos: <${SKOS}> .
  @prefix arch: <${ARCH}> .
  @prefix x: <${X}> .
`;

/**
 * A concept needs a name and a model; the model a name; a concept no text of which may be LOUD (a query matching
 * any predicate of `$this`, as the published rules do); `x:d` a value two links and one more away.
 */
const SHAPES = `${PREFIXES}
  x:ConceptShape a sh:NodeShape ; sh:targetClass x:Concept ;
    sh:property [ sh:path skos:prefLabel ; sh:minCount 1 ] ;
    sh:property [ sh:path arch:inModel ; sh:minCount 1 ; sh:class x:Model ] .
  x:ModelShape a sh:NodeShape ; sh:targetClass x:Model ;
    sh:property [ sh:path skos:prefLabel ; sh:minCount 1 ] .
  x:LoudShape a sh:NodeShape ; sh:targetClass x:Concept ;
    sh:sparql [ sh:message "Loud: {?value}" ; sh:select """
      SELECT $this ?value WHERE { $this ?p ?value . FILTER(isLiteral(?value) && STRSTARTS(STR(?value), "LOUD")) }
    """ ] .
  x:ChainShape a sh:NodeShape ; sh:targetNode x:d ;
    sh:property [ sh:path ( x:s x:r x:p ) ; sh:minCount 1 ; sh:message "No value two links and one more away" ] .
`;

/** More concepts in the model than an edit may validate again (FULL_FLOOR, 256): following the model is all of it. */
const CONCEPTS = 300;

function model(): Quad[] {
  const quads = parse(`${PREFIXES}
    x:M a x:Model ; skos:prefLabel "Model"@en .
    x:d x:s x:b . x:b x:r x:a .
  `);
  for (let i = 0; i < CONCEPTS; i++) {
    quads.push(
      t(`c${i}`, NAMESPACES.rdf + 'type', x('Concept')),
      t(`c${i}`, SKOS + 'prefLabel', literal(`Concept ${i}`, 'en')),
      t(`c${i}`, ARCH + 'inModel', x('M')),
    );
  }
  return quads;
}

function setup(shapes = SHAPES): EngineSetup {
  return { shapes: encodeQuads(parse(shapes)), hierarchy: [], outsideTypes: [], unqualifiedForms: [], tables: null };
}

/** An engine that follows the edits, and what a whole validation finds after each. */
function editing(shapes = SHAPES) {
  const quads = new Map<string, Quad>();
  const key = (q: Quad) => `${q.subject.value} ${q.predicate.value} ${q.object.termType}:${q.object.value}`;
  for (const q of model()) quads.set(key(q), q);
  // One parse of the shapes for both engines: their blank nodes are named alike.
  const config = setup(shapes);
  const engine = new ValidationEngine();
  engine.setup(config);
  engine.load(encodeQuads([...quads.values()]));
  engine.validate();
  return {
    edit(added: Quad[], removed: Quad[] = []) {
      for (const q of removed) quads.delete(key(q));
      for (const q of added) quads.set(key(q), q);
      engine.apply(encodeQuads(added), encodeQuads(removed));
    },
    /** The engine's report, and a whole validation's of the same model. */
    validate(): { report: PlainReport; whole: PlainReport } {
      const whole = new ValidationEngine();
      whole.setup(config);
      whole.load(encodeQuads([...quads.values()]));
      return { report: engine.validate(), whole: whole.validate() };
    },
  };
}

const findings = (report: PlainReport) =>
  report.results.map((r) => `${r.focusNode.slice(X.length)} ${r.sourceShape.slice(X.length)} ${r.message}`).sort();

const stamp = (at: string) => literal(at, namedNode(XSD + 'dateTime'));

describe('after an edit, what it can change (KD-21)', () => {
  it("an edit's stamp on the model: the model alone, not every concept in it", () => {
    const model = editing();
    model.edit([t('M', DCTERMS + 'modified', stamp('2026-11-30T10:00:00Z'))]);
    let { report, whole } = model.validate();
    expect(report.timing.nodes).toBe(1);
    expect(findings(report)).toEqual(findings(whole));
    // The next edit's, in its place.
    model.edit([t('M', DCTERMS + 'modified', stamp('2026-11-30T10:01:00Z'))], [t('M', DCTERMS + 'modified', stamp('2026-11-30T10:00:00Z'))]);
    ({ report, whole } = model.validate());
    expect(report.timing.nodes).toBe(1);
    expect(findings(report)).toEqual(findings(whole));
  });

  it('a link nothing reads — the activity of the edit — its two ends alone', () => {
    const model = editing();
    model.edit([t('M', PROV + 'wasGeneratedBy', x('edit-1')), t('edit-1', PROV + 'endedAtTime', stamp('2026-11-30T10:00:00Z'))]);
    let { report, whole } = model.validate();
    expect(report.timing.nodes).toBe(2);
    expect(findings(report)).toEqual(findings(whole));
    // A new activity has a type, which shapes read: but no shape reaches it from the model, by a predicate they name.
    model.edit(
      [t('M', PROV + 'wasGeneratedBy', x('edit-2')), t('edit-2', NAMESPACES.rdf + 'type', namedNode(PROV + 'Activity'))],
      [t('M', PROV + 'wasGeneratedBy', x('edit-1'))],
    );
    ({ report, whole } = model.validate());
    // The model, both activities, and the class of the new one.
    expect(report.timing.nodes).toBe(4);
    expect(findings(report)).toEqual(findings(whole));
  });

  it('a predicate a shape reads is followed as before: renaming the model reaches every concept, so all is validated', () => {
    const model = editing();
    model.edit([t('M', SKOS + 'prefLabel', literal('Renamed', 'en'))], [t('M', SKOS + 'prefLabel', literal('Model', 'en'))]);
    const { report, whole } = model.validate();
    expect(report.timing.nodes).toBe('all');
    expect(findings(report)).toEqual(findings(whole));
  });

  it("what a query reads by a variable next to $this: found on the node alone, as a whole validation finds it", () => {
    const model = editing();
    const note = t('c7', SKOS + 'note', literal('LOUD and clear', 'en'));
    model.edit([note]);
    let { report, whole } = model.validate();
    expect(report.timing.nodes).toBe(1);
    expect(findings(report)).toContain('c7 LoudShape Loud: LOUD and clear');
    expect(findings(report)).toEqual(findings(whole));
    model.edit([], [note]);
    ({ report, whole } = model.validate());
    expect(findings(report)).not.toContain('c7 LoudShape Loud: LOUD and clear');
    expect(findings(report)).toEqual(findings(whole));
  });

  it('a first triple, by a predicate nothing reads, brings its subject into the model: what refers to it is validated again', () => {
    const model = editing();
    // A view the model does not have: a reference to nothing.
    model.edit([t('c3', ARCH + 'inView', x('v1'))]);
    let { report } = model.validate();
    expect(report.results.filter((r) => r.focusNode === X + 'c3' && r.resultPath === ARCH + 'inView')).toHaveLength(1);
    // Something said of it — a stamp — and it is there.
    model.edit([t('v1', DCTERMS + 'modified', stamp('2026-11-30T10:00:00Z'))]);
    let whole: PlainReport;
    ({ report, whole } = model.validate());
    expect(report.results.filter((r) => r.focusNode === X + 'c3' && r.resultPath === ARCH + 'inView')).toEqual([]);
    expect(findings(report)).toEqual(findings(whole));
    // Its last one gone, it is not.
    model.edit([], [t('v1', DCTERMS + 'modified', stamp('2026-11-30T10:00:00Z'))]);
    ({ report, whole } = model.validate());
    expect(report.results.filter((r) => r.focusNode === X + 'c3' && r.resultPath === ARCH + 'inView')).toHaveLength(1);
    expect(findings(report)).toEqual(findings(whole));
  });

  it('a node the walk back comes to is walked on from, though the edit also points to it', () => {
    const model = editing();
    // x:d's path x:s / x:r / x:p ends here: x:d → x:b → x:a → x:b.
    expect(findings(model.validate().report).filter((f) => f.startsWith('d '))).toHaveLength(1);
    model.edit([t('a', X + 'p', x('b'))]);
    const { report, whole } = model.validate();
    expect(findings(report).filter((f) => f.startsWith('d '))).toEqual([]);
    expect(findings(report)).toEqual(findings(whole));
  });

  it('a closed shape reads every predicate: a stamp on what it targets is followed', () => {
    const closed = SHAPES.replace(
      'x:ModelShape a sh:NodeShape ; sh:targetClass x:Model ;',
      'x:ModelShape a sh:NodeShape ; sh:targetClass x:Model ; sh:closed true ; sh:ignoredProperties ( rdf:type ) ;',
    );
    const model = editing(closed);
    model.edit([t('M', DCTERMS + 'modified', stamp('2026-11-30T10:00:00Z'))]);
    const { report, whole } = model.validate();
    expect(report.timing.nodes).toBe('all');
    expect(findings(report)).toEqual(findings(whole));
  });

  it('edit after edit, of every kind, finds what a whole validation finds', () => {
    const model = editing();
    // A small deterministic generator: the same edits on every run.
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    const nodes = ['M', 'a', 'b', 'd', 'edit-1', 'v1', ...Array.from({ length: 6 }, (_, i) => `c${i}`)];
    const predicates = [SKOS + 'prefLabel', SKOS + 'note', DCTERMS + 'modified', PROV + 'wasGeneratedBy', ARCH + 'inModel', ARCH + 'inView', X + 'p', X + 'r', X + 's'];
    const texts = ['Name', 'LOUD', 'quiet'];
    const made: Quad[] = [];
    for (let step = 0; step < 60; step++) {
      if (made.length > 0 && next(3) === 0) {
        model.edit([], made.splice(next(made.length), 1));
      } else {
        const p = predicates[next(predicates.length)]!;
        const o = next(2) === 0 ? x(nodes[next(nodes.length)]!) : literal(texts[next(texts.length)]!, 'en');
        const q = t(nodes[next(nodes.length)]!, p, o);
        made.push(q);
        model.edit([q]);
      }
      const { report, whole } = model.validate();
      expect(findings(report), `after step ${step}`).toEqual(findings(whole));
    }
  });
});

describe('a large change applied as a reload, the Oxigraph copy built natively (KD-29)', () => {
  /** The model, with something loud to find: an IRI-named concept and a blank-node one. */
  function loudModel(): Quad[] {
    const quads = model();
    quads.push(t('c7', SKOS + 'prefLabel', literal('LOUD seven', 'en')));
    const blank = DataFactory.blankNode('b');
    quads.push(
      quad(blank, namedNode(NAMESPACES.rdf + 'type'), x('Concept')) as unknown as Quad,
      quad(blank, namedNode(SKOS + 'prefLabel'), literal('LOUD blank', 'en')) as unknown as Quad,
      quad(blank, namedNode(ARCH + 'inModel'), x('M')) as unknown as Quad,
    );
    return quads;
  }
  const loud = (report: PlainReport) => report.results.filter((r) => r.message.startsWith('Loud: ')).map((r) => r.message).sort();

  it('finds what loading the same model finds, and an edit after it is validated incrementally again', async () => {
    const oxigraph = await import('oxigraph');
    const Store = (oxigraph as unknown as { Store: { prototype: { add(): void } } }).Store;
    const config = setup();
    const opened = new ValidationEngine();
    opened.setup(config);
    opened.load([]);
    opened.validate();
    // Not followed quad by quad: built again, the blank node's three quads alone one by one.
    const add = vi.spyOn(Store.prototype, 'add');
    opened.apply(encodeQuads(loudModel()), []);
    expect(add.mock.calls.length).toBe(3);
    add.mockRestore();
    const report = opened.validate();
    expect(report.timing.nodes).toBe('all');

    const loaded = new ValidationEngine();
    loaded.setup(config);
    loaded.load(encodeQuads(loudModel()));
    expect(findings(report)).toEqual(findings(loaded.validate()));
    expect(loud(report)).toEqual(['Loud: LOUD blank', 'Loud: LOUD seven']);

    // An edit, after: only what it can change, and the Oxigraph copy followed.
    opened.apply(encodeQuads([t('c8', SKOS + 'prefLabel', literal('LOUD eight', 'en'))]), []);
    const edited = opened.validate();
    expect(edited.timing.nodes).not.toBe('all');
    expect(loud(edited)).toEqual(['Loud: LOUD blank', 'Loud: LOUD eight', 'Loud: LOUD seven']);
    opened.dispose();
    loaded.dispose();
  });

  it('builds the Oxigraph copy in one native load, a blank node by the quad path, and frees the copy it replaces', async () => {
    const oxigraph = await import('oxigraph');
    const Store = (oxigraph as unknown as { Store: { prototype: { load(): void; free?(): void } } }).Store;
    const load = vi.spyOn(Store.prototype, 'load');
    const engine = new ValidationEngine();
    engine.setup(setup());
    const free = Store.prototype.free ? vi.spyOn(Store.prototype, 'free' as never) : undefined;
    engine.load(encodeQuads(loudModel()));
    expect(load).toHaveBeenCalledTimes(1);
    expect(String(load.mock.calls[0]![0])).not.toContain('LOUD blank');
    if (free) expect(free).toHaveBeenCalled();
    expect(loud(engine.validate())).toEqual(['Loud: LOUD blank', 'Loud: LOUD seven']);
    engine.dispose();
    load.mockRestore();
    free?.mockRestore();
  });
});

describe('slow SPARQL-based rules named in the report (KD-30)', () => {
  it('those that took 500 ms or more, by shape, slowest first; none when all were quick', () => {
    const engine = new ValidationEngine();
    engine.setup(setup());
    engine.load(encodeQuads(model()));
    expect(engine.validate().timing.slowRules).toBeUndefined();

    // Each reading of the clock 600 ms after the last: every rule took 600 ms.
    let clock = 0;
    const now = vi.spyOn(performance, 'now').mockImplementation(() => (clock += 600));
    try {
      engine.apply(encodeQuads([t('c1', SKOS + 'prefLabel', literal('LOUD one', 'en'))]), []);
      const timing = engine.validate().timing;
      expect(timing.slowRules).toEqual([{ shape: X + 'LoudShape', ms: 600 }]);
    } finally {
      now.mockRestore();
      engine.dispose();
    }
  });
});
