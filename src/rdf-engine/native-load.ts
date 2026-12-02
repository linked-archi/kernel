/**
 * Quads given to Oxigraph in one native load of N-Triples rather than quad by quad: on a model of 365 000 triples,
 * 2.1 s against 55 s and 402 against 570 MiB of WebAssembly memory, measured in Node (KD-28, KD-29). For the quads
 * N-Triples carries as they are; the rest go one by one.
 */
import { DataFactory, Writer } from 'n3';
import type { Quad, Term } from '@rdfjs/types';

/**
 * Whether a term goes into a native load as it is: not a blank node, whose label a bulk load reassigns, nor a
 * directional literal; a triple term of such terms.
 */
export function canLoadAsTriples(term: Term): boolean {
  if (term.termType === 'BlankNode') return false;
  if (term.termType === 'Literal') return !(term as { direction?: string }).direction;
  if (term.termType === 'Quad') {
    const triple = term as unknown as Quad;
    return triple.graph.termType === 'DefaultGraph' && canLoadAsTriples(triple.subject) && canLoadAsTriples(triple.object);
  }
  return term.termType === 'NamedNode';
}

/** The quads a native load takes as they are, and the rest, for one by one. */
export function splitForNativeLoad(quads: Iterable<Quad>): { native: Quad[]; oneByOne: Quad[] } {
  const native: Quad[] = [];
  const oneByOne: Quad[] = [];
  for (const q of quads) (canLoadAsTriples(q.subject) && canLoadAsTriples(q.object) ? native : oneByOne).push(q);
  return { native, oneByOne };
}

/** The quads as N-Triples, each in the default graph: a load names the graph they go into. */
export function nTriples(quads: readonly Quad[]): string {
  const triples = quads.map((q) =>
    q.graph.termType === 'DefaultGraph' ? q : (DataFactory.quad(q.subject as never, q.predicate as never, q.object as never) as unknown as Quad),
  );
  return new Writer({ format: 'N-Triples' }).quadsToString(triples as never);
}
