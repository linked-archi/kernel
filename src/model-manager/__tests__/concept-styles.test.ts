/**
 * A model concept's own looks (core-vis 0.11's `arch-vis:conceptStyle`, `concept-styles.ts`).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { DataFactory } from 'n3';
import type { Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { drawnLook, type AppearanceChanges } from '../appearance.js';
import {
  conceptLookFor,
  conceptLooksOf,
  conceptStyleChange,
  conceptStyleIri,
  conceptStyleQuads,
  contextLooksOf,
  deleteConceptLookChange,
  removeConceptLookChange,
  savedLookOf,
} from '../concept-styles.js';
import { collectElementQuads } from '../cascade.js';
import { OxigraphElementManager } from '../element-manager.js';
import { OxigraphViewManager } from '../view-manager.js';
import { nn } from '../vocabulary.js';

const VIS = NAMESPACES['arch-vis'];
const ARCH = NAMESPACES.arch;
const RDF_TYPE = NAMESPACES.rdf + 'type';
const MODEL = 'https://example.org/m/model';
const EXECUTIVE = 'https://example.org/contexts#Executive';

let store: OxigraphRdfStore;
let views: OxigraphViewManager;
let booking: string;
let view: string;
let node: string;

const objects = (s: string, p: string) => store.getQuads(nn(s), nn(p), null).map((q) => q.object.value);
const apply = (change: { remove: Quad[]; add: Quad[] }) => {
  if (change.remove.length > 0) store.removeQuads(change.remove);
  if (change.add.length > 0) store.addQuads(change.add);
};
const setLook = (context: string | undefined, changes: AppearanceChanges) => apply(conceptStyleChange(store, booking, context, changes));

beforeEach(() => {
  store = new OxigraphRdfStore();
  views = new OxigraphViewManager(store);
  booking = new OxigraphElementManager(store).createElement('https://example.org/lang#ApplicationComponent', MODEL, { label: 'Booking System' }).value;
  view = views.createView('Diagram', undefined, { modelIri: MODEL }).value;
  node = views.addElementToView(view, booking, { x: 0, y: 0, width: 120, height: 55 });
});

describe('a concept’s own looks', () => {
  it('one for every context — its saved look — and one for each: styles named after it, typed, the context said', () => {
    setLook(undefined, { fillColor: '#1b5e20', fontColor: '#ffffff' });
    setLook(EXECUTIVE, { fillColor: '#000000' });
    const saved = conceptStyleIri(booking, undefined);
    const forExecutives = conceptStyleIri(booking, EXECUTIVE);
    expect(saved).toBe(`${booking}/style`);
    expect(forExecutives).toMatch(new RegExp(`^${booking}/style/[0-9a-f]{8}$`));
    expect(objects(booking, VIS + 'conceptStyle').sort()).toEqual([saved, forExecutives].sort());
    expect(objects(saved, RDF_TYPE)).toEqual([VIS + 'Style']);
    expect(objects(saved, ARCH + 'inPresentationContext')).toEqual([]);
    expect(objects(forExecutives, ARCH + 'inPresentationContext')).toEqual([EXECUTIVE]);
    expect(conceptLooksOf(store, booking)).toEqual([
      { iri: saved, look: { fillColor: '#1b5e20', fontColor: '#ffffff' } },
      { iri: forExecutives, context: EXECUTIVE, look: { fillColor: '#000000' } },
    ]);
    expect(savedLookOf(store, booking)?.look).toEqual({ fillColor: '#1b5e20', fontColor: '#ffffff' });
    expect(conceptLookFor(store, booking, EXECUTIVE)?.iri).toBe(forExecutives);
    // Its looks for each context: what a diagram element based on its saved look is drawn with there.
    expect(contextLooksOf(store, booking)).toEqual({ [EXECUTIVE]: { fillColor: '#000000' } });
  });

  it('a look for a context comes with its saved look, saying nothing, which its diagram elements are based on', () => {
    setLook(EXECUTIVE, { fillColor: '#000000' });
    expect(savedLookOf(store, booking)).toEqual({ iri: `${booking}/style`, look: {} });
    expect(objects(`${booking}/style`, RDF_TYPE)).toEqual([VIS + 'Style']);
    // Emptied, the saved look stays while there is a look for a context; the last one gone, both go.
    setLook(undefined, { fillColor: '#1b5e20' });
    setLook(undefined, { fillColor: null });
    expect(savedLookOf(store, booking)).toEqual({ iri: `${booking}/style`, look: {} });
    views.setAppearance(view, node, { basedOn: `${booking}/style` });
    setLook(EXECUTIVE, { fillColor: null });
    expect(conceptLooksOf(store, booking)).toEqual([]);
    expect(views.getNode(view, node)?.appearance).toBeUndefined();
  });

  it('changed in what differs only, never based on another style; emptied, it goes', () => {
    setLook(undefined, { fillColor: '#1b5e20', lineWidth: 2 });
    const change = conceptStyleChange(store, booking, undefined, { fillColor: '#2e7d32', basedOn: 'https://example.org/other-style' });
    expect(change.remove.map((q) => q.predicate.value)).toEqual([VIS + 'fillColor']);
    expect(change.add.map((q) => [q.predicate.value, q.object.value])).toEqual([[VIS + 'fillColor', '#2e7d32']]);
    apply(change);
    expect(savedLookOf(store, booking)?.look).toEqual({ fillColor: '#2e7d32', lineWidth: 2 });
    setLook(undefined, { fillColor: null, lineWidth: null });
    expect(savedLookOf(store, booking)).toBeUndefined();
    expect(store.getQuads(nn(`${booking}/style`), null, null)).toEqual([]);
    expect(objects(booking, VIS + 'conceptStyle')).toEqual([]);
    // Nothing to take away from a look it does not have.
    expect(conceptStyleChange(store, booking, EXECUTIVE, { fillColor: null })).toEqual({ remove: [], add: [] });
  });

  it('a diagram element based on the saved look is drawn with it, and follows it; emptied, it is based on nothing', () => {
    setLook(undefined, { fillColor: '#1b5e20' });
    expect(views.getNode(view, node)?.basedOnLooks).toBeUndefined();
    views.setAppearance(view, node, { basedOn: `${booking}/style` });
    expect(views.getNode(view, node)).toMatchObject({ appearance: { basedOn: `${booking}/style` }, basedOnLooks: { [`${booking}/style`]: { fillColor: '#1b5e20' } } });
    setLook(undefined, { fillColor: '#2e7d32' });
    expect(views.getNode(view, node)?.basedOnLooks).toEqual({ [`${booking}/style`]: { fillColor: '#2e7d32' } });
    setLook(undefined, { fillColor: null });
    expect(views.getNode(view, node)?.appearance).toBeUndefined();
    expect(objects(node, VIS + 'style')).toEqual([]);
  });

  it('its look for a context comes with the diagram elements based on its saved look, and with no other', () => {
    setLook(undefined, { fillColor: '#1b5e20' });
    setLook(EXECUTIVE, { fillColor: '#000000' });
    const other = views.addElementToView(view, booking, { x: 200, y: 0, width: 120, height: 55 }, { another: true });
    views.setAppearance(view, node, { basedOn: `${booking}/style` });
    const based = views.getNode(view, node)!;
    expect(based.basedOnContextLooks).toEqual({ [`${booking}/style`]: { [EXECUTIVE]: { fillColor: '#000000' } } });
    expect([drawnLook(based), drawnLook(based, EXECUTIVE)]).toEqual([{ fillColor: '#1b5e20' }, { fillColor: '#000000' }]);
    // Not based on it: drawn as its type, to executives too.
    expect(drawnLook(views.getNode(view, other)!, EXECUTIVE)).toBeUndefined();
    // Taken away for executives: what is based on it is drawn there with the saved look.
    apply(removeConceptLookChange(store, booking, EXECUTIVE));
    expect(drawnLook(views.getNode(view, node)!, EXECUTIVE)).toEqual({ fillColor: '#1b5e20' });
  });

  it('deleted as a whole, the styles based on it keep what it gave them, in every context', () => {
    setLook(undefined, { fillColor: '#1b5e20', lineWidth: 3 });
    setLook(EXECUTIVE, { fillColor: '#000000', fontColor: '#ffffff' });
    views.setAppearance(view, node, { lineWidth: 1, basedOn: `${booking}/style` });
    views.setAppearance(view, node, { fontColor: '#ff0000' }, EXECUTIVE);
    const before = views.getNode(view, node)!;
    apply(deleteConceptLookChange(store, booking));
    expect(conceptLooksOf(store, booking)).toEqual([]);
    const after = views.getNode(view, node)!;
    expect(after.appearance).toEqual({ fillColor: '#1b5e20', lineWidth: 1 });
    expect(after.contextAppearances).toEqual({ [EXECUTIVE]: { fontColor: '#ff0000', fillColor: '#000000' } });
    for (const context of [undefined, EXECUTIVE]) expect(drawnLook(after, context)).toEqual(drawnLook(before, context));
    expect(deleteConceptLookChange(store, booking)).toEqual({ remove: [], add: [] });
  });

  it('another tool’s blank-node look is read, and named after the concept when it changes', () => {
    const blank = DataFactory.blankNode();
    store.addQuads([
      DataFactory.quad(nn(booking) as never, DataFactory.namedNode(VIS + 'conceptStyle'), blank),
      DataFactory.quad(blank, DataFactory.namedNode(RDF_TYPE), DataFactory.namedNode(VIS + 'Style')),
      DataFactory.quad(blank, DataFactory.namedNode(VIS + 'fillColor'), DataFactory.literal('#1b5e20')),
    ] as never);
    expect(savedLookOf(store, booking)?.look).toEqual({ fillColor: '#1b5e20' });
    setLook(undefined, { lineWidth: 2 });
    expect(savedLookOf(store, booking)).toEqual({ iri: `${booking}/style`, look: { fillColor: '#1b5e20', lineWidth: 2 } });
    expect(store.getQuads(blank as never, null, null)).toEqual([]);
  });

  it('go with the concept when it is deleted, and only its own', () => {
    setLook(undefined, { fillColor: '#1b5e20' });
    setLook(EXECUTIVE, { fillColor: '#000000' });
    views.setAppearance(view, node, { basedOn: `${booking}/style` });
    const own = conceptStyleQuads(store, booking);
    expect(new Set(own.map((q) => q.subject.value))).toEqual(new Set([`${booking}/style`, conceptStyleIri(booking, EXECUTIVE)]));
    const removed = collectElementQuads(store, booking);
    store.removeQuads(removed);
    expect(store.getQuads(null, null, null).filter((q) => q.subject.value.startsWith(booking))).toEqual([]);
    expect(store.getQuads(null, nn(VIS + 'basedOn'), null)).toEqual([]);
  });
});
