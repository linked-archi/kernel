/**
 * The model's contents kept up to date by its changes ({@link ModelContentsIndex}) keep the model when its IRI moves
 * — to another namespace (la-gram's Req 9.7b), back by undo, by a collaborator's change — in one change whose new
 * IRI is read before its old one: the old one's going took the model with it, and la-gram's model tree then named
 * its root *Model*.
 */
import { describe, it, expect } from 'vitest';
import { DataFactory } from 'n3';
import type { Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { ObservableRdfStore } from '../../rdf-engine/observable-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { ModelContentsIndex, readModelContents, typeClosure } from '../model-queries.js';
import { IRI } from '../vocabulary.js';

const { namedNode, literal, quad } = DataFactory;

/** A model named `label` at `iri`, its statements in the default graph. */
const modelQuads = (iri: string, label: string): Quad[] =>
  [
    quad(namedNode(iri), namedNode(IRI.rdfType), namedNode(IRI.Model)),
    quad(namedNode(iri), namedNode(NAMESPACES.skos + 'prefLabel'), literal(label, 'en')),
  ] as unknown as Quad[];

describe('the model contents index, the model moved', () => {
  it('keeps the model under its new IRI, whichever IRI is read first', () => {
    const store = new ObservableRdfStore(new OxigraphRdfStore());
    const closure = () => typeClosure(store);
    const index = new ModelContentsIndex(store, closure);
    store.subscribe((change) => index.note(change));
    const before = 'https://example.org/shop/model';
    store.addQuads(modelQuads(before, 'Shop'));
    expect(index.contents([]).model).toEqual({ iri: before, label: 'Shop' });

    // The new IRI's statements written first, as a move writes them; then the other way round.
    const moved = 'https://example.org/moved/model';
    store.batch(() => {
      store.addQuads(modelQuads(moved, 'Shop'));
      store.removeQuads(modelQuads(before, 'Shop'));
    });
    expect(index.contents([]).model).toEqual({ iri: moved, label: 'Shop' });
    expect(index.contents([]).model).toEqual(readModelContents(store, [], closure()).model);

    store.batch(() => {
      store.removeQuads(modelQuads(moved, 'Shop'));
      store.addQuads(modelQuads(before, 'Shop'));
    });
    expect(index.contents([]).model).toEqual({ iri: before, label: 'Shop' });

    // Gone: none.
    store.removeQuads(modelQuads(before, 'Shop'));
    expect(index.contents([]).model).toBeUndefined();
  });
});
