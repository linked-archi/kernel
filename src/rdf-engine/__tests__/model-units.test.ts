/**
 * The units of a model (`model-units.ts`), found in the model that every merge
 * fixture starts from (`src/__tests__/fixtures/merge/model.trig`): two
 * application components related by a serving relationship, both on a diagram,
 * with the relationship drawn along a route of two points.
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { snapshotOf } from '../../model-manager/version-history.js';
import { ModelUnits, POINTING_PREDICATES, groupByUnit, indexLines, unitKey, unitOfKey, type ModelLines, type ModelUnit } from '../model-units.js';

const M = 'https://example.org/m/';
const VIS = 'https://meta.linked.archi/core-vis#';
const ARCH = 'https://meta.linked.archi/core#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const AM4 = 'https://meta.linked.archi/archimate4/onto#';

const fixture = readFileSync(new URL('../../__tests__/fixtures/merge/model.trig', import.meta.url), 'utf8');
const MODEL = snapshotOf((new Parser({ format: 'TriG' }).parse(fixture) as unknown as Quad[]).filter((q) => q.graph.termType === 'DefaultGraph'));

const m = (local: string) => `<${M}${local}>`;
const short = (lines: readonly string[]) => lines.map((l) => l.split(M).join('m:'));
const about = (subject: string, predicate?: string) =>
  MODEL.filter((l) => l.startsWith(`${subject} `) && (predicate === undefined || l.startsWith(`${subject} <${predicate}> `)));
const units = (lines: readonly string[] = MODEL) => new ModelUnits(indexLines(lines));

describe('the units of a model', () => {
  it('a node’s four bounds are one unit', () => {
    const found = units();
    const bounds = MODEL.filter((l) => l.startsWith(`${m('node-billing')} <${VIS}bounds-`));
    expect(bounds).toHaveLength(4);
    for (const line of bounds) expect(found.unitOf(line)).toEqual({ kind: 'bounds', subject: m('node-billing') });
    expect(found.linesOf({ kind: 'bounds', subject: m('node-billing') })).toEqual([...bounds].sort());
  });

  it('a diagram line’s route is one unit: its arch-vis:points triple, each list cell and each point', () => {
    const found = units();
    const route: ModelUnit = { kind: 'route', subject: m('link-serving') };
    const lines = [
      ...about(m('link-serving'), `${VIS}points`),
      ...about(m('link-serving-points-0')),
      ...about(m('link-serving-p0')),
      ...about(m('link-serving-points-1')),
      ...about(m('link-serving-p1')),
    ];
    // The route has 11 triples: its arch-vis:points triple, two for each of the two list cells, and three for each
    // of the two points.
    expect(lines).toHaveLength(11);
    for (const line of lines) expect(found.unitOf(line)).toEqual(route);
    expect(found.linesOf(route)).toEqual([...lines].sort());
  });

  it('a diagram line’s two ends are one unit', () => {
    const found = units();
    const ends = [...about(m('link-serving'), `${VIS}source`), ...about(m('link-serving'), `${VIS}target`)];
    expect(ends).toHaveLength(2);
    for (const line of ends) expect(found.unitOf(line)).toEqual({ kind: 'ends', subject: m('link-serving') });
    expect(short(found.linesOf({ kind: 'ends', subject: m('link-serving') }))).toEqual([
      '<m:link-serving> <https://meta.linked.archi/core-vis#source> <m:node-billing> .',
      '<m:link-serving> <https://meta.linked.archi/core-vis#target> <m:node-portal> .',
    ]);
  });

  it('a relationship’s connection is one unit: its type, its ends, what it reifies, that triple and the qualified predicate from its source', () => {
    const found = units();
    const connection: ModelUnit = { kind: 'connection', subject: m('serving') };
    const expected = [
      `${m('billing')} <${AM4}serves> ${m('portal')} .`,
      `${m('billing')} <${ARCH}hasQualifiedRelationship> ${m('serving')} .`,
      `${m('serving')} <${RDF}reifies> <<( ${m('billing')} <${AM4}serves> ${m('portal')} )>> .`,
      `${m('serving')} <${RDF}type> <${AM4}Serving> .`,
      `${m('serving')} <${ARCH}source> ${m('billing')} .`,
      `${m('serving')} <${ARCH}target> ${m('portal')} .`,
    ].sort();
    for (const line of expected) {
      expect(MODEL).toContain(line);
      expect(found.unitOf(line)).toEqual(connection);
    }
    expect(found.linesOf(connection)).toEqual(expected);
  });

  it('a concept’s types are one unit, and a relationship’s types belong to its connection', () => {
    const found = units();
    const types = about(m('view'), `${RDF}type`);
    expect(types).toHaveLength(2);
    for (const line of types) expect(found.unitOf(line)).toEqual({ kind: 'types', subject: m('view') });
    expect(found.linesOf({ kind: 'types', subject: m('view') })).toEqual([...types].sort());
    expect(found.linesOf({ kind: 'types', subject: m('serving') })).toEqual([]);
  });

  it('settles every other triple on its own: names, membership, a node’s element and view, and a diagram line’s view and relationship', () => {
    const found = units();
    const alone = [
      ...about(m('billing'), 'http://www.w3.org/2004/02/skos/core#prefLabel'),
      ...about(m('billing'), `${ARCH}inModel`),
      ...about(m('serving'), `${ARCH}inView`),
      ...about(m('node-billing'), `${VIS}archElement`),
      ...about(m('node-billing'), `${VIS}view`),
      ...about(m('link-serving'), `${VIS}view`),
      ...about(m('link-serving'), `${VIS}archRelationship`),
    ];
    expect(alone).toHaveLength(8);
    for (const line of alone) expect(found.unitOf(line)).toBeUndefined();
  });

  it('gives each line of a unit to that unit, and lists every line that belongs to a unit among its lines', () => {
    const found = units();
    const byUnit = new Map<string, string[]>();
    for (const line of MODEL) {
      const unit = found.unitOf(line);
      if (!unit) continue;
      const key = unitKey(unit);
      byUnit.set(key, [...(byUnit.get(key) ?? []), line]);
      expect(found.linesOf(unit)).toContain(line);
    }
    for (const [key, lines] of byUnit) {
      const [kind, subject] = [key.slice(0, key.indexOf(' ')), key.slice(key.indexOf(' ') + 1)];
      expect(found.linesOf({ kind: kind as ModelUnit['kind'], subject })).toEqual(lines.sort());
    }
  });
});

describe('a unit read in another version', () => {
  it('decides from the model which lines belong to the unit, so a reified triple counts in a version without its rdf:reifies line', () => {
    // The merge passes its three versions together as the model.
    const reifies = MODEL.find((l) => l.includes(`<${RDF}reifies>`)) as string;
    const version = indexLines(MODEL.filter((l) => l !== reifies));
    const connection = units().linesOf({ kind: 'connection', subject: m('serving') }, version);
    expect(connection).toContain(`${m('billing')} <${AM4}serves> ${m('portal')} .`);
    expect(connection).not.toContain(reifies);
    expect(connection).toHaveLength(5);
  });

  it('gives no lines when the version has none of the unit’s lines', () => {
    const version = indexLines(MODEL.filter((l) => !l.startsWith(`${m('node-billing')} `)));
    expect(units().linesOf({ kind: 'bounds', subject: m('node-billing') }, version)).toEqual([]);
  });
});

describe('routeOf', () => {
  it('gives the diagram line whose route a list cell or a point is part of', () => {
    const found = units();
    expect(found.routeOf(m('link-serving-points-1'))).toBe(m('link-serving'));
    expect(found.routeOf(m('link-serving-p1'))).toBe(m('link-serving'));
  });

  it('gives nothing for a node, a concept or the diagram line itself', () => {
    const found = units();
    for (const term of [m('node-billing'), m('billing'), m('link-serving')]) expect(found.routeOf(term)).toBeUndefined();
  });

  it('gives the diagram line of a list that loops back on itself, whatever the order of the model’s triples, without walking the loop for ever', () => {
    // The last cell's rest is the first cell, so the first cell is held both by the diagram line and by the last cell.
    const looped = MODEL.map((l) =>
      l === `${m('link-serving-points-1')} <${RDF}rest> <${RDF}nil> .` ? `${m('link-serving-points-1')} <${RDF}rest> ${m('link-serving-points-0')} .` : l,
    );
    for (const lines of [looped, [...looped].reverse()]) {
      const found = units(lines);
      expect(found.routeOf(m('link-serving-p1'))).toBe(m('link-serving'));
      expect(found.routeOf(m('link-serving-points-0'))).toBe(m('link-serving'));
      expect(found.linesOf({ kind: 'route', subject: m('link-serving') })).toHaveLength(11);
    }
  });

  it('gives a point that two routes share to the nearest diagram line, and of those equally near, to the first in sort order, whatever the order of the model’s triples', () => {
    const oneCell = (line: string, point: string) => [
      `${m(line)} <${VIS}points> ${m(`${line}-points-0`)} .`,
      `${m(`${line}-points-0`)} <${RDF}first> ${m(point)} .`,
      `${m(`${line}-points-0`)} <${RDF}rest> <${RDF}nil> .`,
    ];
    // link-other reaches the first point of link-serving through one list cell, as link-serving does.
    // link-writes reaches the second point through one cell, where link-serving needs two.
    const shared = [...MODEL, ...oneCell('link-other', 'link-serving-p0'), ...oneCell('link-writes', 'link-serving-p1')];
    for (const lines of [shared, [...shared].reverse()]) {
      const found = units(lines);
      expect(found.routeOf(m('link-serving-p0'))).toBe(m('link-other'));
      expect(found.routeOf(m('link-serving-p1'))).toBe(m('link-writes'));
      expect(found.routeOf(m('link-serving-points-1'))).toBe(m('link-serving'));
      // Each route still lists every point it reaches.
      expect(found.linesOf({ kind: 'route', subject: m('link-serving') })).toHaveLength(11);
      expect(found.linesOf({ kind: 'route', subject: m('link-other') })).toHaveLength(6);
    }
    const grouped = (lines: string[]) => [...groupByUnit(lines).units].map(([key, group]) => `${key}: ${[...group].sort().join(' | ')}`).sort();
    expect(grouped([...shared].reverse())).toEqual(grouped(shared));
  });

  it('lists every branch of a route whose list has a cell with two rests, in any order of the lines', () => {
    // No list should have such a cell, but a file edited by hand can.
    const branch = [
      `${m('link-serving-points-0')} <${RDF}rest> ${m('link-serving-points-x')} .`,
      `${m('link-serving-points-x')} <${RDF}first> ${m('link-serving-px')} .`,
      `${m('link-serving-points-x')} <${RDF}rest> <${RDF}nil> .`,
      `${m('link-serving-px')} <${RDF}type> <${VIS}Point> .`,
    ];
    const lines = [...MODEL, ...branch];
    for (const order of [lines, [...lines].reverse()]) {
      const route = units(order).linesOf({ kind: 'route', subject: m('link-serving') });
      expect(route).toEqual(expect.arrayContaining([...about(m('link-serving-points-1')), ...about(m('link-serving-p1')), ...branch]));
      expect(route).toHaveLength(15);
    }
  });

  it('lists every line of a route in which one term is both a list cell and a point, in any order of the lines', () => {
    // No list should hold such a term, but a file edited by hand can. Here the first cell has two rests, and the
    // second rest is also the point of the first rest. The term has to be read both as a point and as a cell,
    // or the point after it is missed.
    const route = [
      `${m('link-odd')} <${VIS}points> ${m('link-odd-c0')} .`,
      `${m('link-odd-c0')} <${RDF}first> ${m('link-odd-p0')} .`,
      `${m('link-odd-c0')} <${RDF}rest> ${m('link-odd-c1')} .`,
      `${m('link-odd-c0')} <${RDF}rest> ${m('link-odd-x')} .`,
      `${m('link-odd-c1')} <${RDF}first> ${m('link-odd-x')} .`,
      `${m('link-odd-c1')} <${RDF}rest> <${RDF}nil> .`,
      `${m('link-odd-x')} <${RDF}first> ${m('link-odd-p2')} .`,
      `${m('link-odd-x')} <${RDF}rest> <${RDF}nil> .`,
      `${m('link-odd-p0')} <${RDF}type> <${VIS}Point> .`,
      `${m('link-odd-p2')} <${RDF}type> <${VIS}Point> .`,
    ];
    for (const order of [route, [...route].reverse()]) {
      const found = units(order);
      for (const line of route) expect(found.unitOf(line)).toEqual({ kind: 'route', subject: m('link-odd') });
      expect(found.linesOf({ kind: 'route', subject: m('link-odd') })).toEqual([...route].sort());
    }
  });
});

describe('a relationship’s connection, in models that la-gram does not make', () => {
  const triple = `${m('billing')} <${AM4}serves> ${m('portal')} .`;

  it('gives a triple that two relationships reify to the first of them by IRI, in any order of the lines', () => {
    const access = [
      `${m('access')} <${RDF}type> <${AM4}Serving> .`,
      `${m('access')} <${ARCH}source> ${m('billing')} .`,
      `${m('access')} <${ARCH}target> ${m('portal')} .`,
      `${m('access')} <${RDF}reifies> <<( ${m('billing')} <${AM4}serves> ${m('portal')} )>> .`,
      `${m('billing')} <${ARCH}hasQualifiedRelationship> ${m('access')} .`,
    ];
    const lines = [...MODEL, ...access];
    for (const order of [lines, [...lines].reverse()]) {
      const found = units(order);
      expect(found.unitOf(triple)).toEqual({ kind: 'connection', subject: m('access') });
      expect(found.linesOf({ kind: 'connection', subject: m('access') })).toEqual([...access, triple].sort());
      // The other relationship keeps its own four lines and the qualified predicate from its source.
      const serving = found.linesOf({ kind: 'connection', subject: m('serving') });
      expect(serving).not.toContain(triple);
      expect(serving).toHaveLength(5);
    }
  });

  it('gives both triples to a relationship that reifies two', () => {
    const flows = `${m('billing')} <${AM4}flows> ${m('portal')} .`;
    const reifiesFlows = `${m('serving')} <${RDF}reifies> <<( ${m('billing')} <${AM4}flows> ${m('portal')} )>> .`;
    const found = units([...MODEL, flows, reifiesFlows]);
    const connection: ModelUnit = { kind: 'connection', subject: m('serving') };
    expect(found.unitOf(flows)).toEqual(connection);
    expect(found.unitOf(reifiesFlows)).toEqual(connection);
    // Its type, source, target and two rdf:reifies, the two triples, and the qualified predicate from its source.
    expect(found.linesOf(connection)).toEqual(expect.arrayContaining([triple, flows, reifiesFlows]));
    expect(found.linesOf(connection)).toHaveLength(8);
  });

  it('gives no connection to anything that is not a relationship, so the types of a former relationship are a types unit', () => {
    const marks = [`<${ARCH}source>`, `<${ARCH}target>`, `<${RDF}reifies>`];
    const former = MODEL.filter((l) => !(l.startsWith(`${m('serving')} `) && marks.some((mark) => l.includes(` ${mark} `))));
    const found = units(former);
    const type = `${m('serving')} <${RDF}type> <${AM4}Serving> .`;
    expect(found.linesOf({ kind: 'connection', subject: m('serving') })).toEqual([]);
    expect(found.unitOf(type)).toEqual({ kind: 'types', subject: m('serving') });
    expect(found.linesOf({ kind: 'types', subject: m('serving') })).toEqual([type]);
    expect(units().linesOf({ kind: 'connection', subject: m('billing') })).toEqual([]);
  });
});

describe('unitKey and indexLines', () => {
  it('a unit’s key is its kind and its subject, and unitOfKey reads the unit back', () => {
    const unit: ModelUnit = { kind: 'bounds', subject: m('node-billing') };
    expect(unitKey(unit)).toBe('bounds <https://example.org/m/node-billing>');
    expect(unitOfKey(unitKey(unit))).toEqual(unit);
    const reified: ModelUnit = { kind: 'connection', subject: '_:b1' };
    expect(unitOfKey(unitKey(reified))).toEqual(reified);
  });

  it('unitOfKey reads nothing from a key without a kind of unit or without a subject', () => {
    for (const key of ['value <https://example.org/m/billing>', 'bounds', 'bounds ', '<https://example.org/m/billing>', '']) {
      expect(unitOfKey(key)).toBeUndefined();
    }
  });

  it('indexLines counts a line given twice once, and its pointingAt gives only lines whose predicate is in POINTING_PREDICATES', () => {
    const lines: ModelLines = indexLines([...MODEL, ...MODEL]);
    expect(lines.about(m('node-billing'))).toHaveLength(about(m('node-billing')).length);
    expect(lines.has(MODEL[0])).toBe(true);
    expect(lines.has(`${m('nothing')} <${RDF}type> <${AM4}Serving> .`)).toBe(false);
    // A route's cell is pointed at by the cell before it. A concept is pointed at by nothing that the units read.
    expect(short(lines.pointingAt(m('link-serving-points-1')))).toEqual([
      '<m:link-serving-points-0> <http://www.w3.org/1999/02/22-rdf-syntax-ns#rest> <m:link-serving-points-1> .',
    ]);
    expect(lines.pointingAt(m('portal'))).toEqual([]);
    expect([...POINTING_PREDICATES].sort()).toEqual([`${RDF}first`, `${RDF}reifies`, `${RDF}rest`, `${VIS}points`]);
  });
});

describe('groupByUnit', () => {
  it('puts each line of a model in one place, the unit that unitOf gives it or the other lines, and counts a line given twice once', () => {
    const { units: grouped, others } = groupByUnit([...MODEL, MODEL[0]]);
    const found = units();
    expect([...[...grouped.values()].flat(), ...others].sort()).toEqual([...MODEL].sort());
    for (const [key, lines] of grouped) {
      const unit = unitOfKey(key) as ModelUnit;
      for (const line of lines) expect(found.unitOf(line)).toEqual(unit);
      expect([...lines].sort()).toEqual(found.linesOf(unit));
    }
    for (const line of others) expect(found.unitOf(line)).toBeUndefined();
    expect([...grouped.keys()]).toEqual(
      expect.arrayContaining([
        `bounds ${m('node-billing')}`,
        `bounds ${m('node-portal')}`,
        `route ${m('link-serving')}`,
        `ends ${m('link-serving')}`,
        `connection ${m('serving')}`,
        `types ${m('billing')}`,
        `types ${m('view')}`,
      ]),
    );
    expect(grouped.has(`types ${m('serving')}`)).toBe(false);
  });
});
