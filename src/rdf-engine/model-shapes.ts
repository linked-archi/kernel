/**
 * The shapes a model holds of its own (KReq 6.8, KD-36): a profile kept with the model — a specialization, or a
 * class a concept is also typed with — says what its attributes take in a shape in the model's own graph, as a
 * custom metamodel says it in a shapes document.
 *
 * ## Which statements
 *
 * A shape starts at a node of the model that is typed `sh:NodeShape` or `sh:PropertyShape`, or that names what it
 * targets (`sh:targetClass`, `sh:targetNode`, `sh:targetSubjectsOf`, `sh:targetObjectsOf`). It is everything the
 * model says of that node, and of the nodes it is written with: a blank node, or a named one reached by a SHACL
 * term or along a list (`rdf:first`, `rdf:rest`) that is itself written with a SHACL term, typed with one, or a
 * list's cell — a property shape, a member of `sh:or`, a cell, a group. Model data has no blank nodes, so a model's
 * own shape names each of them. What a shape only mentions is no part of it: the class it targets, the property of
 * its path, a value it lists.
 *
 * ## Not the loaded documents' shapes
 *
 * What the model says of a node a loaded shapes document describes is not read: a model cannot switch off a
 * metamodel's rule (`sh:deactivated`), nor weaken it, by a statement of its own about the rule's shape. It adds
 * shapes of its own, and SHACL only ever adds to what must hold.
 */
import { DataFactory } from 'n3';
import type { Quad, Term } from '@rdfjs/types';
import { NAMESPACES } from './namespaces.js';

const { namedNode } = DataFactory;

const SH = NAMESPACES.sh;
const RDF_TYPE = NAMESPACES.rdf + 'type';
const RDF_FIRST = NAMESPACES.rdf + 'first';
const RDF_REST = NAMESPACES.rdf + 'rest';
const SHAPE_TYPES = [SH + 'NodeShape', SH + 'PropertyShape'];
const TARGETS = [SH + 'targetClass', SH + 'targetNode', SH + 'targetSubjectsOf', SH + 'targetObjectsOf'];

/** The model's own statements by pattern: its graph, and nothing of the metamodels' documents. */
export type ModelStatements = (subject: Term | null, predicate: Term | null, object: Term | null) => Quad[];

/** The shapes a model holds. */
export interface ModelShapes {
  /** Their statements, as the model has them. */
  quads: Quad[];
  /** The nodes they are statements of, by {@link shapeNodeKey}: a statement of one of them added or removed changes the shapes. */
  nodes: ReadonlySet<string>;
}

/** No shapes: what a model without profiles of its own holds. */
export const NO_MODEL_SHAPES: ModelShapes = { quads: [], nodes: new Set() };

/** A shape node's key: its IRI, or a blank node's label after `_:`. */
export function shapeNodeKey(term: Term): string {
  return term.termType === 'BlankNode' ? `_:${term.value}` : term.value;
}

/**
 * Whether a statement added to a model, or removed from it, may change the shapes it holds: one by a SHACL term or
 * along a list, one that types its subject a shape, or one of a node the shapes are written with. Any other — a
 * concept's name, a relationship, a view's geometry — changes none, so they need not be read again.
 */
export function mayChangeModelShapes(quad: Quad, shapes: ModelShapes): boolean {
  const p = quad.predicate.value;
  if (p.startsWith(SH) || p === RDF_FIRST || p === RDF_REST) return true;
  if (p === RDF_TYPE && quad.object.value.startsWith(SH)) return true;
  return shapes.nodes.size > 0 && shapes.nodes.has(shapeNodeKey(quad.subject));
}

/**
 * The shapes the model holds (see the module doc).
 *
 * @param statements The model's own statements.
 * @param described Whether a loaded shapes document says anything of a node: the model's statements of it are then
 *   no shape of the model's.
 */
export function shapesOfModel(statements: ModelStatements, described: (node: Term) => boolean): ModelShapes {
  const nodes = new Map<string, Term>();
  const pending: Term[] = [];
  const include = (node: Term): void => {
    if (node.termType !== 'NamedNode' && node.termType !== 'BlankNode') return;
    const key = shapeNodeKey(node);
    if (nodes.has(key) || described(node)) return;
    nodes.set(key, node);
    pending.push(node);
  };
  for (const type of SHAPE_TYPES) for (const q of statements(null, namedNode(RDF_TYPE), namedNode(type))) include(q.subject);
  for (const target of TARGETS) for (const q of statements(null, namedNode(target), null)) include(q.subject);
  if (pending.length === 0) return NO_MODEL_SHAPES;

  /**
   * Whether a named node is written with a SHACL term — or typed with one, a property group — or is a list's cell:
   * part of a shape, not only named by one.
   */
  const writtenAsShape = (node: Term): boolean =>
    statements(node, null, null).some(
      (q) => q.predicate.value.startsWith(SH) || q.predicate.value === RDF_FIRST || (q.predicate.value === RDF_TYPE && q.object.value.startsWith(SH)),
    );

  const quads: Quad[] = [];
  while (pending.length > 0) {
    const node = pending.pop() as Term;
    for (const q of statements(node, null, null)) {
      quads.push(q);
      const object = q.object;
      if (object.termType === 'BlankNode') include(object);
      else if (object.termType === 'NamedNode') {
        const p = q.predicate.value;
        if ((p.startsWith(SH) || p === RDF_FIRST || p === RDF_REST) && writtenAsShape(object)) include(object);
      }
    }
  }
  return { quads, nodes: new Set(nodes.keys()) };
}

/** Whether two readings of a model's shapes are the same statements. */
export function sameModelShapes(a: ModelShapes, b: ModelShapes): boolean {
  if (a.quads.length !== b.quads.length) return false;
  if (a.quads.length === 0) return true;
  const id = (q: Quad) => `${shapeNodeKey(q.subject)} ${q.predicate.value} ${q.object.termType}:${q.object.value}${languageAndType(q.object)}`;
  const ofA = new Set(a.quads.map(id));
  return b.quads.every((q) => ofA.has(id(q)));
}

function languageAndType(term: Term): string {
  return term.termType === 'Literal' ? `@${term.language}^^${term.datatype.value}` : '';
}
