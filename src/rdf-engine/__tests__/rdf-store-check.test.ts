/**
 * `OxigraphRdfStore.check` makes each term once for the store's life (KD-28): a term Oxigraph accepted once it accepts
 * always, and an exchange import checks 137 000 writes of a few quads each, mostly of the same terms. Made again for
 * each write, they took 0.75 s of the import's time on the UI thread.
 */
import { describe, it, expect, vi } from 'vitest';
import { DataFactory } from 'n3';
import type { Quad } from '@rdfjs/types';

const made = vi.hoisted(() => ({ namedNodes: 0 }));
vi.mock('oxigraph', async (importOriginal) => {
  const original = await importOriginal<typeof import('oxigraph')>();
  return {
    ...original,
    namedNode: (value: string) => {
      made.namedNodes++;
      return original.namedNode(value);
    },
  };
});

const { OxigraphRdfStore } = await import('../rdf-store.js');
const { namedNode, literal, quad } = DataFactory;
const EX = 'https://example.org/';

describe('checking terms before a write', () => {
  it('makes each term once, and still refuses one Oxigraph would refuse', () => {
    const store = new OxigraphRdfStore();
    const quads = [
      quad(namedNode(EX + 'a'), namedNode(EX + 'p'), namedNode(EX + 'b')),
      quad(namedNode(EX + 'b'), namedNode(EX + 'p'), literal('B', 'en')),
    ] as unknown as Quad[];
    made.namedNodes = 0;
    store.check(quads);
    expect(made.namedNodes).toBe(3);
    // The same terms again, as the next write of an import brings them: none made.
    store.check(quads);
    store.check([quad(namedNode(EX + 'b'), namedNode(EX + 'p'), namedNode(EX + 'a'))] as unknown as Quad[]);
    expect(made.namedNodes).toBe(3);
    // A new term is made, and one that is no IRI refused as before.
    store.check([quad(namedNode(EX + 'c'), namedNode(EX + 'p'), namedNode(EX + 'a'))] as unknown as Quad[]);
    expect(made.namedNodes).toBe(4);
    expect(() => store.check([quad(namedNode(EX + 'a'), namedNode(EX + 'p'), namedNode('not an IRI'))] as unknown as Quad[])).toThrow();
    expect(() => store.check([quad(namedNode(EX + 'a'), namedNode(EX + 'p'), namedNode('not an IRI'))] as unknown as Quad[])).toThrow();
    store.dispose();
  });
});
