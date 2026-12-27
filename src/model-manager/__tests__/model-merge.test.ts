/**
 * The three-way merge on a fixture per kind of conflict
 * (`src/__tests__/fixtures/merge/`): each starts from `model.trig` and lists
 * what each side added and removed.
 *
 * The last block, on relationships that share a plain triple, has no fixtures.
 * It builds each version with the managers.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { DataFactory, Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { diffSnapshots, snapshotOf } from '../version-history.js';
import {
  NamespaceConflict,
  applyChoice,
  mergeSnapshots,
  quadsOfSnapshot,
  settleSharedTriples,
  shaclCountCheck,
  snapshotModel,
  snapshotOfText,
  type MergeConflict,
  type MergeResult,
  type MergeSide,
} from '../model-merge.js';
import { RdfShaclValidator } from '../../rdf-engine/shacl-validator.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { indexLines } from '../../rdf-engine/model-units.js';
import { N3MetamodelLoader } from '../../metamodel-manager/metamodel-loader.js';
import { ModelIO } from '../../import-export/model-io.js';
import { OxigraphElementManager } from '../element-manager.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { modelQuads } from '../model-queries.js';
import { namespaceQuads, planNamespaceChange } from '../model-namespace.js';
import { parseLine } from '../snapshot-lines.js';
import { IRI, langLiteral, nn, triple } from '../vocabulary.js';
import { answeredEveryWay, relationshipFaults, type WrittenWith } from './merge-checks.js';

const M = 'https://example.org/m/';
const SKOS = 'http://www.w3.org/2004/02/skos/core#';
const ARCH = 'https://meta.linked.archi/core#';
const VIS = 'https://meta.linked.archi/core-vis#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const EX = 'https://example.org/vocab#';

const read = (name: string) => readFileSync(new URL(`../../__tests__/fixtures/merge/${name}`, import.meta.url), 'utf8');
const trig = (name: string) => new Parser({ format: 'TriG' }).parse(read(name)) as unknown as Quad[];
const MODEL = snapshotOf(trig('model.trig').filter((q) => q.graph.termType === 'DefaultGraph'));

interface Fixture {
  base: string[];
  ours: string[];
  theirs: string[];
  shapes: Quad[];
}

/** A fixture's three versions; a removal not in base, or an addition already there, is a mistake in it. */
function fixture(name: string): Fixture {
  const quads = trig(name);
  const graph = (g: string) => snapshotOf(quads.filter((q) => q.graph.value === `urn:${g}`));
  const base = [...new Set([...MODEL, ...graph('base-added')])].sort();
  const side = (which: string) => {
    const lines = new Set(base);
    for (const line of graph(`${which}-removed`)) {
      if (!lines.delete(line)) throw new Error(`${name}: ${which} removes what base does not have: ${line}`);
    }
    for (const line of graph(`${which}-added`)) {
      if (lines.has(line)) throw new Error(`${name}: ${which} adds what base has: ${line}`);
      lines.add(line);
    }
    return [...lines].sort();
  };
  return { base, ours: side('ours'), theirs: side('theirs'), shapes: quads.filter((q) => q.graph.value === 'urn:shapes') };
}

function merge(f: Fixture, options: Parameters<typeof mergeSnapshots>[3] = {}): MergeResult {
  return mergeSnapshots(f.base, f.ours, f.theirs, options);
}

/** Lines with `m:` IRIs shortened, for readable expectations. */
const short = (lines: readonly string[]) => lines.map((l) => l.split(M).join('m:'));
const has = (lines: readonly string[], text: string) => lines.some((l) => l.includes(text));

/** What base-less changes each side made, applied to base: the merge when nothing conflicts. */
function bothApplied(f: Fixture): string[] {
  const b = new Set(f.base);
  const out = new Set(f.base);
  for (const side of [f.ours, f.theirs]) {
    const s = new Set(side);
    for (const l of f.base) if (!s.has(l)) out.delete(l);
    for (const l of side) if (!b.has(l)) out.add(l);
  }
  return [...out].sort();
}

describe('changes that do not touch each other', () => {
  it('combine without a conflict: additions, removals, the same change on both sides once', () => {
    const f = fixture('clean.trig');
    const result = merge(f);
    expect(result.conflicts).toEqual([]);
    expect(result.merged).toEqual(bothApplied(f));
    expect(result.merged.filter((l) => l.includes('altLabel'))).toHaveLength(1);
  });

  it('the same model on both sides, or a side left as base, gives the other side', () => {
    const f = fixture('clean.trig');
    expect(mergeSnapshots(f.base, f.ours, f.ours)).toEqual({ merged: f.ours, conflicts: [] });
    expect(mergeSnapshots(f.base, f.base, f.theirs)).toEqual({ merged: f.theirs, conflicts: [] });
    expect(mergeSnapshots(f.base, f.ours, f.base)).toEqual({ merged: f.ours, conflicts: [] });
  });
});

describe('a single value changed differently on each side', () => {
  it('is a conflict per language; the merged model keeps base’s value', () => {
    const f = fixture('value.trig');
    const { merged, conflicts } = merge(f);
    const names = conflicts.filter((c) => c.predicate === `${SKOS}prefLabel`);
    expect(names).toHaveLength(1);
    expect(names[0]).toMatchObject({ kind: 'value', subjects: [`${M}billing`], language: 'en' });
    expect(short(names[0].held)).toEqual(['<m:billing> <http://www.w3.org/2004/02/skos/core#prefLabel> "Billing"@en .']);
    expect(short(names[0].options.ours)).toEqual(['<m:billing> <http://www.w3.org/2004/02/skos/core#prefLabel> "Invoicing"@en .']);
    expect(short(names[0].options.theirs)).toEqual(['<m:billing> <http://www.w3.org/2004/02/skos/core#prefLabel> "Accounts"@en .']);
    // Other languages, and the other side's names, merged.
    for (const name of ['"Billing"@en', '"Comptabilité"@fr', '"Abrechnung"@de', '"Web portal"@en', '"Portail"@fr']) expect(has(merged, name)).toBe(true);
    for (const name of ['"Invoicing"@en', '"Accounts"@en', '"Facturation"@fr', '"Portal"@en']) expect(has(merged, name)).toBe(false);
  });

  it('counts a value with a base direction in its language, so it conflicts with a value that the other side sets in that language', () => {
    // RDF 1.2 writes a base direction after the language (`"…"@ar--rtl`), and the language is still `ar`. So a
    // property that takes one value per language cannot keep a value with a direction beside another in `ar`.
    const withName = (...names: string[]) => [...MODEL, ...names.map((name) => `<${M}billing> <${SKOS}prefLabel> ${name} .`)].sort();
    const ours = withName('"Hisabat"@ar--rtl');
    const theirs = withName('"Madfuat"@ar');
    // Changed on both sides, by one of them to a value with a direction: one conflict, and base's value kept.
    const base = withName('"Fawtara"@ar');
    const changed = mergeSnapshots(base, ours, theirs);
    expect(changed.conflicts).toHaveLength(1);
    expect(changed.conflicts[0]).toMatchObject({ kind: 'value', subjects: [`${M}billing`], predicate: `${SKOS}prefLabel`, language: 'ar' });
    expect(changed.merged).toEqual(base);
    expect(applyChoice(changed.merged, changed.conflicts[0], 'ours')).toEqual(ours);
    // Added on both sides, by one of them with a direction: one conflict, not two values in `ar`.
    const added = mergeSnapshots(withName(), ours, theirs);
    expect(added.conflicts).toHaveLength(1);
    expect(added.merged).toEqual(withName());
  });

  it('a concept retyped differently on each side is a conflict over its types', () => {
    const { merged, conflicts } = merge(fixture('value.trig'));
    const types = conflicts.find((c) => c.predicate === `${RDF}type`);
    expect(types).toMatchObject({ kind: 'value', subjects: [`${M}crm`] });
    expect(has(merged, '<https://example.org/m/crm> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <https://meta.linked.archi/archimate4/onto#ApplicationComponent>')).toBe(true);
    expect(merged.filter((l) => l.startsWith(`<${M}crm> <${RDF}type>`))).toHaveLength(1);
  });

  it('the model’s dcterms:modified stamped on both sides is no conflict: the later one is kept', () => {
    const f = fixture('modified.trig');
    for (const result of [merge(f), mergeSnapshots(f.base, f.theirs, f.ours)]) {
      expect(result.conflicts).toEqual([]);
      expect(result.merged.filter((l) => l.includes('/terms/modified>'))).toEqual([
        '<https://example.org/m/model> <http://purl.org/dc/terms/modified> "2026-11-05T14:30:00.000Z"^^<http://www.w3.org/2001/XMLSchema#dateTime> .',
      ]);
    }
  });

  it('picking a side gives that side’s value', () => {
    const f = fixture('value.trig');
    const { merged, conflicts } = merge(f);
    const name = conflicts.find((c) => c.predicate === `${SKOS}prefLabel`) as MergeConflict;
    const picked = applyChoice(merged, name, 'theirs');
    expect(has(picked, '"Accounts"@en')).toBe(true);
    expect(has(picked, '"Billing"@en')).toBe(false);
  });

  it('a relationship retargeted differently is one conflict over its whole connection', () => {
    const f = fixture('ends.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'value', subjects: [`${M}serving`], predicate: `${ARCH}target` });
    // Base's connection, whole: end, reified triple, direct triple.
    const connection = merged.filter((l) => /m\/serving> <.*#(target|reifies)>|m\/billing> <.*#serves>/.test(l));
    expect(short(connection)).toEqual([
      '<m:billing> <https://meta.linked.archi/archimate4/onto#serves> <m:portal> .',
      '<m:serving> <http://www.w3.org/1999/02/22-rdf-syntax-ns#reifies> <<( <m:billing> <https://meta.linked.archi/archimate4/onto#serves> <m:portal> )>> .',
      '<m:serving> <https://meta.linked.archi/core#target> <m:portal> .',
    ]);
    const theirs = applyChoice(merged, conflicts[0], 'theirs');
    expect(theirs).toEqual(f.theirs);
  });
});

describe('a concept deleted on one side', () => {
  it('and renamed on the other: kept, with what was deleted along with it', () => {
    const f = fixture('deleted-renamed.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      kind: 'deleted',
      deletedBy: 'ours',
      subjects: [`${M}billing`, `${M}link-serving`, `${M}node-billing`, `${M}serving`],
    });
    // Theirs' version: Billing renamed, nothing lost.
    expect(merged).toEqual(f.theirs);
    expect(applyChoice(merged, conflicts[0], 'theirs')).toEqual(f.theirs);
    // Ours' option deletes it all again.
    expect(applyChoice(merged, conflicts[0], 'ours')).toEqual(f.ours);
  });

  it('and related to on the other: deleting removes the new relationship, not its other end', () => {
    const f = fixture('deleted-related.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'deleted', deletedBy: 'ours', subjects: [`${M}crm`] });
    expect(merged).toEqual(f.theirs);
    const deleted = applyChoice(merged, conflicts[0], 'ours');
    expect(deleted).toEqual(f.ours);
    expect(has(deleted, '<https://example.org/m/portal> <http://www.w3.org/2004/02/skos/core#prefLabel>')).toBe(true);
  });

  it('and placed on a diagram on the other: deleting removes the new node', () => {
    const f = fixture('deleted-placed.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts.map((c) => [c.kind, c.subjects])).toEqual([['deleted', [`${M}crm`]]]);
    expect(merged).toEqual(f.theirs);
    expect(applyChoice(merged, conflicts[0], 'ours')).toEqual(f.ours);
  });

  it('and filed in a folder on the other: the folder’s entry is a reference too', () => {
    const f = fixture('deleted-filed.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts.map((c) => [c.kind, c.subjects, c.deletedBy])).toEqual([['deleted', [`${M}crm`], 'ours']]);
    expect(merged).toEqual(f.theirs);
    expect(applyChoice(merged, conflicts[0], 'ours')).toEqual(f.ours);
  });

  it('the same conflict with the sides the other way round', () => {
    const f = fixture('deleted-related.trig');
    const { merged, conflicts } = mergeSnapshots(f.base, f.theirs, f.ours);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].deletedBy).toBe('theirs');
    expect(merged).toEqual(f.theirs);
    expect(applyChoice(merged, conflicts[0], 'theirs')).toEqual(f.ours);
  });

  it('deletions that agree are no conflict', () => {
    const f = fixture('deleted-agreed.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(f.ours);
  });
});

describe('a node’s bounds and a line’s route merge as a whole', () => {
  it('moved on one side and resized on the other: a conflict, base’s bounds kept', () => {
    const f = fixture('bounds.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'bounds', subjects: [`${M}node-billing`] });
    expect(conflicts[0].held).toHaveLength(4);
    const billing = (lines: readonly string[]) => short(lines.filter((l) => l.startsWith(`<${M}node-billing> `) && l.includes('bounds')));
    expect(billing(merged)).toEqual(billing(f.base));
    // Portal's node, moved by theirs only.
    expect(has(merged, '<https://example.org/m/node-portal> <https://meta.linked.archi/core-vis#bounds-y> "80"')).toBe(true);
    expect(billing(applyChoice(merged, conflicts[0], 'ours'))).toEqual(billing(f.ours));
  });

  it('rerouted on both sides: a conflict, base’s route kept — never a mix', () => {
    const f = fixture('route.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'route', subjects: [`${M}link-serving`] });
    expect(merged).toEqual(f.base);
    expect(applyChoice(merged, conflicts[0], 'ours')).toEqual(f.ours);
    expect(applyChoice(merged, conflicts[0], 'theirs')).toEqual(f.theirs);
  });

  it('rerouted on one side only: that route, while the other side changes something else', () => {
    const f = fixture('route.trig');
    const rename = (lines: string[]) =>
      lines.map((l) => (l.includes('"Portal"@en') ? l.replace('"Portal"@en', '"Web portal"@en') : l)).sort();
    const { merged, conflicts } = mergeSnapshots(f.base, f.theirs, rename(f.base));
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(rename(f.theirs));
  });
});

describe('a line’s ends merge as a whole', () => {
  it('reconnected at a different end on each side: one conflict over its ends, base’s ends kept, never one end from each', () => {
    const f = fixture('line-ends.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    // The conflict names the first end that differs, as a conflict over a relationship's connection does.
    expect(conflicts[0]).toMatchObject({ kind: 'value', subjects: [`${M}link-serving`], predicate: `${VIS}source` });
    expect(short(conflicts[0].held)).toEqual([
      '<m:link-serving> <https://meta.linked.archi/core-vis#source> <m:node-billing> .',
      '<m:link-serving> <https://meta.linked.archi/core-vis#target> <m:node-portal> .',
    ]);
    expect(merged).toEqual(f.base);
    expect(applyChoice(merged, conflicts[0], 'ours')).toEqual(f.ours);
    expect(applyChoice(merged, conflicts[0], 'theirs')).toEqual(f.theirs);
  });

  it('reconnected on one side only: that side’s ends, while the other side changes something else', () => {
    const f = fixture('line-ends.trig');
    const rename = (lines: string[]) =>
      lines.map((l) => (l.includes('"Portal"@en') ? l.replace('"Portal"@en', '"Web portal"@en') : l)).sort();
    const { merged, conflicts } = mergeSnapshots(f.base, f.ours, rename(f.base));
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(rename(f.ours));
  });

  it('a relationship retargeted on both sides with its line following it: two conflicts, its connection and its line’s ends', () => {
    const f = fixture('reconnected.trig');
    const { merged, conflicts } = merge(f);
    const found = conflicts.map((c) => ({ kind: c.kind, subjects: c.subjects, predicate: c.predicate }));
    expect(found).toHaveLength(2);
    expect(found).toEqual(
      expect.arrayContaining([
        { kind: 'value', subjects: [`${M}serving`], predicate: `${ARCH}target` },
        { kind: 'value', subjects: [`${M}link-serving`], predicate: `${VIS}target` },
      ]),
    );
    expect(merged).toEqual(f.base);
    // Each conflict is settled by its own choice, so the model of one side needs that side chosen in both.
    const chosen = (side: MergeSide) => conflicts.reduce((lines, conflict) => applyChoice(lines, conflict, side), merged);
    expect(chosen('ours')).toEqual(f.ours);
    expect(chosen('theirs')).toEqual(f.theirs);
  });
});

describe('the same element placed on a diagram by both sides', () => {
  it('keeps both nodes, each with what its side drew at it; the conflict offers each alone', () => {
    const f = fixture('placement.trig');
    const { merged, conflicts } = merge(f);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'placement', subjects: [`${M}node-crm-a`, `${M}node-crm-b`] });
    // An element may be placed twice in a view: both placements, and the line theirs drew at its own.
    expect(has(merged, '<https://example.org/m/node-crm-a>')).toBe(true);
    expect(has(merged, '<https://example.org/m/node-crm-b>')).toBe(true);
    expect(has(merged, '<https://example.org/m/link-flow> <https://meta.linked.archi/core-vis#source> <https://example.org/m/node-crm-b>')).toBe(true);
    expect(has(merged, '<https://example.org/m/flow> <https://meta.linked.archi/core#inView>')).toBe(true);
    expect(has(merged, '<https://example.org/m/crm> <https://meta.linked.archi/core#inView>')).toBe(true);
    // Mine alone: theirs' node goes, with its line — the relationship stays, not shown in the view without it.
    const mine = applyChoice(merged, conflicts[0], 'ours');
    expect(has(mine, '<https://example.org/m/node-crm-b>')).toBe(false);
    expect(has(mine, '<https://example.org/m/link-flow>')).toBe(false);
    expect(has(mine, '<https://example.org/m/flow> <https://meta.linked.archi/core#source>')).toBe(true);
    expect(has(mine, '<https://example.org/m/flow> <https://meta.linked.archi/core#inView>')).toBe(false);
    expect(has(mine, '<https://example.org/m/crm> <https://meta.linked.archi/core#inView>')).toBe(true);
    const theirs = applyChoice(merged, conflicts[0], 'theirs');
    expect(has(theirs, '<https://example.org/m/node-crm-a>')).toBe(false);
    expect(has(theirs, '<https://example.org/m/node-crm-b>')).toBe(true);
    expect(has(theirs, '<https://example.org/m/link-flow> <https://meta.linked.archi/core-vis#source> <https://example.org/m/node-crm-b>')).toBe(true);
    expect(has(theirs, '<https://example.org/m/flow> <https://meta.linked.archi/core#inView>')).toBe(true);
    expect(has(theirs, '<https://example.org/m/crm> <https://meta.linked.archi/core#inView>')).toBe(true);
  });

  it('keeps the same nodes whichever side is ours', () => {
    const f = fixture('placement.trig');
    expect(mergeSnapshots(f.base, f.theirs, f.ours).merged).toEqual(merge(f).merged);
  });
});

describe('count limits broken by the combination', () => {
  it('are found with the SHACL validator, where neither side alone breaks them', () => {
    const f = fixture('count.trig');
    const counts = shaclCountCheck(new RdfShaclValidator(), f.shapes);
    const { merged, conflicts } = merge(f, { counts });
    expect(conflicts.map((c) => [c.kind, c.subjects[0], c.predicate])).toEqual([
      ['count', `${M}billing`, `${EX}owner`],
      ['count', `${M}portal`, `${EX}steward`],
    ]);
    const [owners, stewards] = conflicts;
    expect(owners.held).toHaveLength(3);
    expect(stewards.held).toHaveLength(0);
    expect(merged.filter((l) => l.includes(`<${EX}owner>`))).toHaveLength(3);
    // Each side's values, to keep.
    expect(applyChoice(merged, owners, 'ours').filter((l) => l.includes(`<${EX}owner>`))).toHaveLength(2);
    expect(short(stewards.options.theirs)).toEqual(['<m:portal> <https://example.org/vocab#steward> <m:ann> .']);
  });

  it('are not looked for without a check', () => {
    expect(merge(fixture('count.trig')).conflicts).toEqual([]);
  });
});

describe('files', () => {
  it('a TriG file’s graphs are read into one model, as opening it does', () => {
    const trigText = `@prefix m: <${M}> .\n<${M}graph/model> { m:a m:p m:b . }\n<${M}graph/views> { m:n m:q m:a . }`;
    expect(snapshotOfText(trigText, 'shop.trig')).toEqual([`<${M}a> <${M}p> <${M}b> .`, `<${M}n> <${M}q> <${M}a> .`]);
  });

  describe('a file’s blank nodes are named by the file (KReq 5.4)', () => {
    const SCHEMA = 'https://schema.org/';
    /** A folder with two list entries the file labels, an address it does not, and a list. */
    const folder = (name = 'Billing', city = 'Ghent') => `@prefix m: <${M}> .
@prefix schema: <${SCHEMA}> .
m:folder schema:itemListElement _:first, _:second ; m:address [ m:city "${city}" ] ; m:order ( "a" "b" ) .
_:first schema:position 1 ; schema:item m:billing .
_:second schema:position 2 ; schema:item m:crm .
m:billing m:name "${name}" .
`;
    const blank = (lines: readonly string[]) => [...new Set(lines.flatMap((line) => line.match(/_:[^\s]+/g) ?? []))].sort();

    it('read twice, a file is one snapshot', () => {
      expect(snapshotOfText(folder(), 'shop.ttl')).toEqual(snapshotOfText(folder(), 'shop.ttl'));
    });

    it('a node the file labels keeps its label; one it does not is numbered in the file’s order', () => {
      const lines = snapshotOfText(folder(), 'shop.ttl');
      expect(blank(lines)).toEqual(['_:b1', '_:b2', '_:b3', '_:first', '_:second']);
      expect(lines).toContain(`<${M}folder> <${SCHEMA}itemListElement> _:first .`);
      expect(lines).toContain(`_:first <${SCHEMA}item> <${M}billing> .`);
      // The address, then the list's two cells.
      expect(lines).toContain(`<${M}folder> <${M}address> _:b1 .`);
      expect(lines).toContain(`_:b1 <${M}city> "Ghent" .`);
      expect(lines).toContain(`<${M}folder> <${M}order> _:b2 .`);
      expect(lines).toContain(`_:b2 <${RDF}rest> _:b3 .`);
    });

    it('a number the file uses as a label is passed over', () => {
      const text = `@prefix m: <${M}> .\n_:b1 m:name "labelled" .\n_:b3 m:name "labelled too" .\nm:a m:p [ m:name "first" ] , [ m:name "second" ] .`;
      const lines = snapshotOfText(text, 'shop.ttl');
      expect(lines).toContain(`_:b1 <${M}name> "labelled" .`);
      expect(lines).toContain(`_:b2 <${M}name> "first" .`);
      expect(lines).toContain(`_:b3 <${M}name> "labelled too" .`);
      expect(lines).toContain(`_:b4 <${M}name> "second" .`);
    });

    it('in TriG, N-Triples and N-Quads too; a node named in two graphs is one', () => {
      const trigText = `@prefix m: <${M}> .\n<${M}graph/model> { m:a m:p _:x , [ m:q "anonymous" ] . }\n<${M}graph/views> { _:x m:q "shared" . }`;
      expect(snapshotOfText(trigText, 'shop.trig')).toEqual([
        `<${M}a> <${M}p> _:b1 .`,
        `<${M}a> <${M}p> _:x .`,
        `_:b1 <${M}q> "anonymous" .`,
        `_:x <${M}q> "shared" .`,
      ]);
      const lines = [`<${M}a> <${M}p> _:x .`, `_:x <${M}q> "shared" .`];
      expect(snapshotOfText(lines.join('\n'), 'shop.nt')).toEqual(lines);
      expect(snapshotOfText(`<${M}a> <${M}p> _:x <${M}graph/model> .\n_:x <${M}q> "shared" <${M}graph/views> .`, 'shop.nq')).toEqual(lines);
    });

    it('a blank node inside a triple term is named as it is elsewhere', () => {
      const text = `@prefix m: <${M}> .\nm:r <${RDF}reifies> <<( m:a m:p [ m:q "made up" ] )>> .`;
      expect(snapshotOfText(text, 'shop.ttl')).toEqual([
        `<${M}r> <${RDF}reifies> <<( <${M}a> <${M}p> _:b1 )>> .`,
        `_:b1 <${M}q> "made up" .`,
      ]);
    });

    it('two versions of a file match where they name a node alike: a change elsewhere is that change alone', () => {
      const { added, removed } = diffSnapshots(snapshotOfText(folder(), 'shop.ttl'), snapshotOfText(folder('Invoicing'), 'shop.ttl'));
      expect(removed).toEqual([`<${M}billing> <${M}name> "Billing" .`]);
      expect(added).toEqual([`<${M}billing> <${M}name> "Invoicing" .`]);
    });

    it('three files merge by their names: a blank node neither side changed is there once', () => {
      const base = snapshotOfText(folder(), 'base.ttl');
      const ours = snapshotOfText(folder('Invoicing'), 'ours.ttl');
      const theirs = snapshotOfText(folder(), 'theirs.ttl').concat(`<${M}crm> <${M}name> "CRM" .`).sort();
      const { merged, conflicts } = mergeSnapshots(base, ours, theirs);
      expect(conflicts).toEqual([]);
      expect(merged.filter((l) => l.includes('"Ghent"'))).toHaveLength(1);
      expect(blank(merged)).toEqual(blank(base));
      expect(merged).toContain(`<${M}billing> <${M}name> "Invoicing" .`);
      expect(merged).toContain(`<${M}crm> <${M}name> "CRM" .`);
    });

    it('and a change to a blank node on one side is that side’s change', () => {
      const base = snapshotOfText(folder(), 'base.ttl');
      const ours = snapshotOfText(folder('Invoicing'), 'ours.ttl');
      const theirs = snapshotOfText(folder('Billing', 'Bruges'), 'theirs.ttl');
      const { merged } = mergeSnapshots(base, ours, theirs);
      expect(merged.filter((l) => l.includes(`<${M}city>`))).toEqual([`_:b1 <${M}city> "Bruges" .`]);
    });

    it('a node a version labels anew does not match: both copies are kept', () => {
      const text = (label: string, name: string) => `@prefix m: <${M}> .\nm:billing m:name "${name}" ; m:address _:${label} .\n_:${label} m:city "Ghent" .`;
      const base = snapshotOfText(text('address', 'Billing'), 'base.ttl');
      const ours = snapshotOfText(text('n1', 'Invoicing'), 'ours.ttl');
      const theirs = snapshotOfText(text('n2', 'Billing'), 'theirs.ttl');
      const { merged } = mergeSnapshots(base, ours, theirs);
      expect(merged.filter((l) => l.includes('"Ghent"'))).toEqual([`_:n1 <${M}city> "Ghent" .`, `_:n2 <${M}city> "Ghent" .`]);
    });

    it('nor does a file against the model a store holds, which names what it loads apart', async () => {
      const store = await OxigraphRdfStore.create();
      new ModelIO(store).load(folder(), 'shop.ttl');
      const held = snapshotOf(modelQuads(store));
      expect(blank(held)).toHaveLength(5);
      expect(blank(held).filter((name) => blank(snapshotOfText(folder(), 'shop.ttl')).includes(name))).toEqual([]);
    });

    it('JSON-LD and RDF/XML are read by Oxigraph, which names every blank node anew at each reading', () => {
      const text = JSON.stringify({ '@context': { m: M }, '@id': 'm:a', 'm:p': { '@id': '_:x', 'm:q': 'labelled' } });
      const once = snapshotOfText(text, 'shop.jsonld');
      expect(once).toHaveLength(2);
      expect(blank(once)).toHaveLength(1);
      expect(blank(snapshotOfText(text, 'shop.jsonld'))).not.toEqual(blank(once));
    });
  });
});

describe('a model moved to another namespace on one side (DD-41, scenario S7)', () => {
  const NEW = 'https://acme.com/ea/shop/';
  const OTHER = 'https://acme.com/ea/store/';
  const AM4 = 'https://meta.linked.archi/archimate4/onto#';
  const VIS = 'https://meta.linked.archi/core-vis#';
  const VANN = 'http://purl.org/vocab/vann/';
  const name = (iri: string, text: string) => `<${iri}> <${SKOS}prefLabel> "${text}"@en .`;
  /** `lines` with `remove` taken out — each must be there — and `add` put in. */
  const edited = (lines: readonly string[], remove: readonly string[], add: readonly string[] = []): string[] => {
    const out = new Set(lines);
    for (const line of remove) if (!out.delete(line)) throw new Error(`not there: ${line}`);
    for (const line of add) out.add(line);
    return [...out].sort();
  };
  /** A version moved into `to` as Model settings moves a model (`ModelSession.setNamespace`), beside a vocabulary. */
  const movedTo = (lines: readonly string[], to: string, vocabulary: readonly Quad[] = []): string[] => {
    const store = new OxigraphRdfStore();
    try {
      store.addQuads([...quadsOfSnapshot(lines), ...vocabulary]);
      const plan = planNamespaceChange(store, `${M}model`, M, to);
      store.removeQuads(plan.remove);
      store.addQuads([...plan.add, ...namespaceQuads(`${to}model`, to)]);
      return snapshotOf(modelQuads(store));
    } finally {
      store.dispose();
    }
  };
  const inOld = (lines: readonly string[]) => lines.filter((l) => l.includes(`<${M}`));
  const renamed = (lines: readonly string[], ns: string, iri: string, from: string, to: string) =>
    edited(lines, [name(`${ns}${iri}`, from)], [name(`${ns}${iri}`, to)]);

  it('reads the model and its namespace off a snapshot: stated, or derived from the model’s IRI', () => {
    expect(snapshotModel(MODEL)).toEqual({ model: `${M}model`, namespace: M });
    expect(snapshotModel(movedTo(MODEL, NEW))).toEqual({ model: `${NEW}model`, namespace: NEW });
    expect(snapshotModel(MODEL.filter((l) => !l.endsWith(`<${ARCH}Model> .`)))).toBeUndefined();
  });

  it('a rename on the other side lands in the new namespace, whichever side moved it', () => {
    const moved = movedTo(MODEL, NEW);
    const theirs = renamed(MODEL, M, 'billing', 'Billing', 'Invoicing');
    const expected = movedTo(theirs, NEW);

    const result = mergeSnapshots(MODEL, moved, theirs);
    expect(result).toEqual({ merged: expected, conflicts: [], moved: { from: M, to: NEW, by: 'ours' } });
    expect(result.merged).toContain(name(`${NEW}billing`, 'Invoicing'));
    expect(inOld(result.merged)).toEqual([]);
    expect(mergeSnapshots(MODEL, theirs, moved)).toEqual({ merged: expected, conflicts: [], moved: { from: M, to: NEW, by: 'theirs' } });
  });

  it('what the other side added and removed is moved too: an element related and drawn, triple term and all; a deletion', () => {
    const search = `${M}element/search`;
    const serving = `${M}relationship/search-serves-portal`;
    const node = `${M}view#node-search`;
    const crm = MODEL.filter((l) => l.startsWith(`<${M}crm> `) || l.endsWith(` <${M}crm> .`));
    const theirs = edited(MODEL, crm, [
      `<${search}> <${RDF}type> <${AM4}ApplicationComponent> .`,
      name(search, 'Search'),
      `<${search}> <${ARCH}inModel> <${M}model> .`,
      `<${search}> <${AM4}serves> <${M}portal> .`,
      `<${serving}> <${RDF}type> <${AM4}Serving> .`,
      `<${serving}> <${ARCH}source> <${search}> .`,
      `<${serving}> <${ARCH}target> <${M}portal> .`,
      `<${serving}> <${RDF}reifies> <<( <${search}> <${AM4}serves> <${M}portal> )>> .`,
      `<${node}> <${VIS}view> <${M}view> .`,
      `<${node}> <${VIS}archElement> <${search}> .`,
    ]);

    const { merged, conflicts } = mergeSnapshots(MODEL, movedTo(MODEL, NEW), theirs);
    expect(conflicts).toEqual([]);
    expect(merged).toEqual(movedTo(theirs, NEW));
    expect(merged).toContain(`<${NEW}relationship/search-serves-portal> <${RDF}reifies> <<( <${NEW}element/search> <${AM4}serves> <${NEW}portal> )>> .`);
    expect(merged).toContain(`<${NEW}view#node-search> <${VIS}view> <${NEW}view> .`);
    expect(merged.some((l) => l.includes(`<${NEW}crm>`))).toBe(false);
    expect(inOld(merged)).toEqual([]);
  });

  it('changes that met still conflict, held as base had them, in the new namespace', () => {
    const ours = renamed(movedTo(MODEL, NEW), NEW, 'billing', 'Billing', 'Invoicing');
    const theirs = renamed(MODEL, M, 'billing', 'Billing', 'Accounts');
    const { merged, conflicts } = mergeSnapshots(MODEL, ours, theirs);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({
      kind: 'value',
      subjects: [`${NEW}billing`],
      predicate: `${SKOS}prefLabel`,
      held: [name(`${NEW}billing`, 'Billing')],
      options: { ours: [name(`${NEW}billing`, 'Invoicing')], theirs: [name(`${NEW}billing`, 'Accounts')] },
    });
    expect(merged).toContain(name(`${NEW}billing`, 'Billing'));
    expect(inOld(merged)).toEqual([]);
  });

  it('a concept deleted after the move and renamed on the other side: the deletion conflict, in the new namespace', () => {
    const moved = movedTo(MODEL, NEW);
    const ours = edited(moved, moved.filter((l) => l.startsWith(`<${NEW}crm> `)));
    const theirs = renamed(MODEL, M, 'crm', 'CRM', 'Customers');
    const { conflicts } = mergeSnapshots(MODEL, ours, theirs);
    expect(conflicts.map((c) => [c.kind, c.subjects, c.deletedBy])).toEqual([['deleted', [`${NEW}crm`], 'ours']]);
  });

  it('moved alike on both sides: base is moved, and each side’s other change merges', () => {
    const ours = renamed(movedTo(MODEL, NEW), NEW, 'billing', 'Billing', 'Invoicing');
    const theirs = renamed(movedTo(MODEL, NEW), NEW, 'portal', 'Portal', 'Web portal');
    const result = mergeSnapshots(MODEL, ours, theirs);
    expect(result.conflicts).toEqual([]);
    expect(result.moved).toEqual({ from: M, to: NEW, by: 'both' });
    expect(result.merged).toEqual(movedTo(renamed(renamed(MODEL, M, 'billing', 'Billing', 'Invoicing'), M, 'portal', 'Portal', 'Web portal'), NEW));
  });

  it('moved to a namespace of its own on each side: not merged', () => {
    const ours = movedTo(MODEL, NEW);
    const theirs = renamed(movedTo(MODEL, OTHER), OTHER, 'billing', 'Billing', 'Accounts');
    expect(() => mergeSnapshots(MODEL, ours, theirs)).toThrow(NamespaceConflict);
    expect(() => mergeSnapshots(MODEL, ours, theirs)).toThrow(`ours to ${NEW} and theirs to ${OTHER}`);
  });

  it('a vocabulary’s term in the old namespace, which the move left alone, stays as it is on the other side', () => {
    const ownedBy = `${M}ownedBy`;
    const vocabulary = [
      DataFactory.quad(DataFactory.namedNode(ownedBy), DataFactory.namedNode(`${RDF}type`), DataFactory.namedNode('http://www.w3.org/2002/07/owl#ObjectProperty'), DataFactory.namedNode('urn:vocab')),
    ] as unknown as Quad[];
    const base = edited(MODEL, [], [`<${M}billing> <${ownedBy}> <${M}crm> .`]);
    const ours = movedTo(base, NEW, vocabulary);
    expect(ours).toContain(`<${NEW}billing> <${ownedBy}> <${NEW}crm> .`);
    const theirs = edited(base, [], [`<${M}portal> <${ownedBy}> <${M}crm> .`]);
    const { merged, conflicts } = mergeSnapshots(base, ours, theirs);
    expect(conflicts).toEqual([]);
    expect(merged).toContain(`<${NEW}portal> <${ownedBy}> <${NEW}crm> .`);
    expect(inOld(merged).every((l) => l.includes(`<${ownedBy}>`))).toBe(true);
  });

  it('a namespace set without moving the IRIs is merged as the statement it is: nothing is moved', () => {
    const declared = [`<${M}model> <${VANN}preferredNamespacePrefix> "m" .`, `<${M}model> <${VANN}preferredNamespaceUri> "${NEW}" .`];
    const ours = edited(MODEL, [], declared);
    const theirs = renamed(MODEL, M, 'billing', 'Billing', 'Invoicing');
    const result = mergeSnapshots(MODEL, ours, theirs);
    expect(result.moved).toBeUndefined();
    expect(result.merged).toEqual(edited(theirs, [], declared));
  });
});

/**
 * Relationships between the same two elements, which share one plain triple
 * (KReq 4.2, KD-50). Each version is built with the managers on the bundled
 * ArchiMate 4 metamodel, so it holds a relationship's lines as an editor writes
 * them.
 *
 * The model is a shop's: the application components Billing, Portal and CRM.
 * "Invoices" and "Payments" are relationships from Billing to Portal. While both
 * are flows, both reify the one plain triple `billing flowsTo portal`. Every case
 * checks one rule: a model has a plain triple exactly while one of its
 * relationships reifies it.
 */
describe('relationships that share a plain triple (KReq 4.2, KD-50)', () => {
  const SHOP = 'https://example.org/shop/';
  const AM4 = 'https://meta.linked.archi/archimate4/onto#';
  const [SHOP_MODEL, BILLING, PORTAL, CRM, CUSTOMERS, INVOICES, PAYMENTS, ORDERS, READS, WRITES] = [
    'model',
    'billing',
    'portal',
    'crm',
    'customers',
    'invoices',
    'payments',
    'orders',
    'reads',
    'writes',
  ].map((local) => `${SHOP}${local}`);
  const FLOW = `${AM4}Flow`;
  const SERVING = `${AM4}Serving`;
  const READ_ACCESS = `${AM4}ReadAccess`;
  const WRITE_ACCESS = `${AM4}WriteAccess`;
  /** The relationship classes of the cases, each with the two predicates that the managers write it with. */
  const CLASSES: Record<string, WrittenWith> = {
    [FLOW]: { plain: `${AM4}flowsTo`, qualified: `${AM4}qualifiedFlow` },
    [SERVING]: { plain: `${AM4}serves`, qualified: `${AM4}qualifiedServing` },
    [READ_ACCESS]: { plain: `${AM4}accesses`, qualified: `${AM4}qualifiedAccess` },
    [WRITE_ACCESS]: { plain: `${AM4}accesses`, qualified: `${AM4}qualifiedAccess` },
  };
  const faults = (lines: readonly string[]) => relationshipFaults(lines, CLASSES);

  // One store with the metamodel for the whole block. A version is built in it and read off as lines.
  let store: OxigraphRdfStore;
  let elements: OxigraphElementManager;
  let relationships: OxigraphRelationshipManager;
  beforeAll(async () => {
    store = new OxigraphRdfStore();
    await new N3MetamodelLoader(new N3TtlParser(), store).loadBundledMetamodel('archimate4');
    elements = new OxigraphElementManager(store);
    relationships = new OxigraphRelationshipManager(store);
  }, 30_000);
  afterAll(() => store.dispose());

  type Edit = () => void;
  /** Returns `from` with the edits made to it, as lines. */
  const version = (from: readonly string[], ...edits: Edit[]): string[] => {
    const before = modelQuads(store);
    if (before.length > 0) store.removeQuads(before);
    if (from.length > 0) store.addQuads(quadsOfSnapshot(from));
    for (const edit of edits) edit();
    return snapshotOf(modelQuads(store));
  };
  const draw =
    (iri: string, name: string, typeIri = FLOW, targetIri = PORTAL): Edit =>
    () =>
      void relationships.createQualifiedRelationship({ iri, typeIri, sourceIri: BILLING, targetIri, modelIri: SHOP_MODEL, label: name });
  const remove = (iri: string): Edit => () => relationships.deleteRelationship(iri);
  const retype = (iri: string, typeIri: string): Edit => () => void relationships.retypeRelationship(iri, typeIri);
  const reconnect = (iri: string, targetIri: string): Edit => () => void relationships.reconnectRelationship(iri, BILLING, targetIri);
  const rename =
    (iri: string, name: string): Edit =>
    () => {
      store.removeQuads(store.getQuads(nn(iri), nn(IRI.prefLabel)));
      store.addQuads([triple(nn(iri), nn(IRI.prefLabel), langLiteral(name))]);
    };
  /** Returns the shop's model: its components, and the relationships that `edits` draw. */
  const shop = (...edits: Edit[]): string[] =>
    version(
      [],
      () => {
        store.addQuads([triple(nn(SHOP_MODEL), nn(IRI.rdfType), nn(IRI.Model))]);
        for (const [iri, name] of [
          [BILLING, 'Billing'],
          [PORTAL, 'Portal'],
          [CRM, 'CRM'],
        ]) {
          elements.createElement(`${AM4}ApplicationComponent`, SHOP_MODEL, { iri, label: name });
        }
      },
      ...edits,
    );
  const twoFlows = () => shop(draw(INVOICES, 'Invoices'), draw(PAYMENTS, 'Payments'));

  /** Returns a line with each IRI shortened to its local name and without its final dot: `billing flowsTo portal`. */
  const brief = (line: string) => line.replace(/<[^<>\s]*[/#]([^<>\s/#]+)>/g, '$1').replace(/ \.$/, '');
  const briefly = (lines: readonly string[]) => lines.map(brief).sort();
  const isPlain = (line: string) => Object.values(CLASSES).some((written) => parseLine(line).p === written.plain);
  /** Returns the plain triples among `lines`, briefly. */
  const plain = (lines: readonly string[]) => briefly(lines.filter(isPlain));
  /** Returns the lines of the relationships among `lines`, and the plain triples, briefly. */
  const ofRelationships = (lines: readonly string[]) =>
    briefly(lines.filter((line) => isPlain(line) || [INVOICES, PAYMENTS, ORDERS].some((iri) => line.includes(`<${iri}>`))));
  /**
   * Returns what a model has between its elements: each relationship by its name, its class and its target, such as
   * `Invoices: Flow to portal`, and the plain triples.
   */
  const stateOf = (lines: readonly string[]) => {
    const parsed = lines.map(parseLine);
    const values = (subject: string, predicate: string) => parsed.filter((l) => l.s === subject && l.p === predicate).map((l) => brief(l.o));
    const relationshipsThere = [...new Set(parsed.filter((l) => l.p === IRI.source).map((l) => l.s))].map((subject) => {
      const names = values(subject, IRI.prefLabel).map((name) => name.replace(/^"(.*)"@en$/, '$1'));
      return `${names.join('+')}: ${values(subject, IRI.rdfType).join('+')} to ${values(subject, IRI.target).join('+')}`;
    });
    return { relationships: relationshipsThere.sort(), plain: plain(lines) };
  };
  /** Returns each conflict by what it is about, with the plain triples of its three lists and the ones it shares. */
  const conflictsOf = (result: MergeResult) =>
    result.conflicts.map((c) => ({
      about: `${c.kind}: ${c.subjects.map((subject) => brief(`<${subject}>`)).join(' and ')}${c.deletedBy ? `, by ${c.deletedBy}` : ''}`,
      held: plain(c.held),
      ours: plain(c.options.ours),
      theirs: plain(c.options.theirs),
      shared: briefly(c.shared ?? []),
    }));

  /** A conflict as the other side sees it. */
  const mirrored = (c: MergeConflict): MergeConflict => ({
    ...c,
    ...(c.deletedBy ? { deletedBy: c.deletedBy === 'ours' ? 'theirs' : 'ours' } : {}),
    options: { ours: c.options.theirs, theirs: c.options.ours },
  });
  const canonical = (conflicts: readonly MergeConflict[]) => conflicts.map((c) => JSON.stringify(c)).sort();

  /**
   * Merges two versions of `base`, and checks what holds for every case: none of the three versions has a fault, the
   * merged model has none while its conflicts are open, and the merge with the sides swapped gives the same model
   * and the same conflicts.
   */
  const mergeOf = (base: readonly string[], ours: readonly string[], theirs: readonly string[]): MergeResult => {
    for (const lines of [base, ours, theirs]) expect(faults(lines)).toEqual([]);
    const result = mergeSnapshots(base, ours, theirs);
    expect(faults(result.merged)).toEqual([]);
    const swapped = mergeSnapshots(base, theirs, ours);
    expect(swapped.merged).toEqual(result.merged);
    expect(canonical(swapped.conflicts.map(mirrored))).toEqual(canonical(result.conflicts));
    return result;
  };

  /**
   * Gives a merge's conflicts every combination of answers, with the checks of `answeredEveryWay`, and returns what
   * each combination ends with, by its answers in the order of the conflicts: `ours theirs`.
   */
  const outcomes = (result: MergeResult): Record<string, ReturnType<typeof stateOf>> =>
    Object.fromEntries([...answeredEveryWay(result, faults)].map(([answers, lines]) => [answers, stateOf(lines)]));

  it('two flows, one deleted on each side: no conflict, and the plain triple leaves with the second flow', () => {
    const base = twoFlows();
    const ours = version(base, remove(INVOICES));
    const theirs = version(base, remove(PAYMENTS));
    // Each side's own version keeps the plain triple, for the flow that it did not delete.
    expect(stateOf(ours)).toEqual({ relationships: ['Payments: Flow to portal'], plain: ['billing flowsTo portal'] });
    expect(stateOf(theirs)).toEqual({ relationships: ['Invoices: Flow to portal'], plain: ['billing flowsTo portal'] });
    const result = mergeOf(base, ours, theirs);
    expect(result.conflicts).toEqual([]);
    expect(stateOf(result.merged)).toEqual({ relationships: [], plain: [] });
  });

  it('a flow deleted on one side and a second flow drawn beside it on the other: no conflict, and the new flow has the plain triple', () => {
    const base = shop(draw(INVOICES, 'Invoices'));
    const result = mergeOf(base, version(base, remove(INVOICES)), version(base, draw(PAYMENTS, 'Payments')));
    expect(result.conflicts).toEqual([]);
    expect(stateOf(result.merged)).toEqual({ relationships: ['Payments: Flow to portal'], plain: ['billing flowsTo portal'] });
  });

  it('a flow deleted on one side and renamed on the other: one conflict, and the flow is kept with its plain triple', () => {
    const base = shop(draw(INVOICES, 'Invoices'));
    const result = mergeOf(base, version(base, remove(INVOICES)), version(base, rename(INVOICES, 'Invoices and reminders')));
    expect(stateOf(result.merged)).toEqual({ relationships: ['Invoices and reminders: Flow to portal'], plain: ['billing flowsTo portal'] });
    expect(conflictsOf(result)).toEqual([
      { about: 'deleted: invoices, by ours', held: ['billing flowsTo portal'], ours: [], theirs: ['billing flowsTo portal'], shared: [] },
    ]);
    // The conflict holds the whole flow as the other side has it, and deleting it takes all eight lines.
    const [conflict] = result.conflicts;
    expect(briefly(conflict.held)).toEqual([
      'billing flowsTo portal',
      'billing qualifiedFlow invoices',
      'invoices inModel model',
      'invoices prefLabel "Invoices and reminders"@en',
      'invoices reifies <<( billing flowsTo portal )>>',
      'invoices source billing',
      'invoices target portal',
      'invoices type Flow',
    ]);
    expect(conflict.options).toEqual({ ours: [], theirs: conflict.held });
    // A conflict that shares no plain triple with another conflict does not name any.
    expect(conflict).not.toHaveProperty('shared');
    expect(outcomes(result)).toEqual({
      ours: { relationships: [], plain: [] },
      theirs: { relationships: ['Invoices and reminders: Flow to portal'], plain: ['billing flowsTo portal'] },
    });
  });

  it('a flow deleted on one side and made a serving on the other: one conflict, on the serving with its plain triple', () => {
    const base = shop(draw(INVOICES, 'Invoices'));
    const result = mergeOf(base, version(base, remove(INVOICES)), version(base, retype(INVOICES, SERVING)));
    expect(stateOf(result.merged)).toEqual({ relationships: ['Invoices: Serving to portal'], plain: ['billing serves portal'] });
    expect(conflictsOf(result)).toEqual([
      { about: 'deleted: invoices, by ours', held: ['billing serves portal'], ours: [], theirs: ['billing serves portal'], shared: [] },
    ]);
    expect(outcomes(result)).toEqual({
      ours: { relationships: [], plain: [] },
      theirs: { relationships: ['Invoices: Serving to portal'], plain: ['billing serves portal'] },
    });
  });

  it('of two flows, one made a serving on one side and the other deleted on the other side: no conflict, and the flows’ plain triple leaves', () => {
    const base = twoFlows();
    const result = mergeOf(base, version(base, retype(INVOICES, SERVING)), version(base, remove(PAYMENTS)));
    expect(result.conflicts).toEqual([]);
    expect(stateOf(result.merged)).toEqual({ relationships: ['Invoices: Serving to portal'], plain: ['billing serves portal'] });
  });

  it('two flows deleted on one side and renamed on the other: one conflict for both, because they come back with one plain triple', () => {
    const base = twoFlows();
    const result = mergeOf(
      base,
      version(base, remove(INVOICES), remove(PAYMENTS)),
      version(base, rename(INVOICES, 'Invoices and reminders'), rename(PAYMENTS, 'Payments and refunds')),
    );
    const kept = { relationships: ['Invoices and reminders: Flow to portal', 'Payments and refunds: Flow to portal'], plain: ['billing flowsTo portal'] };
    expect(stateOf(result.merged)).toEqual(kept);
    expect(conflictsOf(result)).toEqual([
      { about: 'deleted: invoices and payments, by ours', held: ['billing flowsTo portal'], ours: [], theirs: ['billing flowsTo portal'], shared: [] },
    ]);
    // Seven lines for each flow, and their one plain triple.
    expect(result.conflicts[0].held).toHaveLength(15);
    expect(outcomes(result)).toEqual({ ours: { relationships: [], plain: [] }, theirs: kept });
  });

  it('each side deletes one of two flows and renames the other: two conflicts that share the plain triple', () => {
    const base = twoFlows();
    const result = mergeOf(
      base,
      version(base, remove(INVOICES), rename(PAYMENTS, 'Payments and refunds')),
      version(base, remove(PAYMENTS), rename(INVOICES, 'Invoices and reminders')),
    );
    expect(stateOf(result.merged)).toEqual({
      relationships: ['Invoices and reminders: Flow to portal', 'Payments and refunds: Flow to portal'],
      plain: ['billing flowsTo portal'],
    });
    // Neither conflict lists the plain triple. Whether it stays depends on both answers, so both name it as shared.
    expect(conflictsOf(result)).toEqual([
      { about: 'deleted: invoices, by ours', held: [], ours: [], theirs: [], shared: ['billing flowsTo portal'] },
      { about: 'deleted: payments, by theirs', held: [], ours: [], theirs: [], shared: ['billing flowsTo portal'] },
    ]);
    expect(outcomes(result)).toEqual({
      // Each side's own version: its deletion, and the flow that it renamed.
      'ours ours': { relationships: ['Payments and refunds: Flow to portal'], plain: ['billing flowsTo portal'] },
      'theirs theirs': { relationships: ['Invoices and reminders: Flow to portal'], plain: ['billing flowsTo portal'] },
      // Both flows deleted: the plain triple leaves with the second.
      'ours theirs': { relationships: [], plain: [] },
      // Both flows kept.
      'theirs ours': {
        relationships: ['Invoices and reminders: Flow to portal', 'Payments and refunds: Flow to portal'],
        plain: ['billing flowsTo portal'],
      },
    });
  });

  // The first flow by IRI and the second: the plain triple must not depend on which of the two is changed.
  for (const [changed, name, other] of [
    [INVOICES, 'Invoices', 'Payments'],
    [PAYMENTS, 'Payments', 'Invoices'],
  ]) {
    it(`of two flows, ${name} made a serving on one side and reconnected on the other: one conflict, and the other flow keeps the plain triple whatever is chosen`, () => {
      const base = twoFlows();
      const result = mergeOf(base, version(base, retype(changed, SERVING)), version(base, reconnect(changed, CRM)));
      expect(stateOf(result.merged)).toEqual({ relationships: ['Invoices: Flow to portal', 'Payments: Flow to portal'], plain: ['billing flowsTo portal'] });
      // The flows' plain triple is in none of the three lists, because the flow that nobody changed reifies it.
      expect(conflictsOf(result)).toEqual([
        { about: `value: ${name.toLowerCase()}`, held: [], ours: ['billing serves portal'], theirs: ['billing flowsTo crm'], shared: [] },
      ]);
      expect(outcomes(result)).toEqual({
        ours: { relationships: [`${name}: Serving to portal`, `${other}: Flow to portal`].sort(), plain: ['billing flowsTo portal', 'billing serves portal'] },
        theirs: { relationships: [`${name}: Flow to crm`, `${other}: Flow to portal`].sort(), plain: ['billing flowsTo crm', 'billing flowsTo portal'] },
      });
    });
  }

  it('a flow made a serving on one side and reconnected on the other, to where another flow leads already: the other flow’s plain triple is in no list', () => {
    const base = shop(draw(INVOICES, 'Invoices'), draw(ORDERS, 'Orders', FLOW, CRM));
    const result = mergeOf(base, version(base, retype(INVOICES, SERVING)), version(base, reconnect(INVOICES, CRM)));
    expect(stateOf(result.merged)).toEqual({
      relationships: ['Invoices: Flow to portal', 'Orders: Flow to crm'],
      plain: ['billing flowsTo crm', 'billing flowsTo portal'],
    });
    // `billing flowsTo crm` is the plain triple of the reconnected flow too, and stays for Orders whatever is chosen.
    expect(conflictsOf(result)).toEqual([
      { about: 'value: invoices', held: ['billing flowsTo portal'], ours: ['billing serves portal'], theirs: [], shared: [] },
    ]);
    expect(outcomes(result)).toEqual({
      ours: { relationships: ['Invoices: Serving to portal', 'Orders: Flow to crm'], plain: ['billing flowsTo crm', 'billing serves portal'] },
      theirs: { relationships: ['Invoices: Flow to crm', 'Orders: Flow to crm'], plain: ['billing flowsTo crm'] },
    });
  });

  it('two flows both made servings on one side and both reconnected on the other: two conflicts that share three plain triples', () => {
    const base = twoFlows();
    const result = mergeOf(
      base,
      version(base, retype(INVOICES, SERVING), retype(PAYMENTS, SERVING)),
      version(base, reconnect(INVOICES, CRM), reconnect(PAYMENTS, CRM)),
    );
    expect(stateOf(result.merged)).toEqual({ relationships: ['Invoices: Flow to portal', 'Payments: Flow to portal'], plain: ['billing flowsTo portal'] });
    const lists = { held: ['billing flowsTo portal'], ours: ['billing serves portal'], theirs: ['billing flowsTo crm'] };
    const shared = ['billing flowsTo crm', 'billing flowsTo portal', 'billing serves portal'];
    expect(conflictsOf(result)).toEqual([
      { about: 'value: invoices', ...lists, shared },
      { about: 'value: payments', ...lists, shared },
    ]);
    expect(outcomes(result)).toEqual({
      'ours ours': { relationships: ['Invoices: Serving to portal', 'Payments: Serving to portal'], plain: ['billing serves portal'] },
      'theirs theirs': { relationships: ['Invoices: Flow to crm', 'Payments: Flow to crm'], plain: ['billing flowsTo crm'] },
      // One side's version of each: each relationship has the plain triple of its own class and target.
      'ours theirs': { relationships: ['Invoices: Serving to portal', 'Payments: Flow to crm'], plain: ['billing flowsTo crm', 'billing serves portal'] },
      'theirs ours': { relationships: ['Invoices: Flow to crm', 'Payments: Serving to portal'], plain: ['billing flowsTo crm', 'billing serves portal'] },
    });
  });

  // Again for the first flow by IRI and for the second.
  for (const [deleted, deletedName, longer, changed, changedName] of [
    [PAYMENTS, 'Payments', 'Payments and refunds', INVOICES, 'Invoices'],
    [INVOICES, 'Invoices', 'Invoices and reminders', PAYMENTS, 'Payments'],
  ]) {
    it(`one side deletes ${deletedName} and makes ${changedName} a serving, the other renames ${deletedName} and reconnects ${changedName}: two conflicts, right after every answer`, () => {
      const base = twoFlows();
      const result = mergeOf(
        base,
        version(base, remove(deleted), retype(changed, SERVING)),
        version(base, rename(deleted, longer), reconnect(changed, CRM)),
      );
      expect(stateOf(result.merged)).toEqual({
        relationships: [`${longer}: Flow to portal`, `${changedName}: Flow to portal`].sort(),
        plain: ['billing flowsTo portal'],
      });
      // The kept flow's conflict decides the flows' plain triple with the other conflict, so the other one lists none.
      expect(conflictsOf(result)).toEqual([
        {
          about: `deleted: ${deletedName.toLowerCase()}, by ours`,
          held: ['billing flowsTo portal'],
          ours: [],
          theirs: ['billing flowsTo portal'],
          shared: ['billing flowsTo portal'],
        },
        {
          about: `value: ${changedName.toLowerCase()}`,
          held: [],
          ours: ['billing serves portal'],
          theirs: ['billing flowsTo crm'],
          shared: ['billing flowsTo portal'],
        },
      ]);
      expect(outcomes(result)).toEqual({
        'ours ours': { relationships: [`${changedName}: Serving to portal`], plain: ['billing serves portal'] },
        'ours theirs': { relationships: [`${changedName}: Flow to crm`], plain: ['billing flowsTo crm'] },
        'theirs ours': {
          relationships: [`${longer}: Flow to portal`, `${changedName}: Serving to portal`].sort(),
          plain: ['billing flowsTo portal', 'billing serves portal'],
        },
        'theirs theirs': {
          relationships: [`${longer}: Flow to portal`, `${changedName}: Flow to crm`].sort(),
          plain: ['billing flowsTo crm', 'billing flowsTo portal'],
        },
      });
    });
  }

  it('a flow and a serving deleted on one side; on the other the flow made a serving and the serving renamed: one conflict for both', () => {
    const base = shop(draw(INVOICES, 'Invoices'), draw(PAYMENTS, 'Payments', SERVING));
    const result = mergeOf(
      base,
      version(base, remove(INVOICES), remove(PAYMENTS)),
      version(base, retype(INVOICES, SERVING), rename(PAYMENTS, 'Payments and refunds')),
    );
    // In the other side's version both are servings to Portal, with one plain triple.
    const kept = { relationships: ['Invoices: Serving to portal', 'Payments and refunds: Serving to portal'], plain: ['billing serves portal'] };
    expect(stateOf(result.merged)).toEqual(kept);
    expect(conflictsOf(result)).toEqual([
      { about: 'deleted: invoices and payments, by ours', held: ['billing serves portal'], ours: [], theirs: ['billing serves portal'], shared: [] },
    ]);
    expect(outcomes(result)).toEqual({ ours: { relationships: [], plain: [] }, theirs: kept });
  });

  it('two flows deleted on one side; on the other one made a serving and the other renamed: two conflicts, each with its own plain triple', () => {
    const base = twoFlows();
    const result = mergeOf(
      base,
      version(base, remove(INVOICES), remove(PAYMENTS)),
      version(base, retype(INVOICES, SERVING), rename(PAYMENTS, 'Payments and refunds')),
    );
    expect(stateOf(result.merged)).toEqual({
      relationships: ['Invoices: Serving to portal', 'Payments and refunds: Flow to portal'],
      plain: ['billing flowsTo portal', 'billing serves portal'],
    });
    expect(conflictsOf(result)).toEqual([
      { about: 'deleted: invoices, by ours', held: ['billing serves portal'], ours: [], theirs: ['billing serves portal'], shared: [] },
      { about: 'deleted: payments, by ours', held: ['billing flowsTo portal'], ours: [], theirs: ['billing flowsTo portal'], shared: [] },
    ]);
    expect(outcomes(result)).toEqual({
      'ours ours': { relationships: [], plain: [] },
      'ours theirs': { relationships: ['Payments and refunds: Flow to portal'], plain: ['billing flowsTo portal'] },
      'theirs ours': { relationships: ['Invoices: Serving to portal'], plain: ['billing serves portal'] },
      'theirs theirs': {
        relationships: ['Invoices: Serving to portal', 'Payments and refunds: Flow to portal'],
        plain: ['billing flowsTo portal', 'billing serves portal'],
      },
    });
  });

  describe('one side deletes one flow and reconnects the other, and the other side makes both servings', () => {
    // The servings' plain triple, `billing serves portal`, is that of both relationships in the other side's version.
    const merged = () => {
      const base = twoFlows();
      return mergeOf(
        base,
        version(base, remove(INVOICES), reconnect(PAYMENTS, CRM)),
        version(base, retype(INVOICES, SERVING), retype(PAYMENTS, SERVING)),
      );
    };
    const serves = `<${BILLING}> <${AM4}serves> <${PORTAL}> .`;

    it('two conflicts that share the servings’ plain triple, right after every answer', () => {
      const result = merged();
      expect(stateOf(result.merged)).toEqual({
        relationships: ['Invoices: Serving to portal', 'Payments: Flow to portal'],
        plain: ['billing flowsTo portal', 'billing serves portal'],
      });
      expect(conflictsOf(result)).toEqual([
        { about: 'deleted: invoices, by ours', held: [], ours: [], theirs: [], shared: ['billing serves portal'] },
        { about: 'value: payments', held: ['billing flowsTo portal'], ours: ['billing flowsTo crm'], theirs: [], shared: ['billing serves portal'] },
      ]);
      expect(outcomes(result)).toEqual({
        // Invoices deleted and Payments a flow to CRM: no serving is left, so `billing serves portal` has to go.
        'ours ours': { relationships: ['Payments: Flow to crm'], plain: ['billing flowsTo crm'] },
        // In the other three, a serving to Portal is left, so it has to stay.
        'ours theirs': { relationships: ['Payments: Serving to portal'], plain: ['billing serves portal'] },
        'theirs ours': { relationships: ['Invoices: Serving to portal', 'Payments: Flow to crm'], plain: ['billing flowsTo crm', 'billing serves portal'] },
        'theirs theirs': { relationships: ['Invoices: Serving to portal', 'Payments: Serving to portal'], plain: ['billing serves portal'] },
      });
    });

    it('applyChoice takes the shared plain triple out with the last relationship that reifies it', () => {
      const { merged: lines, conflicts } = merged();
      // Invoices deleted. Payments is still a flow to Portal while its conflict is open, so no serving is left.
      const deleted = applyChoice(lines, conflicts[0], 'ours');
      expect(stateOf(deleted)).toEqual({ relationships: ['Payments: Flow to portal'], plain: ['billing flowsTo portal'] });
      // Then one side's own Payments: the model ends with Payments alone, eight lines, and nothing left behind.
      expect(ofRelationships(applyChoice(deleted, conflicts[1], 'ours'))).toEqual([
        'billing flowsTo crm',
        'billing qualifiedFlow payments',
        'payments inModel model',
        'payments prefLabel "Payments"@en',
        'payments reifies <<( billing flowsTo crm )>>',
        'payments source billing',
        'payments target crm',
        'payments type Flow',
      ]);
    });

    it('settleSharedTriples tells a caller that applies the lists itself which shared plain triple to remove, and later to add', () => {
      const { merged: lines, conflicts } = merged();
      const [invoices, payments] = conflicts;
      const model = new Set(lines);
      // Invoices deleted: the seven held lines of the serving leave. They do not have the shared triple.
      expect(invoices.held).toHaveLength(7);
      for (const line of invoices.held) model.delete(line);
      expect(model.has(serves)).toBe(true);
      expect(settleSharedTriples(indexLines(model), invoices)).toEqual({ add: [], remove: [serves] });
      model.delete(serves);
      expect(faults([...model])).toEqual([]);
      // The other side's Payments, a serving to Portal: its lists do not have the shared triple either.
      for (const line of payments.held) model.delete(line);
      for (const line of payments.options.theirs) model.add(line);
      expect(model.has(serves)).toBe(false);
      expect(settleSharedTriples(indexLines(model), payments)).toEqual({ add: [serves], remove: [] });
      model.add(serves);
      expect(faults([...model])).toEqual([]);
      // Settled, there is nothing more to do.
      expect(settleSharedTriples(indexLines(model), payments)).toEqual({ add: [], remove: [] });
    });
  });

  it('a read access deleted on one side and the write access beside it renamed on the other: no conflict, and the write access keeps the plain triple', () => {
    // Read Access and Write Access are two classes with one plain predicate, `accesses`.
    const base = shop(
      () => void elements.createElement(`${AM4}DataObject`, SHOP_MODEL, { iri: CUSTOMERS, label: 'Customers' }),
      draw(READS, 'Reads customers', READ_ACCESS, CUSTOMERS),
      draw(WRITES, 'Writes customers', WRITE_ACCESS, CUSTOMERS),
    );
    const result = mergeOf(base, version(base, remove(READS)), version(base, rename(WRITES, 'Updates customers')));
    expect(result.conflicts).toEqual([]);
    expect(stateOf(result.merged)).toEqual({ relationships: ['Updates customers: WriteAccess to customers'], plain: ['billing accesses customers'] });
  });
});
