/**
 * Validation of the model, the same wherever it runs (Task 22): in a Web Worker
 * in the browser and the desktop app (`validation.worker.ts`), on the calling
 * thread in Node and the tests (`validation-service.ts`).
 *
 * It keeps its own copy of the model, given whole once ({@link load}) and then
 * kept up to date by the store's changes ({@link apply}) — so a validation does
 * not copy the model out of the store on the UI thread, and does not copy its
 * own either: SHACL and the tables read the engine's store as it is — and what
 * validation needs of the metamodels ({@link setup}): the shapes, the class
 * hierarchy, the types of resources outside the model, and the relationship
 * tables.
 *
 * What it validates is what `App.validationDataGraph` describes: the model, the
 * `rdfs:subClassOf` axioms, and the types of resources the model refers to from
 * outside it (a view's viewpoint) — what is found of such a resource itself is
 * left out of the report: only its types are there to validate. How: the relationship shapes the tables cover
 * by lookup in the tables (`relationship-validity.ts`), the rest by SHACL; the
 * shapes' SPARQL-based constraints (`sh:sparql`), which the SHACL library cannot
 * run, with Oxigraph (`sparql-constraints.ts`) on a copy of the same data and
 * the metamodels' statements they read; and the references to what the model
 * does not have (`missing-references.ts`).
 *
 * ## What the model itself says
 *
 * A model may hold profiles of its own in its graph (KReq 4.17, KD-36): classes
 * under the metamodels', and shapes for them. Both are in the engine's copy of
 * the model, and are read from it, so that they are followed as the model
 * changes without anything given again:
 *
 * - the **class hierarchy** the table check goes by is the data's — the
 *   metamodels' axioms and the model's own — read again after either changes;
 * - the **shapes the model holds** (`model-shapes.ts`, KReq 6.8) are validated
 *   against with the metamodels': read before a validation when a change since
 *   the last may have changed them, and taken up when it did. They are SHACL's
 *   to check as they are written: only the metamodels' shapes are split for
 *   the tables, whose form says they were generated from them.
 *
 * The Oxigraph copy is made only when the shapes have SPARQL-based
 * constraints, and only where Oxigraph is ready (its WebAssembly loaded in the
 * worker): about 0.7 KB a quad (78 MB at 100 000 triples, measured in Node). It
 * is built in one native load, and built again rather than followed for a
 * change too large to validate incrementally — a model opened (KD-29).
 */
import { DataFactory, Store as N3Store, termFromId, termToId } from 'n3';
import * as oxigraph from 'oxigraph';
import type { Quad, Term } from '@rdfjs/types';
import { RdfShaclValidator } from './shacl-validator.js';
import { isOxigraphReady, toOxQuad } from './rdf-store.js';
import { nTriples, splitForNativeLoad } from './native-load.js';
import { SparqlRunner, predicatesNamedBy, sparqlConstraintsOf, type ShapeTargets } from './sparql-constraints.js';
import { REFERENCE_PREDICATES, missingReferences } from '../model-manager/missing-references.js';
import { predicatesRead, shapesReach, type ShapesReach } from './shape-reach.js';
import { NO_MODEL_SHAPES, mayChangeModelShapes, sameModelShapes, shapeNodeKey, shapesOfModel, type ModelShapes } from './model-shapes.js';
import type { ValidationReport, ValidationResult } from './interfaces.js';
import { NAMESPACES } from './namespaces.js';
import { decodeQuads, type EncodedQuad } from './term-codec.js';
import { NO_TABLE_PERMISSIONS, TablePermissions, type PlainTablePermissions } from '../model-manager/direct-permissions.js';
import { checkRelationshipsByTables, noTableShapes, splitTableShapes, type TableShapes } from '../model-manager/relationship-validity.js';
import type { TypeClosure } from '../model-manager/model-queries.js';

const RDF_TYPE = NAMESPACES.rdf + 'type';
const RDFS_SUBCLASS_OF = NAMESPACES.rdfs + 'subClassOf';
/** What the table check reads besides the predicates the tables cover: the types, and a qualified relationship's ends. */
const TABLES_READ = [RDF_TYPE, NAMESPACES.arch + 'source', NAMESPACES.arch + 'target'];
const PREF_LABEL = NAMESPACES.skos + 'prefLabel';
const QUALIFIED_RELATIONSHIP = NAMESPACES.arch + 'QualifiedRelationship';

/** What validation needs of the loaded metamodels. */
export interface EngineSetup {
  /** Preferred language for labels quoted in generated SHACL findings. */
  preferredLanguage?: string;
  /**
   * The whole shapes graph of the loaded metamodels; the engine splits off what the tables check. Not the shapes
   * the model holds of its own: the engine reads those from the model (KReq 6.8).
   */
  shapes: EncodedQuad[];
  /**
   * Every `rdfs:subClassOf` axiom of the loaded metamodels. Those the model's own graph holds need not be among
   * them: the engine reads them from the model, as it is now (KD-36).
   */
  hierarchy: EncodedQuad[];
  /** `rdf:type` statements about resources outside the model (in the metamodel graphs). */
  outsideTypes: EncodedQuad[];
  /** Relationship class → its `arch:unqualifiedForm`. */
  unqualifiedForms: Array<[string, string]>;
  /** What the relationship tables permit (`permittedBy`); `null` when none are loaded. */
  tables: PlainTablePermissions | null;
  /**
   * The metamodels' statements the SPARQL-based constraints read, besides types
   * and the class hierarchy (a viewpoint's `arch:includesConcept`).
   */
  sparqlContext?: EncodedQuad[];
}

/** A result as plain data: IRIs as strings. */
export interface PlainResult {
  focusNode: string;
  resultPath: string;
  sourceShape: string;
  message: string;
  severity: ValidationResult['severity'];
  sourceConstraintComponent?: string;
  /** The named shape an inline source shape is written in. */
  withinShape?: string;
  /** The value it is about (`sh:value`), as its n3 id: the IRI, or `"text"@en`. */
  value?: string;
}

/** A report as plain data. */
export interface PlainReport {
  conforms: boolean;
  results: PlainResult[];
  /**
   * How long it took, in ms: SHACL, the tables, the SPARQL-based constraints,
   * the references; and how many nodes were validated again — `all`, or after
   * an edit only those it can change.
   */
  timing: {
    shacl: number;
    tables: number;
    sparql?: number;
    references?: number;
    nodes: number | 'all';
    /** The SPARQL-based constraints that took {@link SLOW_RULE_MS} or more, by shape, slowest first (KD-30). */
    slowRules?: Array<{ shape: string; ms: number }>;
  };
}

/**
 * A SPARQL-based constraint this slow, in ms, is named in the report's timing (KD-30): two published rules once took
 * 111 of a validation's 120 s, and the report said only "SPARQL-based rules 110 901 ms".
 */
export const SLOW_RULE_MS = 500;

/** After this many validations of what edits changed, the whole model is validated again. */
const FULL_EVERY = 100;
/** When an edit can change the findings of more nodes than one in this many of the model's quads, the whole model is validated. */
const FULL_SHARE = 20;
/** …but not fewer than this many nodes. */
const FULL_FLOOR = 256;

/** The graph the SPARQL-based constraints' metamodel statements are kept in, in the Oxigraph copy. */
const CONTEXT_GRAPH = 'urn:la-gram:sparql-context';
/** Hops around what changed whose nodes the SPARQL-based constraints validate again — both ways. */
const SPARQL_HOPS = 1;

/** The class hierarchy as a closure function, from `rdfs:subClassOf` axioms. */
export function closureOf(hierarchy: readonly Quad[]): TypeClosure {
  const parents = new Map<string, string[]>();
  for (const q of hierarchy) {
    if (q.subject.termType !== 'NamedNode' || q.object.termType !== 'NamedNode') continue;
    const list = parents.get(q.subject.value);
    if (list) list.push(q.object.value);
    else parents.set(q.subject.value, [q.object.value]);
  }
  const cache = new Map<string, string[]>();
  return (type: string) => {
    const cached = cache.get(type);
    if (cached) return cached;
    const seen = new Set<string>([type]);
    const stack = [...(parents.get(type) ?? [])];
    while (stack.length > 0) {
      const current = stack.pop() as string;
      if (seen.has(current)) continue;
      seen.add(current);
      stack.push(...(parents.get(current) ?? []));
    }
    const closure = [...seen];
    cache.set(type, closure);
    return closure;
  };
}

/** Validates a model it keeps a copy of. */
export class ValidationEngine {
  /**
   * What is validated, in one store, so that a validation copies nothing: the
   * model, and its extras — the class hierarchy and the types of the outside
   * resources the model refers to. A quad both the model and the extras hold
   * stays until neither does.
   */
  private data = new N3Store();
  /** The extras, by key. */
  private readonly extras = new Map<string, Quad>();
  /** The extras the model holds too. */
  private readonly alsoModel = new Set<string>();
  /** An outside resource's types, from the metamodel graphs. */
  private outsideTypes = new Map<string, Quad[]>();
  /** How many of the model's quads refer to each outside resource with types. */
  private readonly references = new Map<string, number>();
  private readonly validator = new RdfShaclValidator();
  private preferredLanguage?: string;
  /** The metamodels' `rdfs:subClassOf` axioms: extras of the data. */
  private hierarchy: Quad[] = [];
  /** The metamodels' shapes, whole, and split for the tables. */
  private setupShapes: Quad[] = [];
  private setupSplit: TableShapes = noTableShapes([]);
  /** The subjects of the metamodels' shapes, by key; made when a model first holds a shape of its own. */
  private setupShapeNodes: Set<string> | undefined;
  /** What is validated against: the metamodels' shapes the tables do not check, and the model's own. */
  private split: TableShapes = noTableShapes([]);
  private tables: TablePermissions = NO_TABLE_PERMISSIONS;
  /** The shapes the model holds (KReq 6.8), as last read from the data. */
  private own: ModelShapes = NO_MODEL_SHAPES;
  /** Whether a change since then may have changed them: they are read again before the next validation. */
  private ownStale = false;
  /** The class hierarchy as a closure, made from the data when first asked after it changed. */
  private hierarchyClosure: TypeClosure | undefined;
  /**
   * A class and its superclasses, by the data's `rdfs:subClassOf` axioms: the metamodels', and those the model's own
   * graph holds — a specialization declared after the metamodels were given is a kind of its parent here too (KD-36).
   */
  private readonly closure: TypeClosure = (type) => {
    this.hierarchyClosure ??= closureOf(this.data.getQuads(null, DataFactory.namedNode(RDFS_SUBCLASS_OF), null, null) as unknown as Quad[]);
    return this.hierarchyClosure(type);
  };
  private reach: ShapesReach = { hops: 0, inverse: false, recursive: false, valuesAsFocus: false };
  private ready = false;
  /** The same data in Oxigraph, with the metamodels' statements the SPARQL-based constraints read; none without such constraints. */
  private sparqlData?: oxigraph.Store;
  private sparqlRunner?: SparqlRunner;
  private sparqlContext: Quad[] = [];
  /**
   * The predicates validation reads (KD-21): those the shapes, the table check and the reference check read — every
   * one, until the shapes are given or when a shape is closed — and those the SPARQL-based constraints' queries name.
   */
  private reads: { checks: ReadonlySet<string> | 'every'; queries: ReadonlySet<string> } = { checks: 'every', queries: new Set() };

  /** The findings of the last validation, by focus node: SHACL's, the tables', the SPARQL-based constraints', the references'. */
  private findings: {
    shacl: Map<string, ValidationResult[]>;
    tables: Map<string, ValidationResult[]>;
    sparql: Map<string, ValidationResult[]>;
    references: Map<string, ValidationResult[]>;
  } | null = null;
  /**
   * What changed since — or so much that the whole model is validated — by the triples added and removed: the
   * subjects and objects of those the shapes and the engine's checks read; the ends of those the SPARQL-based
   * constraints' queries name; and the ends of the rest, validated alone (KD-21).
   */
  private changed = {
    subjects: new Map<string, Term>(),
    objects: new Map<string, Term>(),
    around: new Map<string, Term>(),
    alone: new Map<string, Term>(),
    all: true,
  };
  /** Validations of what edits changed since the whole model was last validated. */
  private sinceWhole = 0;

  /**
   * @param options.sparql Whether to run the SPARQL-based constraints (on by default).
   */
  constructor(private readonly options: { sparql?: boolean } = {}) {}

  /** Why SPARQL-based constraints could not be run, by shape; what Oxigraph refused. */
  get sparqlFailures(): ReadonlyMap<string, string> {
    return this.sparqlRunner?.failures ?? new Map();
  }

  /** Take what validation needs of the metamodels; splits the shapes. */
  setup(setup: EngineSetup): void {
    this.preferredLanguage = setup.preferredLanguage;
    for (const q of [...this.extras.values()]) this.removeExtra(q);
    this.references.clear();
    this.hierarchy = decodeQuads(setup.hierarchy).map(inDefaultGraph);
    this.outsideTypes = new Map();
    for (const q of decodeQuads(setup.outsideTypes).map(inDefaultGraph)) {
      const list = this.outsideTypes.get(q.subject.value);
      if (list) list.push(q);
      else this.outsideTypes.set(q.subject.value, [q]);
    }
    this.addExtras();
    this.hierarchyClosure = undefined;
    this.tables = setup.tables ? TablePermissions.fromPlain(setup.tables) : NO_TABLE_PERMISSIONS;
    const formOf = new Map(setup.unqualifiedForms);
    this.setupShapes = decodeQuads(setup.shapes);
    this.setupShapeNodes = undefined;
    this.setupSplit = splitTableShapes(this.setupShapes, this.tables, formOf, (c) => this.closure(c).includes(QUALIFIED_RELATIONSHIP));
    this.sparqlContext = decodeQuads(setup.sparqlContext ?? []);
    // Which of the model's statements are shapes of its own depends on what these shapes describe.
    this.own = this.readOwnShapes();
    this.ownStale = false;
    this.compile();
    this.rebuildSparqlData();
    this.ready = true;
    this.changed.all = true;
  }

  /**
   * Put together what is validated against — the metamodels' shapes and the model's own — and what follows from
   * it: how far the shapes reach, the SPARQL-based constraints, the predicates validation reads.
   */
  private compile(): void {
    const own = this.own.quads;
    const shapes = own.length > 0 ? [...this.setupShapes, ...own] : this.setupShapes;
    // The model's own shapes stay SHACL's, whatever their form: nothing says the tables were what they were made from.
    this.split = own.length > 0 ? { ...this.setupSplit, kept: [...this.setupSplit.kept, ...own] } : this.setupSplit;
    this.reach = shapesReach(this.split.kept);
    const constraints = this.options.sparql === false ? [] : sparqlConstraintsOf(shapes).constraints;
    const checks = predicatesRead(shapes);
    this.reads = {
      checks: checks === 'every' ? 'every' : new Set([...checks, ...TABLES_READ, ...REFERENCE_PREDICATES]),
      // A class target reads the types too.
      queries: new Set([RDF_TYPE, ...constraints.flatMap(predicatesNamedBy)]),
    };
    this.sparqlRunner = undefined;
    if (constraints.length > 0 && isOxigraphReady()) {
      this.sparqlRunner = new SparqlRunner(
        constraints,
        { select: (query) => (this.sparqlData?.query(query, { use_default_graph_as_union: true }) ?? []) as Array<Map<string, Term>> },
        (iri) => this.nameOf(iri),
      );
    }
  }

  /**
   * The shapes the model holds now: its own statements — not the extras' — of nodes that are its own. A node the
   * metamodels' shapes say anything of, or a resource their documents type, is theirs: what the model says of it is
   * no shape, so that no model switches off a rule or weakens one.
   */
  private readOwnShapes(): ModelShapes {
    return shapesOfModel(
      (s, p, o) => {
        const quads = this.data.getQuads(s as never, p as never, o as never, null) as unknown as Quad[];
        return this.extras.size === 0 ? quads : quads.filter((q) => this.ofModel(q));
      },
      (node) => {
        if (node.termType === 'NamedNode' && this.outsideTypes.has(node.value)) return true;
        this.setupShapeNodes ??= new Set(this.setupShapes.map((q) => shapeNodeKey(q.subject as Term)));
        return this.setupShapeNodes.has(shapeNodeKey(node));
      },
    );
  }

  /** Whether the model itself holds a quad of the data: not one that is there as an extra only. */
  private ofModel(q: Quad): boolean {
    const k = extraKey(q);
    return k === undefined || !this.extras.has(k) || this.alsoModel.has(k);
  }

  /**
   * Read the model's own shapes again, a change since the last validation having touched what they may be written
   * with, and validate against them from now on if they are not what they were — the whole model, once.
   */
  private refreshOwnShapes(): void {
    this.ownStale = false;
    const own = this.readOwnShapes();
    if (sameModelShapes(own, this.own)) return;
    this.own = own;
    this.compile();
    // The Oxigraph copy is of the data, which is as it was: made, or let go, only with the first or the last constraint.
    if (Boolean(this.sparqlRunner) !== Boolean(this.sparqlData)) this.rebuildSparqlData();
    this.changed.all = true;
  }

  /** Replace the model with these quads (default graph). */
  load(quads: readonly EncodedQuad[]): void {
    this.data = new N3Store();
    this.extras.clear();
    this.alsoModel.clear();
    this.references.clear();
    this.data.addQuads(decodeQuads(quads) as never);
    this.hierarchyClosure = undefined;
    this.addExtras();
    this.ownStale = true;
    this.rebuildSparqlData();
    this.changed.all = true;
  }

  /**
   * Apply a change to the model. One past the incremental limit — a model opened, or imported, is one — would have
   * the whole model validated anyway, and is applied as a reload (KD-29): the copy and the references as ever, but
   * nothing noted of what changed, and the Oxigraph copy built again at the end in one native load rather than
   * followed quad by quad (55 s and 570 MiB for 365 000 triples, against 2.1 s and 402 MiB, in Node).
   */
  apply(added: readonly EncodedQuad[], removed: readonly EncodedQuad[]): void {
    const reload = added.length + removed.length > this.limit;
    if (reload) {
      this.changed.all = true;
      this.rebuilding = true;
    }
    try {
      for (const q of decodeQuads(removed)) {
        const k = extraKey(q);
        if (k !== undefined && this.extras.has(k)) this.alsoModel.delete(k);
        else this.drop(q);
        this.refer(q, -1);
        this.touch(q);
        if (!this.ownStale && mayChangeModelShapes(q, this.own)) this.ownStale = true;
      }
      for (const q of decodeQuads(added)) {
        const k = extraKey(q);
        if (k !== undefined && this.extras.has(k)) this.alsoModel.add(k);
        else this.put(q);
        this.refer(q, 1);
        this.touch(q);
        if (!this.ownStale && mayChangeModelShapes(q, this.own)) this.ownStale = true;
      }
    } finally {
      if (reload) {
        this.rebuilding = false;
        this.rebuildSparqlData();
      }
    }
  }

  /** Free the Oxigraph copy: WebAssembly memory is not collected with the engine. */
  dispose(): void {
    (this.sparqlData as { free?(): void } | undefined)?.free?.();
    this.sparqlData = undefined;
  }

  /** How many quads the model has. */
  get size(): number {
    return this.data.size - this.extras.size + this.alsoModel.size;
  }

  /**
   * Validate the model as it is now: the whole of it after it was loaded, the
   * metamodels changed, or now and then; else only the nodes whose findings
   * what changed can change — the subjects of the changed triples and the
   * nodes up to the shapes' reach before them, and the objects (a target of
   * `sh:targetObjectsOf`); of a triple by a predicate nothing reads, its ends
   * alone (KD-21) — their findings replacing theirs of the last time.
   */
  validate(): PlainReport {
    if (this.ready && this.ownStale) this.refreshOwnShapes();
    if (!this.ready || this.size === 0) {
      this.findings = { shacl: new Map(), tables: new Map(), sparql: new Map(), references: new Map() };
      this.clearChanged();
      return { conforms: true, results: [], timing: { shacl: 0, tables: 0, nodes: 0 } };
    }
    const nodes = this.findings && !this.changed.all ? this.affected() : undefined;
    // The SPARQL-based constraints reach as their queries do, not as the shapes say: around what changed, both ways.
    const sparqlNodes = nodes && this.sparqlRunner ? this.around(SPARQL_HOPS) : undefined;
    const timing = nodes ? this.validateNodes(nodes, sparqlNodes) : this.validateWhole();
    this.clearChanged();
    return this.report(timing);
  }

  private validateWhole(): PlainReport['timing'] {
    const t0 = now();
    const options = { recursionGuard: this.reach.recursive, preferredLanguage: this.preferredLanguage };
    const shacl = this.split.kept.length > 0 ? this.validator.validateStore(this.data, this.split.kept, options).results : [];
    const t1 = now();
    const byTables = checkRelationshipsByTables(this.data as unknown as Iterable<Quad>, this.split, this.tables, this.closure);
    const t2 = now();
    const sparql = this.sparqlRunner?.run() ?? [];
    const t3 = now();
    const references = missingReferences(this.data as never);
    const t4 = now();
    this.findings = { shacl: byFocus(shacl), tables: byFocus(byTables), sparql: byFocus(sparql), references: byFocus(references) };
    this.sinceWhole = 0;
    return { shacl: Math.round(t1 - t0), tables: Math.round(t2 - t1), sparql: Math.round(t3 - t2), references: Math.round(t4 - t3), nodes: 'all', ...this.slowRules() };
  }

  /** The SPARQL-based constraints of the last run that took {@link SLOW_RULE_MS} or more, slowest first — if any. */
  private slowRules(): { slowRules?: Array<{ shape: string; ms: number }> } {
    const slow = (this.sparqlRunner?.lastTimings ?? [])
      .filter((t) => t.ms >= SLOW_RULE_MS)
      .sort((a, b) => b.ms - a.ms)
      .map((t) => ({ shape: t.shape, ms: Math.round(t.ms) }));
    return slow.length > 0 ? { slowRules: slow } : {};
  }

  private validateNodes(nodes: Map<string, Term>, sparqlNodes?: Map<string, Term>): PlainReport['timing'] {
    const findings = this.findings as NonNullable<ValidationEngine['findings']>;
    const focus = [...nodes.values()];
    const t0 = now();
    const options = { recursionGuard: this.reach.recursive, preferredLanguage: this.preferredLanguage };
    const shacl = this.split.kept.length > 0 ? this.validator.validateNodes(this.data, this.split.kept, focus, options).results : [];
    const t1 = now();
    const byTables = checkRelationshipsByTables(this.triplesOf(focus), this.split, this.tables, this.closure);
    const t2 = now();
    // Too many nodes around what changed: the SPARQL-based constraints run on the whole model.
    const sparql = this.sparqlRunner
      ? sparqlNodes
        ? this.sparqlRunner.run([...sparqlNodes.values()], this.targetTest())
        : this.sparqlRunner.run()
      : [];
    const t3 = now();
    const references = missingReferences(this.data as never, focus);
    const t4 = now();
    for (const key of nodes.keys()) {
      findings.shacl.delete(key);
      findings.tables.delete(key);
      findings.references.delete(key);
    }
    if (sparqlNodes) for (const key of sparqlNodes.keys()) findings.sparql.delete(key);
    else findings.sparql.clear();
    for (const [key, results] of byFocus(shacl)) findings.shacl.set(key, results);
    for (const [key, results] of byFocus(byTables)) findings.tables.set(key, results);
    for (const [key, results] of byFocus(sparql)) findings.sparql.set(key, results);
    for (const [key, results] of byFocus(references)) findings.references.set(key, results);
    this.sinceWhole++;
    return { shacl: Math.round(t1 - t0), tables: Math.round(t2 - t1), sparql: Math.round(t3 - t2), references: Math.round(t4 - t3), nodes: nodes.size, ...this.slowRules() };
  }

  /** The report from the findings kept — none about a resource the model only refers to. */
  private report(timing: PlainReport['timing']): PlainReport {
    const findings = this.findings as NonNullable<ValidationEngine['findings']>;
    const keep = (r: ValidationResult) => !this.outsideOnly(r.focusNode.value);
    const shacl = [...findings.shacl.values()].flat().filter(keep);
    const others = [...findings.tables.values(), ...findings.sparql.values(), ...findings.references.values()].flat().filter(keep);
    return {
      // As SHACL reports it: conforming with no result at all; the rest with no violation.
      conforms: shacl.length === 0 && !others.some((r) => r.severity === 'Violation'),
      results: [...shacl, ...others].map(plain),
      timing,
    };
  }

  /**
   * The nodes whose findings what changed can change, by key — or `undefined`
   * when the whole model is to be validated: the class hierarchy changed, the
   * shapes reach without bound or report one node's findings as another's, it
   * is time to, or the nodes are too many.
   */
  private affected(): Map<string, Term> | undefined {
    if (this.sinceWhole >= FULL_EVERY || !Number.isFinite(this.reach.hops) || this.reach.valuesAsFocus) return undefined;
    const { subjects, objects, alone } = this.changed;
    // The table check reads a relationship's ends: one hop at least.
    const hops = Math.max(1, this.reach.hops);
    const from = this.reach.inverse ? [...subjects.values(), ...objects.values()] : [...subjects.values()];
    // A shape reaches a node only along the predicates its paths name; the table check and the reference check, by
    // theirs.
    const nodes = this.near(from, hops, this.reach.inverse, (p) => this.checksRead(p));
    if (!nodes) return undefined;
    // Validated without what leads to them: the objects (a target of `sh:targetObjectsOf`), and the ends of what no
    // shape reads. Added after the walk, so that one of them the walk comes to is walked on from.
    for (const [key, term] of objects) nodes.set(key, term);
    for (const [key, term] of alone) nodes.set(key, term);
    return nodes.size > this.limit ? undefined : nodes;
  }

  /**
   * The nodes within `hops` of the triples the SPARQL-based constraints' queries
   * name, both ways, and the ends of the rest — or `undefined` when they are too
   * many and the whole model is to be validated.
   */
  private around(hops: number): Map<string, Term> | undefined {
    // Along any predicate: a query that matches any predicate of `$this` reaches its neighbours by every one.
    const nodes = this.near([...this.changed.around.values()], hops, true, () => true);
    if (!nodes) return undefined;
    for (const [key, term] of this.changed.alone) nodes.set(key, term);
    return nodes.size > this.limit ? undefined : nodes;
  }

  /**
   * `from`, and the nodes up to `hops` before it — and after it too, `both` —
   * along the predicates that `follows`, by key; `undefined` when they are more
   * than a share of the model.
   */
  private near(from: readonly Term[], hops: number, both: boolean, follows: (predicate: string) => boolean): Map<string, Term> | undefined {
    const limit = this.limit;
    const nodes = new Map<string, Term>();
    for (const term of from) nodes.set(keyOf(term), term);
    let frontier = [...nodes.values()];
    for (let hop = 0; hop < hops && frontier.length > 0; hop++) {
      const next: Term[] = [];
      const add = (term: Term) => {
        if (term.termType !== 'NamedNode' && term.termType !== 'BlankNode') return;
        const key = keyOf(term);
        if (nodes.has(key)) return;
        nodes.set(key, term);
        next.push(term);
      };
      for (const node of frontier) {
        for (const q of this.data.getQuads(null, null, node as never, null)) if (follows(q.predicate.value)) add(q.subject as unknown as Term);
        if (both) for (const q of this.data.getQuads(node as never, null, null, null)) if (follows(q.predicate.value)) add(q.object as unknown as Term);
        if (nodes.size > limit) return undefined;
      }
      frontier = next;
    }
    return nodes.size > limit ? undefined : nodes;
  }

  /** The most nodes validated after an edit: past it, the whole model is (FULL_SHARE, FULL_FLOOR). */
  private get limit(): number {
    return Math.max(FULL_FLOOR, this.size / FULL_SHARE);
  }

  /**
   * Whether a node is one of a SPARQL-based constraint's targets, as its query finds them in the same data
   * (`targetPattern`): one of its nodes, a subject or an object of its predicates, or of one of its classes — by
   * `rdf:type/rdfs:subClassOf*`. Each node's classes are read once, for one validation.
   */
  private targetTest(): (targets: ShapeTargets, node: Term) => boolean {
    const type = DataFactory.namedNode(RDF_TYPE);
    const subClassOf = DataFactory.namedNode(RDFS_SUBCLASS_OF);
    const classes = new Map<string, Set<string>>();
    const classesOf = (node: Term): Set<string> => {
      let found = classes.get(keyOf(node));
      if (found) return found;
      found = new Set<string>();
      const stack = this.data.getQuads(node as never, type, null, null).map((q) => q.object as unknown as Term);
      while (stack.length > 0) {
        const c = stack.pop() as Term;
        if (c.termType !== 'NamedNode' || found.has(c.value)) continue;
        found.add(c.value);
        for (const q of this.data.getQuads(c as never, subClassOf, null, null)) stack.push(q.object as unknown as Term);
      }
      classes.set(keyOf(node), found);
      return found;
    };
    return (targets, node) =>
      (node.termType === 'NamedNode' && targets.nodes.includes(node.value)) ||
      targets.subjectsOf.some((p) => this.data.countQuads(node as never, DataFactory.namedNode(p), null, null) > 0) ||
      targets.objectsOf.some((p) => this.data.countQuads(null, DataFactory.namedNode(p), node as never, null) > 0) ||
      (targets.classes.length > 0 && targets.classes.some((c) => classesOf(node).has(c)));
  }

  /** What the table check reads of these nodes: their triples, and the types of what they point to. */
  private triplesOf(nodes: readonly Term[]): Quad[] {
    const quads: Quad[] = [];
    const typed = new Set<string>();
    const type = DataFactory.namedNode(RDF_TYPE);
    for (const node of nodes) {
      for (const q of this.data.getQuads(node as never, null, null, null) as unknown as Quad[]) {
        quads.push(q);
        const o = q.object;
        if ((o.termType === 'NamedNode' || o.termType === 'BlankNode') && !typed.has(keyOf(o))) {
          typed.add(keyOf(o));
          quads.push(...(this.data.getQuads(o as never, type, null, null) as unknown as Quad[]));
        }
      }
    }
    return quads;
  }

  /**
   * Note a changed triple (KD-21). A change to the class hierarchy changes everything. One the shapes, the table
   * check or the reference check read: its subject, followed back by the shapes' reach, and its object, when a node;
   * one the SPARQL-based constraints' queries name: its ends, and what is around them. One that nothing names — an
   * edit's stamps on the model, `dcterms:modified` and the rest — can change no finding but its ends' own: a query
   * reads a predicate it does not name only by a variable, and does so next to `$this`, as every published rule
   * does. Unless it is its subject's first triple or its last: what refers to the subject is validated again too,
   * the subject being in the model, or no longer.
   */
  private touch(q: Quad): void {
    const p = q.predicate.value;
    if (p === RDFS_SUBCLASS_OF) {
      // The metamodels' or the model's own: the closure is read from the data again.
      this.hierarchyClosure = undefined;
      this.changed.all = true;
      return;
    }
    if (this.changed.all) return;
    let byChecks = this.checksRead(p);
    let byQueries = this.reads.queries.has(p);
    if ((!byChecks || !byQueries) && this.firstOrLast(q)) byChecks = byQueries = true;
    const s = q.subject as Term;
    const o = q.object as Term;
    const ends = o.termType === 'NamedNode' || o.termType === 'BlankNode' ? [s, o] : [s];
    if (byChecks) {
      this.changed.subjects.set(keyOf(s), s);
      if (ends.length > 1) this.changed.objects.set(keyOf(o), o);
    }
    if (byQueries) for (const t of ends) this.changed.around.set(keyOf(t), t);
    if (!byChecks || !byQueries) for (const t of ends) this.changed.alone.set(keyOf(t), t);
  }

  /** Whether the shapes, the table check or the reference check read triples by this predicate. */
  private checksRead(p: string): boolean {
    const { checks } = this.reads;
    return checks === 'every' || checks.has(p) || this.tables.covers(p);
  }

  /** Whether a triple just added or removed is the only one its subject has, or had. */
  private firstOrLast(q: Quad): boolean {
    return this.data.countQuads(q.subject as never, null, null, null) === (this.data.has(q as never) ? 1 : 0);
  }

  private clearChanged(): void {
    this.changed = { subjects: new Map(), objects: new Map(), around: new Map(), alone: new Map(), all: false };
  }

  /** The extras for the model the store holds (and nothing else): the hierarchy, the types of what it refers to. */
  private addExtras(): void {
    for (const q of this.hierarchy) this.addExtra(q);
    const type = DataFactory.namedNode(RDF_TYPE);
    for (const [iri, types] of this.outsideTypes) {
      const object = DataFactory.namedNode(iri);
      const n = this.data.countQuads(null, null, object, null) - this.data.countQuads(null, type, object, null);
      if (n <= 0) continue;
      this.references.set(iri, n);
      for (const q of types) this.addExtra(q);
    }
  }

  /** A model quad added (+1) or removed (−1): the outside resource it refers to gains or loses a reference — and its types with the first or the last. */
  private refer(q: Quad, delta: 1 | -1): void {
    if (q.predicate.value === RDF_TYPE || q.object.termType !== 'NamedNode') return;
    const types = this.outsideTypes.get(q.object.value);
    if (!types) return;
    const before = this.references.get(q.object.value) ?? 0;
    const after = before + delta;
    if (after > 0) this.references.set(q.object.value, after);
    else this.references.delete(q.object.value);
    if (before === 0 && after > 0) for (const t of types) this.addExtra(t);
    if (before > 0 && after <= 0) for (const t of types) this.removeExtra(t);
  }

  private addExtra(q: Quad): void {
    const k = extraKey(q) as string;
    if (this.extras.has(k)) return;
    this.extras.set(k, q);
    if (this.data.has(q as never)) this.alsoModel.add(k);
    else this.put(q);
    this.touch(q);
  }

  private removeExtra(q: Quad): void {
    const k = extraKey(q) as string;
    if (!this.extras.delete(k)) return;
    this.touch(q);
    if (this.alsoModel.delete(k)) return; // the model holds it
    this.drop(q);
  }

  /**
   * Whether a node is a resource the model only refers to: outside it, its types
   * among the extras, nothing else said of it in the data. What the shapes find
   * of it is not the model's to fix — and not true either: only its types are
   * validated, not the rest of what its metamodel says (a catalogue's viewpoint
   * found to declare no concepts).
   */
  private outsideOnly(iri: string): boolean {
    if (!this.references.has(iri)) return false;
    for (const q of this.data.getQuads(DataFactory.namedNode(iri), null, null, null)) {
      const k = extraKey(q as unknown as Quad);
      if (k === undefined || !this.extras.has(k) || this.alsoModel.has(k)) return false;
    }
    return true;
  }

  /** A node's name in the model (`skos:prefLabel`, English first), for the SPARQL-based constraints' messages. */
  private nameOf(iri: string): string | undefined {
    const names = this.data.getQuads(DataFactory.namedNode(iri), DataFactory.namedNode(PREF_LABEL), null, null);
    const pick = names.find((q) => (q.object as { language?: string }).language === 'en') ?? names[0];
    return pick?.object.value;
  }

  /** A quad into the data — and its Oxigraph copy, unless that is to be built again. */
  private put(q: Quad): void {
    this.data.addQuad(q as never);
    if (!this.rebuilding) this.sparqlData?.add(toOxQuad(q));
  }

  /** A quad out of the data — and its Oxigraph copy, unless that is to be built again. */
  private drop(q: Quad): void {
    this.data.removeQuad(q as never);
    if (!this.rebuilding) this.sparqlData?.delete(toOxQuad(q));
  }

  /** A change being applied as a reload: the Oxigraph copy is built again after it. */
  private rebuilding = false;

  /**
   * The Oxigraph copy made again from the data and the context — or none, without SPARQL-based constraints to run:
   * in one native load of what N-Triples carries as it is, the rest one by one (KD-29). The copy it replaces is
   * freed, so that its WebAssembly memory is used again rather than grown past.
   */
  private rebuildSparqlData(): void {
    this.dispose();
    if (!this.sparqlRunner) return;
    const store = new oxigraph.Store();
    const give = (quads: Iterable<Quad>, graph?: oxigraph.NamedNode) => {
      const { native, oneByOne } = splitForNativeLoad(quads);
      try {
        if (native.length > 0) {
          store.load(nTriples(native), { format: 'application/n-triples', no_transaction: true, ...(graph ? { to_graph_name: graph } : {}) });
        }
      } catch {
        // Statements already loaded are added again harmlessly; one at a time, past the argument limit (KReq 1.6).
        for (const q of native) oneByOne.push(q);
      }
      for (const q of oneByOne) {
        const ox = toOxQuad(q);
        store.add(graph ? oxigraph.quad(ox.subject, ox.predicate, ox.object, graph) : ox);
      }
    };
    give(this.data as unknown as Iterable<Quad>);
    give(this.sparqlContext, oxigraph.namedNode(CONTEXT_GRAPH));
    this.sparqlData = store;
  }
}

/** A node's key: its value — as a result's focus node carries it. */
function keyOf(term: Term): string {
  return term.value;
}

/** Results by their focus node's key. */
function byFocus(results: readonly ValidationResult[]): Map<string, ValidationResult[]> {
  const map = new Map<string, ValidationResult[]>();
  for (const r of results) {
    const list = map.get(r.focusNode.value);
    if (list) list.push(r);
    else map.set(r.focusNode.value, [r]);
  }
  return map;
}

/** The quad in the default graph, where the engine keeps everything. */
function inDefaultGraph(q: Quad): Quad {
  return q.graph.termType === 'DefaultGraph' ? q : (DataFactory.quad(q.subject as never, q.predicate as never, q.object as never) as unknown as Quad);
}

/** A key for a quad that can be an extra — `rdfs:subClassOf` or `rdf:type` — else `undefined`. */
function extraKey(q: Quad): string | undefined {
  const p = q.predicate.value;
  if (p !== RDF_TYPE && p !== RDFS_SUBCLASS_OF) return undefined;
  return `${termToId(q.subject as never)} ${p} ${termToId(q.object as never)}`;
}

function plain(r: ValidationResult): PlainResult {
  return {
    focusNode: r.focusNode.value,
    resultPath: r.resultPath.value,
    sourceShape: r.sourceShape.value,
    message: r.message,
    severity: r.severity,
    ...(r.sourceConstraintComponent ? { sourceConstraintComponent: r.sourceConstraintComponent.value } : {}),
    ...(r.withinShape ? { withinShape: r.withinShape.value } : {}),
    ...(r.value ? { value: termToId(r.value as never) } : {}),
  };
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** The report back from plain data, its IRIs as terms. */
export function fromPlainReport(report: Pick<PlainReport, 'conforms' | 'results'>, namedNode: (iri: string) => unknown): ValidationReport {
  return {
    conforms: report.conforms,
    results: report.results.map((r) => ({
      focusNode: namedNode(r.focusNode) as ValidationResult['focusNode'],
      resultPath: namedNode(r.resultPath) as ValidationResult['resultPath'],
      sourceShape: namedNode(r.sourceShape) as ValidationResult['sourceShape'],
      message: r.message,
      severity: r.severity,
      ...(r.sourceConstraintComponent ? { sourceConstraintComponent: namedNode(r.sourceConstraintComponent) as ValidationResult['focusNode'] } : {}),
      ...(r.withinShape ? { withinShape: namedNode(r.withinShape) as ValidationResult['focusNode'] } : {}),
      ...(r.value ? { value: termFromId(r.value, DataFactory as never) as unknown as Term } : {}),
    })),
  };
}
