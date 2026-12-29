/**
 * Overlays (core-vis 0.13; KReq 4.28, KD-48): what is drawn over a diagram to present it, and may be left out —
 * the model's overlays (`overlays.ts`), what is in one and the styles one lays over a diagram element
 * (`view-manager.ts`), how those are drawn (`drawnLook`), what goes with what, and what a copy keeps.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { DataFactory } from 'n3';
import type { NamedNode, Quad } from '@rdfjs/types';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { drawnLook, type LookSources } from '../appearance.js';
import { collectElementQuads } from '../cascade.js';
import { copyFromView, pasteFragment } from '../clipboard.js';
import { conceptStyleChange } from '../concept-styles.js';
import { OxigraphElementManager } from '../element-manager.js';
import { deleteOverlayChange, isOverlay, newOverlayChange, overlaysOf, renameOverlayChange } from '../overlays.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { shortHash } from '../short-hash.js';
import { newNamedStyleChange, newStyleSetChange } from '../style-sets.js';
import { diffSnapshots, snapshotOf } from '../version-history.js';
import { OxigraphViewManager } from '../view-manager.js';
import { IRI, T, langLiteral, nn, quadKey, triple } from '../vocabulary.js';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const NS = 'https://example.org/m/';
const MODEL = `${NS}model`;
const OTHER_MODEL = 'https://example.org/n/model';
const LANG = 'https://example.org/lang#';
const EXECUTIVE = 'https://example.org/contexts#Executive';
const box = (x: number, y: number) => ({ x, y, width: 120, height: 55 });

let store: OxigraphRdfStore;
let elements: OxigraphElementManager;
let relationships: OxigraphRelationshipManager;
let views: OxigraphViewManager;
let crm: string, billing: string, serving: string;
let view: string, crmNode: string, billingNode: string, line: string;
let board: string, review: string;

const apply = <C extends { remove: Quad[]; add: Quad[] }>(change: C): C => {
  if (change.remove.length > 0) store.removeQuads(change.remove);
  if (change.add.length > 0) store.addQuads(change.add);
  return change;
};
const objects = (s: string, p: string) => store.getQuads(nn(s), nn(p), null).map((q) => q.object.value);
const subjectsOf = (p: string, o: string) => store.getQuads(null, nn(p), nn(o)).map((q) => q.subject.value);
const snapshot = () => snapshotOf(store.getQuads(null, null, null));
const node = (iri: string, in_ = view) => views.getNodes(in_).find((n) => n.nodeIri === iri);
const link = (iri: string, in_ = view) => views.getLinks(in_).find((l) => l.linkIri === iri);
const note = (text: string, overlay?: string, at = box(0, 200), parentIri?: string) =>
  views.addFigure(view, { kind: 'note', text, bounds: at, ...(overlay ? { overlay } : {}), ...(parentIri ? { parentIri } : {}) });
const group = (text: string, overlay?: string) =>
  views.addFigure(view, { kind: 'group', text, bounds: { x: 0, y: 300, width: 400, height: 200 }, ...(overlay ? { overlay } : {}) });
const highlight = (subject: string, overlay: string) => `${subject}-highlight-${shortHash(overlay)}`;

beforeEach(() => {
  store = new OxigraphRdfStore();
  store.addQuads([triple(nn(MODEL), T.rdfType, T.Model)]);
  elements = new OxigraphElementManager(store);
  relationships = new OxigraphRelationshipManager(store);
  views = new OxigraphViewManager(store);
  crm = elements.createElement(`${LANG}ApplicationComponent`, MODEL, { label: 'CRM' }).value;
  billing = elements.createElement(`${LANG}ApplicationComponent`, MODEL, { label: 'Billing' }).value;
  serving = relationships.createQualifiedRelationship({ typeIri: `${LANG}Serving`, predicateIri: `${LANG}serves`, sourceIri: crm, targetIri: billing, modelIri: MODEL }).iri;
  view = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Landscape' }).value;
  crmNode = views.addElementToView(view, crm, box(0, 0));
  billingNode = views.addElementToView(view, billing, box(300, 0));
  line = views.addRelationshipToView(view, serving)!;
  board = apply(newOverlayChange(store, MODEL, 'Board review')).iri;
  review = apply(newOverlayChange(store, MODEL, 'Architecture review')).iri;
});

describe('the model’s overlays', () => {
  it('are optional: a model has none until one is made, and a diagram says nothing of them', () => {
    const plain = new OxigraphRdfStore();
    expect(overlaysOf(plain)).toEqual([]);
    for (const drawn of [...views.getNodes(view), ...views.getLinks(view)]) {
      expect(drawn).not.toHaveProperty('overlay');
      expect(drawn).not.toHaveProperty('overlayAppearances');
    }
    // A note is the diagram's unless it is put in an overlay.
    const plainNote = note('Part of the diagram');
    expect(node(plainNote)).not.toHaveProperty('overlay');
    expect(objects(plainNote, IRI.inOverlay)).toEqual([]);
  });

  it('are minted `{ns}overlay/{uuid}`, typed and named, and listed by name with what is in each', () => {
    expect(board).toMatch(new RegExp(`^${NS}overlay/${UUID}$`));
    expect(objects(board, IRI.rdfType)).toEqual([IRI.Overlay]);
    expect(store.getQuads(nn(board), T.prefLabel, null).map((q) => [q.object.value, (q.object as { language?: string }).language])).toEqual([['Board review', 'en']]);
    expect(isOverlay(store, board)).toBe(true);
    expect(isOverlay(store, view)).toBe(false);

    const pointer = note('Retiring in 2027', board);
    views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: crmNode });
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#ffd600' });
    expect(overlaysOf(store)).toEqual([
      { iri: review, name: 'Architecture review', members: 0, highlights: 0 },
      { iri: board, name: 'Board review', members: 2, highlights: 1 },
    ]);
  });

  it('take a name in the language given, a fallback for an empty one, and a new name in one language only', () => {
    const made = apply(newOverlayChange(store, MODEL, '  ', { language: 'de', fallback: 'Überlagerung' })).iri;
    expect(overlaysOf(store, 'de').find((o) => o.iri === made)?.name).toBe('Überlagerung');
    store.addQuads([triple(nn(board), T.prefLabel, langLiteral('Vorstand', 'de'))]);
    apply(renameOverlayChange(store, board, 'Board, March'));
    expect(overlaysOf(store).find((o) => o.iri === board)?.name).toBe('Board, March');
    expect(overlaysOf(store, 'de').find((o) => o.iri === board)?.name).toBe('Vorstand');
    // Neither an empty name nor what is no overlay changes anything.
    expect(renameOverlayChange(store, board, ' ')).toEqual({ remove: [], add: [] });
    expect(renameOverlayChange(store, view, 'Renamed')).toEqual({ remove: [], add: [] });
  });

  it('are deleted with their figures, lines and highlights in every view, the diagrams left as they were', () => {
    const second = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Billing' }).value;
    const billingThere = views.addElementToView(second, billing, box(0, 0));
    const kept = note('Kept: in another overlay', review, box(600, 0));
    const before = snapshot();

    const made = apply(newOverlayChange(store, MODEL, 'Steering committee')).iri;
    const pointer = note('Retiring in 2027', made);
    const frame = group('To decide', made);
    views.addFigure(view, { kind: 'note', text: 'Budget?', bounds: box(20, 320), overlay: made, parentIri: frame });
    views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: crmNode }, [{ x: 60, y: 120 }]);
    views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: line });
    views.setAppearance(view, pointer, { fillColor: '#fff59d' });
    views.setOverlayAppearance(view, crmNode, made, { fillColor: '#ffd600' });
    views.setOverlayAppearance(view, line, made, { lineColor: '#d93025', lineWidth: 3 });
    views.addFigure(second, { kind: 'note', text: 'Out of scope', bounds: box(0, 200), overlay: made });
    views.setOverlayAppearance(second, billingThere, made, { lineColor: '#d93025' });
    const withIt = snapshot();
    expect(overlaysOf(store).find((o) => o.iri === made)).toMatchObject({ members: 6, highlights: 3 });

    const change = deleteOverlayChange(store, views, made);
    apply(change);
    expect(snapshot()).toEqual(before);
    expect(node(kept)?.overlay).toBe(review);
    // Undone by putting back what it removed.
    store.addQuads(change.remove);
    expect(snapshot()).toEqual(withIt);
    // What is no overlay is not deleted.
    expect(deleteOverlayChange(store, views, view)).toEqual({ remove: [], add: [] });
  });

  it('are deleted without what the diagram wrongly says is in one: it stays, in no overlay', () => {
    views.setAppearance(view, billingNode, { fillColor: '#111111' });
    views.setLinkLabel(view, serving, { x: 150, y: 10, width: 60, height: 13 });
    const ownStyle = objects(billingNode, IRI.visStyle)[0]!;
    const movedName = objects(line, IRI.visLabel)[0]!;
    const drawn = () => [views.getNodes(view), views.getLinks(view)];
    const before = drawn();
    store.addQuads([
      triple(nn(crmNode), T.inOverlay, nn(board)),
      triple(nn(line), T.inOverlay, nn(board)),
      triple(nn(movedName), T.inOverlay, nn(board)),
      triple(nn(ownStyle), T.inOverlay, nn(board)),
      triple(nn(ownStyle), T.styleFor, nn(billingNode)),
    ]);
    apply(deleteOverlayChange(store, views, board));
    expect(isOverlay(store, board)).toBe(false);
    expect(store.getQuads(null, T.inOverlay, null)).toEqual([]);
    expect(store.getQuads(null, T.styleFor, null)).toEqual([]);
    expect(drawn()).toEqual(before);
  });
});

describe('a figure in an overlay', () => {
  it('says so, and is read with its overlay; a reference to a view, or a figure given what is no overlay, is the diagram’s', () => {
    const pointer = note('Retiring in 2027', board);
    expect(objects(pointer, IRI.inOverlay)).toEqual([board]);
    expect(node(pointer)).toMatchObject({ overlay: board, figure: { kind: 'note', text: 'Retiring in 2027' } });
    const frame = group('To decide', review);
    expect(node(frame)).toMatchObject({ overlay: review, figure: { kind: 'group' } });

    const opened = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Detail' }).value;
    const reference = views.addFigure(view, { kind: 'reference', view: opened, bounds: box(0, 400), overlay: board });
    expect(objects(reference, IRI.inOverlay)).toEqual([]);
    expect(node(reference)).not.toHaveProperty('overlay');
    const stray = note('Nowhere', view);
    expect(objects(stray, IRI.inOverlay)).toEqual([]);
    // Nothing an overlay holds is in the view's membership: it stands for no model concept.
    expect(subjectsOf(IRI.inView, view).sort()).toEqual([crm, billing, serving, opened].sort());
  });

  it('is drawn inside a node of its own overlay only', () => {
    const diagramGroup = group('Sales');
    const frame = group('To decide', board);
    const inFrame = note('Budget?', board, box(20, 320), frame);
    const notInDiagramGroup = note('Why here?', board, box(20, 320), diagramGroup);
    const notInFrame = note('Part of the diagram', undefined, box(20, 320), frame);
    expect(node(inFrame)).toMatchObject({ parentNodeIri: frame, overlay: board });
    expect(node(notInDiagramGroup)).not.toHaveProperty('parentNodeIri');
    expect(node(notInFrame)).not.toHaveProperty('parentNodeIri');
    // Asked afterwards, the same.
    views.setNodeParent(view, notInDiagramGroup, diagramGroup);
    expect(objects(notInDiagramGroup, IRI.inNode)).toEqual([]);
    views.setNodeParent(view, notInDiagramGroup, frame);
    expect(objects(notInDiagramGroup, IRI.inNode)).toEqual([frame]);
    views.setNodeParent(view, crmNode, frame);
    expect(objects(crmNode, IRI.inNode)).toEqual([]);
    views.setNodeParent(view, crmNode, diagramGroup);
    expect(objects(crmNode, IRI.inNode)).toEqual([diagramGroup]);
  });
});

describe('a line in an overlay', () => {
  it('is in the overlay an end is in, whatever is asked for, or in the one asked for; never with its ends in two', () => {
    const pointer = note('Retiring in 2027', board);
    const toElement = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: crmNode })!;
    expect(link(toElement)).toMatchObject({ connector: true, overlay: board, sourceElementIri: pointer, targetElementIri: crm });
    const asked = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: billingNode }, undefined, undefined, review)!;
    expect(objects(asked, IRI.inOverlay)).toEqual([board]);
    // Drawn over two elements of the diagram, for the meeting.
    const over = views.addConnector(view, { sourceNodeIri: crmNode, targetNodeIri: billingNode }, undefined, undefined, review)!;
    expect(link(over)).toMatchObject({ connector: true, overlay: review });
    // The diagram's own, as before: in none, and none for what is no overlay.
    const own = views.addConnector(view, { sourceNodeIri: note('See the roadmap'), targetNodeIri: crmNode })!;
    expect(link(own)).not.toHaveProperty('overlay');
    const stray = views.addConnector(view, { sourceNodeIri: billingNode, targetNodeIri: crmNode }, undefined, undefined, view)!;
    expect(objects(stray, IRI.inOverlay)).toEqual([]);
    // Its ends in two overlays: not made.
    const other = note('Who owns this?', review, box(0, 500));
    expect(views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: other })).toBeUndefined();
  });
});

describe('a line that ends on a line', () => {
  it('is made onto a relationship’s line or another such line, and read with that line’s key as its end', () => {
    const pointer = note('Why does CRM serve Billing?', board);
    const toLine = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: line })!;
    expect(objects(toLine, IRI.visTarget)).toEqual([line]);
    expect(link(toLine)).toMatchObject({ connector: true, overlay: board, targetNodeIri: line, targetElementIri: serving });
    // By the relationship, as an element names its node.
    const second = note('And since when?', board, box(0, 500));
    const byRelationship = views.addConnector(view, { sourceNodeIri: second, targetNodeIri: serving })!;
    expect(objects(byRelationship, IRI.visTarget)).toEqual([line]);
    // Onto a line that draws no relationship: its end is that line.
    const third = note('See also', board, box(0, 600));
    const toConnector = views.addConnector(view, { sourceNodeIri: third, targetNodeIri: toLine })!;
    expect(link(toConnector)).toMatchObject({ connector: true, targetNodeIri: toLine, targetElementIri: toLine });
    // Nothing of them is in the view's membership.
    expect(subjectsOf(IRI.inView, view).sort()).toEqual([crm, billing, serving].sort());
  });

  it('is re-pointed at a line, never at itself or at a line that ends on it', () => {
    const pointer = note('Why?', board);
    const first = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: crmNode })!;
    const second = views.addConnector(view, { sourceNodeIri: note('And this', board, box(0, 500)), targetNodeIri: first })!;
    views.reconnectConnector(view, first, { sourceNodeIri: pointer, targetNodeIri: line });
    expect(objects(first, IRI.visTarget)).toEqual([line]);
    views.reconnectConnector(view, first, { sourceNodeIri: pointer, targetNodeIri: first });
    views.reconnectConnector(view, first, { sourceNodeIri: pointer, targetNodeIri: second });
    expect(objects(first, IRI.visTarget)).toEqual([line]);
  });

  it('is read after the line it ends on, whatever their names: drawn over it, and copied after it', () => {
    const first = views.addConnector(view, { sourceNodeIri: note('Why?', board), targetNodeIri: line }, undefined, `${view}#link-0`)!;
    const second = views.addConnector(view, { sourceNodeIri: note('And this', board, box(0, 500)), targetNodeIri: first }, undefined, `${view}#link-00`)!;
    const earlier = views.addConnector(view, { sourceNodeIri: crmNode, targetNodeIri: second }, undefined, `${view}#link-!`)!;
    expect(views.getLinks(view).map((l) => l.linkIri)).toEqual([line, first, second, earlier]);
  });

  it('goes with the line it ends on', () => {
    const pointer = note('Why?', board);
    const toLine = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: line })!;
    const onThat = views.addConnector(view, { sourceNodeIri: note('And this', board, box(0, 500)), targetNodeIri: toLine })!;
    views.removeRelationshipFromView(view, serving);
    expect(views.getLinks(view)).toEqual([]);
    for (const gone of [line, toLine, onThat]) expect(store.getQuads(nn(gone), null, null)).toEqual([]);
    expect(node(pointer)).toMatchObject({ overlay: board });
  });

  it('follows the line it is re-pointed at into its overlay, with the lines that end on it', () => {
    const inBoard = note('Board', board);
    const plain = note('Plain', undefined, box(0, 500));
    const own = views.addConnector(view, { sourceNodeIri: plain, targetNodeIri: crmNode })!;
    const onOwn = views.addConnector(view, { sourceNodeIri: billingNode, targetNodeIri: own })!;
    views.reconnectConnector(view, own, { sourceNodeIri: plain, targetNodeIri: inBoard });
    expect(objects(own, IRI.inOverlay)).toEqual([board]);
    expect(objects(onOwn, IRI.inOverlay)).toEqual([board]);
    // Not where its ends would be in two overlays.
    const inReview = note('Review', review, box(0, 600));
    views.reconnectConnector(view, own, { sourceNodeIri: inReview, targetNodeIri: inBoard });
    expect(objects(own, IRI.visSource)).toEqual([plain]);
  });
});

describe('moving into an overlay and out of it', () => {
  it('takes what is drawn inside and the lines that end on it', () => {
    const frame = group('To decide');
    const inside = note('Budget?', undefined, box(20, 320), frame);
    const pointer = note('See the roadmap', undefined, box(0, 600));
    const toInside = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: inside })!;
    const onThat = views.addConnector(view, { sourceNodeIri: crmNode, targetNodeIri: toInside })!;

    const expected = views.setOverlayQuads(view, frame, board);
    const before = new Set(store.getQuads(null, null, null).map(quadKey));
    views.setOverlay(view, frame, board);
    const after = new Set(store.getQuads(null, null, null).map(quadKey));
    expect([...after].filter((k) => !before.has(k)).sort()).toEqual(expected.added.map(quadKey).sort());
    expect([...before].filter((k) => !after.has(k)).sort()).toEqual(expected.removed.map(quadKey).sort());
    expect(subjectsOf(IRI.inOverlay, board).sort()).toEqual([frame, inside, toInside, onThat].sort());
    expect(node(inside)).toMatchObject({ overlay: board, parentNodeIri: frame });
    // The note the line starts at stays the diagram's: a line with one end in an overlay is in it.
    expect(node(pointer)).not.toHaveProperty('overlay');

    // Out again: the same closure, the nesting kept.
    views.setOverlay(view, frame, undefined);
    expect(store.getQuads(null, T.inOverlay, null)).toEqual([]);
    expect(objects(inside, IRI.inNode)).toEqual([frame]);
    // Into the overlay it is in already: nothing to do.
    views.setOverlay(view, frame, board);
    expect(views.setOverlayQuads(view, frame, board)).toEqual({ removed: [], added: [] });
  });

  it('is not for what stands for a model concept, nor for a figure that holds it, nor for what is no overlay', () => {
    const frame = group('Sales');
    views.setNodeParent(view, crmNode, frame);
    const opened = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Detail' }).value;
    const reference = views.addFigure(view, { kind: 'reference', view: opened, bounds: box(0, 400) });
    const before = snapshot();
    for (const iri of [crmNode, line, reference, frame]) {
      views.setOverlay(view, iri, board);
      expect(views.setOverlayQuads(view, iri, board)).toEqual({ removed: [], added: [] });
    }
    const plain = note('Plain');
    const made = snapshot();
    views.setOverlay(view, plain, view);
    views.setOverlay(crm, plain, board);
    expect(snapshot()).toEqual(made);
    expect(made).not.toEqual(before);
    expect(store.getQuads(null, T.inOverlay, null)).toEqual([]);
  });

  it('leaves a line in the overlay another of its ends is in, and never puts a line’s ends in two', () => {
    const first = note('First', board);
    const second = note('Second', board, box(0, 500));
    const between = views.addConnector(view, { sourceNodeIri: first, targetNodeIri: second })!;
    views.setOverlay(view, first, undefined);
    expect(node(first)).not.toHaveProperty('overlay');
    expect(objects(between, IRI.inOverlay)).toEqual([board]);
    // Into another overlay, its line would have an end in each: nothing moves.
    views.setOverlay(view, first, review);
    expect(objects(first, IRI.inOverlay)).toEqual([]);
    expect(objects(between, IRI.inOverlay)).toEqual([board]);
    // Back into the one its line is in.
    views.setOverlay(view, first, board);
    expect(objects(first, IRI.inOverlay)).toEqual([board]);
  });

  it('leaves a line in the overlay that one of its ends is in, also when the line itself is moved, with the lines that end on it', () => {
    const first = note('First', board);
    const second = note('Second', board, box(0, 500));
    const between = views.addConnector(view, { sourceNodeIri: first, targetNodeIri: second })!;
    const onThat = views.addConnector(view, { sourceNodeIri: crmNode, targetNodeIri: between })!;
    const before = snapshot();
    for (const lines of [between, onThat, [between, onThat]]) {
      expect(views.setOverlayQuads(view, lines, undefined)).toEqual({ removed: [], added: [] });
      views.setOverlay(view, lines, undefined);
      expect(snapshot()).toEqual(before);
    }
    // With one of its notes, too: the other note is still in the overlay.
    views.setOverlay(view, [onThat, between, first], undefined);
    expect(subjectsOf(IRI.inOverlay, board).sort()).toEqual([second, between, onThat].sort());
    views.setOverlay(view, [second], undefined);
    expect(subjectsOf(IRI.inOverlay, board)).toEqual([]);
  });

  it('moves several things together, so that two notes joined by a line can go into another overlay', () => {
    const first = note('First', board);
    const second = note('Second', board, box(0, 500));
    const stays = note('Stays', board, box(0, 800));
    const between = views.addConnector(view, { sourceNodeIri: first, targetNodeIri: second })!;
    const before = snapshot();
    // One of them alone, the line would have an end in each overlay: nothing moves.
    views.setOverlay(view, first, review);
    views.setOverlay(view, [second], review);
    expect(snapshot()).toEqual(before);

    const { removed, added } = views.setOverlayQuads(view, [first, second], review);
    views.setOverlay(view, [first, second], review);
    expect(diffSnapshots(before, snapshot())).toEqual({ added: snapshotOf(added), removed: snapshotOf(removed) });
    expect(subjectsOf(IRI.inOverlay, review).sort()).toEqual([first, second, between].sort());
    expect(subjectsOf(IRI.inOverlay, board)).toEqual([stays]);
    // In the other order as well, and out of the overlay together.
    views.setOverlay(view, [second, first], board);
    expect(snapshot()).toEqual(before);
    views.setOverlay(view, [first, second], undefined);
    expect(subjectsOf(IRI.inOverlay, board)).toEqual([stays]);
  });

  it('moves all of several things or none of them', () => {
    const first = note('First', board);
    const second = note('Second', board, box(0, 500));
    const stays = note('Stays', board, box(0, 800));
    views.addConnector(view, { sourceNodeIri: second, targetNodeIri: stays });
    const other = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Billing' }).value;
    const inOther = views.addFigure(other, { kind: 'note', text: 'Out of scope', bounds: box(0, 0) });
    const before = snapshot();
    const refused = [
      // A line leads from the second to a note that stays: it would have an end in each overlay.
      [first, second],
      // What stands for a model concept is in no overlay.
      [first, crmNode],
      [first, line],
      // A note of another view, and what is in no view at all.
      [first, inOther],
      [first, crm],
      [],
    ];
    for (const several of refused) {
      expect(views.setOverlayQuads(view, several, review)).toEqual({ removed: [], added: [] });
      views.setOverlay(view, several, review);
    }
    expect(snapshot()).toEqual(before);
  });

  it('draws a node inside nothing once its container stays behind', () => {
    const frame = group('To decide');
    const inside = note('Budget?', undefined, box(20, 320), frame);
    views.setOverlay(view, inside, board);
    expect(objects(inside, IRI.inOverlay)).toEqual([board]);
    expect(objects(inside, IRI.inNode)).toEqual([]);
    expect(node(frame)).not.toHaveProperty('overlay');
  });
});

describe('a highlight: the style an overlay lays over a node or a line', () => {
  it('names its overlay and what it is laid over, is none of that element’s own styles, and is read by its overlay', () => {
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#ffd600', lineWidth: 3 });
    const style = highlight(crmNode, board);
    expect(objects(style, IRI.rdfType)).toEqual([IRI.Style]);
    expect(objects(style, IRI.inOverlay)).toEqual([board]);
    expect(objects(style, IRI.styleFor)).toEqual([crmNode]);
    expect(objects(crmNode, IRI.visStyle)).toEqual([]);
    expect(views.getNode(view, crm)).toMatchObject({ overlayAppearances: { [board]: { fillColor: '#ffd600', lineWidth: 3 } } });
    expect(views.getNode(view, crm)).not.toHaveProperty('appearance');

    // Another overlay's, and the element's own look, beside it.
    views.setOverlayAppearance(view, crmNode, review, { lineColor: '#1a73e8' });
    views.setAppearance(view, crmNode, { fontColor: '#202124' });
    expect(views.getNode(view, crm)).toMatchObject({
      appearance: { fontColor: '#202124' },
      overlayAppearances: { [board]: { fillColor: '#ffd600', lineWidth: 3 }, [review]: { lineColor: '#1a73e8' } },
    });
    expect(subjectsOf(IRI.styleFor, crmNode).sort()).toEqual([highlight(crmNode, board), highlight(crmNode, review)].sort());

    // A relationship's line, and a note, are highlighted the same way.
    views.setOverlayAppearance(view, line, board, { lineColor: '#d93025' });
    expect(link(line)).toMatchObject({ overlayAppearances: { [board]: { lineColor: '#d93025' } } });
    expect(link(line)).not.toHaveProperty('overlay');
    const plain = note('Plain');
    views.setOverlayAppearance(view, plain, board, { fillColor: '#fff59d' });
    expect(node(plain)).toMatchObject({ overlayAppearances: { [board]: { fillColor: '#fff59d' } } });
    expect(node(plain)).not.toHaveProperty('overlay');
  });

  it('changes value by value, and is gone once it says nothing', () => {
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#ffd600', lineWidth: 3 });
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#d93025', lineWidth: null });
    expect(views.getNode(view, crm)?.overlayAppearances).toEqual({ [board]: { fillColor: '#d93025' } });
    views.setOverlayAppearance(view, crmNode, board, { fillColor: null });
    expect(store.getQuads(nn(highlight(crmNode, board)), null, null)).toEqual([]);
    expect(views.getNode(view, crm)).not.toHaveProperty('overlayAppearances');
  });

  it('may be based on a style set’s style, and on nothing else', () => {
    const set = apply(newStyleSetChange(store, MODEL, 'Acme standard looks')).iri;
    const strategic = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600', fontStyle: 'bold' })).iri;
    views.setOverlayAppearance(view, crmNode, board, { lineWidth: 3, basedOn: strategic });
    expect(views.getNode(view, crm)).toMatchObject({
      overlayAppearances: { [board]: { lineWidth: 3, basedOn: strategic } },
      basedOnLooks: { [strategic]: { fillColor: '#ffd600', fontStyle: 'bold' } },
    });
    // Its concept's own look is what the element's own style is based on, not an overlay's.
    apply(conceptStyleChange(store, billing, undefined, { fillColor: '#1b5e20' }));
    views.setOverlayAppearance(view, billingNode, board, { basedOn: `${billing}/style` });
    expect(subjectsOf(IRI.styleFor, billingNode)).toEqual([]);
    views.setOverlayAppearance(view, billingNode, board, { lineWidth: 2, basedOn: `${billing}/style` });
    expect(views.getNode(view, billing)?.overlayAppearances).toEqual({ [board]: { lineWidth: 2 } });
  });

  it('is written only for a node or a line of the view, by one of the model’s overlays', () => {
    const before = snapshot();
    views.setOverlayAppearance(view, crmNode, view, { fillColor: '#ffd600' });
    views.setOverlayAppearance(crm, crmNode, board, { fillColor: '#ffd600' });
    views.setOverlayAppearance(view, crm, board, { fillColor: '#ffd600' });
    views.setOverlayAppearance(view, crmNode, board, {});
    expect(snapshot()).toEqual(before);
  });

  it('can be taken away, but neither made nor changed, when the model does not have its overlay', () => {
    // Git's own merge can leave a highlight so, when one branch deleted the overlay.
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#ffd600', lineWidth: 3 });
    store.removeQuads(store.getQuads(nn(board)));
    const before = snapshot();
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#d93025' });
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#d93025', lineWidth: null });
    views.setOverlayAppearance(view, billingNode, board, { fillColor: '#ffd600' });
    expect(snapshot()).toEqual(before);
    views.setOverlayAppearance(view, crmNode, board, { fillColor: null, lineWidth: null });
    expect(store.getQuads(nn(highlight(crmNode, board)))).toEqual([]);
    expect(store.getQuads(null, T.styleFor, null)).toEqual([]);
  });

  it('keeps the name another tool gave it', () => {
    const theirs = `${NS}looks/crm-for-the-board`;
    store.addQuads([
      triple(nn(theirs), T.rdfType, T.Style),
      triple(nn(theirs), T.inOverlay, nn(board)),
      triple(nn(theirs), T.styleFor, nn(crmNode)),
      triple(nn(theirs), nn(`${NAMESPACES['arch-vis']}fillColor`), DataFactory.literal('#ffd600') as unknown as NamedNode),
    ]);
    views.setOverlayAppearance(view, crmNode, board, { lineWidth: 3 });
    expect(subjectsOf(IRI.styleFor, crmNode)).toEqual([theirs]);
    expect(views.getNode(view, crm)?.overlayAppearances).toEqual({ [board]: { fillColor: '#ffd600', lineWidth: 3 } });
  });

  it('goes with what it is laid over: out of its view, with its element, with its view', () => {
    const highlights = () => store.getQuads(null, T.styleFor, null).map((q) => q.subject.value).sort();
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#ffd600' });
    views.setOverlayAppearance(view, billingNode, board, { fillColor: '#ffd600' });
    views.setOverlayAppearance(view, line, board, { lineColor: '#d93025' });
    // With its element, deleted: among what the cascade collects.
    const cascade = new Set(collectElementQuads(store, billing).map((q) => q.subject.value));
    expect(cascade.has(highlight(billingNode, board))).toBe(true);
    expect(cascade.has(highlight(line, board))).toBe(true);
    expect(cascade.has(highlight(crmNode, board))).toBe(false);
    // With its line, taken out of the view.
    views.removeRelationshipFromView(view, serving);
    expect(highlights()).toEqual([highlight(crmNode, board), highlight(billingNode, board)].sort());
    // With its node, taken out of the view.
    views.removeElementFromView(view, crm);
    expect(highlights()).toEqual([highlight(billingNode, board)]);
    expect(store.getQuads(nn(highlight(crmNode, board)), null, null)).toEqual([]);
    // With its view: nothing of an overlay is left but the overlay.
    note('Retiring in 2027', board);
    views.deleteView(view);
    expect(store.getQuads(null, T.inOverlay, null)).toEqual([]);
    expect(highlights()).toEqual([]);
    expect(isOverlay(store, board)).toBe(true);
  });
});

describe('what is drawn, with the overlays drawn', () => {
  const A = `${NS}overlay/a`;
  const B = `${NS}overlay/b`;
  const sources: LookSources = {
    appearance: { fillColor: '#111111', lineColor: '#222222', basedOn: 'urn:example:base' },
    contextAppearances: { [EXECUTIVE]: { fillColor: '#333333' } },
    basedOnLooks: { 'urn:example:base': { fontColor: '#444444' }, 'urn:example:named': { fillColor: '#999999', lineWidth: 4, fontColor: '#555555' } },
    basedOnContextLooks: { 'urn:example:named': { [EXECUTIVE]: { lineWidth: 6 } } },
    overlayAppearances: { [A]: { fillColor: '#ffd600', basedOn: 'urn:example:named' }, [B]: { fillColor: '#00c853', lineColor: '#0000ff', fontColor: '#666666' } },
  };

  it('is the diagram’s own where none is: an overlay not given is not drawn', () => {
    expect(drawnLook(sources)).toEqual({ fillColor: '#111111', lineColor: '#222222', fontColor: '#444444' });
    expect(drawnLook(sources, EXECUTIVE)).toEqual({ fillColor: '#333333', lineColor: '#222222', fontColor: '#444444' });
    expect(drawnLook(sources, undefined, [])).toEqual(drawnLook(sources));
    expect(drawnLook(sources, undefined, [`${NS}overlay/none`])).toEqual(drawnLook(sources));
  });

  it('takes an overlay’s style before every other look, then the style that one is based on', () => {
    expect(drawnLook(sources, undefined, [A])).toEqual({ fillColor: '#ffd600', lineWidth: 4, fontColor: '#555555', lineColor: '#222222' });
    // The base's look for the presentation shown, and the overlay over the diagram's style for it.
    expect(drawnLook(sources, EXECUTIVE, [A])).toEqual({ fillColor: '#ffd600', lineWidth: 6, fontColor: '#555555', lineColor: '#222222' });
  });

  it('takes several overlays in the order given, the first first', () => {
    expect(drawnLook(sources, undefined, [A, B])).toEqual({ fillColor: '#ffd600', lineWidth: 4, fontColor: '#555555', lineColor: '#0000ff' });
    expect(drawnLook(sources, undefined, [B, A])).toEqual({ fillColor: '#00c853', lineWidth: 4, fontColor: '#666666', lineColor: '#0000ff' });
  });

  it('is what the view manager reads, drawn', () => {
    views.setAppearance(view, crmNode, { fillColor: '#111111' });
    views.setOverlayAppearance(view, crmNode, board, { fillColor: '#ffd600' });
    const read = views.getNode(view, crm)!;
    expect(drawnLook(read)).toEqual({ fillColor: '#111111' });
    expect(drawnLook(read, undefined, [board])).toEqual({ fillColor: '#ffd600' });
    expect(drawnLook(read, undefined, [review])).toEqual({ fillColor: '#111111' });
  });
});

describe('a copy', () => {
  let pointer: string;
  let arrow: string;
  let toLine: string;
  let strategic: string;
  beforeEach(() => {
    const set = apply(newStyleSetChange(store, MODEL, 'Acme standard looks')).iri;
    strategic = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600' })).iri;
    pointer = note('Retiring in 2027', board);
    arrow = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: crmNode }, [{ x: 60, y: 120 }])!;
    toLine = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: line })!;
    views.setOverlayAppearance(view, crmNode, board, { lineWidth: 3, basedOn: strategic });
    views.setOverlayAppearance(view, line, board, { lineColor: '#d93025' });
  });

  it('of a view keeps what is in an overlay in it, and each highlight on the copy of what it is laid over', () => {
    const before = snapshot();
    const copy = views.duplicateView(view).value;
    const copied = views.getNodes(copy);
    const copiedNote = copied.find((n) => n.figure)!;
    const copiedCrm = views.getNode(copy, crm)!;
    expect(copiedNote).toMatchObject({ overlay: board, figure: { kind: 'note', text: 'Retiring in 2027' } });
    expect(copiedCrm.overlayAppearances).toEqual({ [board]: { lineWidth: 3, basedOn: strategic } });
    expect(subjectsOf(IRI.styleFor, copiedCrm.nodeIri)).toEqual([highlight(copiedCrm.nodeIri, board)]);
    const links = views.getLinks(copy);
    const copiedLine = links.find((l) => !l.connector)!;
    expect(copiedLine.overlayAppearances).toEqual({ [board]: { lineColor: '#d93025' } });
    expect(links.filter((l) => l.connector).map((l) => [l.overlay, l.sourceNodeIri, l.targetNodeIri]).sort()).toEqual(
      [
        [board, copiedNote.nodeIri, copiedCrm.nodeIri],
        [board, copiedNote.nodeIri, copiedLine.linkIri],
      ].sort(),
    );
    // The original as it was.
    views.deleteView(copy);
    expect(snapshot()).toEqual(before);
  });

  it('on the clipboard holds a highlight with what it is laid over, and what the highlight is based on — never the overlay', () => {
    const fragment = copyFromView(store, views, { modelIri: MODEL, viewIri: view, metamodelIris: [] }, [crmNode, pointer]);
    const held = new Set(fragment.quads.map((q) => q.subject.value));
    expect(fragment.links).toEqual([arrow]);
    expect(held.has(highlight(crmNode, board))).toBe(true);
    expect(held.has(strategic)).toBe(true);
    expect(held.has(board)).toBe(false);
    expect(held.has(highlight(line, board))).toBe(false);
  });

  it('pasted into the model it came from is in its overlay, highlighted as it was', () => {
    const fragment = copyFromView(store, views, { modelIri: MODEL, viewIri: view, metamodelIris: [] }, [crmNode, pointer]);
    const second = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Billing' }).value;
    const pasted = pasteFragment({ store, elements, relationships, views }, fragment, { modelIri: MODEL, viewIri: second });
    const placed = views.getNodes(second);
    expect(placed).toHaveLength(2);
    expect(placed.find((n) => n.figure)).toMatchObject({ overlay: board });
    expect(views.getNode(second, crm)?.overlayAppearances).toEqual({ [board]: { lineWidth: 3, basedOn: strategic } });
    expect(pasted.links.map((l) => link(l, second)?.overlay)).toEqual([board]);
  });

  it('pasted where its overlay is not is part of the diagram, its highlights left out', () => {
    const fragment = copyFromView(store, views, { modelIri: MODEL, viewIri: view, metamodelIris: [] }, [crmNode, pointer]);
    const other = new OxigraphRdfStore();
    const there = {
      store: other,
      elements: new OxigraphElementManager(other),
      relationships: new OxigraphRelationshipManager(other),
      views: new OxigraphViewManager(other),
    };
    const otherView = there.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL, label: 'Elsewhere' }).value;
    const pasted = pasteFragment(there, fragment, { modelIri: OTHER_MODEL, viewIri: otherView });
    const placed = there.views.getNodes(otherView);
    expect(placed.map((n) => n.figure?.text).filter(Boolean)).toEqual(['Retiring in 2027']);
    expect(pasted.links).toHaveLength(1);
    expect(there.views.getLinks(otherView)).toEqual([expect.objectContaining({ connector: true })]);
    expect(other.getQuads(null, T.inOverlay, null)).toEqual([]);
    expect(other.getQuads(null, T.styleFor, null)).toEqual([]);
    for (const drawn of [...placed, ...there.views.getLinks(otherView)]) {
      expect(drawn).not.toHaveProperty('overlay');
      expect(drawn).not.toHaveProperty('overlayAppearances');
    }

    // In its own model too, once the overlay has been deleted.
    apply(deleteOverlayChange(store, views, board));
    const second = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Billing' }).value;
    pasteFragment({ store, elements, relationships, views }, fragment, { modelIri: MODEL, viewIri: second });
    expect(views.getNodes(second)).toHaveLength(2);
    expect(store.getQuads(null, T.inOverlay, null)).toEqual([]);
    expect(store.getQuads(null, T.styleFor, null)).toEqual([]);
  });

  it('pasted where the highlight’s base may not be used takes its values', () => {
    const fragment = copyFromView(store, views, { modelIri: MODEL, viewIri: view, metamodelIris: [] }, [crmNode]);
    // The same overlay, in a model that does not use the set.
    const other = new OxigraphRdfStore();
    other.addQuads(store.getQuads(nn(board), null, null));
    const there = {
      store: other,
      elements: new OxigraphElementManager(other),
      relationships: new OxigraphRelationshipManager(other),
      views: new OxigraphViewManager(other),
    };
    const otherView = there.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL, label: 'Elsewhere' }).value;
    pasteFragment(there, fragment, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(there.views.getNodes(otherView).map((n) => n.overlayAppearances)).toEqual([{ [board]: { fillColor: '#ffd600', lineWidth: 3 } }]);
    expect(other.getQuads(null, T.basedOn, null)).toEqual([]);
  });
});
