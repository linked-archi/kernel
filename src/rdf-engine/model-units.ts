/**
 * The units of a model. A unit is a group of triples that only make sense
 * together, so a change to any triple of a unit is settled for the whole unit.
 * The three-way merge
 * (`model-manager/model-merge.ts`) reports a conflict when both versions change
 * a unit and change it differently. A live room such as la-gram's, where several
 * people edit one model at once, can use the same units to keep one person's
 * version of each unit. If changes were settled triple by triple, a node that
 * one person moved and another resized would get a box that neither of them
 * made, and a diagram line that one person reconnected at its source and another
 * at its target would get one end from each (KReq 5.5, KD-49).
 *
 * A room that stores each unit as one entry, named by the unit's {@link unitKey},
 * depends on the kinds of unit, on the lines that each unit holds and on the
 * keys. So a change to any of them changes what the clients of such a room
 * exchange, and two clients that find units differently cannot share a room.
 * A triple that belongs to several units is in the entry of each of them, and
 * the model has it while any of those entries holds it.
 *
 * ## The units
 *
 * - `bounds`: a node's position and size, its four `arch-vis:bounds-*` values.
 * - `route`: a diagram line's route, which is its `arch-vis:points` with every
 *   list cell and point reached from it.
 * - `ends`: a diagram line's two ends, `arch-vis:source` and `arch-vis:target`.
 * - `connection`: what a relationship connects, and how. These are its types,
 *   `arch:source`, `arch:target` and `rdf:reifies`, the triple it reifies, and
 *   the qualified predicate from its source to it.
 * - `types`: the types of anything that is not a relationship.
 *
 * Every other triple is settled on its own. A value of a property that takes one
 * value, or one per language, is settled as `single-valued.ts` says, and any
 * other triple as a member of a set.
 *
 * A line belongs to one unit, with one exception. A triple that several
 * relationships reify belongs to the connection of each of them. Two flows from
 * Billing to Portal, for example, reify the one triple `billing flowsTo portal`.
 * A model has such a triple exactly while one of its relationships reifies it.
 * If the triple belonged to one of the two flows alone, a change to that flow
 * would take it from the other (KReq 5.5, KD-50).
 *
 * ## Lines
 *
 * A model is read as N-Triples lines, each ending in ` .`, as `snapshotOf`
 * writes them. A term is N-Triples text as well: `<iri>`, `_:label`, or a triple
 * term written `<<( s p o )>>`. The model is read through {@link ModelLines}, so
 * that the merge can read its three versions as one model, and a room can read
 * its store.
 */

import { BOUNDS_PREDICATES, IRI } from '../model-manager/vocabulary.js';
import { parseLine, type Line } from '../model-manager/snapshot-lines.js';

/** The kinds of unit. */
export type UnitKind = 'bounds' | 'route' | 'ends' | 'connection' | 'types';

/** A unit of a model, named by its kind and its subject. */
export interface ModelUnit {
  readonly kind: UnitKind;
  /**
   * The unit's subject as an N-Triples term: the node of `bounds`, the diagram
   * line of `route` and `ends`, the relationship of `connection`, and the concept
   * of `types`.
   */
  readonly subject: string;
}

/** A model's lines, read to find its units. Each method returns lines as the model has them. */
export interface ModelLines {
  /** Returns the lines whose subject is `subject`. */
  about(subject: string): readonly string[];
  /**
   * Returns the lines whose object is `object`, which is an IRI, a blank node or
   * a triple term. The lines whose predicate is none of
   * {@link POINTING_PREDICATES} may be left out, because no other line is read
   * through this method.
   */
  pointingAt(object: string): readonly string[];
  /** Checks whether the model has `line`. */
  has(line: string): boolean;
}

/**
 * Returns the key of a unit: its kind and its subject, separated by a space, such
 * as `bounds <https://example.org/m/node-billing>`. Two units have the same key
 * only when they are the same unit.
 */
export function unitKey(unit: ModelUnit): string {
  return `${unit.kind} ${unit.subject}`;
}

const KINDS: ReadonlySet<string> = new Set<UnitKind>(['bounds', 'route', 'ends', 'connection', 'types']);

/**
 * Returns the unit that a key from {@link unitKey} names. Returns `undefined` if
 * `key` does not start with a kind of unit followed by a space and a subject.
 */
export function unitOfKey(key: string): ModelUnit | undefined {
  const space = key.indexOf(' ');
  if (space < 0 || space === key.length - 1) return undefined;
  const kind = key.slice(0, space);
  return KINDS.has(kind) ? { kind: kind as UnitKind, subject: key.slice(space + 1) } : undefined;
}

const RDF_TYPE = IRI.rdfType;
const NIL = `<${IRI.rdfNil}>`;
const BOUNDS = new Set<string>(BOUNDS_PREDICATES);
const ENDS = new Set<string>([IRI.visSource, IRI.visTarget]);
const TYPES = new Set<string>([RDF_TYPE]);
/**
 * The predicates by which a route holds its parts: a diagram line's first list cell, a cell's point and the cell
 * after it.
 */
const ROUTE_PARTS = new Set<string>([IRI.points, IRI.rdfFirst, IRI.rdfRest]);
/** The predicates of a relationship's own lines that belong to its connection. */
const CONNECTION = new Set<string>([RDF_TYPE, IRI.source, IRI.target, IRI.reifies]);
/** The predicates that make a subject a relationship. */
const RELATIONSHIP_MARKS = new Set<string>([IRI.source, IRI.target, IRI.reifies]);
/**
 * The predicates of the lines that {@link ModelLines.pointingAt} has to return: `arch-vis:points`, `rdf:first`,
 * `rdf:rest` and `rdf:reifies`. A model read from a store can ask the store for these alone.
 */
export const POINTING_PREDICATES: readonly string[] = [...ROUTE_PARTS, IRI.reifies];
const POINTING = new Set<string>(POINTING_PREDICATES);
const EMPTY: readonly string[] = [];

/**
 * Finds the units of one model. It keeps what it has found, so make a new one
 * after the model changes.
 */
export class ModelUnits {
  private readonly parse: (line: string) => Line;
  private readonly relationships = new Map<string, boolean>();

  /**
   * @param model The model to find units in.
   * @param parse Takes a line apart. The merge passes its own, so that a line it
   *   has parsed already is not parsed again here. By default each line is
   *   parsed once by this object.
   */
  constructor(
    private readonly model: ModelLines,
    parse?: (line: string) => Line,
  ) {
    if (parse) {
      this.parse = parse;
    } else {
      const parsed = new Map<string, Line>();
      this.parse = (line) => {
        let result = parsed.get(line);
        if (!result) {
          result = parseLine(line);
          parsed.set(line, result);
        }
        return result;
      };
    }
  }

  /**
   * Returns every unit that `line` belongs to. A line of a unit belongs to that
   * one unit, except a triple that several relationships reify: it belongs to
   * the connection of each of them, and the units are returned in the sort
   * order of the relationships. Returns an empty list if the line is settled on
   * its own.
   */
  unitsOf(line: string): ModelUnit[] {
    const { s, p } = this.parse(line);
    if (p === IRI.points) return [{ kind: 'route', subject: s }];
    const routed = this.routeOf(s);
    if (routed) return [{ kind: 'route', subject: routed }];
    if (BOUNDS.has(p)) return [{ kind: 'bounds', subject: s }];
    if (ENDS.has(p)) return [{ kind: 'ends', subject: s }];
    const relationships = this.connectionsOf(line);
    if (relationships.length > 0) return relationships.map((subject): ModelUnit => ({ kind: 'connection', subject }));
    if (p === RDF_TYPE) return [{ kind: 'types', subject: s }];
    return [];
  }

  /**
   * Returns a unit's lines in `version`, sorted. `version` is the model itself by
   * default. A node's bounds and a diagram line's ends are read from `version`
   * alone, and so is a route, by following the version's own list from the
   * diagram line. For a connection and for types, the model decides which lines
   * belong to the unit: whether the subject is a relationship, what its sources
   * are and which triples it reifies. The merge passes its three versions
   * together as the model, so it reads a connection in each version by what all
   * three versions say. A triple that several relationships reify counts, in a
   * version, for those of them that reify it in that version. Returns an empty
   * list if the version has none of the unit's lines.
   */
  linesOf(unit: ModelUnit, version: Pick<ModelLines, 'about' | 'has'> = this.model): string[] {
    switch (unit.kind) {
      case 'route':
        return this.routeIn(version, unit.subject);
      case 'connection':
        return this.connectionIn(version, unit.subject);
      case 'bounds':
        return this.linesWith(version, unit.subject, BOUNDS);
      case 'ends':
        return this.linesWith(version, unit.subject, ENDS);
      case 'types':
        // A relationship's types belong to its connection.
        return this.isRelationship(unit.subject) ? [] : this.linesWith(version, unit.subject, TYPES);
    }
  }

  /**
   * Returns the diagram line whose route `term` is part of, as an N-Triples term.
   * `term` is part of a route when it is a list cell or a point of the route.
   * Returns `undefined` for anything else.
   *
   * A term can be part of more than one route, such as a point that two routes
   * share. Then the diagram line with the fewest list cells between it and
   * `term` is returned, and of those, the first in sort order. So the answer is
   * the same for two copies of a model, whatever order they hold their triples
   * in.
   */
  routeOf(term: string): string | undefined {
    const seen = new Set<string>([term]);
    let step = [term];
    while (step.length > 0) {
      const next: string[] = [];
      let nearest: string | undefined;
      for (const current of step) {
        for (const holder of this.model.pointingAt(current)) {
          const { s, p } = this.parse(holder);
          if (p === IRI.points) {
            if (nearest === undefined || s < nearest) nearest = s;
          } else if (ROUTE_PARTS.has(p) && !seen.has(s)) {
            seen.add(s);
            next.push(s);
          }
        }
      }
      if (nearest !== undefined) return nearest;
      step = next;
    }
    return undefined;
  }

  /**
   * Returns the relationships whose connection `line` is part of. A line is part
   * of a relationship's connection when it is one of the relationship's own
   * `CONNECTION` lines, the triple it reifies, or the qualified predicate from
   * its source to it. Only a reified triple can be part of more than one
   * connection. Returns an empty list if the line is none of these.
   */
  private connectionsOf(line: string): string[] {
    const { s, p, refs } = this.parse(line);
    if (CONNECTION.has(p) && this.isRelationship(s)) return [s];
    const reifiers = this.reifiersOf(line);
    if (reifiers.length > 0) return reifiers;
    const object = refs.length === 1 ? refs[0] : undefined;
    if (object && this.isRelationship(object) && this.sourcesOf(object).has(s)) return [object];
    return [];
  }

  /**
   * Returns the relationships that reify the triple `line` states, sorted, so
   * that the answer is the same in whichever order the model holds its lines.
   * Returns an empty list when none does. A triple whose object is a literal is
   * never a relationship's triple.
   */
  private reifiersOf(line: string): string[] {
    const { s, p, o, refs } = this.parse(line);
    if (refs.length !== 1 || refs[0] !== o) return [];
    const reifiers = new Set<string>();
    for (const holder of this.model.pointingAt(tripleTerm(s, p, o))) {
      const parsed = this.parse(holder);
      if (parsed.p === IRI.reifies) reifiers.add(parsed.s);
    }
    return [...reifiers].sort();
  }

  /**
   * Checks whether the triple that `line` states is part of `relationship`'s
   * connection in `version`. It is when the relationship reifies the triple in
   * the model and the version has the relationship's `rdf:reifies` line for it.
   * So in a version that deleted one of two relationships that reify a triple,
   * the triple is part of the other relationship's connection only, and the
   * connection of the deleted one is empty.
   *
   * A version in which no relationship has an `rdf:reifies` line for the triple
   * is read differently, for example a file edited by hand. There the triple is
   * part of the connection of every relationship that reifies it in the model.
   * Otherwise a version that lost an `rdf:reifies` line would seem to have
   * deleted the relationship's triple as well.
   */
  private standsForIn(version: Pick<ModelLines, 'about'>, line: string, relationship: string): boolean {
    const reifiers = this.reifiersOf(line);
    if (!reifiers.includes(relationship)) return false;
    const { s, p, o } = this.parse(line);
    const term = tripleTerm(s, p, o);
    const reifiesThere = (reifier: string) =>
      version.about(reifier).some((held) => {
        const parsed = this.parse(held);
        return parsed.p === IRI.reifies && parsed.o === term;
      });
    return reifiesThere(relationship) || !reifiers.some(reifiesThere);
  }

  private isRelationship(subject: string): boolean {
    let known = this.relationships.get(subject);
    if (known === undefined) {
      known = this.model.about(subject).some((line) => RELATIONSHIP_MARKS.has(this.parse(line).p));
      this.relationships.set(subject, known);
    }
    return known;
  }

  /** Returns a relationship's sources, as the model gives them. */
  private sourcesOf(relationship: string): Set<string> {
    const sources = new Set<string>();
    for (const line of this.model.about(relationship)) {
      const { p, o } = this.parse(line);
      if (p === IRI.source) sources.add(o);
    }
    return sources;
  }

  /** Returns the triples a relationship reifies, as lines, as the model gives them. */
  private reifiedBy(relationship: string): Set<string> {
    const triples = new Set<string>();
    for (const line of this.model.about(relationship)) {
      const { p, refs } = this.parse(line);
      // Only a triple term of three IRIs or blank nodes can be a relationship's triple. A line's `refs`
      // leave out a literal, so a triple term whose object is a literal has two refs and is skipped.
      if (p === IRI.reifies && refs.length === 3) triples.add(`${refs[0]} ${refs[1]} ${refs[2]} .`);
    }
    return triples;
  }

  /** Returns the lines about `subject` in `version` whose predicate is one of `predicates`, sorted. */
  private linesWith(version: Pick<ModelLines, 'about'>, subject: string, predicates: ReadonlySet<string>): string[] {
    return version
      .about(subject)
      .filter((line) => predicates.has(this.parse(line).p))
      .sort();
  }

  /**
   * Returns a relationship's connection in `version`: the relationship's own
   * `CONNECTION` lines there, each triple that it reifies where the version has
   * the triple and {@link standsForIn} gives it to the relationship, and the
   * qualified predicates from its sources to it. Returns an empty list if the
   * model does not make `relationship` a relationship, because the types of
   * anything else are a `types` unit.
   */
  private connectionIn(version: Pick<ModelLines, 'about' | 'has'>, relationship: string): string[] {
    if (!this.isRelationship(relationship)) return [];
    const out = version.about(relationship).filter((line) => CONNECTION.has(this.parse(line).p));
    for (const triple of this.reifiedBy(relationship)) {
      if (version.has(triple) && this.standsForIn(version, triple, relationship)) out.push(triple);
    }
    for (const source of this.sourcesOf(relationship)) {
      for (const line of version.about(source)) {
        if (this.parse(line).o === relationship && this.connectionsOf(line).includes(relationship)) out.push(line);
      }
    }
    return [...new Set(out)].sort();
  }

  /**
   * Returns a diagram line's route in `version`: its `arch-vis:points`, and every list cell and point reached from
   * it.
   */
  private routeIn(version: Pick<ModelLines, 'about'>, diagramLine: string): string[] {
    const out: string[] = [];
    const cells: string[] = [];
    for (const held of version.about(diagramLine)) {
      const { p, o } = this.parse(held);
      if (p !== IRI.points) continue;
      out.push(held);
      cells.push(o);
    }
    // Every rest of a cell is followed, and cells and points are kept apart, so that a list that is not
    // well formed, such as one with a cell that has two rests, gives the same lines in any order.
    const cellsSeen = new Set<string>();
    const pointsSeen = new Set<string>();
    for (let cell = cells.pop(); cell !== undefined; cell = cells.pop()) {
      if (cell === NIL || cellsSeen.has(cell)) continue;
      cellsSeen.add(cell);
      for (const cellLine of version.about(cell)) {
        out.push(cellLine);
        const parsed = this.parse(cellLine);
        if (parsed.p === IRI.rdfFirst && !pointsSeen.has(parsed.o)) {
          pointsSeen.add(parsed.o);
          out.push(...version.about(parsed.o));
        } else if (parsed.p === IRI.rdfRest) {
          cells.push(parsed.o);
        }
      }
    }
    return [...new Set(out)].sort();
  }
}

/**
 * Returns a {@link ModelLines} over a list of lines, indexed once. A line given
 * twice counts once.
 */
export function indexLines(lines: Iterable<string>): ModelLines {
  const all = new Set<string>();
  const bySubject = new Map<string, string[]>();
  const byObject = new Map<string, string[]>();
  for (const line of lines) {
    if (all.has(line)) continue;
    all.add(line);
    const { s, p, o } = parseLine(line);
    push(bySubject, s, line);
    if (POINTING.has(p)) push(byObject, o, line);
  }
  return {
    about: (subject) => bySubject.get(subject) ?? EMPTY,
    pointingAt: (object) => byObject.get(object) ?? EMPTY,
    has: (line) => all.has(line),
  };
}

/**
 * Groups a model's lines by unit. Returns the lines of each unit, by the unit's
 * key, and the other lines, which are settled on their own. A line goes to
 * every unit that {@link ModelUnits.unitsOf} gives it. So a triple that several
 * relationships reify is among the lines of each of their connections, and
 * every other line is in one place. The lines keep the order they were given
 * in, and a line given twice counts once.
 */
export function groupByUnit(lines: Iterable<string>): { units: Map<string, string[]>; others: string[] } {
  const all = [...new Set(lines)];
  const found = new ModelUnits(indexLines(all));
  const units = new Map<string, string[]>();
  const others: string[] = [];
  for (const line of all) {
    const unitsOfLine = found.unitsOf(line);
    if (unitsOfLine.length === 0) others.push(line);
    for (const unit of unitsOfLine) push(units, unitKey(unit), line);
  }
  return { units, others };
}

function push(map: Map<string, string[]>, key: string, line: string): void {
  const list = map.get(key);
  if (list) list.push(line);
  else map.set(key, [line]);
}

/** Returns the triple term that names the triple `s p o`, as a line has it for its object. `p` is a bare IRI. */
function tripleTerm(s: string, p: string, o: string): string {
  return `<<( ${s} <${p}> ${o} )>>`;
}
