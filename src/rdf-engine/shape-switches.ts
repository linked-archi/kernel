/**
 * Which shapes a user may switch off, and switching them off (KReq 6.4, KD-20).
 *
 * A shapes document gives rules and advice. Advice is what a shape reports as `sh:Warning` or `sh:Info`: a
 * principle, a viewpoint's completeness. A rule is what it reports as `sh:Violation`, which a shape with no
 * `sh:severity` does: a relationship the tables forbid, a malformed multiplicity. Only advice may be switched off,
 * so that a model a consumer shows as conforming still is.
 *
 * A shape is switchable when it has a target — it runs on its own, not only from another shape — and it reports
 * advice, and so does every property shape under it (`sh:property`, at any depth): SHACL does not hand a node
 * shape's severity down, so a Warning node shape whose property shape names no severity reports Violations from
 * it, and switching it off would hide them. A shape nested otherwise (`sh:node`, `sh:and`, `sh:or`, `sh:xone`,
 * `sh:not`, `sh:qualifiedValueShape`) reports nothing of its own: the constraint that names it does, with its
 * shape's severity.
 *
 * Switching off adds `sh:deactivated true` to the shapes handed to the validator — never to the store — which
 * the SHACL library and the SPARQL-based constraints (`sparql-constraints.ts`) both honour.
 */
import { DataFactory } from 'n3';
import type { Quad, Term } from '@rdfjs/types';
import { NAMESPACES } from './namespaces.js';

const SH = NAMESPACES.sh;
const TARGETS = new Set([SH + 'targetClass', SH + 'targetNode', SH + 'targetSubjectsOf', SH + 'targetObjectsOf', SH + 'target']);
const ADVICE = new Map([
  [SH + 'Warning', 'Warning'],
  [SH + 'Info', 'Info'],
] as const);
const LABELS = [NAMESPACES.skos + 'prefLabel', NAMESPACES.rdfs + 'label', SH + 'name'];
const DEFINITIONS = [NAMESPACES.skos + 'definition', SH + 'description', NAMESPACES.rdfs + 'comment'];

/** A shape that gives advice, and may be switched off. */
export interface SwitchableShape {
  iri: string;
  /** Its `skos:prefLabel`, `rdfs:label` or `sh:name` (English first), else its IRI's local name in words. */
  label: string;
  severity: 'Warning' | 'Info';
  /** Its `skos:definition`, `sh:description` or `rdfs:comment`, when it has one. */
  definition?: string;
  /**
   * The messages its findings carry, as written (`sh:message`, English first, `{$this}` and `{?var}` unfilled): its
   * own, its SPARQL-based constraints' and its property shapes', at any depth, each once. A finding is told by them.
   */
  messages: string[];
}

/** A term's key: an IRI or a blank node, the two a shape may be. */
const key = (term: Term): string => `${term.termType === 'BlankNode' ? '_:' : ''}${term.value}`;

/** The shapes' statements by subject. */
function bySubject(quads: readonly Quad[]): Map<string, Quad[]> {
  const index = new Map<string, Quad[]>();
  for (const q of quads) {
    if (q.subject.termType !== 'NamedNode' && q.subject.termType !== 'BlankNode') continue;
    const k = key(q.subject);
    const list = index.get(k);
    if (list) list.push(q);
    else index.set(k, [q]);
  }
  return index;
}

/** The text of the first of `predicates` that has one, English or untagged first. */
function text(statements: readonly Quad[], predicates: readonly string[]): string | undefined {
  for (const predicate of predicates) {
    const literals = statements.filter((q) => q.predicate.value === predicate && q.object.termType === 'Literal');
    const preferred =
      literals.find((q) => (q.object as { language?: string }).language === 'en') ??
      literals.find((q) => !(q.object as { language?: string }).language) ??
      literals[0];
    if (preferred) return preferred.object.value.replace(/\s+/g, ' ').trim();
  }
  return undefined;
}

/** The severity a shape reports with: `Warning` or `Info` when advice, else `undefined` (a Violation). */
function advice(statements: readonly Quad[]): 'Warning' | 'Info' | undefined {
  const severity = statements.find((q) => q.predicate.value === SH + 'severity');
  return severity ? ADVICE.get(severity.object.value as never) : undefined;
}

/** Whether a shape and every property shape under it report advice. */
function onlyAdvice(index: Map<string, Quad[]>, shape: string, seen: Set<string>): boolean {
  if (seen.has(shape)) return true;
  seen.add(shape);
  const statements = index.get(shape) ?? [];
  if (!advice(statements)) return false;
  return statements
    .filter((q) => q.predicate.value === SH + 'property')
    .every((q) => onlyAdvice(index, key(q.object), seen));
}

/**
 * A name for a shape with no label, from its IRI's local name — after its last `#` or `/` — in words, without the
 * `Shape` most end in: `ViewDeclaresViewpointShape` is "View Declares Viewpoint".
 */
function nameFromIri(iri: string): string {
  const local = iri.slice(Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/')) + 1) || iri;
  const words = local
    .replace(/Shape$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  return words || local;
}

/** The messages of a shape, of its `sh:sparql` constraints and of its property shapes, at any depth. */
function messagesOf(index: Map<string, Quad[]>, shape: string, seen: Set<string>, out: string[]): string[] {
  if (seen.has(shape)) return out;
  seen.add(shape);
  const statements = index.get(shape) ?? [];
  const message = text(statements, [SH + 'message']);
  if (message && !out.includes(message)) out.push(message);
  for (const q of statements) {
    if (q.predicate.value === SH + 'sparql' || q.predicate.value === SH + 'property') messagesOf(index, key(q.object), seen, out);
  }
  return out;
}

/** The switchable shapes among `quads` — a shapes document's, or several — by label. */
export function switchableShapes(quads: readonly Quad[]): SwitchableShape[] {
  const index = bySubject(quads);
  const found: SwitchableShape[] = [];
  for (const [subject, statements] of index) {
    if (subject.startsWith('_:')) continue;
    if (!statements.some((q) => TARGETS.has(q.predicate.value))) continue;
    if (!onlyAdvice(index, subject, new Set())) continue;
    const definition = text(statements, DEFINITIONS);
    found.push({
      iri: subject,
      label: text(statements, LABELS) ?? nameFromIri(subject),
      severity: advice(statements)!,
      ...(definition ? { definition } : {}),
      messages: messagesOf(index, subject, new Set(), []),
    });
  }
  return found.sort((a, b) => a.label.localeCompare(b.label) || a.iri.localeCompare(b.iri));
}

/**
 * The shapes with those named in `off` switched off: `sh:deactivated true` added beside each, in its graph. A name
 * that is no switchable shape among `shapes` — a rule, or a shape not loaded — is passed over. Returns `shapes`
 * itself when nothing is switched off.
 */
export function switchShapesOff(shapes: readonly Quad[], off: Iterable<string>): Quad[] {
  const wanted = new Set(off);
  if (wanted.size === 0) return shapes as Quad[];
  const switchable = new Set(switchableShapes(shapes).map((s) => s.iri));
  const graphOf = new Map<string, Quad['graph']>();
  for (const q of shapes) if (q.subject.termType === 'NamedNode' && !graphOf.has(q.subject.value)) graphOf.set(q.subject.value, q.graph);
  const added: Quad[] = [];
  for (const iri of wanted) {
    if (!switchable.has(iri)) continue;
    added.push(
      DataFactory.quad(
        DataFactory.namedNode(iri),
        DataFactory.namedNode(SH + 'deactivated'),
        DataFactory.literal('true', DataFactory.namedNode(NAMESPACES.xsd + 'boolean')),
        graphOf.get(iri) as never,
      ) as unknown as Quad,
    );
  }
  return added.length > 0 ? [...shapes, ...added] : (shapes as Quad[]);
}
