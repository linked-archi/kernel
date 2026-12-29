/**
 * Three-way merge of a model: a common version (base) and two versions made
 * from it (ours, theirs) give one model with both sets of changes, and the
 * conflicts between them as data — never as `<<<<<<<` markers in a file, which
 * would leave it unreadable to every RDF tool, la-gram included.
 *
 * ## What is merged
 *
 * Snapshots as {@link snapshotOf} makes them: the model as la-gram holds it, one
 * canonical N-Triples line per triple. A file from Git becomes one with
 * {@link snapshotOfText}, which reads it as opening it does — every graph into
 * the model — so a TriG file's DD-15 graphs are not lost: the merged model is
 * saved like any other, and the save partitions it again.
 *
 * ## How
 *
 * Every changed triple is merged in one of these units, the first that applies:
 *
 * 1. **A deleted concept** — something that has triples in base and none on one
 *    side — conflicts when the other side *added* a triple about it or pointing
 *    to it: changed it, related something to it, placed it in a view, filed it
 *    in a folder, drew a note in it (an overlay, KReq 4.28). Removals on the
 *    other side agree with a deletion, so deleting on both sides, or deleting a
 *    relationship the other side's deletion also took, merges cleanly. While the
 *    conflict is open the concept is kept: the deletion is undone, with what went
 *    with it (its relationships, nodes, links, routes and looks, its custom
 *    properties, names and pictures, and for an overlay everything in it) where
 *    those can come back whole. The line of a relationship does not come back if
 *    the deleting side reconnected the relationship. A relationship that is
 *    kept comes back with the triple it reifies. Relationships that are kept
 *    and reify one triple in the other side's version are one conflict,
 *    because that triple stays or goes with all of them.
 *
 *    A view presents the concepts it draws (`arch:inView`). So a concept is
 *    presented again if its box or its line is kept, or if the other side drew it
 *    in the same view once more. If two boxes of one element are deleted from a
 *    view and both are kept, they are one conflict, because the view presents the
 *    element for either of them.
 *
 *    It is the other side's version that is kept (KD-51). So if the other side
 *    moved a note from the deleted overlay to another one, the note is kept there,
 *    and the overlay stays deleted. A change that the deleting side made to
 *    something it did not delete stays too, such as a note that it took out of the
 *    overlay first.
 *
 *    Something that both sides deleted stays deleted, unless on each side it went
 *    with something that is kept. For example, Ana deleted Billing and Ben deleted
 *    Portal, each of them with the flow between the two elements, and each of them
 *    renamed the element that the other one deleted. Then the flow comes back as
 *    base has it. It is part of both conflicts, so it goes when either element is
 *    deleted after all.
 * 2. **A line's route** — `arch-vis:points` and every list cell and point reached
 *    from it — and **a node's bounds** — the four `arch-vis:bounds-*` — each
 *    merge as a whole. Merged triple by triple, two reroutes of one line would
 *    make a route neither person drew, and a move on one side and a resize on
 *    the other a box neither made.
 * 3. **A relationship's connection** (its types, `arch:source`, `arch:target`,
 *    `rdf:reifies`, the triple it reifies and the qualified predicate from its
 *    source), **a line's ends** (`arch-vis:source` and `arch-vis:target`) and
 *    **a concept's types** merge as a whole too. A retarget or a retype changes
 *    several triples that only make sense together. A line's ends are one unit
 *    so that a line reconnected at its source on one side and at its target on
 *    the other does not get one end from each. A conflict over any of these
 *    three units is reported as a conflict of a single value.
 *
 *    A triple that several relationships reify, such as the one triple of two
 *    flows between the same two elements, is part of the connection of each of
 *    them. So a connection is merged together with every connection that
 *    shares a triple with it, whether that one changed or not: the base lines
 *    of all of them leave the merged model, and then the merged lines of all of
 *    them come in. The merged model then has the triple exactly while the
 *    merged version of one of the relationships reifies it (KD-50).
 * 4. **A single value** — a property that takes one value, or one per language
 *    (`rdf-engine/single-valued.ts`, shared with the room).
 * 5. **Everything else**, triple by triple: kept when either side added it,
 *    dropped when either side removed it.
 *
 * The units of items 2 and 3 are found by `rdf-engine/model-units.ts`, which a
 * live room such as la-gram's can use as well, so that a merge and a room keep
 * the same triples together (KReq 5.5, KD-49, KD-50).
 *
 * A unit changed on one side only takes that side's version; changed alike on
 * both, that version; changed differently, it is a conflict and the merged
 * model holds base's version — neither side's change wins unseen, the model
 * stays as valid as base was, and the result is the same whichever side is
 * "ours". If one side deleted something that base's version names, such as the
 * overlay it had moved a note out of, the merged model holds that side's version.
 *
 * ## A model moved to another namespace
 *
 * Moving a model renames every IRI in it, so merged as they are, a move on one
 * side and an edit on the other read as "everything deleted on one side". A
 * merge therefore first looks for a move — the model under another IRI than
 * base's, `{to}model` — and moves base and the other side after it into the
 * mover's namespace (`vann:preferredNamespaceUri`, else derived from the
 * model's IRI), keeping every local part, as moving it in la-gram does
 * (`planNamespaceChange`; DD-41, scenario S7). Both sides moved it alike: base
 * is moved. Each to a namespace of its own: {@link NamespaceConflict}, not
 * merged.
 *
 * Then, on the merged model:
 *
 * - **Two placements**: both sides placed the same element (or drew the same
 *   relationship) in the same view, each with a node of its own. An element
 *   may be placed in a view more than once, so the merged model keeps both,
 *   with what each side drew at it; the conflict offers to keep only one — two
 *   people placing the same element at once most likely meant it once.
 * - **The provenance of edits** (Req 9.16): a concept each side changed names
 *   each side's editing activity; it keeps the one that ended later, as its
 *   `prov:generatedAtTime` and `dcterms:modified` are the later of the two
 *   (`latest`, never a conflict), and an editing activity no concept names any
 *   more goes, with a person or a la-gram version nothing names
 *   ({@link settleEditProvenance}).
 * - **Count limits** broken by the combination: each side added a value where
 *   the shapes allow two, or each removed a different one of the values a
 *   shape requires. Checked with the in-app SHACL validator ({@link shaclCountCheck}),
 *   on the nodes both sides changed, and reported only where neither side alone
 *   breaks the limit.
 *
 * ## Resolving
 *
 * A conflict names the lines of the merged model that stand for it (`held`) and,
 * for each side, the lines that replace them ({@link applyChoice}). For a
 * deleted concept, the deleting side's lines remove it with everything the other
 * side hung on it — its new relationships to it, its new nodes for it and their
 * links, its new notes and highlights in a deleted overlay — so nothing is left
 * pointing at nothing. What the other side did not make but only re-pointed at it
 * stays: a note moved into the deleted overlay, or a line reconnected to a
 * deleted node, goes back to where the deleting side has it. The answer about the
 * deletion alone decides where such a thing belongs, so no other answer can
 * contradict it (KD-51). One case is left, in which both sides delete: the place
 * that the thing goes back to can be one that the other side deleted. The thing
 * then names something that is gone, which validation reports.
 *
 * The model has a relationship's plain triple exactly while a relationship
 * reifies it (KReq 4.2), also after any answer. So a plain triple is in a
 * conflict's lists only where the answer to that conflict alone decides whether
 * a relationship still reifies it. It is in none of them while a relationship
 * that is in no conflict reifies it. When two conflicts can each leave a
 * relationship that reifies one plain triple, no fixed lists are right: both
 * conflicts name the triple in `shared`, and after each answer it is kept
 * exactly while a relationship reifies it ({@link settleSharedTriples}; KD-50).
 *
 * ## Blank nodes
 *
 * A blank node is matched by its name alone. {@link snapshotOfText} names a
 * file's by the file (KReq 5.4): its own label, or a number in the order the
 * file has those it does not label. So two versions of a file match wherever
 * they give a node the same label, and three files merge by those labels.
 *
 * What still does not match: a node whose label a version changed — a tool
 * that names them anew at each writing changes every one — and a file against
 * a model held in a store, which names the blank nodes it loads apart from
 * every other document's. A triple about such a node shows as removed and
 * added, and both sides' copies end up in the merged model. Models made in
 * la-gram have none; a save to Git warns about an imported model that has.
 */

import { DataFactory, Parser as N3Parser, Store as N3Store } from 'n3';
import type { Quad, Term } from '@rdfjs/types';
import { NAMESPACES } from '../rdf-engine/namespaces.js';
import { ensureNamespace } from '../rdf-engine/iri.js';
import { SingleValued } from '../rdf-engine/single-valued.js';
import { ModelUnits, POINTING_PREDICATES, unitKey as modelUnitKey, type ModelLines, type ModelUnit } from '../rdf-engine/model-units.js';
import type { RdfShaclValidator } from '../rdf-engine/shacl-validator.js';
import { detectFormat, type AssetFormat } from '../metamodel-manager/asset-sources.js';
import { parseModelText } from '../import-export/model-io.js';
import { derivedNamespace } from './model-namespace.js';
import { diffSnapshots, snapshotOf } from './version-history.js';
import { IRI, nn } from './vocabulary.js';
import { CUSTOM_PROPERTY, PAIR_VALUE, isCustomPropertyValuePart } from './custom-properties.js';
import { iriOf, literalValue, parseLine, predicateOf, subjectOf, type Line } from './snapshot-lines.js';
import { LA_GRAM_HOME } from './provenance.js';

/** One of the two versions merged into base. */
export type MergeSide = 'ours' | 'theirs';

/** What a conflict is about. */
export type MergeConflictKind = 'deleted' | 'placement' | 'value' | 'bounds' | 'route' | 'count';

/** A conflict, as data: what it is about, and the lines each choice gives. */
export interface MergeConflict {
  kind: MergeConflictKind;
  /**
   * What it is about, as IRIs (a blank node as `_:label`): a value's, bounds' or
   * route's subject; the deleted concepts kept for now; the two nodes or links
   * of a placement; the focus node of a count.
   */
  subjects: string[];
  /** The property: a value's, a count's. */
  predicate?: string;
  /** A value's language, for a property that takes one per language (`''`: none). */
  language?: string;
  /** Which side deleted the concepts (`deleted`). */
  deletedBy?: MergeSide;
  /** The validator's message (`count`). */
  message?: string;
  /**
   * Lines of the merged snapshot that stand for this conflict until it is resolved.
   *
   * Two conflicts can have lines in common. For example, if each side deleted one end of a relationship, the
   * relationship goes with either deletion. {@link applyChoice} sees to that. A caller that applies the lists itself
   * and lets a person change an answer has to see to it as well: it must not bring a line back that the answer to
   * another conflict took away, which is a line in that conflict's `held` that the side chosen for it does not have.
   */
  held: string[];
  /** For each side, the lines that replace {@link held} when that side's version is chosen. */
  options: Record<MergeSide, string[]>;
  /**
   * The plain triples that this conflict shares with another conflict: a
   * relationship of this conflict reifies the triple in one of the three lists
   * above, and a relationship of another conflict reifies it in one of that
   * conflict's lists. Whether the model keeps such a triple depends on the
   * answers to both conflicts, so the lists of one conflict cannot decide it.
   * After a choice is applied, each of these triples has to be in the model
   * exactly while a relationship of the model reifies it. {@link applyChoice}
   * sees to that, and a caller that applies the lists itself calls
   * {@link settleSharedTriples} afterwards. Absent when the conflict shares no
   * triple: then the three lists are all there is to apply.
   */
  shared?: string[];
}

/** The merged snapshot, and what is left to decide. */
export interface MergeResult {
  merged: string[];
  conflicts: MergeConflict[];
  /**
   * The model was moved to another namespace — on one side, or alike on both —
   * and base and the other side were moved after it before merging. Absent when
   * nothing had to be moved, a side left as base included.
   */
  moved?: NamespaceMove;
}

/** A model's IRI and namespace, as a snapshot has them. */
export interface SnapshotModel {
  /** The `arch:Model`. */
  model: string;
  /** Its `vann:preferredNamespaceUri`, else the namespace derived from its IRI (`model-namespace.ts`). */
  namespace: string;
}

/** A move of the model to another namespace, found by a merge. */
export interface NamespaceMove {
  /** Base's namespace. */
  from: string;
  /** The namespace it was moved to. */
  to: string;
  /** Who moved it: one side, or both alike. */
  by: MergeSide | 'both';
}

/**
 * Both sides moved the model, each to a namespace of its own (each renamed it
 * otherwise): there is no one namespace to merge into, so the versions are not
 * merged until one side follows the other.
 */
export class NamespaceConflict extends Error {
  constructor(
    readonly base: SnapshotModel,
    readonly ours: SnapshotModel,
    readonly theirs: SnapshotModel,
  ) {
    const name = (m: SnapshotModel) => (ours.namespace !== theirs.namespace ? m.namespace : m.model);
    super(`Both sides moved the model, ours to ${name(ours)} and theirs to ${name(theirs)}: move one to the other's namespace, then merge again`);
    this.name = 'NamespaceConflict';
  }
}

/** A count limit a snapshot breaks at a node. */
export interface CountFinding {
  /** The node, as an N-Triples term (`<iri>`, `_:label`). */
  focus: string;
  /** The property path's IRI, or `''` for a path that is not a single property. */
  path: string;
  /** The SHACL constraint component. */
  component: string;
  message: string;
}

/** Find count-limit results for these nodes (N-Triples terms) of a snapshot. */
export type CountCheck = (snapshot: readonly string[], focus: readonly string[]) => CountFinding[];

/** Options for {@link mergeSnapshots}. */
export interface MergeOptions {
  /** Which properties take one value; the built-in rules when absent. */
  singleValued?: SingleValued;
  /** Checks count limits; without it they are not looked for. */
  counts?: CountCheck;
}

const SIDES: readonly MergeSide[] = ['ours', 'theirs'];
const other = (side: MergeSide): MergeSide => (side === 'ours' ? 'theirs' : 'ours');

const RDF_TYPE = IRI.rdfType;
/**
 * The predicates by which a subject names something it cannot be without: a relationship its ends, a node its
 * element and its view, a reference the view it opens, a diagram line its relationship and its ends, whatever is in
 * an overlay that overlay, and a highlight the node or line it is laid over.
 */
const REQUIRES = new Set<string>([
  IRI.source,
  IRI.target,
  IRI.legacyRelSource,
  IRI.legacyRelTarget,
  IRI.archElement,
  IRI.archRelationship,
  IRI.referencesView,
  IRI.visView,
  IRI.visSource,
  IRI.visTarget,
  IRI.inOverlay,
  IRI.styleFor,
]);
/**
 * The predicates by which a diagram line names the cells of its route and its label, and a cell its point and the
 * next cell. Such a part belongs to one line, and the line cannot be without it.
 */
const LINE_PARTS = new Set<string>([IRI.points, IRI.rdfFirst, IRI.rdfRest, IRI.visLabel]);
/**
 * The predicates by which a subject names a part of itself: those of `LINE_PARTS`, a node or a diagram line its look,
 * a look what its label says, and a concept its custom properties, its further names, its pictures and its own looks.
 * Several subjects can share a part that is not a line's. The deletion of a concept takes the same parts (`cascade.ts`).
 */
const OWNS = new Set<string>([
  ...LINE_PARTS,
  IRI.visStyle,
  IRI.labelExpression,
  IRI.conceptStyle,
  IRI.skosxlAltLabel,
  IRI.prefVisNotation,
  IRI.altVisNotation,
  CUSTOM_PROPERTY,
  PAIR_VALUE,
]);
/** The predicates by which something drawn in a view names the concept it stands for, which the view then presents. */
const STANDS_FOR = new Set<string>([IRI.archElement, IRI.archRelationship, IRI.referencesView]);
const LINK_ENDS = new Set<string>([IRI.visSource, IRI.visTarget]);
/**
 * The predicates that say where something drawn belongs: a line's two ends, the overlay, and the node it is drawn
 * inside. They only make sense together: a line is in the overlay that an end is in, and a node is in the same
 * overlay as the node it is drawn inside.
 */
const PLACE = new Set<string>([IRI.visSource, IRI.visTarget, IRI.inOverlay, IRI.inNode]);
/**
 * The predicates of the lines that `ModelUnits` looks up by their object: those that hold a route's parts, and
 * `rdf:reifies`.
 */
const POINTING = new Set<string>(POINTING_PREDICATES);
const KIND_ORDER: readonly MergeConflictKind[] = ['deleted', 'placement', 'value', 'bounds', 'route', 'count'];
const COUNT_COMPONENTS = new Set(
  ['MinCount', 'MaxCount', 'QualifiedMinCount', 'QualifiedMaxCount'].map((c) => `${NAMESPACES.sh}${c}ConstraintComponent`),
);

/**
 * Merge `ours` and `theirs`, both made from `base`. All three are snapshots
 * ({@link snapshotOf}); so is the result.
 *
 * @throws NamespaceConflict when the sides moved the model to different namespaces.
 */
export function mergeSnapshots(
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
  options: MergeOptions = {},
): MergeResult {
  const o = new Set(ours);
  const t = new Set(theirs);
  if (sameSet(o, t)) return { merged: sortedOf(o), conflicts: [] };
  const b = new Set(base);
  if (sameSet(b, o)) return { merged: sortedOf(t), conflicts: [] };
  if (sameSet(b, t)) return { merged: sortedOf(o), conflicts: [] };
  const aligned = alignNamespaces(base, ours, theirs);
  if (aligned) return { ...mergeSnapshots(aligned.base, aligned.ours, aligned.theirs, options), moved: aligned.moved };
  const result = new ThreeWay(b, o, t, options).run();
  return { ...result, merged: settleEditProvenance(result.merged) };
}

const PROV_GENERATED_BY = NAMESPACES.prov + 'wasGeneratedBy';
const PROV_ENDED = NAMESPACES.prov + 'endedAtTime';
const PROV_ASSOCIATED = NAMESPACES.prov + 'wasAssociatedWith';

/**
 * The provenance of edits after a merge: a concept named by two editing activities — one each side — keeps the
 * one that ended later; then la-gram's activities no concept names go, and the people and la-gram versions no
 * remaining line names. A converter's run is not la-gram's, and stays (`model-manager/provenance.ts`).
 */
export function settleEditProvenance(lines: readonly string[]): string[] {
  const generatedBy = new Map<string, string[]>();
  const ended = new Map<string, string>();
  const associated = new Map<string, string[]>();
  for (const line of lines) {
    const p = predicateOf(line);
    if (p === PROV_GENERATED_BY) push(generatedBy, subjectOf(line), line);
    else if (p === PROV_ENDED) ended.set(subjectOf(line), parseLine(line).o);
    else if (p === PROV_ASSOCIATED) push(associated, subjectOf(line), parseLine(line).o);
  }
  const drop = new Set<string>();
  for (const named of generatedBy.values()) {
    if (named.length < 2) continue;
    const endOf = (line: string) => ended.get(parseLine(line).o) ?? '';
    const kept = named.reduce((a, b) => (endOf(b) > endOf(a) ? b : a));
    for (const line of named) if (line !== kept) drop.add(line);
  }
  if (drop.size === 0) return [...lines];
  const named = new Set([...generatedBy.values()].flat().filter((l) => !drop.has(l)).map((l) => parseLine(l).o));
  const laGram = (term: string) => term.startsWith(`<${LA_GRAM_HOME}`);
  const gone = new Set<string>();
  for (const [activity, agents] of associated) {
    if (!named.has(activity) && agents.some(laGram)) gone.add(activity);
  }
  let kept = lines.filter((l) => !drop.has(l) && !gone.has(subjectOf(l)));
  // People and la-gram versions only the dropped activities named.
  const stillNamed = new Set(kept.flatMap((l) => parseLine(l).refs));
  const orphans = new Set(
    [...gone].flatMap((a) => associated.get(a) ?? []).filter((agent) => !stillNamed.has(agent)),
  );
  if (orphans.size > 0) kept = kept.filter((l) => !orphans.has(subjectOf(l)));
  return kept;
}

/**
 * Returns the merged snapshot with one conflict resolved to one side's version.
 * The conflict's held lines leave, the chosen side's lines come in, and then
 * each plain triple that the conflict shares with another conflict is settled
 * ({@link settleSharedTriples}).
 *
 * A held line that the chosen side has as well stays as it is, so it does not
 * come back if the answer to another conflict took it away. Two conflicts can
 * have lines in common: when each side deleted one end of a relationship, the
 * relationship goes with either deletion.
 */
export function applyChoice(merged: readonly string[], conflict: MergeConflict, side: MergeSide): string[] {
  const result = new Set(merged);
  const held = new Set(conflict.held);
  const chosen = new Set(conflict.options[side]);
  for (const line of held) if (!chosen.has(line)) result.delete(line);
  for (const line of chosen) if (!held.has(line)) result.add(line);
  const shared = conflict.shared ?? [];
  if (shared.length > 0) {
    // Only the lines that reify one of the shared triples are read, so that a choice does not parse the whole model.
    const reifying = new Map<string, string[]>(shared.map((triple) => [tripleTermOf(triple), []]));
    for (const line of result) {
      if (!line.endsWith(')>> .')) continue;
      const { p, o } = parseLine(line);
      if (p === IRI.reifies) reifying.get(o)?.push(line);
    }
    const model = { has: (line: string) => result.has(line), pointingAt: (term: string) => reifying.get(term) ?? EMPTY };
    const { add, remove } = settleSharedTriples(model, conflict);
    for (const line of remove) result.delete(line);
    for (const line of add) result.add(line);
  }
  return sortedOf(result);
}

/**
 * Returns what to change in `model` so that each plain triple that `conflict`
 * shares with another conflict ({@link MergeConflict.shared}) is in the model
 * exactly while a relationship of the model reifies it: the triples to add and
 * the triples to remove, as lines. Returns two empty lists for a conflict that
 * shares no triple.
 *
 * This is for a caller that applies a choice's lines itself instead of calling
 * {@link applyChoice}, such as an editor that changes its store. Call it after
 * the lines of the choice are applied, with the model as it is then. A model
 * that is read from a store can answer `pointingAt` from its `rdf:reifies`
 * statements alone.
 *
 * An example. Ana deleted the flow Invoices and reconnected the flow Payments
 * to CRM. Ben made both flows servings from Billing to Portal. The merge
 * reports one conflict on each flow, and both conflicts share
 * `billing serves portal`, the triple of Ben's two servings. When Ana answers
 * the first conflict with her deletion, Payments is still a flow, so no serving
 * is left and this function returns the triple to remove. If she then takes
 * Ben's serving for Payments, the function returns the triple to add.
 */
export function settleSharedTriples(
  model: Pick<ModelLines, 'has' | 'pointingAt'>,
  conflict: MergeConflict,
): { add: string[]; remove: string[] } {
  const add: string[] = [];
  const remove: string[] = [];
  for (const triple of conflict.shared ?? []) {
    const reified = model.pointingAt(tripleTermOf(triple)).some((line) => predicateOf(line) === IRI.reifies);
    const present = model.has(triple);
    if (reified && !present) add.push(triple);
    else if (!reified && present) remove.push(triple);
  }
  return { add, remove };
}

/**
 * A file's model as a snapshot, read as opening the file reads it: by its
 * name's extension, every graph into the model. Its blank nodes are named by
 * the file alone ({@link quadsOfFile}), so that two readings of a file are one
 * snapshot, and two versions of it name alike what they label alike.
 */
export function snapshotOfText(text: string, fileName: string): string[] {
  return snapshotOf(quadsOfFile(text, detectFormat(null, fileName)));
}

/** What a blank node the file does not label is called while the file is read: no label has a colon. */
const UNLABELLED = ':';

/**
 * A file's quads with its blank nodes named by the file alone (KReq 5.4): one
 * the file labels by that label, one it does not — `[ … ]`, a list's cells, a
 * reifier — by a number in the order the file has them, `b1`, `b2`…, passing
 * over a name the file uses as a label.
 *
 * n3 names each parse's blank nodes apart — a number before every label, a
 * count that runs on for those without — so that two documents put into one
 * store never share a node. Two readings of one file then share none either:
 * compared, every blank node of the file was removed and added, and every
 * concept that names one changed. A snapshot stands alone, beside no other
 * document, so it can keep the file's names.
 *
 * Not for JSON-LD and RDF/XML: Oxigraph reads those, and gives every blank
 * node a name of its own at each reading, labelled or not.
 */
function quadsOfFile(text: string, format: AssetFormat): Quad[] {
  if (format === 'application/ld+json' || format === 'application/rdf+xml') return parseModelText(text, format);
  let unlabelled = 0;
  const factory = {
    ...DataFactory,
    // The parser gives a label for a node the file labels, and nothing for one it makes up.
    blankNode: (label?: string) => DataFactory.blankNode(label ?? `${UNLABELLED}${++unlabelled}`),
  };
  const quads = new N3Parser({ format, factory: factory as never, blankNodePrefix: '' }).parse(text) as unknown as Quad[];
  if (unlabelled === 0) return quads;

  const made = (term: Term): boolean => term.termType === 'BlankNode' && term.value.startsWith(UNLABELLED);
  const labels = new Set<string>();
  const note = (term: Term): void => {
    if (term.termType === 'BlankNode' && !made(term)) labels.add(term.value);
    else if (term.termType === 'Quad') {
      note(term.subject);
      note(term.object);
    }
  };
  for (const q of quads) {
    note(q.subject);
    note(q.object);
    note(q.graph);
  }
  // In the order the file has them, whichever a quad names first.
  const names: string[] = [];
  for (let next = 0; names.length < unlabelled; ) {
    do next++;
    while (labels.has(`b${next}`));
    names.push(`b${next}`);
  }
  const named = (term: Term): Term => {
    if (made(term)) return DataFactory.blankNode(names[Number(term.value.slice(UNLABELLED.length)) - 1]) as unknown as Term;
    if (term.termType !== 'Quad') return term;
    const subject = named(term.subject);
    const object = named(term.object);
    return subject === term.subject && object === term.object
      ? term
      : (DataFactory.quad(subject as never, term.predicate as never, object as never, term.graph as never) as unknown as Term);
  };
  return quads.map((q) => {
    const subject = named(q.subject);
    const object = named(q.object);
    const graph = named(q.graph);
    return subject === q.subject && object === q.object && graph === q.graph
      ? q
      : (DataFactory.quad(subject as never, q.predicate as never, object as never, graph as never) as unknown as Quad);
  });
}

/**
 * A {@link CountCheck} by the in-app SHACL validator: `shapes` against the
 * focus nodes, their triples, the triples pointing at them and the types of
 * what they name, with `context` — the class hierarchy and the types of
 * referenced metamodel resources, as validating the model is given them.
 */
export function shaclCountCheck(validator: RdfShaclValidator, shapes: Quad[], context: Quad[] = []): CountCheck {
  return (snapshot, focus) => {
    if (focus.length === 0 || shapes.length === 0) return [];
    const nodes = new Set(focus);
    const near: string[] = [];
    const named = new Set<string>();
    for (const line of snapshot) {
      const { s, refs } = parseLine(line);
      if (nodes.has(s)) {
        near.push(line);
        for (const ref of refs) named.add(ref);
      } else if (refs.some((r) => nodes.has(r))) near.push(line);
    }
    for (const line of snapshot) {
      const { s, p } = parseLine(line);
      if (p === RDF_TYPE && named.has(s) && !nodes.has(s)) near.push(line);
    }
    const data = new N3Store([...quadsOfSnapshot(near), ...context] as never[]);
    const report = validator.validateNodes(data, shapes, focus.map(termOf));
    const findings: CountFinding[] = [];
    for (const result of report.results) {
      const component = result.sourceConstraintComponent?.value ?? '';
      if (!COUNT_COMPONENTS.has(component)) continue;
      const value = result.focusNode.value;
      const path = result.resultPath.value;
      findings.push({
        focus: nodes.has(`_:${value}`) ? `_:${value}` : `<${value}>`,
        path: /^[a-z][a-z0-9+.-]*:/i.test(path) ? path : '',
        component,
        message: result.message,
      });
    }
    return findings;
  };
}

// ── A model moved to another namespace ────────────────────────────────────

const MODEL_TYPE = `<${IRI.Model}>`;
const VANN_URI = NAMESPACES.vann + 'preferredNamespaceUri';

/** The model a snapshot is of, and its namespace; `undefined` without exactly one `arch:Model`. */
export function snapshotModel(lines: readonly string[]): SnapshotModel | undefined {
  const models: string[] = [];
  const declared = new Map<string, string>();
  for (const line of lines) {
    const p = predicateOf(line);
    if (p === RDF_TYPE) {
      if (line.endsWith(` ${MODEL_TYPE} .`)) models.push(subjectOf(line));
    } else if (p === VANN_URI) {
      const s = subjectOf(line);
      const value = literalValue(parseLine(line).o)?.trim();
      // The first, as lines sort, when a model states more than one.
      if (value && !declared.has(s)) declared.set(s, value);
    }
  }
  if (models.length !== 1 || !models[0]!.startsWith('<')) return undefined;
  const model = iriOf(models[0]!);
  const uri = declared.get(models[0]!);
  return { model, namespace: uri ? ensureNamespace(uri) : derivedNamespace(model) };
}

/** Base and the sides, moved after the side that moved the model; `undefined` when neither did. */
function alignNamespaces(
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
): { base: string[]; ours: string[]; theirs: string[]; moved: NamespaceMove } | undefined {
  const b = snapshotModel(base);
  const o = snapshotModel(ours);
  const t = snapshotModel(theirs);
  if (!b || !o || !t) return undefined;
  // A move renames the model (`{to}model`). A namespace set without moving the IRIs only
  // changes where new ones are minted: its statement merges as any other value.
  const moved: Record<MergeSide, boolean> = { ours: o.model !== b.model, theirs: t.model !== b.model };
  if (!moved.ours && !moved.theirs) return undefined;
  if (moved.ours && moved.theirs && o.model !== t.model) throw new NamespaceConflict(b, o, t);
  const to = moved.ours ? o : t;
  const movers = SIDES.filter((side) => moved[side]).map((side) => (side === 'ours' ? ours : theirs));
  // What a mover still has, its move left alone: a vocabulary's term in the old namespace.
  const kept = new Set<string>();
  for (const lines of movers) {
    for (const line of lines) {
      const { s, p, refs } = parseLine(line);
      kept.add(iriOf(s));
      kept.add(p);
      for (const ref of refs) kept.add(iriOf(ref));
    }
  }
  const declaration = movers[0]!.filter((line) => predicateOf(line) === VANN_URI && subjectOf(line) === `<${to.model}>`);
  const move = (lines: readonly string[]) => moveLines(lines, b, to, kept, declaration);
  return {
    base: move(base),
    ours: moved.ours ? [...ours] : move(ours),
    theirs: moved.theirs ? [...theirs] : move(theirs),
    moved: { from: b.namespace, to: to.namespace, by: moved.ours && moved.theirs ? 'both' : moved.ours ? 'ours' : 'theirs' },
  };
}

/**
 * Lines moved from one model's namespace to another's, as moving the model in
 * la-gram moves them (`planNamespaceChange`): the model to its new IRI, every
 * other IRI under the old namespace — inside a triple term too — to the same
 * local part under the new one, unless it is `kept`; the model's
 * `vann:preferredNamespaceUri` replaced by `declaration`.
 */
function moveLines(
  lines: readonly string[],
  from: SnapshotModel,
  to: SnapshotModel,
  kept: ReadonlySet<string>,
  declaration: readonly string[],
): string[] {
  const renamed = (iri: string): string => {
    if (iri === from.model) return to.model;
    if (kept.has(iri) || !iri.startsWith(from.namespace) || iri.length === from.namespace.length) return iri;
    return `${to.namespace}${iri.slice(from.namespace.length)}`;
  };
  const term = (t: Term): Term => {
    if (t.termType === 'NamedNode') {
      const next = renamed(t.value);
      return next === t.value ? t : (DataFactory.namedNode(next) as unknown as Term);
    }
    if (t.termType === 'Quad') {
      const inner = t as unknown as Quad;
      return DataFactory.quad(term(inner.subject) as never, term(inner.predicate) as never, term(inner.object) as never) as unknown as Term;
    }
    return t;
  };
  const quads = quadsOfSnapshot(lines)
    .map((q) => DataFactory.quad(term(q.subject) as never, term(q.predicate) as never, term(q.object) as never) as unknown as Quad)
    .filter((q) => !(q.subject.value === to.model && q.predicate.value === VANN_URI));
  return sortedOf(new Set([...snapshotOf(quads), ...declaration]));
}

// ── The merge ─────────────────────────────────────────────────────────────

/**
 * A unit merged as a whole: one of the model's units (`rdf-engine/model-units.ts`), or a single value.
 * A single value marked `latest` that changed differently on each side takes the later value (`dcterms:modified`).
 */
type Unit = ModelUnit | { kind: 'value'; subject: string; predicate: string; language?: string; latest?: boolean };

/** A unit's lines in base and on each side. */
interface UnitContents {
  base: string[];
  ours: string[];
  theirs: string[];
}

/** A deletion kept for now, until the person decides. */
interface PendingDeletion {
  deletedBy: MergeSide;
  /** The deleted subjects kept. */
  subjects: string[];
  /** They, and what the other side hung on them. */
  scope: Set<string>;
}

const EMPTY: readonly string[] = [];

/** One version's lines, with its triples by subject. */
class Version {
  private index?: Map<string, string[]>;

  constructor(readonly lines: Set<string>) {}

  has(line: string): boolean {
    return this.lines.has(line);
  }

  of(subject: string): readonly string[] {
    return this.bySubject().get(subject) ?? EMPTY;
  }

  /** Returns the same lines as {@link of}. `ModelUnits` reads a version through a method of this name. */
  about(subject: string): readonly string[] {
    return this.of(subject);
  }

  hasSubject(subject: string): boolean {
    return this.bySubject().has(subject);
  }

  add(lines: Iterable<string>): void {
    for (const line of lines) {
      if (this.lines.has(line)) continue;
      this.lines.add(line);
      if (this.index) push(this.index, subjectOf(line), line);
    }
  }

  private bySubject(): Map<string, string[]> {
    if (!this.index) {
      this.index = new Map();
      for (const line of this.lines) push(this.index, subjectOf(line), line);
    }
    return this.index;
  }
}

class ThreeWay {
  private readonly rules: SingleValued;
  private readonly base: Version;
  private readonly side: Record<MergeSide, Version>;
  /** Each side's lines as given, before deletions were undone. */
  private readonly given: Record<MergeSide, Version>;
  private readonly added: Record<MergeSide, string[]>;
  private readonly removed: Record<MergeSide, Set<string>>;
  /** What each side deleted: the subjects that base has and the side has not. */
  private readonly deleted: Record<MergeSide, Set<string>> = { ours: new Set(), theirs: new Set() };
  /** Those of them that are kept until the person decides. */
  private readonly kept: Record<MergeSide, ReadonlySet<string>> = { ours: new Set(), theirs: new Set() };
  /** What owns a part in base, such as a list cell, a look or a custom property (by `OWNS`). */
  private readonly ownersInBase = new Map<string, Array<{ parent: string; via: string }>>();
  /** What {@link drawnInBase} returns, once it has been asked for. */
  private presentedByDrawing?: Set<string>;
  /**
   * The lines whose predicate is in `POINTING`, keyed by their object: those of base, then those that ours added,
   * then those that theirs added. `ModelUnits` reads them to find the diagram line that a part of a route belongs
   * to, and the relationship that reifies a triple.
   */
  private readonly pointing = new Map<string, string[]>();
  /**
   * The units of base, ours and theirs read together as one model, so that each version's lines are assigned to
   * units by what all three versions say. For example, a file edited by hand may have lost a relationship's
   * `rdf:reifies` line. The triple still counts for the relationship's connection in that version, because the
   * other versions say which relationship reifies it.
   */
  private readonly units: ModelUnits;
  private readonly lines = new Map<string, Line>();
  private readonly conflicts: MergeConflict[] = [];
  private merged = new Set<string>();

  constructor(
    base: Set<string>,
    ours: Set<string>,
    theirs: Set<string>,
    private readonly options: MergeOptions,
  ) {
    this.rules = options.singleValued ?? SingleValued.builtIn();
    this.base = new Version(base);
    this.given = { ours: new Version(ours), theirs: new Version(theirs) };
    this.side = { ours: new Version(new Set(ours)), theirs: new Version(new Set(theirs)) };
    const baseLines = [...base];
    const diff = { ours: diffSnapshots(baseLines, [...ours]), theirs: diffSnapshots(baseLines, [...theirs]) };
    this.added = { ours: diff.ours.added, theirs: diff.theirs.added };
    this.removed = { ours: new Set(diff.ours.removed), theirs: new Set(diff.theirs.removed) };
    const versions = [this.base, this.side.ours, this.side.theirs];
    this.units = new ModelUnits(
      {
        about: (subject) => versions.flatMap((version) => version.of(subject)),
        pointingAt: (object) => this.pointing.get(object) ?? EMPTY,
        has: (line) => versions.some((version) => version.has(line)),
      },
      (line) => this.parse(line),
    );
  }

  run(): MergeResult {
    this.readStructure();
    for (const side of SIDES) this.findDeleted(side);
    const named = { ours: this.namedDeletions('ours'), theirs: this.namedDeletions('theirs') };
    for (const side of SIDES) this.kept[side] = this.keptOf(side, named[side].flat());
    for (const side of SIDES) this.undoDeletions(side);
    const deletions = SIDES.flatMap((side) => this.pendingDeletions(side, named[side]));
    this.merged = new Set(this.base.lines);
    this.mergeChanges();
    this.presentWhatIsDrawn();
    this.recordDeletions(deletions);
    const placed = new Set<string>();
    this.placements(IRI.archElement, placed);
    this.placements(IRI.archRelationship, placed);
    if (this.options.counts) this.countLimits(this.options.counts);
    this.placePlainTriples();
    return { merged: sortedOf(this.merged), conflicts: this.conflicts.sort(byConflict) };
  }

  private parse(line: string): Line {
    let parsed = this.lines.get(line);
    if (!parsed) {
      parsed = parseLine(line);
      this.lines.set(line, parsed);
    }
    return parsed;
  }

  /** The subject and every node the object names. */
  private nodesOf(line: string): string[] {
    const { s, refs } = this.parse(line);
    return [s, ...refs];
  }

  /** Returns the parts of its subject that a line names, by the predicates in `OWNS`. */
  private partsIn(line: string): readonly string[] {
    const { s, p, refs } = this.parse(line);
    if (!OWNS.has(p)) return EMPTY;
    // The value of a custom property can also be a link to something else in the model, which is no part of it.
    return p === PAIR_VALUE ? refs.filter((ref) => isCustomPropertyValuePart(iriOf(s), nn(iriOf(ref)))) : refs;
  }

  /**
   * Returns the `arch:inView` lines of the concepts that something drawn stands for, given the lines about it: what a
   * view says it presents because this node or line is drawn in it. No version has the line of a reference that opens
   * the view it is drawn in, so callers look the lines up in a version.
   */
  private presenceOf(about: readonly string[]): string[] {
    const own = about.map((line) => this.parse(line));
    const concepts = own.filter(({ p }) => STANDS_FOR.has(p)).map(({ o }) => o);
    if (concepts.length === 0) return [];
    const views = own.filter(({ p }) => p === IRI.visView).map(({ o }) => o);
    return concepts.flatMap((concept) => views.map((view) => `${concept} <${IRI.inView}> ${view} .`));
  }

  /** Returns the `arch:inView` lines of all that the views of base draw, whether base has these lines or not. */
  private drawnInBase(): ReadonlySet<string> {
    if (!this.presentedByDrawing) {
      this.presentedByDrawing = new Set<string>();
      for (const line of this.base.lines) {
        if (!STANDS_FOR.has(predicateOf(line))) continue;
        for (const presence of this.presenceOf(this.base.of(subjectOf(line)))) this.presentedByDrawing.add(presence);
      }
    }
    return this.presentedByDrawing;
  }

  /** Returns the triple that an `rdf:reifies` line reifies, as a line. Returns `undefined` for any other line. */
  private reifiedTripleOf(line: string): string | undefined {
    const { p, refs } = this.parse(line);
    // A relationship's triple has three IRIs or blank nodes. A line's `refs` leave out a literal, so a triple
    // term with a literal object has two and is passed over.
    return p === IRI.reifies && refs.length === 3 ? `${refs[0]} ${refs[1]} ${refs[2]} .` : undefined;
  }

  /**
   * Records which subject owns each part in base, by the predicates in `OWNS`. Also indexes by their object the lines
   * that `ModelUnits` looks up that way, in base and in what either side added.
   */
  private readStructure(): void {
    const read = (lines: Iterable<string>, inBase: boolean) => {
      for (const line of lines) {
        const p = predicateOf(line);
        if (POINTING.has(p)) push(this.pointing, this.parse(line).o, line);
        if (!inBase) continue;
        for (const part of this.partsIn(line)) push(this.ownersInBase, part, { parent: subjectOf(line), via: p });
      }
    };
    read(this.base.lines, true);
    for (const side of SIDES) read(this.added[side], false);
  }

  // ── 1. Deleted concepts ──────────────────────────────────────────────

  /** Records what `side` deleted. */
  private findDeleted(side: MergeSide): void {
    const mine = this.side[side];
    const deleted = this.deleted[side];
    for (const line of this.removed[side]) {
      const s = subjectOf(line);
      if (mine.hasSubject(s) || deleted.has(s)) continue;
      // A cell or point of a route whose line is still there: the route merges as a whole.
      const link = this.units.routeOf(s);
      if (link && mine.hasSubject(link)) continue;
      deleted.add(s);
    }
  }

  /**
   * Returns the things deleted by `side` that the other side's additions name: a
   * list for each added line that names any.
   */
  private namedDeletions(side: MergeSide): string[][] {
    const deleted = this.deleted[side];
    if (deleted.size === 0) return [];
    const named: string[][] = [];
    for (const line of this.added[other(side)]) {
      if (this.side[side].has(line)) continue;
      const hit = this.namedWith(line, other(side)).filter((n) => deleted.has(n));
      if (hit.length > 0) named.push(hit);
    }
    return named;
  }

  /**
   * Undoes the deletions by `side` that the other side added to: puts back, on
   * `side`, the base triples of what is kept, so that the merge takes the other
   * side's version of it.
   */
  private undoDeletions(side: MergeSide): void {
    const kept = this.kept[side];
    if (kept.size === 0) return;
    const back = new Set<string>();
    for (const line of this.removed[side]) if (this.comesBack(side, line)) back.add(line);
    // A relationship that is kept comes back with the triple it reifies in base, where this side removed the
    // triple. The triple names the relationship's two ends and not the relationship, so the rule above passes
    // it over, and the relationship would be kept without its plain triple (KReq 4.2).
    for (const subject of kept) {
      for (const line of this.base.of(subject)) {
        const triple = this.reifiedTripleOf(line);
        if (triple && this.removed[side].has(triple)) back.add(triple);
      }
    }
    this.side[side].add(back);
    for (const line of back) this.removed[side].delete(line);
  }

  /**
   * Returns what each conflict over a deletion by `side` is about. The deletions of both sides are undone before, so
   * something that both sides deleted is in the other side's version here only if it comes back on both sides.
   * `named` are the kept subjects that the other side's additions name, a list for each addition.
   */
  private pendingDeletions(side: MergeSide, named: readonly string[][]): PendingDeletion[] {
    const kept = this.kept[side];
    if (kept.size === 0) return [];
    const theirs = this.side[other(side)];
    // One conflict per group of kept subjects that the other side's version connects (or one added line names
    // together).
    const groups = new UnionFind();
    for (const s of kept) {
      groups.add(s);
      for (const line of theirs.of(s)) for (const ref of this.parse(line).refs) if (kept.has(ref)) groups.union(s, ref);
    }
    for (const hit of named) for (const n of hit.slice(1)) groups.union(hit[0], n);
    // Kept relationships that reify one triple in the other side's version are one conflict (KD-50). That
    // version is the one the merged model keeps of them, and in it the triple stays or goes with all of them.
    // As a conflict each, the triple would depend on both answers.
    const firstReifier = new Map<string, string>();
    for (const s of kept) {
      for (const line of theirs.of(s)) {
        const { p, o } = this.parse(line);
        if (p !== IRI.reifies) continue;
        const first = firstReifier.get(o);
        if (first === undefined) firstReifier.set(o, s);
        else groups.union(first, s);
      }
    }
    // What the other side made goes with what it cannot be without: a relationship with the element at its end, a node
    // with its element, a note with its overlay, each with its own parts. If it needs two of the kept subjects, those
    // are one conflict, and so are two that the other side re-pointed one thing at, such as both ends of a line.
    const isNew = (s: string) => !this.base.hasSubject(s) && theirs.hasSubject(s);
    const needing = new Map<string, string>();
    // What has each new part. A picture that the other side gave to two elements goes only with both of them.
    const havingNew = new Map<string, string[]>();
    // What stands for a concept that is presented in a view only by the other side. The `arch:inView` stays or goes with
    // all that stands for the concept there, so in several conflicts it would depend on several answers.
    const presenting: Array<{ subject: string; presence: string }> = [];
    const drawn = new Set<string>(kept);
    for (const line of this.added[other(side)]) {
      for (const part of this.partsIn(line)) if (isNew(part)) push(havingNew, part, subjectOf(line));
      if (STANDS_FOR.has(predicateOf(line))) drawn.add(subjectOf(line));
    }
    for (const subject of drawn) {
      for (const presence of this.presenceOf(theirs.of(subject))) {
        if (theirs.has(presence) && !this.given[side].has(presence)) presenting.push({ subject, presence });
      }
    }
    for (let grew = true; grew; ) {
      grew = false;
      const firstToPresent = new Map<string, string>();
      for (const { subject, presence } of presenting) {
        if (!groups.has(subject)) continue;
        const first = firstToPresent.get(presence);
        if (first === undefined) firstToPresent.set(presence, subject);
        else grew = groups.union(first, subject) || grew;
      }
      for (const line of this.added[other(side)]) {
        const { s, p, refs } = this.parse(line);
        if (groups.has(s)) {
          for (const part of this.partsIn(line)) {
            if (havingNew.get(part)?.every((having) => groups.has(having))) grew = groups.union(s, part) || grew;
          }
        }
        for (const ref of refs) {
          if (!REQUIRES.has(p) || !groups.has(ref)) continue;
          const first = isNew(s) ? s : (needing.get(s) ?? ref);
          needing.set(s, first);
          grew = groups.union(first, ref) || grew;
        }
      }
    }
    return groups.sets().map((members) => ({
      deletedBy: side,
      // The concepts, not their parts (such as route cells and points, looks and custom properties).
      subjects: members.filter((s) => kept.has(s) && !(this.ownersInBase.get(s) ?? []).some((o) => kept.has(o.parent))).sort(),
      scope: new Set(members),
    }));
  }

  /**
   * Returns the nodes that `side` names with a line that it added. The two ends
   * of a diagram line are one change, so for a line that names one end these are
   * the nodes of both. If `side` moved one end, its version still needs the other.
   */
  private namedWith(line: string, side: MergeSide): string[] {
    const { s, p } = this.parse(line);
    if (!LINK_ENDS.has(p)) return this.nodesOf(line);
    return this.side[side].of(s).flatMap((l) => (LINK_ENDS.has(this.parse(l).p) ? this.nodesOf(l) : []));
  }

  /** Checks whether undoing the deletions of `side` puts back this line, which the side removed. */
  private comesBack(side: MergeSide, line: string): boolean {
    const kept = this.kept[side];
    const { s, p, refs } = this.parse(line);
    if (!kept.has(s) && !refs.some((n) => kept.has(n))) return false;
    // A view presents what it draws, so this comes back with the box or the line and not by itself
    // (`presentWhatIsDrawn`). A catalog or a matrix presents a concept that it does not draw.
    if (p === IRI.inView && this.drawnInBase().has(line)) return false;
    // A relationship's connection comes back whole, or not at all.
    const units = this.unitsOf(line);
    if (units.some((unit) => unit.kind === 'connection')) return units.some((unit) => kept.has(unit.subject));
    // Nothing comes back that names something that stays deleted.
    if ([s, ...refs].some((n) => this.deleted[side].has(n) && !kept.has(n))) return false;
    if (kept.has(s)) return true;
    // Any other line is about something that this side still has. It comes back if it went with the deletion, as the
    // `arch-vis:inNode` of a note inside a deleted box did. It does not if this side changed it before the deletion,
    // for example by moving the note out of a deleted overlay.
    if (this.deleted[other(side)].has(s) || REQUIRES.has(p)) return false;
    const mine = this.side[side];
    if (p === IRI.inNode) return sameList(this.placeIn(this.base, s).filter((l) => l !== line), this.placeIn(mine, s));
    return !units.some((unit) => unit.kind === 'value' && this.contentOf(unit, mine).length > 0);
  }

  /**
   * Returns the subjects deleted by `side` that are kept for now: `seeds`, which
   * the other side's additions name; what those need (`REQUIRES`: their element,
   * view, ends, overlay) and are made of (`OWNS`, both ways); and what was
   * deleted with them that needs them and can come back whole.
   *
   * Something that shares a part with others is kept with that part only if the
   * other side changed the part. So a picture that is kept with one element does
   * not bring back another element that had the same picture.
   *
   * What a subject needs is read in the other side's version, because that is
   * the version that is kept. So a note that the other side moved to another
   * overlay is kept without the overlay that was deleted. If the other side
   * deleted the subject as well, base has the only version of it.
   */
  private keptOf(side: MergeSide, seeds: readonly string[]): Set<string> {
    const deleted = this.deleted[side];
    const theirs = this.side[other(side)];
    const kept = new Set<string>();
    // Those of them that the other side changed, or a part of them, as the amount of a custom property.
    const changed = new Set<string>();
    const queue: string[] = [];
    const keep = (n: string, isChanged = false) => {
      if (!deleted.has(n) || (kept.has(n) && (!isChanged || changed.has(n)))) return;
      kept.add(n);
      if (isChanged || theirs.of(n).some((line) => !this.base.has(line))) changed.add(n);
      queue.push(n);
    };
    const needs = new Map<string, string[]>();
    const needsOf = (s: string) => {
      let list = needs.get(s);
      if (!list) {
        const version = theirs.hasSubject(s) ? theirs : this.base;
        list = version.of(s).flatMap((line) => (REQUIRES.has(this.parse(line).p) ? this.parse(line).refs : []));
        needs.set(s, list);
      }
      return list;
    };
    seeds.forEach((n) => keep(n));
    for (;;) {
      while (queue.length > 0) {
        const s = queue.pop() as string;
        needsOf(s).forEach((n) => keep(n));
        for (const line of this.base.of(s)) this.partsIn(line).forEach((part) => keep(part));
        for (const { parent, via } of this.ownersInBase.get(s) ?? []) {
          if (LINE_PARTS.has(via) || changed.has(s)) keep(parent, changed.has(s));
        }
      }
      let grew = false;
      for (const d of deleted) {
        if (kept.has(d)) continue;
        const list = needsOf(d);
        if (!list.some((n) => kept.has(n)) || !list.every((n) => !deleted.has(n) || kept.has(n))) continue;
        // Something that both sides deleted would come back as base has it. A line would then be in the overlay that
        // its note was in, so it stays deleted if the note is in another one now.
        if (!theirs.hasSubject(d) && list.some((n) => this.changedOverlay(n))) continue;
        // The line of a relationship that this side reconnected would lead between the elements that it left.
        if (this.drawsReconnected(d, side)) continue;
        keep(d);
        grew = true;
      }
      if (!grew) return kept;
    }
  }

  /** Checks whether either side moved something drawn into an overlay, out of it, or from one overlay to another. */
  private changedOverlay(subject: string): boolean {
    const overlayIn = (version: Version) => version.of(subject).filter((line) => this.parse(line).p === IRI.inOverlay);
    return SIDES.some((side) => this.given[side].hasSubject(subject) && !sameList(overlayIn(this.given[side]), overlayIn(this.base)));
  }

  /** Checks whether `subject` is the diagram line of a relationship that `side` has and connects to other ends than base. */
  private drawsReconnected(subject: string, side: MergeSide): boolean {
    const endsIn = (version: Version, relationship: string) =>
      version.of(relationship).filter((line) => RELATIONSHIP_ENDS.includes(this.parse(line).p)).sort();
    return this.base.of(subject).some((line) => {
      const { p, o } = this.parse(line);
      return p === IRI.archRelationship && this.given[side].hasSubject(o) && !sameList(endsIn(this.given[side], o), endsIn(this.base, o));
    });
  }

  /**
   * Puts back the `arch:inView` of each concept that one side took out of a view with its last box or line there, if
   * the merged model draws the concept in that view after all: the other side drew it there once more, or what the
   * side took off is kept.
   */
  private presentWhatIsDrawn(): void {
    for (const side of SIDES) {
      const theirs = this.side[other(side)];
      const drawn = new Set<string>(this.kept[side]);
      for (const line of this.added[other(side)]) if (STANDS_FOR.has(predicateOf(line))) drawn.add(subjectOf(line));
      for (const subject of drawn) {
        for (const presence of this.presenceOf(theirs.of(subject))) {
          if (!this.base.has(presence) || this.given[side].has(presence)) continue;
          // If the other side draws the concept there and has no `arch:inView` for it, that was its own choice.
          if (this.given[other(side)].has(presence) || !this.given[other(side)].hasSubject(subject)) this.merged.add(presence);
        }
      }
    }
  }

  /** Record the deletions kept for now, with their lines in the merged model and on each side. */
  private recordDeletions(deletions: PendingDeletion[]): void {
    if (deletions.length === 0) return;
    // Which deletions each node is in scope of; then one pass over each set of lines.
    const scopes = new Map<string, number[]>();
    deletions.forEach((deletion, i) => {
      for (const n of deletion.scope) push(scopes, n, i);
    });
    const touching = (lines: ReadonlySet<string>) => {
      const out = deletions.map(() => [] as string[]);
      // The relationships that reify each triple in these lines.
      const reifiers = new Map<string, string[]>();
      for (const line of lines) {
        const { s, p, refs } = parseLine(line);
        if (p === IRI.reifies && refs.length === 3) push(reifiers, `${refs[0]} ${refs[1]} ${refs[2]} .`, s);
        const own = scopes.get(s);
        const named = refs.flatMap((r) => scopes.get(r) ?? []);
        if (!own && named.length === 0) continue;
        for (const i of new Set([...(own ?? []), ...named])) out[i].push(line);
      }
      // A plain triple names a relationship's two ends and not the relationship, so the pass above gives it to a
      // deletion only when one of the ends is in the deletion's scope. It also goes with a deletion when every
      // relationship that reifies it in these lines is in the scope. If a relationship outside the scope reifies
      // it too, it stays whatever is chosen.
      for (const [triple, subjects] of reifiers) {
        if (!lines.has(triple)) continue;
        for (const i of scopes.get(subjects[0]) ?? []) {
          if (subjects.every((subject) => deletions[i].scope.has(subject))) out[i].push(triple);
        }
      }
      return out.map((list) => [...new Set(list)].sort());
    };
    const held = touching(this.merged);
    const given = { ours: touching(this.given.ours.lines), theirs: touching(this.given.theirs.lines) };
    const merged = new Version(this.merged);
    const presences = this.presencesOnlyIn(deletions);
    deletions.forEach(({ deletedBy, subjects, scope }, i) => {
      const about = subjects.filter((s) => held[i].some((line) => subjectOf(line) === s));
      if (about.length === 0) return;
      const keeping = new Set([...held[i], ...presences[i]]);
      const deleting = new Set(given[deletedBy][i]);
      // What the other side only re-pointed at something in the scope stays when that is deleted, and goes back to
      // where the deleting side has it: a note that was moved into the deleted overlay, a line or a relationship that
      // was reconnected to something deleted.
      for (const line of held[i]) {
        const { s, p, refs } = this.parse(line);
        if (scope.has(s) || !refs.some((n) => scope.has(n)) || this.given[deletedBy].has(line)) continue;
        const units: Unit[] = PLACE.has(p)
          ? [{ kind: 'ends', subject: s }]
          : p === IRI.referencesView
            ? [{ kind: 'value', subject: s, predicate: p }]
            : this.unitsOf(line);
        for (const unit of units) {
          for (const now of this.wholeOf(unit, merged)) keeping.add(now);
          for (const before of this.wholeOf(unit, this.given[deletedBy])) {
            // A node goes back into the node it was drawn inside only if the merged model still has that one.
            const container = this.parse(before).p === IRI.inNode ? this.parse(before).o : undefined;
            if (!container || merged.hasSubject(container)) deleting.add(before);
          }
          // A reference that opens its former view again: that view is presented again where the reference is drawn.
          if (p !== IRI.referencesView) continue;
          for (const presence of this.presenceOf(this.given[deletedBy].of(s))) {
            if (this.given[deletedBy].has(presence) && !merged.has(presence)) deleting.add(presence);
          }
        }
      }
      const lists = { kept: sortedOf(keeping), deleted: sortedOf(deleting) };
      this.conflicts.push({
        kind: 'deleted',
        subjects: about.map(iriOf),
        deletedBy,
        held: lists.kept,
        options: deletedBy === 'ours' ? { ours: lists.deleted, theirs: lists.kept } : { ours: lists.kept, theirs: lists.deleted },
      });
    });
  }

  /**
   * Returns, for each deletion, the `arch:inView` lines of the merged model that go if the deletion stands: those of
   * which everything that is drawn for them is in the deletion's scope, and that the deleting side does not have.
   */
  private presencesOnlyIn(deletions: readonly PendingDeletion[]): string[][] {
    const found = deletions.map(({ deletedBy, scope }) => {
      const kept = this.side[other(deletedBy)];
      const lines = [...scope].flatMap((s) => this.presenceOf(kept.of(s).filter((line) => this.merged.has(line))));
      return [...new Set(lines)].filter((line) => this.merged.has(line) && !this.given[deletedBy].has(line));
    });
    const asked = new Set(found.flat());
    if (asked.size === 0) return found;
    const concepts = new Set([...asked].map(subjectOf));
    const drawnFor = new Map<string, string[]>();
    for (const line of this.merged) {
      if (!STANDS_FOR.has(predicateOf(line))) continue;
      const { s, o } = this.parse(line);
      if (!concepts.has(o)) continue;
      const about = SIDES.flatMap((side) => this.side[side].of(s)).filter((l) => this.merged.has(l));
      for (const presence of new Set(this.presenceOf(about))) if (asked.has(presence)) push(drawnFor, presence, s);
    }
    return found.map((lines, i) => lines.filter((line) => drawnFor.get(line)?.every((s) => deletions[i].scope.has(s))));
  }

  /** Returns the lines of `version` that say where something drawn belongs (`PLACE`), sorted. */
  private placeIn(version: Version, subject: string): string[] {
    return version
      .of(subject)
      .filter((line) => PLACE.has(this.parse(line).p))
      .sort();
  }

  /**
   * Returns a unit's lines in `version`. For the ends of a diagram line, and for any other unit that is only a part
   * of where something drawn belongs, returns all that says where it belongs ({@link placeIn}).
   */
  private wholeOf(unit: Unit, version: Version): string[] {
    const placed = unit.kind === 'ends' || (unit.kind === 'value' && PLACE.has(unit.predicate));
    return placed ? this.placeIn(version, unit.subject) : this.contentOf(unit, version);
  }

  // ── 2–4. Units, single values, triples ───────────────────────────────

  private mergeChanges(): void {
    const units = new Map<string, Unit>();
    const changed = new Set<string>();
    for (const side of SIDES) {
      for (const line of this.added[side]) changed.add(line);
      for (const line of this.removed[side]) changed.add(line);
    }
    for (const line of changed) {
      const found = this.unitsOf(line);
      if (found.length > 0) {
        for (const unit of found) units.set(unitKey(unit), unit);
        continue;
      }
      const present = this.base.has(line)
        ? this.side.ours.has(line) && this.side.theirs.has(line)
        : this.side.ours.has(line) || this.side.theirs.has(line);
      if (present) this.merged.add(line);
      else this.merged.delete(line);
    }
    // A connection that shares a triple with a connection to merge is merged with it, whether it changed or not.
    // The base lines of the changed connection leave the merged model, the shared triple among them. Only the
    // merged lines of the other connection put the triple back for the relationship that still reifies it.
    const contents = new Map<string, UnitContents>();
    const queue = [...units.values()];
    for (let unit = queue.pop(); unit !== undefined; unit = queue.pop()) {
      if (unit.kind !== 'connection') continue;
      const content = this.contentsOf(unit);
      contents.set(unitKey(unit), content);
      for (const line of new Set([...content.base, ...content.ours, ...content.theirs])) {
        for (const sharing of this.units.unitsOf(line)) {
          const key = unitKey(sharing);
          if (units.has(key)) continue;
          units.set(key, sharing);
          queue.push(sharing);
        }
      }
    }
    // Two passes: every unit's base lines leave the merged model, and then every unit's merged lines come in.
    // If the units were applied one after another, a unit applied later would remove a shared triple that an
    // earlier unit had put in.
    const results = [...units.entries()].map(([key, unit]) => this.mergeUnit(unit, contents.get(key)));
    for (const { base } of results) for (const line of base) this.merged.delete(line);
    for (const { result } of results) for (const line of result) this.merged.add(line);
  }

  /**
   * Returns the units that a changed line merges in: the model's units that the line belongs to, or the single
   * value it is. Returns an empty list for a line that is merged on its own.
   */
  private unitsOf(line: string): Unit[] {
    const found = this.units.unitsOf(line);
    if (found.length > 0) return found;
    const { s, p, lang } = this.parse(line);
    if (!this.rules.mayLimit(p)) return [];
    const limit = this.rules.limitOf(p, () => this.typesOf(s));
    if (!limit) return [];
    return [
      {
        kind: 'value',
        subject: s,
        predicate: p,
        ...(limit === 'one-per-language' ? { language: lang } : {}),
        ...(limit === 'latest' ? { latest: true } : {}),
      },
    ];
  }

  /** A subject's types in any of the three versions. */
  private typesOf(subject: string): string[] {
    const types = new Set<string>();
    for (const version of [this.base, this.side.ours, this.side.theirs]) {
      for (const line of version.of(subject)) {
        const { p, o } = this.parse(line);
        if (p === RDF_TYPE && o.startsWith('<')) types.add(o.slice(1, -1));
      }
    }
    return [...types];
  }

  private contentOf(unit: Unit, version: Version): string[] {
    if (unit.kind !== 'value') return this.units.linesOf(unit, version);
    const { predicate, language } = unit;
    return version
      .of(unit.subject)
      .filter((line) => {
        const { p, lang } = this.parse(line);
        return p === predicate && (language === undefined || lang === language);
      })
      .sort();
  }

  private contentsOf(unit: Unit): UnitContents {
    return {
      base: this.contentOf(unit, this.base),
      ours: this.contentOf(unit, this.side.ours),
      theirs: this.contentOf(unit, this.side.theirs),
    };
  }

  /**
   * Checks whether `side` changed this unit so that it names something that the other side deleted and that is kept
   * for now, such as the overlay that `side` moved a note into. The conflict over that deletion then decides about
   * the unit as well, and until it is answered the merged model has the version of `side`.
   */
  private needsDeleted(unit: Unit, side: MergeSide): boolean {
    const kept = this.kept[other(side)];
    if (kept.size === 0) return false;
    return this.wholeOf(unit, this.side[side]).some((line) => !this.base.has(line) && this.namedWith(line, side).some((n) => kept.has(n)));
  }

  /**
   * Merges one unit. Returns the unit's lines in base, which leave the merged model, and its merged lines, which
   * come in. A unit that the two sides changed differently is recorded as a conflict, and its merged lines are
   * then those of base, unless base names something that one side deleted.
   */
  private mergeUnit(unit: Unit, content: UnitContents = this.contentsOf(unit)): { base: string[]; result: string[] } {
    const { base, ours, theirs } = content;
    const needing = SIDES.filter((side) => this.needsDeleted(unit, side));
    let result: string[];
    if (needing.length === 1) result = content[needing[0]];
    else if (sameList(ours, base)) result = theirs;
    else if (sameList(theirs, base) || sameList(ours, theirs)) result = ours;
    else if (unit.kind === 'value' && unit.latest) result = latestOf(ours) >= latestOf(theirs) ? ours : theirs;
    else {
      // Base's version may name something that one side deleted, such as the overlay that it had moved a note out of.
      // The merged model then has that side's version while the conflict is open. If both sides deleted it, the merged
      // model has the version that sorts first, so that it does not depend on which side is "ours".
      const deleting = SIDES.filter((side) => base.some((line) => this.nodesOf(line).some((n) => this.deleted[side].has(n))));
      const versions = deleting.map((side) => content[side]).sort((a, b) => (a.join() < b.join() ? -1 : 1));
      result = versions[0] ?? base;
      const predicate =
        unit.kind === 'value'
          ? unit.predicate
          : unit.kind === 'types'
            ? RDF_TYPE
            : unit.kind === 'connection'
              ? differingEnd(ours, theirs, RELATIONSHIP_ENDS, RDF_TYPE)
              : unit.kind === 'ends'
                ? differingEnd(ours, theirs, LINK_ENDS, IRI.visSource)
                : undefined;
      this.conflicts.push({
        kind: unit.kind === 'route' || unit.kind === 'bounds' ? unit.kind : 'value',
        subjects: [iriOf(unit.subject)],
        ...(predicate ? { predicate } : {}),
        ...(unit.kind === 'value' && unit.language !== undefined ? { language: unit.language } : {}),
        held: result,
        options: { ours, theirs },
      });
    }
    return { base, result };
  }

  // ── Two placements ───────────────────────────────────────────────────

  /**
   * Both sides placed the same concept in the same view anew (`via`: a node's
   * `arch-vis:archElement`, a link's `arch-vis:archRelationship`). Both are
   * kept, each with what its side drew at it; the conflict offers each alone.
   */
  private placements(via: string, placed: Set<string>): void {
    // By concept and view: the node or link each side added there ('' for more than one).
    const fresh: Record<MergeSide, Map<string, { concept: string; element: string }>> = { ours: new Map(), theirs: new Map() };
    for (const side of SIDES) {
      for (const line of this.added[side]) {
        const { s, p, refs } = this.parse(line);
        if (p !== via || this.base.hasSubject(s) || placed.has(s)) continue;
        const view = this.side[side].of(s).find((l) => this.parse(l).p === IRI.visView);
        if (!view) continue;
        const key = `${refs[0]} ${this.parse(view).o}`;
        const before = fresh[side].get(key);
        // A side that placed it twice did so itself; not the merge's doing.
        fresh[side].set(key, { concept: refs[0], element: before === undefined || before.element === s ? s : '' });
      }
    }
    for (const [key, { concept, element: ours }] of fresh.ours) {
      const theirs = fresh.theirs.get(key)?.element;
      if (!ours || !theirs || ours === theirs) continue;
      if (!this.merged.has(`${ours} <${via}> ${concept} .`) || !this.merged.has(`${theirs} <${via}> ${concept} .`)) continue;
      const options = { ours: this.drawnAt('ours', ours), theirs: this.drawnAt('theirs', theirs) };
      // Held: both, as merged — picking a side keeps that one alone.
      const held = [...new Set([...options.ours, ...options.theirs])].sort();
      for (const line of held) placed.add(subjectOf(line));
      this.conflicts.push({ kind: 'placement', subjects: [ours, theirs].map(iriOf).sort(), held, options });
    }
  }

  /**
   * What `side` drew at a node or link it added: the lines about it, its parts,
   * and the links it added that end at it (with their parts) — the lines
   * pointing at any of them, and the `arch:inView` it added for what they draw
   * there (`view-manager.ts` writes it with the node or link).
   */
  private drawnAt(side: MergeSide, element: string): string[] {
    const scope = new Set([element]);
    const isNew = (s: string) => !this.base.hasSubject(s) && this.side[side].hasSubject(s);
    for (let grew = true; grew; ) {
      grew = false;
      for (const line of this.added[side]) {
        const { s, p, refs } = this.parse(line);
        const reach = scope.has(s)
          ? this.partsIn(line).filter((r) => isNew(r) && !scope.has(r))
          : (LINK_ENDS.has(p) || p === IRI.styleFor) && isNew(s) && refs.some((r) => scope.has(r))
            ? [s]
            : [];
        for (const n of reach) scope.add(n);
        if (reach.length > 0) grew = true;
      }
    }
    // What they draw, and where: an `arch:inView` the side added for it goes with them.
    const shown = new Set<string>();
    for (const line of this.added[side]) {
      const { s, p, o } = this.parse(line);
      if (scope.has(s) && (p === IRI.archElement || p === IRI.archRelationship)) {
        const view = this.side[side].of(s).find((l) => this.parse(l).p === IRI.visView);
        if (view) shown.add(`${o} <${IRI.inView}> ${this.parse(view).o} .`);
      }
    }
    return this.added[side].filter((line) => shown.has(line) || this.nodesOf(line).some((n) => scope.has(n))).sort();
  }

  // ── Count limits ─────────────────────────────────────────────────────

  private countLimits(check: CountCheck): void {
    const touched = (side: MergeSide) => {
      const nodes = new Set<string>();
      for (const line of [...this.added[side], ...this.removed[side]]) for (const n of this.nodesOf(line)) nodes.add(n);
      return nodes;
    };
    const ours = touched('ours');
    const isSubject = (n: string) => [this.base, this.side.ours, this.side.theirs].some((v) => v.hasSubject(n));
    const focus = [...touched('theirs')].filter((n) => ours.has(n) && isSubject(n)).sort();
    if (focus.length === 0) return;
    const merged = sortedOf(this.merged);
    const found = check(merged, focus);
    if (found.length === 0) return;
    const key = (f: CountFinding) => `${f.focus} ${f.path} ${f.component}`;
    const alone = new Set([...check(sortedOf(this.given.ours.lines), focus), ...check(sortedOf(this.given.theirs.lines), focus)].map(key));
    const seen = new Set<string>();
    for (const finding of found) {
      const k = key(finding);
      if (alone.has(k) || seen.has(k)) continue;
      seen.add(k);
      const values = (lines: Iterable<string>) =>
        finding.path ? [...lines].filter((l) => subjectOf(l) === finding.focus && this.parse(l).p === finding.path).sort() : [];
      const candidates = [...this.base.of(finding.focus), ...this.side.ours.of(finding.focus), ...this.side.theirs.of(finding.focus)];
      this.conflicts.push({
        kind: 'count',
        subjects: [iriOf(finding.focus)],
        ...(finding.path ? { predicate: finding.path } : {}),
        message: finding.message,
        held: values(new Set(candidates.filter((l) => this.merged.has(l)))),
        options: { ours: values(this.side.ours.of(finding.focus)), theirs: values(this.side.theirs.of(finding.focus)) },
      });
    }
  }

  // ── Plain triples in the conflicts' lists ────────────────────────────

  /**
   * Decides which of each conflict's lists hold a plain triple that a relationship of the conflict reifies, and
   * names the plain triples that two conflicts share (KD-50).
   *
   * The model has a plain triple exactly while a relationship reifies it (KReq 4.2). So a conflict's lists may
   * hold a plain triple only if the answer to this conflict alone decides whether a relationship still reifies
   * it. For a plain triple that the merged model has, there are three cases:
   *
   * - A relationship whose connection is in no conflict reifies the triple in the merged model. The triple stays
   *   whatever is chosen, so it is in none of the conflict's lists.
   * - A relationship of another conflict reifies the triple in one of that conflict's two options. Whether the
   *   triple stays depends on both answers, so it is in none of the conflict's lists either. It is one of the
   *   `shared` triples, which are settled after each answer.
   * - Otherwise the triple is in `held` if a relationship of the conflict reifies it there, and in the option of
   *   each side whose version reifies it.
   *
   * A plain triple that the merged model does not have stays in each option that brings it.
   */
  private placePlainTriples(): void {
    /** Returns the relationships that reify each plain triple in a list of lines. */
    const reifiedIn = (lines: readonly string[]): Map<string, Set<string>> => {
      const found = new Map<string, Set<string>>();
      for (const line of lines) {
        const triple = this.reifiedTripleOf(line);
        if (!triple) continue;
        let subjects = found.get(triple);
        if (!subjects) found.set(triple, (subjects = new Set<string>()));
        subjects.add(this.parse(line).s);
      }
      return found;
    };
    const parts = this.conflicts.map((conflict) => {
      const held = reifiedIn(conflict.held);
      const options = { ours: reifiedIn(conflict.options.ours), theirs: reifiedIn(conflict.options.theirs) };
      // The relationships whose connection this conflict decides: those that reify a triple in one of its lists.
      const decides = new Set<string>();
      for (const found of [held, options.ours, options.theirs]) {
        for (const subjects of found.values()) for (const subject of subjects) decides.add(subject);
      }
      return { conflict, held, options, decides };
    });
    const decided = new Set<string>();
    for (const part of parts) for (const subject of part.decides) decided.add(subject);
    if (decided.size === 0) return;

    // For each plain triple, the conflicts with a relationship that reifies it: in one of the conflict's two
    // options, and in any of its three lists.
    const reifiedBy = new Map<string, Array<{ index: number; inOptions: Set<string>; inLists: Set<string> }>>();
    parts.forEach((part, index) => {
      for (const triple of new Set([...part.held.keys(), ...part.options.ours.keys(), ...part.options.theirs.keys()])) {
        const inOptions = new Set([...(part.options.ours.get(triple) ?? []), ...(part.options.theirs.get(triple) ?? [])]);
        const inLists = new Set([...inOptions, ...(part.held.get(triple) ?? [])]);
        push(reifiedBy, triple, { index, inOptions, inLists });
      }
    });
    const without = (list: string[], triple: string) => (list.includes(triple) ? list.filter((line) => line !== triple) : list);
    const withTriple = (list: string[], triple: string) => (list.includes(triple) ? list : [...list, triple].sort());

    for (const [triple, entries] of reifiedBy) {
      // Checks whether a conflict other than `index` reifies the triple, with a relationship that the conflict
      // `index` does not decide itself.
      const reifiedElsewhere = (index: number, where: 'inOptions' | 'inLists') =>
        entries.some((entry) => entry.index !== index && [...entry[where]].some((subject) => !parts[index].decides.has(subject)));
      const inMerged = this.merged.has(triple);
      const staysAnyway =
        inMerged &&
        (this.pointing.get(tripleTermOf(triple)) ?? EMPTY).some((line) => {
          if (!this.merged.has(line)) return false;
          const reifier = this.parse(line);
          return reifier.p === IRI.reifies && !decided.has(reifier.s);
        });
      for (const { index } of entries) {
        const part = parts[index];
        const { conflict } = part;
        if (reifiedElsewhere(index, 'inLists')) (conflict.shared ??= []).push(triple);
        if (!inMerged) continue;
        if (staysAnyway || reifiedElsewhere(index, 'inOptions')) {
          conflict.held = without(conflict.held, triple);
          conflict.options = { ours: without(conflict.options.ours, triple), theirs: without(conflict.options.theirs, triple) };
          continue;
        }
        if (part.held.has(triple)) conflict.held = withTriple(conflict.held, triple);
        for (const side of SIDES) {
          if (!part.options[side].has(triple)) continue;
          // For a deleted concept, the option of the side that kept it is what the merged model holds.
          const sideHasTriple =
            conflict.kind === 'deleted' ? side !== conflict.deletedBy || this.given[side].has(triple) : this.side[side].has(triple);
          if (sideHasTriple) conflict.options = { ...conflict.options, [side]: withTriple(conflict.options[side], triple) };
        }
      }
    }
    for (const { conflict } of parts) conflict.shared?.sort();
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────

function termOf(term: string): Term {
  return (term.startsWith('_:') ? DataFactory.blankNode(term.slice(2)) : DataFactory.namedNode(iriOf(term))) as unknown as Term;
}

/**
 * Snapshot lines back as quads, blank-node labels as they are — so they match
 * the quads of the store the snapshot was taken from.
 */
export function quadsOfSnapshot(lines: readonly string[]): Quad[] {
  if (lines.length === 0) return [];
  return new N3Parser({ format: 'N-Triples', blankNodePrefix: '' }).parse(lines.join('\n')) as unknown as Quad[];
}

/** A side's latest value: its greatest line — `xsd:dateTime`s in one form sort as they fall in time. */
function latestOf(lines: readonly string[]): string {
  return lines.reduce((max, line) => (line > max ? line : max), '');
}

const RELATIONSHIP_ENDS: readonly string[] = [IRI.source, IRI.target];

/**
 * Returns the first predicate of `ends` whose triples differ between two versions of a unit, such as `arch:target`
 * for a relationship's connection, or `arch-vis:source` for a diagram line's ends. Returns `otherwise` if the
 * versions differ in none of `ends`. For a relationship's connection, `otherwise` is `rdf:type`, so a difference
 * elsewhere in the connection, usually a change of type, is reported on its type.
 */
function differingEnd(a: readonly string[], b: readonly string[], ends: Iterable<string>, otherwise: string): string {
  const of = (lines: readonly string[], p: string) => lines.filter((l) => predicateOf(l) === p).join('\n');
  for (const p of ends) if (of(a, p) !== of(b, p)) return p;
  return otherwise;
}

function unitKey(unit: Unit): string {
  if (unit.kind !== 'value') return modelUnitKey(unit);
  return `value ${unit.subject} ${unit.predicate} ${unit.language ?? '*'}`;
}

/** Returns the triple term that names the triple a line states, as an `rdf:reifies` line has it for its object. */
function tripleTermOf(triple: string): string {
  return `<<( ${triple.slice(0, -2)} )>>`;
}

function byConflict(a: MergeConflict, b: MergeConflict): number {
  const key = (c: MergeConflict) => [c.subjects.join(' '), c.predicate ?? '', c.language ?? '', c.message ?? ''].join('\u0000');
  return KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const x of a) if (!b.has(x)) return false;
  return true;
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

function sortedOf(lines: Iterable<string>): string[] {
  return [...lines].sort();
}

/** Disjoint sets of strings. */
class UnionFind {
  private readonly parent = new Map<string, string>();

  add(x: string): void {
    if (!this.parent.has(x)) this.parent.set(x, x);
  }

  has(x: string): boolean {
    return this.parent.has(x);
  }

  find(x: string): string {
    this.add(x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root) as string;
    for (let n = x; n !== root; ) {
      const next = this.parent.get(n) as string;
      this.parent.set(n, root);
      n = next;
    }
    return root;
  }

  /** Joins the sets of `a` and `b`. Returns whether they were two sets. */
  union(a: string, b: string): boolean {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
    return true;
  }

  sets(): string[][] {
    const groups = new Map<string, string[]>();
    for (const x of this.parent.keys()) push(groups, this.find(x), x);
    return [...groups.values()];
  }
}
