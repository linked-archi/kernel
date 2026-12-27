/**
 * Checks that the tests of the three-way merge share, for models whose
 * relationships share a plain triple (KReq 4.2, KD-50).
 *
 * A model has a plain triple exactly while one of its relationships reifies it.
 * So a relationship without its plain triple is a fault, and so is a plain
 * triple that no relationship reifies. A merge can also leave a relationship
 * with a line missing, or with one line from each side, so the first check
 * counts the lines that a relationship is written with as well.
 */

import { expect } from 'vitest';
import { indexLines } from '../../rdf-engine/model-units.js';
import { applyChoice, settleSharedTriples, type MergeConflict, type MergeResult, type MergeSide } from '../model-merge.js';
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

/**
 * Returns a function that answers the conflicts of a merge as a caller does
 * that keeps the model itself and does not call `applyChoice`. An editor's list
 * of conflicts works so: the lines that the conflict holds now and the chosen
 * side lacks go out, the lines that the chosen side has and the conflict does
 * not hold come in, and then the lines of `settleSharedTriples`.
 *
 * The returned function answers conflict `index` with `side`, also when the
 * conflict has an answer already, and returns the model's lines, sorted.
 */
function listsApplier(merged: readonly string[], conflicts: readonly MergeConflict[]): (index: number, side: MergeSide) => string[] {
  const model = new Set(merged);
  const holds = conflicts.map((conflict) => conflict.held);
  return (index, side) => {
    const chosen = conflicts[index].options[side];
    for (const line of holds[index]) if (!chosen.includes(line)) model.delete(line);
    for (const line of chosen) if (!holds[index].includes(line)) model.add(line);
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
