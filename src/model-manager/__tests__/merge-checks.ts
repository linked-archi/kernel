/**
 * Checks that the tests of the three-way merge share.
 *
 * `relationshipFaults` is for models whose relationships share a plain triple
 * (KReq 4.2, KD-50). A model has a plain triple exactly while one of its
 * relationships reifies it. So a relationship without its plain triple is a
 * fault, and so is a plain triple that no relationship reifies. A merge can
 * also leave a relationship with a line missing, or with one line from each
 * side, so the check counts the lines that a relationship is written with as
 * well.
 *
 * `drawnFaults` and `placeFaults` are for what a model's diagrams draw: notes,
 * lines and highlights, in an overlay or not (KReq 4.28). `presenceFaults` is
 * for what a view says it presents. `partFaults` is for the resources that
 * belong to an element: its custom properties, its further names, its pictures
 * and its own looks.
 *
 * `mergedBothWays` and `answeredEveryWay` check what has to hold for every
 * merge, whichever side is ours and in whatever order its conflicts are
 * answered.
 */

import { expect } from 'vitest';
import { indexLines } from '../../rdf-engine/model-units.js';
import {
  applyChoice,
  mergeSnapshots,
  settleSharedTriples,
  type MergeConflict,
  type MergeResult,
  type MergeSide,
} from '../model-merge.js';
import { CUSTOM_PROPERTY, MONETARY_AMOUNT, PAIR_VALUE, PROPERTY_VALUE } from '../custom-properties.js';
import { parseLine } from '../snapshot-lines.js';
import { IRI } from '../vocabulary.js';

/**
 * The two predicates that a relationship class is written with: the plain
 * predicate from the source to the target, and the qualified predicate from
 * the source to the relationship.
 */
export interface WrittenWith {
  plain: string;
  qualified: string;
}

/**
 * Returns what is wrong with the relationships of a model, one sentence for
 * each fault. Returns an empty list for a model that is right.
 *
 * A relationship is right when it has one class, one source, one target, one
 * model, one name, one reified triple and one qualified predicate leading to
 * it. The reified triple and the qualified predicate have to be those of its
 * class and its ends, and the model has to have the triple. A plain triple is
 * right when a relationship reifies it.
 *
 * @param lines The model, as N-Triples lines.
 * @param classes The relationship classes that the model uses, by IRI. A
 *   relationship of another class is reported as a fault.
 */
export function relationshipFaults(lines: readonly string[], classes: Readonly<Record<string, WrittenWith>>): string[] {
  const parsed = lines.map((line) => ({ line, ...parseLine(line) }));
  const qualified = new Set(Object.values(classes).map((written) => written.qualified));
  const plain = new Set(Object.values(classes).map((written) => written.plain));
  const values = (subject: string, predicate: string) => parsed.filter((l) => l.s === subject && l.p === predicate).map((l) => l.o);

  // A relationship is anything with an end or a reified triple, and anything that a qualified predicate leads to.
  // The second part finds a relationship of which only the qualified predicate is left.
  const relationships = new Set<string>();
  for (const l of parsed) {
    if (l.p === IRI.source || l.p === IRI.target || l.p === IRI.reifies) relationships.add(l.s);
    if (qualified.has(l.p)) relationships.add(l.o);
  }

  const faults: string[] = [];
  for (const relationship of [...relationships].sort()) {
    const leading = parsed.filter((l) => l.o === relationship && qualified.has(l.p));
    const [types, sources, targets, models, names, reified] = [IRI.rdfType, IRI.source, IRI.target, IRI.inModel, IRI.prefLabel, IRI.reifies].map((p) =>
      values(relationship, p),
    );
    const counts = { types, sources, targets, models, names, 'reified triples': reified, 'qualified predicates': leading };
    const wrong = Object.entries(counts).filter(([, list]) => list.length !== 1);
    if (wrong.length > 0) {
      faults.push(`${relationship} has ${wrong.map(([what, list]) => `${list.length} ${what}`).join(', ')}`);
      continue;
    }
    const written = classes[types[0].slice(1, -1)];
    if (!written) {
      faults.push(`${relationship} has a class that the test does not know: ${types[0]}`);
      continue;
    }
    const triple = `${sources[0]} <${written.plain}> ${targets[0]}`;
    if (reified[0] !== `<<( ${triple} )>>` || leading[0].s !== sources[0] || leading[0].p !== written.qualified) {
      faults.push(`${relationship} has a reified triple or a qualified predicate that is not that of its class and its ends`);
    } else if (!lines.includes(`${triple} .`)) {
      faults.push(`${relationship} has no plain triple: ${triple} .`);
    }
  }

  const reifiedTerms = new Set(parsed.filter((l) => l.p === IRI.reifies).map((l) => l.o));
  for (const l of parsed) {
    if (plain.has(l.p) && !reifiedTerms.has(`<<( ${l.s} <${l.p}> ${l.o} )>>`)) faults.push(`no relationship reifies the plain triple: ${l.line}`);
  }
  return faults;
}

/** A model's lines by subject. Terms are as the lines write them: `<https://example.org/shop/billing>`. */
class Subjects {
  private readonly bySubject = new Map<string, Array<{ p: string; o: string }>>();

  constructor(lines: readonly string[]) {
    for (const { s, p, o } of lines.map(parseLine)) {
      const own = this.bySubject.get(s);
      if (own) own.push({ p, o });
      else this.bySubject.set(s, [{ p, o }]);
    }
  }

  all(): Iterable<[string, ReadonlyArray<{ p: string; o: string }>]> {
    return this.bySubject;
  }

  has(subject: string): boolean {
    return this.bySubject.has(subject);
  }

  values(subject: string, predicate: string): string[] {
    return (this.bySubject.get(subject) ?? []).filter((l) => l.p === predicate).map((l) => l.o);
  }

  isA(subject: string, type: string): boolean {
    return this.values(subject, IRI.rdfType).includes(`<${type}>`);
  }

  /** The nodes and lines that a diagram line leads from and to. */
  ends(line: string): string[] {
    return [...this.values(line, IRI.visSource), ...this.values(line, IRI.visTarget)];
  }
}

/** The predicates by which something drawn, or a relationship, names another subject of the model. */
const NAMING = new Set<string>([
  IRI.visView,
  IRI.archElement,
  IRI.archRelationship,
  IRI.visSource,
  IRI.visTarget,
  IRI.inNode,
  IRI.inOverlay,
  IRI.styleFor,
  IRI.referencesView,
  IRI.visStyle,
  IRI.conceptStyle,
  IRI.basedOn,
  IRI.visLabel,
  IRI.points,
  IRI.rdfFirst,
  IRI.rdfRest,
  IRI.source,
  IRI.target,
]);

/**
 * Returns what is wrong with the things that a model's diagrams draw, one
 * sentence for each fault. Returns an empty list for a model that is right.
 *
 * - Whatever is named is in the model, such as the ends of a line, the overlay
 *   that a note is in, or the box that a highlight is laid over.
 * - Nothing is left in pieces. Everything has a type, except the cells of a
 *   route. A route's cells and points belong to a line. A look belongs to a
 *   node, a line or a concept or to a style set, or it is the highlight of an
 *   overlay.
 * - Nothing is in more than one overlay, and a line has two ends.
 *
 * @param lines The model, as N-Triples lines.
 */
export function drawnFaults(lines: readonly string[]): string[] {
  const model = new Subjects(lines);
  const partsOfRoutes = new Set<string>();
  const looks = new Set<string>();
  for (const [, own] of model.all()) {
    for (const { p, o } of own) {
      if (p === IRI.points || p === IRI.rdfFirst || p === IRI.rdfRest) partsOfRoutes.add(o);
      if (p === IRI.visStyle || p === IRI.conceptStyle) looks.add(o);
    }
  }
  const faults: string[] = [];
  for (const [subject, own] of model.all()) {
    for (const { p, o } of own) {
      if (NAMING.has(p) && o !== `<${IRI.rdfNil}>` && !model.has(o)) faults.push(`${subject} names something that the model does not have: <${p}> ${o}`);
    }
    const isCell = own.some((l) => l.p === IRI.rdfRest);
    if (!isCell && model.values(subject, IRI.rdfType).length === 0) faults.push(`${subject} has no type`);
    if ((isCell || model.isA(subject, IRI.Point)) && !partsOfRoutes.has(subject)) faults.push(`${subject} is a part of a route that no line has`);
    const overlays = model.values(subject, IRI.inOverlay);
    if (overlays.length > 1) faults.push(`${subject} is in ${overlays.length} overlays`);
    if (model.isA(subject, IRI.Link) && model.ends(subject).length !== 2) faults.push(`${subject} is a line with ${model.ends(subject).length} ends`);
    if (model.isA(subject, IRI.Style) && !looks.has(subject) && model.values(subject, IRI.inStyleSet).length === 0) {
      if (overlays.length === 0 || model.values(subject, IRI.styleFor).length !== 1) faults.push(`${subject} is a look that nothing has`);
    }
  }
  return faults.sort();
}

/**
 * Returns what a model draws in the wrong overlay, one sentence for each fault:
 * a line that is not in the overlay that one of its ends is in, and a node that
 * is not in the same overlay as the node that it is drawn inside.
 *
 * `drawnFaults` leaves these out, because a merge without any conflict can end
 * so. One side draws a line from a note, and the other side moves the note to
 * another overlay. The line then stays in the first overlay.
 *
 * @param lines The model, as N-Triples lines.
 */
export function placeFaults(lines: readonly string[]): string[] {
  const model = new Subjects(lines);
  const overlayOf = (subject: string): string | undefined => model.values(subject, IRI.inOverlay)[0];
  const faults: string[] = [];
  for (const [subject] of model.all()) {
    for (const end of model.ends(subject)) {
      if (overlayOf(end) && overlayOf(end) !== overlayOf(subject)) faults.push(`${subject} is not in the overlay that its end is in: ${end}`);
    }
    for (const container of model.values(subject, IRI.inNode)) {
      if (overlayOf(container) !== overlayOf(subject)) faults.push(`${subject} is not in the overlay of the node that it is drawn inside: ${container}`);
    }
  }
  return faults.sort();
}

/** The predicates by which a subject has a part of its own, and the class of the part. */
const PARTS: ReadonlyArray<{ via: string; type: string }> = [
  { via: CUSTOM_PROPERTY, type: PROPERTY_VALUE },
  { via: PAIR_VALUE, type: MONETARY_AMOUNT },
  { via: IRI.skosxlAltLabel, type: IRI.skosxlLabel },
  { via: IRI.prefVisNotation, type: IRI.ImageObject },
  { via: IRI.altVisNotation, type: IRI.ImageObject },
  { via: IRI.labelExpression, type: IRI.LabelExpression },
];

/**
 * Returns what is wrong with the parts of a model's elements and boxes, one
 * sentence for each fault: a part that belongs to nothing, a part that is named
 * and is not in the model, and a part without a class. The parts are custom
 * properties and amounts, further names, pictures and label expressions. A look
 * that belongs to nothing is left to `drawnFaults`.
 *
 * It takes every IRI that these predicates name for a part, so the models may
 * not have a property whose value is a link, or a picture that is named by its
 * address alone.
 *
 * @param lines The model, as N-Triples lines.
 */
export function partFaults(lines: readonly string[]): string[] {
  const model = new Subjects(lines);
  const named = new Set<string>();
  const faults: string[] = [];
  for (const [subject, own] of model.all()) {
    for (const { p, o } of own) {
      if (o.startsWith('"') || (p !== IRI.conceptStyle && !PARTS.some(({ via }) => via === p))) continue;
      named.add(o);
      if (model.values(o, IRI.rdfType).length === 0) faults.push(`${subject} has a part that the model does not have: <${p}> ${o}`);
      if (model.values(subject, IRI.rdfType).length === 0) faults.push(`${subject} has a part and no type`);
    }
  }
  for (const [subject] of model.all()) {
    if (!named.has(subject) && PARTS.some(({ type }) => model.isA(subject, type))) faults.push(`${subject} is a part that nothing has`);
  }
  return faults.sort();
}

/** The predicates by which something drawn stands for a concept: an element, a relationship or another view. */
const STANDS_FOR: readonly string[] = [IRI.archElement, IRI.archRelationship, IRI.referencesView];

/**
 * Returns where a model's `arch:inView` differs from what its views draw, one
 * sentence for each fault: a concept that a view draws and does not present, and
 * a concept that a view presents and does not draw. A catalog or a matrix
 * presents concepts without drawing them, so every view has to be a diagram.
 *
 * @param lines The model, as N-Triples lines.
 */
export function presenceFaults(lines: readonly string[]): string[] {
  const model = new Subjects(lines);
  const drawn = new Set<string>();
  for (const [subject] of model.all()) {
    for (const concept of STANDS_FOR.flatMap((p) => model.values(subject, p))) {
      for (const view of model.values(subject, IRI.visView)) if (concept !== view) drawn.add(`${concept} <${IRI.inView}> ${view} .`);
    }
  }
  const presented = new Set(lines.filter((line) => parseLine(line).p === IRI.inView));
  return [
    ...[...drawn].filter((line) => !presented.has(line)).map((line) => `the view draws this and does not present it: ${line}`),
    ...[...presented].filter((line) => !drawn.has(line)).map((line) => `the view presents this and does not draw it: ${line}`),
  ].sort();
}

/**
 * Merges two versions of `base`. Checks that the merge with the sides swapped
 * gives the same model and the same conflicts, seen from the other side.
 */
export function mergedBothWays(
  base: readonly string[],
  ours: readonly string[],
  theirs: readonly string[],
  options?: Parameters<typeof mergeSnapshots>[3],
): MergeResult {
  const result = mergeSnapshots(base, ours, theirs, options);
  const swapped = mergeSnapshots(base, theirs, ours, options);
  const mirrored = swapped.conflicts.map((c) => ({
    ...c,
    ...(c.deletedBy ? { deletedBy: c.deletedBy === 'ours' ? 'theirs' : 'ours' } : {}),
    options: { ours: c.options.theirs, theirs: c.options.ours },
  }));
  const sorted = (conflicts: readonly unknown[]) => conflicts.map((c) => JSON.stringify(c)).sort();
  expect(swapped.merged).toEqual(result.merged);
  expect(sorted(mirrored)).toEqual(sorted(result.conflicts));
  return result;
}

/**
 * Returns a function that answers the conflicts of a merge as a caller does
 * that keeps the model itself and does not call `applyChoice`. An editor's list
 * of conflicts works so: the lines that the conflict holds now and the chosen
 * side lacks go out, the lines that the chosen side has and the conflict does
 * not hold come in, and then the lines of `settleSharedTriples`. A line that the
 * answer to another conflict took away does not come in.
 *
 * The returned function answers conflict `index` with `side`, also when the
 * conflict has an answer already, and returns the model's lines, sorted.
 */
function listsApplier(merged: readonly string[], conflicts: readonly MergeConflict[]): (index: number, side: MergeSide) => string[] {
  const model = new Set(merged);
  const holds = conflicts.map((conflict) => conflict.held);
  return (index, side) => {
    const chosen = conflicts[index].options[side];
    const takenAway = (line: string) => conflicts.some(({ held }, j) => j !== index && held.includes(line) && !holds[j].includes(line));
    for (const line of holds[index]) if (!chosen.includes(line)) model.delete(line);
    for (const line of chosen) if (!holds[index].includes(line) && !takenAway(line)) model.add(line);
    holds[index] = chosen;
    const { add, remove } = settleSharedTriples(indexLines(model), conflicts[index]);
    for (const line of remove) model.delete(line);
    for (const line of add) model.add(line);
    return [...model].sort();
  };
}

/**
 * Gives the conflicts of a merge every combination of answers, and returns the
 * model that each combination ends with, by its answers in the order of the
 * conflicts, such as `ours theirs`.
 *
 * It checks on the way what has to hold for every merge:
 *
 * - Each combination is given in the order of the conflicts and in the opposite
 *   order, and both end with the same model.
 * - `faultsOf` finds nothing in the model after any answer, so the model is
 *   right while other conflicts are still open.
 * - A caller that applies a conflict's lists itself and then the lines of
 *   `settleSharedTriples` has the same model as `applyChoice` gives, after each
 *   answer and after an answer is changed to the other side and back.
 */
export function answeredEveryWay(result: MergeResult, faultsOf: (lines: readonly string[]) => string[]): Map<string, string[]> {
  const { merged, conflicts } = result;
  const inOrder = conflicts.map((_, index) => index);
  const orders = conflicts.length > 1 ? [inOrder, [...inOrder].reverse()] : [inOrder];
  const ends = new Map<string, string[]>();
  for (let mask = 0; mask < 1 << conflicts.length; mask++) {
    const answers = conflicts.map((_, index): MergeSide => (mask & (1 << index) ? 'theirs' : 'ours'));
    const models = orders.map((order) => {
      let lines = [...merged];
      const answer = listsApplier(merged, conflicts);
      for (const index of order) {
        lines = applyChoice(lines, conflicts[index], answers[index]);
        expect(faultsOf(lines)).toEqual([]);
        expect(answer(index, answers[index])).toEqual(lines);
      }
      for (const index of order) {
        const other: MergeSide = answers[index] === 'ours' ? 'theirs' : 'ours';
        const changed = conflicts.reduce((model, conflict, j) => applyChoice(model, conflict, j === index ? other : answers[j]), [...merged]);
        expect(answer(index, other)).toEqual(changed);
        expect(answer(index, answers[index])).toEqual(lines);
      }
      return lines;
    });
    for (const model of models) expect(model).toEqual(models[0]);
    ends.set(answers.join(' '), models[0]);
  }
  return ends;
}
