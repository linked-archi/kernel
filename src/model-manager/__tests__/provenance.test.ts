/** The dates and the editing activity that an edit writes on the concepts it changes (`provenance.ts`; Req 9.16). */
import { describe, it, expect } from 'vitest';
import type { Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { ObservableRdfStore, type StoreChange } from '../../rdf-engine/observable-store.js';
import { EditProvenance, PROVENANCE_TERMS } from '../provenance.js';
import { IRI, T, langLiteral, nn, triple } from '../vocabulary.js';

const NAMESPACE = 'https://model.example.com/m/';
const MODEL = `${NAMESPACE}model`;
const COMPONENT = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';

/**
 * Returns a store with a model of this many elements, which writes the dates of each edit. All of them have been edited
 * at 09:00, so that the next edit replaces what that one wrote.
 */
function editedModel(size: number) {
  const store = new ObservableRdfStore(new OxigraphRdfStore());
  const elements = Array.from({ length: size }, (_, i) => `${NAMESPACE}element-${i}`);
  store.addQuads([
    triple(nn(MODEL), T.rdfType, nn(IRI.Model)),
    ...elements.flatMap((iri) => [triple(nn(iri), T.rdfType, nn(COMPONENT)), triple(nn(iri), T.inModel, nn(MODEL))]),
  ]);
  const clock = { now: new Date('2026-01-10T09:00:00.123Z') };
  const provenance = new EditProvenance(store, {
    software: { iri: 'https://tool.example.com/v1', name: 'Tool', version: '1' },
    modelIri: () => MODEL,
    namespace: () => NAMESPACE,
    editor: () => undefined,
    now: () => clock.now,
  });
  store.setStamper((diff) => provenance.stamp(diff));
  /** Gives every element another definition, in one edit. */
  const define = (text: string): void => {
    store.addQuads(elements.map((iri) => triple(nn(iri), nn(IRI.definition), langLiteral(text))));
  };
  define('First.');
  return { store, elements, clock, define };
}

describe('the dates of an edit', () => {
  const valuesOf = (store: ObservableRdfStore, subject: string, predicate: string): string[] =>
    store.getQuads(nn(subject), nn(predicate), null).map((q) => q.object.value);

  it('replaces the dates of every concept that it changes, and keeps the activity that made the last edit too', () => {
    const { store, elements, clock, define } = editedModel(3);
    const [activity] = valuesOf(store, MODEL, PROVENANCE_TERMS.wasGeneratedBy);
    clock.now = new Date('2026-01-10T10:00:00.123Z');
    define('Second.');
    for (const iri of [MODEL, ...elements]) {
      expect(valuesOf(store, iri, IRI.dctermsModified)).toEqual([expect.stringContaining('T10:00:00.123')]);
      expect(valuesOf(store, iri, PROVENANCE_TERMS.generatedAtTime)).toEqual([expect.stringContaining('T10:00:00.123')]);
      expect(valuesOf(store, iri, PROVENANCE_TERMS.wasGeneratedBy)).toEqual([activity]);
    }
    expect(valuesOf(store, activity, PROVENANCE_TERMS.endedAtTime)).toEqual([expect.stringContaining('T10:00:00.123')]);
  });

  it('writes only the statements that differ: none for a second edit at the same time, later only the dates', () => {
    const { store, clock, define } = editedModel(3);
    /** Returns the predicates of what an edit removes and adds, without the definitions. */
    const written = (edit: () => void): string[] => {
      const changes: StoreChange[] = [];
      const stop = store.subscribe((change) => changes.push(change));
      edit();
      stop();
      const quads = changes.flatMap(({ added, removed }) => [...added, ...removed]);
      return [...new Set(quads.map((q) => q.predicate.value))].filter((iri) => iri !== IRI.definition).sort();
    };
    expect(written(() => define('At the same time.'))).toEqual([]);
    clock.now = new Date('2026-01-10T10:00:00.123Z');
    const dates = [IRI.dctermsModified, PROVENANCE_TERMS.endedAtTime, PROVENANCE_TERMS.generatedAtTime];
    expect(written(() => define('Later.'))).toEqual(dates.sort());
  });

  it('reads twice as many statements for an edit of twice as many concepts, and not four times as many', () => {
    /** Returns how often the subjects of the statements that are already in the store are read during an edit. */
    const readsFor = (size: number): number => {
      const { store, clock, define } = editedModel(size);
      let reads = 0;
      const counted = ({ subject, predicate, object, graph }: Quad): Quad => {
        const copy = { termType: 'Quad', value: '', predicate, object, graph };
        const get = () => {
          reads++;
          return subject;
        };
        return Object.defineProperty(copy, 'subject', { get }) as unknown as Quad;
      };
      const getQuads = store.getQuads.bind(store);
      store.getQuads = (...pattern) => getQuads(...pattern).map(counted);
      clock.now = new Date('2026-01-10T10:00:00.123Z');
      define('Second.');
      return reads;
    };
    expect(readsFor(200) / readsFor(100)).toBeLessThan(2.5);
  });
});
