/**
 * The model given to the inner store when SPARQL asks (KD-28): whatever the writes — small, large, in bulk — and
 * whenever SPARQL comes, the store reads as a plain store holding the same quads would, and SPARQL sees the model
 * the copy holds.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { DataFactory, Store as N3Store } from 'n3';
import type { NamedNode, Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../rdf-store.js';
import { ObservableRdfStore } from '../observable-store.js';

const { namedNode, literal, quad, defaultGraph } = DataFactory;
const P = ['https://ex.org/p', 'https://ex.org/q'];
const DG = defaultGraph() as unknown as NamedNode;
const META = 'https://ex.org/meta';

/** The quads of the universe, by number: a subject, a predicate, and an IRI or a literal. */
function quadOf(n: number): Quad {
  const object = n % 3 === 0 ? literal(`v${n % 11}`, 'en') : namedNode(`https://ex.org/o${n % 13}`);
  return quad(namedNode(`https://ex.org/s${n % 97}`), namedNode(P[n % 2]), object) as unknown as Quad;
}
const key = (q: Quad) => `${q.subject.value} ${q.predicate.value} ${q.object.termType}:${q.object.value} ${q.graph.value}`;
const keys = (quads: readonly Quad[]) => quads.map(key).sort();

/** One step: add or remove some quads of the universe — many at once, or one by one in bulk — or ask SPARQL. */
type Step =
  | { kind: 'add' | 'remove'; from: number; count: number; bulk: boolean }
  | { kind: 'query' };

const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constantFrom('add' as const, 'remove' as const), from: fc.nat(20_000), count: fc.integer({ min: 1, max: 40 }), bulk: fc.boolean() }) },
  // Past the size from which a write leaves the inner store behind.
  { weight: 1, arbitrary: fc.record({ kind: fc.constantFrom('add' as const, 'remove' as const), from: fc.nat(20_000), count: fc.constant(5200), bulk: fc.constant(false) }) },
  { weight: 2, arbitrary: fc.constant({ kind: 'query' as const }) },
);

describe('the model given to the inner store when SPARQL asks (KD-28)', () => {
  it('reads as the quads written, and SPARQL sees the model the copy holds, whatever the writes and whenever it asks', () => {
    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 12 }), (steps) => {
        const inner = new OxigraphRdfStore();
        const store = new ObservableRdfStore(inner);
        store.load(`<https://ex.org/s1> <${P[0]}> <https://ex.org/M> .`, { format: 'application/n-triples', graph: META });
        const reference = new N3Store();
        try {
          for (const s of steps) {
            if (s.kind === 'query') {
              const rows = store.query('SELECT (COUNT(*) AS ?n) WHERE { ?s ?p ?o }');
              expect(rows.type === 'bindings' ? Number(rows.results[0]?.['n']?.value) : NaN).toBe(reference.size);
              expect(store.behind).toBe(false);
              expect(keys(inner.getQuads(null, null, null, DG))).toEqual(keys(reference.getQuads(null, null, null, null) as unknown as Quad[]));
              continue;
            }
            const quads = Array.from({ length: s.count }, (_, i) => quadOf(s.from + i));
            const write = (qs: Quad[]) => (s.kind === 'add' ? store.addQuads(qs) : store.removeQuads(qs));
            if (s.bulk) store.batch(() => store.inBulk(() => quads.forEach((q) => write([q]))));
            else write(quads);
            for (const q of quads) (s.kind === 'add' ? reference.addQuad(q as never) : reference.removeQuad(q as never));
            // The model, a pattern in it, and a pattern in every graph — the named one included.
            expect(keys(store.getQuads(null, null, null, DG))).toEqual(keys(reference.getQuads(null, null, null, null) as unknown as Quad[]));
            const s1 = namedNode('https://ex.org/s1') as unknown as NamedNode;
            expect(keys(store.getQuads(s1))).toEqual(
              keys([...(reference.getQuads(s1, null, null, null) as unknown as Quad[]), ...inner.getQuads(s1, null, null, namedNode(META) as unknown as NamedNode)]),
            );
            expect(store.modelSize()).toBe(reference.size);
          }
          store.giveAll();
          expect(keys(inner.getQuads(null, null, null, DG))).toEqual(keys(reference.getQuads(null, null, null, null) as unknown as Quad[]));
          expect(inner.getQuads(null, null, null, namedNode(META) as unknown as NamedNode)).toHaveLength(1);
        } finally {
          store.dispose();
        }
      }),
      { numRuns: 40 },
    );
  });
});
