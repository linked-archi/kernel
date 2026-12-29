/**
 * The three-way merge of a diagram on which one side deletes something that the
 * other side's change needs. Most cases delete an overlay (KReq 4.28) that has
 * notes, lines and highlights.
 *
 * The merge keeps what was deleted and reports a conflict. Each of its two
 * answers has to do the whole of what it says (KReq 5.5): keeping brings back
 * everything that went with the deletion, and deleting leaves nothing behind of
 * what the other side made with it.
 *
 * Every version is built with the managers, as the editor makes it. The expected
 * models are built the same way, with the edits that lead to them.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Quad } from '@rdfjs/types';
import { N3MetamodelLoader } from '../../metamodel-manager/metamodel-loader.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { SingleValued } from '../../rdf-engine/single-valued.js';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { OxigraphElementManager } from '../element-manager.js';
import { applyChoice, mergeSnapshots, quadsOfSnapshot, type MergeResult } from '../model-merge.js';
import { modelQuads } from '../model-queries.js';
import { deleteOverlayChange, renameOverlayChange } from '../overlays.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { deleteNamedStyleChange, namedStyleChange, newNamedStyleChange, newStyleSetChange } from '../style-sets.js';
import { snapshotOf } from '../version-history.js';
import { OxigraphViewManager } from '../view-manager.js';
import { IRI, T, langLiteral, nn, triple } from '../vocabulary.js';
import { answeredEveryWay, drawnFaults, mergedBothWays, placeFaults, relationshipFaults, type WrittenWith } from './merge-checks.js';

const SHOP = 'https://example.org/shop/';
const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const SERVING_CLASS = `${AM4}Serving`;
const FLOW_CLASS = `${AM4}Flow`;
const CLASSES: Record<string, WrittenWith> = {
  [SERVING_CLASS]: { plain: `${AM4}serves`, qualified: `${AM4}qualifiedServing` },
  [FLOW_CLASS]: { plain: `${AM4}flowsTo`, qualified: `${AM4}qualifiedFlow` },
};
const [MODEL, OVERVIEW, BILLING, PORTAL, CRM, SERVING] = ['model', 'overview', 'billing', 'portal', 'crm', 'serving'].map((name) => `${SHOP}${name}`);
const [TEAM, BOARD] = ['team', 'board'].map((name) => `${SHOP}overlay/${name}`);
const nodeIri = (name: string) => `${OVERVIEW}#node-${name}`;
const lineIri = (name: string) => `${OVERVIEW}#link-${name}`;
const [BILLING_BOX, PORTAL_BOX, CRM_BOX, REGIONS, SALES, OWNED, REFUNDS, DECIDE, BUDGET, PROVIDER] = [
  'billing',
  'portal',
  'crm',
  'regions',
  'sales',
  'owned',
  'refunds',
  'decide',
  'budget',
  'provider',
].map(nodeIri);
const [SERVING_LINE, REGIONS_LINE, REFUNDS_LINE, WHY_LINE] = ['serving', 'regions', 'refunds', 'why'].map(lineIri);
const [YELLOW, GREEN, RED] = ['#fff59d', '#c8e6c9', '#d93025'];
const box = (x: number, y: number, width = 120, height = 55) => ({ x, y, width, height });

// One store with the metamodel for the whole file. A version is built in it and read off as lines.
let store: OxigraphRdfStore;
let elements: OxigraphElementManager;
let relationships: OxigraphRelationshipManager;
let views: OxigraphViewManager;
/** Which properties take one value, as the loaded shapes say: a caller with a metamodel gives the merge these rules. */
let shapesRules: SingleValued;
/**
 * The model that the versions start from. The view "Overview" draws Billing, Portal and CRM, and Billing serves Portal.
 *
 * - The diagram's own are the note `REGIONS` with a line to Portal, and the group `SALES` with the note `OWNED` in it.
 * - The overlay "Team workshop" (`TEAM`) has the note `REFUNDS` with a line to Billing and one to the line of the
 *   serving (`WHY_LINE`), and the group `DECIDE` with the note `BUDGET` in it. It highlights Billing and the serving.
 * - The overlay "Board review" (`BOARD`) has the note `PROVIDER`, and highlights Portal.
 *
 * `REGIONS`, `REFUNDS` and the box of Billing have a look of their own.
 */
let base: string[];

type Edit = () => void;

/** Returns `from` with the edits made to it, as lines. */
function version(from: readonly string[], ...edits: Edit[]): string[] {
  const before = modelQuads(store);
  if (before.length > 0) store.removeQuads(before);
  if (from.length > 0) store.addQuads(quadsOfSnapshot(from));
  for (const edit of edits) edit();
  return snapshotOf(modelQuads(store));
}

/** Returns an edit of the things named. It changes nothing in a version that lacks one of them. */
const editOf =
  (iris: ReadonlyArray<string | undefined>, make: () => void): Edit =>
  () => {
    if (iris.every((iri) => iri === undefined || store.getQuads(nn(iri)).length > 0)) make();
  };
const apply = (change: { remove: Quad[]; add: Quad[] }) => {
  if (change.remove.length > 0) store.removeQuads(change.remove);
  if (change.add.length > 0) store.addQuads(change.add);
};
const drawFigure = (kind: 'note' | 'group', iri: string, text: string, bounds: ReturnType<typeof box>, overlay?: string, inside?: string): Edit =>
  editOf([overlay, inside], () => void views.addFigure(OVERVIEW, { kind, text, bounds, ...(overlay ? { overlay } : {}), ...(inside ? { parentIri: inside } : {}) }, iri));
const drawNote = (name: string, overlay?: string, inside?: string) => drawFigure('note', nodeIri(name), name, box(20, 700), overlay, inside);
const drawLine = (name: string, from: string, to: string, overlay?: string) =>
  editOf([from, to], () => void views.addConnector(OVERVIEW, { sourceNodeIri: from, targetNodeIri: to }, [{ x: 60, y: 260 }], lineIri(name), overlay));
const reconnectLine = (line: string, from: string, to: string) =>
  editOf([line, from, to], () => views.reconnectConnector(OVERVIEW, line, { sourceNodeIri: from, targetNodeIri: to }));
const reroute = (line: string, x: number) => editOf([line], () => views.updateLinkWaypoints(OVERVIEW, line, [{ x, y: 5 }]));
const moveInto = (overlay: string, iri: string) => editOf([overlay, iri], () => views.setOverlay(OVERVIEW, iri, overlay));
const moveOut = (iri: string) => editOf([iri], () => views.setOverlay(OVERVIEW, iri, undefined));
const highlight = (iri: string, overlay: string, fillColor: string | null) =>
  editOf([iri, overlay], () => views.setOverlayAppearance(OVERVIEW, iri, overlay, { fillColor }));
const paint = (iri: string, fillColor: string | null) => editOf([iri], () => views.setAppearance(OVERVIEW, iri, { fillColor }));
const write = (note: string, text: string) => editOf([note], () => views.setFigureText(OVERVIEW, note, text));
const place = (node: string, x: number, y: number) => editOf([node], () => views.updateNodeBounds(OVERVIEW, node, box(x, y)));
const putInside = (node: string, container: string | undefined) => editOf([node, container], () => views.setNodeParent(OVERVIEW, node, container));
const takeOff = (iri: string) =>
  editOf([iri], () => (iri.includes('#link-') ? views.removeRelationshipFromView(OVERVIEW, iri) : views.removeElementFromView(OVERVIEW, iri)));
const deleteOverlay = (overlay: string) => editOf([overlay], () => apply(deleteOverlayChange(store, views, overlay)));
const renameOverlay = (overlay: string, name: string) => editOf([overlay], () => apply(renameOverlayChange(store, overlay, name)));
const deleteElement = (element: string) => editOf([element], () => elements.deleteElement(element));
const rename = (concept: string, name: string) =>
  editOf([concept], () => apply({ remove: store.getQuads(nn(concept), T.prefLabel), add: [triple(nn(concept), T.prefLabel, langLiteral(name))] }));
/** Reconnects a relationship from Billing, and its line on the diagram with it. */
const reconnect = (relationship: string, to: string) =>
  editOf([relationship, to], () => {
    relationships.reconnectRelationship(relationship, BILLING, to);
    views.refreshLinksOf(relationship);
  });
const retype = (relationship: string, classIri: string) => editOf([relationship], () => void relationships.retypeRelationship(relationship, classIri));
const deleteRelationship = (relationship: string) => editOf([relationship], () => relationships.deleteRelationship(relationship));

beforeAll(async () => {
  store = new OxigraphRdfStore();
  const loader = new N3MetamodelLoader(new N3TtlParser(), store);
  await loader.loadCoreAssets();
  await loader.loadBundledMetamodel('archimate4');
  shapesRules = SingleValued.from(store);
  elements = new OxigraphElementManager(store);
  relationships = new OxigraphRelationshipManager(store);
  views = new OxigraphViewManager(store);
  base = version(
    [],
    () => {
      store.addQuads([triple(nn(MODEL), T.rdfType, T.Model)]);
      for (const [iri, label] of [
        [BILLING, 'Billing'],
        [PORTAL, 'Portal'],
        [CRM, 'CRM'],
      ]) {
        elements.createElement(`${AM4}ApplicationComponent`, MODEL, { iri, label });
      }
      relationships.createQualifiedRelationship({ iri: SERVING, typeIri: SERVING_CLASS, sourceIri: BILLING, targetIri: PORTAL, modelIri: MODEL, label: 'Invoices' });
      views.createView('Diagram', undefined, { iri: OVERVIEW, modelIri: MODEL, label: 'Overview' });
      views.addElementToView(OVERVIEW, BILLING, box(0, 0), { iri: BILLING_BOX });
      views.addElementToView(OVERVIEW, PORTAL, box(300, 0), { iri: PORTAL_BOX });
      views.addElementToView(OVERVIEW, CRM, box(300, 100), { iri: CRM_BOX });
      views.addRelationshipToView(OVERVIEW, SERVING, [{ x: 200, y: 20 }], {}, { iri: SERVING_LINE });
      for (const [iri, label] of [
        [TEAM, 'Team workshop'],
        [BOARD, 'Board review'],
      ]) {
        store.addQuads([triple(nn(iri), T.rdfType, T.Overlay), triple(nn(iri), T.prefLabel, langLiteral(label))]);
      }
    },
    paint(BILLING_BOX, YELLOW),
    drawFigure('note', REGIONS, 'Three regions', box(0, 200)),
    paint(REGIONS, YELLOW),
    drawLine('regions', REGIONS, PORTAL_BOX),
    drawFigure('group', SALES, 'Sales', box(600, 0, 300, 200)),
    drawFigure('note', OWNED, 'Owned by Sales', box(620, 20), undefined, SALES),
    drawFigure('note', REFUNDS, 'Who owns the refunds?', box(0, 300), TEAM),
    paint(REFUNDS, YELLOW),
    drawLine('refunds', REFUNDS, BILLING_BOX),
    drawLine('why', REFUNDS, SERVING_LINE),
    drawFigure('group', DECIDE, 'To decide', box(0, 400, 300, 200), TEAM),
    drawFigure('note', BUDGET, 'Budget?', box(20, 420), TEAM, DECIDE),
    highlight(BILLING_BOX, TEAM, GREEN),
    highlight(SERVING_LINE, TEAM, GREEN),
    drawFigure('note', PROVIDER, 'New provider from March', box(300, 200), BOARD),
    highlight(PORTAL_BOX, BOARD, GREEN),
  );
}, 30_000);
afterAll(() => store.dispose());

/** What is wrong with a model, except that something is drawn in the wrong overlay. */
const faultsOf = (lines: readonly string[]) => [...relationshipFaults(lines, CLASSES), ...drawnFaults(lines)];
/** Everything that is wrong with a model. */
const allFaultsOf = (lines: readonly string[]) => [...faultsOf(lines), ...placeFaults(lines)];

/** Merges two versions of `base` and checks that neither of them nor the merged model has a fault. */
function mergeOf(ours: readonly string[], theirs: readonly string[], from = base, singleValued = shapesRules): MergeResult {
  for (const lines of [from, ours, theirs]) expect(allFaultsOf(lines)).toEqual([]);
  const result = mergedBothWays(from, ours, theirs, { singleValued });
  expect(allFaultsOf(result.merged)).toEqual([]);
  return result;
}

/** What each combination of answers ends with, checked after every answer: `{ ours: [...], theirs: [...] }`. */
const answersOf = (result: MergeResult) => Object.fromEntries(answeredEveryWay(result, allFaultsOf));

/** The conflicts by what they are about, such as `deleted by ours: node-regions`. */
const questionsOf = (result: MergeResult) =>
  result.conflicts.map((c) => `${c.kind}${c.deletedBy ? ` by ${c.deletedBy}` : ''}: ${c.subjects.map((iri) => iri.replace(/^.*[/#]/, '')).join(' and ')}`);

describe('an overlay deleted on one side and used on the other', () => {
  const USES: Array<[string, Edit]> = [
    ['draws a note in it', drawNote('new', TEAM)],
    ['draws a note inside its group', drawNote('new', TEAM, DECIDE)],
    ['draws a line from its note', drawLine('new', REFUNDS, PORTAL_BOX)],
    ['draws a line in it between two boxes', drawLine('new', BILLING_BOX, PORTAL_BOX, TEAM)],
    ['highlights another box in it', highlight(PORTAL_BOX, TEAM, RED)],
    ['changes a highlight in it', highlight(BILLING_BOX, TEAM, RED)],
    ['moves a note of the diagram into it', moveInto(TEAM, REGIONS)],
    ['moves a note into it out of a group of the diagram', moveInto(TEAM, OWNED)],
    ['moves a note of the other overlay into it', moveInto(TEAM, PROVIDER)],
    ['reconnects a line of the diagram to its note', reconnectLine(REGIONS_LINE, REFUNDS, PORTAL_BOX)],
    ['renames it', renameOverlay(TEAM, 'Team workshop, March')],
    ['moves its note on the drawing', place(REFUNDS, 500, 300)],
    ['changes the text of its note', write(REFUNDS, 'Finance owns the refunds')],
    ['changes the look of its note', paint(REFUNDS, RED)],
    ['gives another note of it a look', paint(BUDGET, RED)],
    ['changes the route of its line', reroute(REFUNDS_LINE, 10)],
    ['puts its note inside its group', putInside(REFUNDS, DECIDE)],
  ];
  for (const [which, rulesOf] of [
    ['with the rules that the shapes give', () => shapesRules],
    ['with the built-in rules', () => SingleValued.builtIn()],
  ] as const) {
    describe(which, () => {
      it.each(USES)('the other side %s: one conflict, and each answer gives the whole of one side’s version', (_, use) => {
        const ours = version(base, deleteOverlay(TEAM));
        const theirs = version(base, use);
        const result = mergeOf(ours, theirs, base, rulesOf());
        expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([['deleted', 'ours']]);
        // Until it is answered, the model has the overlay with everything in it, and what the other side did.
        expect(result.merged).toEqual(theirs);
        expect(answersOf(result)).toEqual({ ours, theirs });
      });
    });
  }

  it('the other side only removes things from it: no conflict, and the overlay is deleted', () => {
    const ours = version(base, deleteOverlay(TEAM));
    const theirs = version(base, takeOff(REFUNDS), highlight(BILLING_BOX, TEAM, null), paint(BUDGET, null));
    expect(mergeOf(ours, theirs)).toEqual({ merged: ours, conflicts: [] });
  });

  it('the other side moves its note into another overlay: keeping the note keeps it there, without the deleted overlay', () => {
    const ours = version(base, deleteOverlay(TEAM));
    const theirs = version(base, moveInto(BOARD, REFUNDS));
    const result = mergeOf(ours, theirs);
    // The question is about the note and the two lines that went along with it, not about the overlay.
    expect(questionsOf(result)).toEqual(['deleted by ours: link-refunds and link-why and node-refunds']);
    expect(answersOf(result)).toEqual({ ours, theirs: version(base, moveInto(BOARD, REFUNDS), deleteOverlay(TEAM)) });
  });

  it('the other side moves one note of it away and draws another in it: two questions, each with its own answer', () => {
    const ours = version(base, deleteOverlay(TEAM));
    const theirs = version(base, moveInto(BOARD, BUDGET), drawNote('new', TEAM));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual([expect.stringMatching(/^deleted by ours: team and /), 'deleted by ours: node-budget']);
    expect(answersOf(result)).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      'ours theirs': version(base, moveInto(BOARD, BUDGET), deleteOverlay(TEAM)),
      'theirs ours': version(base, takeOff(BUDGET), drawNote('new', TEAM)),
    });
  });

  it.each<[string, Edit]>([
    ['made its note part of the diagram', moveOut(REFUNDS)],
    ['moved its note into another overlay', moveInto(BOARD, REFUNDS)],
    ['moved the note of its group into another overlay', moveInto(BOARD, BUDGET)],
    ['reconnected its line to the note of another overlay', reconnectLine(REFUNDS_LINE, PROVIDER, BILLING_BOX)],
  ])('the deleting side %s first: that stays, whatever is answered', (_, first) => {
    const ours = version(base, first, deleteOverlay(TEAM));
    const theirs = version(base, write(DECIDE, 'Still to decide'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs: version(base, first, write(DECIDE, 'Still to decide')) });
  });

  it('both sides move one note, and one of them then deletes the overlay that the other moved it into: one question', () => {
    const ours = version(base, moveInto(BOARD, OWNED), deleteOverlay(TEAM));
    const theirs = version(base, moveInto(TEAM, OWNED));
    const result = mergeOf(ours, theirs);
    expect(result.conflicts).toHaveLength(1);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('each side reconnects another end of its line, and one of them then deletes it: one question, and the line leads as one side has it', () => {
    const ours = version(base, reconnectLine(REFUNDS_LINE, PROVIDER, BILLING_BOX), deleteOverlay(TEAM));
    const theirs = version(base, reconnectLine(REFUNDS_LINE, REFUNDS, PORTAL_BOX));
    const result = mergeOf(ours, theirs);
    expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([['deleted', 'ours']]);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('one side moves a note of it away and deletes it, and the other puts the note inside its group: one question decides where the note is', () => {
    const [note, withNote] = [nodeIri('loose'), version(base, drawNote('loose', TEAM))];
    const ours = version(withNote, moveInto(BOARD, note), deleteOverlay(TEAM));
    const theirs = version(withNote, putInside(note, DECIDE));
    const result = mergeOf(ours, theirs, withNote);
    expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([['deleted', 'ours']]);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('one side moves a line of it away and deletes it, and the other reconnects the line and renames it: the line has both changes', () => {
    const withLine = version(base, drawLine('new', BILLING_BOX, PORTAL_BOX, TEAM));
    const [moved, reconnected] = [moveInto(BOARD, lineIri('new')), reconnectLine(lineIri('new'), BILLING_BOX, CRM_BOX)];
    const ours = version(withLine, moved, deleteOverlay(TEAM));
    const theirs = version(withLine, reconnected, renameOverlay(TEAM, 'Team workshop, March'));
    expect(answersOf(mergeOf(ours, theirs, withLine))).toEqual({
      ours: version(withLine, moved, reconnected, deleteOverlay(TEAM)),
      theirs: version(withLine, moved, reconnected, renameOverlay(TEAM, 'Team workshop, March')),
    });
  });

  it('both sides move its note elsewhere: while it is not decided where to, the note is where the deleting side has it', () => {
    const ours = version(base, moveInto(BOARD, BUDGET), deleteOverlay(TEAM));
    const theirs = version(base, moveOut(BUDGET));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual(['value: node-budget']);
    expect(result.merged).toEqual(ours);
    expect(answersOf(result)).toEqual({ ours, theirs: version(base, moveOut(BUDGET), deleteOverlay(TEAM)) });
  });

  it('both sides move its note elsewhere and delete it: until it is decided where to, the note is where one of them has it', () => {
    const ours = version(base, moveInto(BOARD, BUDGET), deleteOverlay(TEAM));
    const theirs = version(base, moveOut(BUDGET), deleteOverlay(TEAM));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual(['value: node-budget']);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('both sides move its note elsewhere, and the overlay is kept for another reason: two questions that do not depend on each other', () => {
    const ours = version(base, moveInto(BOARD, BUDGET), deleteOverlay(TEAM));
    const theirs = version(base, moveOut(BUDGET), renameOverlay(TEAM, 'Team workshop, March'));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual([expect.stringMatching(/^deleted by ours: team and /), 'value: node-budget']);
    expect(answersOf(result)).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      'ours theirs': version(base, moveOut(BUDGET), deleteOverlay(TEAM)),
      'theirs ours': version(base, moveInto(BOARD, BUDGET), renameOverlay(TEAM, 'Team workshop, March')),
    });
  });

  it('each side moves the same note into an overlay that the other side deletes: until it is decided, the note is where it was', () => {
    const ours = version(base, moveInto(TEAM, OWNED), deleteOverlay(BOARD));
    const theirs = version(base, moveInto(BOARD, OWNED), deleteOverlay(TEAM));
    const { merged, conflicts } = mergeOf(ours, theirs);
    expect(merged).toEqual(version(base, putInside(OWNED, undefined)));
    for (const [side, lines] of [['ours', ours], ['theirs', theirs]] as const) {
      expect(conflicts.reduce((model, conflict) => applyChoice(model, conflict, side), merged)).toEqual(lines);
    }
  });

  it('the other side deletes its note as well and draws another in it: the deleted note stays deleted', () => {
    const ours = version(base, deleteOverlay(TEAM));
    const theirs = version(base, takeOff(REFUNDS), drawNote('new', TEAM));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs });
  });

  it('the other side moves a note into it and deletes the group that the note was in: deleting the overlay puts the note back in no group', () => {
    const ours = version(base, deleteOverlay(TEAM));
    const theirs = version(base, moveInto(TEAM, OWNED), takeOff(SALES));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours: version(base, takeOff(SALES), deleteOverlay(TEAM)), theirs });
  });
});

describe('something else deleted on one side and used on the other', () => {
  it.each<[string, Edit, Edit]>([
    ['a note, and the other side highlights it', takeOff(REGIONS), highlight(REGIONS, BOARD, RED)],
    ['a note, and the other side reconnects a line to it', takeOff(REGIONS), reconnectLine(REFUNDS_LINE, REFUNDS, REGIONS)],
    ['a note, and the other side changes its look', takeOff(REGIONS), paint(REGIONS, RED)],
    ['the look of a note, and the other side changes that look', paint(REGIONS, null), paint(REGIONS, RED)],
    ['a group around a note, and the other side changes the text of the group', takeOff(DECIDE), write(DECIDE, 'Still to decide')],
    ['an element, and the other side highlights its box', deleteElement(PORTAL), highlight(PORTAL_BOX, TEAM, RED)],
    ['an element, and the other side moves its box', deleteElement(BILLING), place(BILLING_BOX, 40, 40)],
    ['an element, and the other side reconnects a line to its box', deleteElement(PORTAL), reconnectLine(REFUNDS_LINE, REFUNDS, PORTAL_BOX)],
    ['an element, and the other side reconnects a relationship to it', deleteElement(CRM), reconnect(SERVING, CRM)],
  ])('%s: one conflict, and each answer gives the whole of one side’s version', (_, deletion, use) => {
    const ours = version(base, deletion);
    const theirs = version(base, use);
    const result = mergeOf(ours, theirs);
    expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([['deleted', 'ours']]);
    expect(result.merged).toEqual(theirs);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('a box taken off the diagram and highlighted on the other side: deleting it takes the highlight along', () => {
    const ours = version(base, takeOff(PORTAL_BOX));
    expect(answersOf(mergeOf(ours, version(base, highlight(PORTAL_BOX, TEAM, RED))))).toMatchObject({ ours });
  });

  it('a highlighted note, and the other side moves it into another overlay: it comes back there, with its highlight', () => {
    const highlighted = version(base, highlight(REGIONS, TEAM, RED));
    const ours = version(highlighted, takeOff(REGIONS));
    const theirs = version(highlighted, moveInto(BOARD, REGIONS));
    expect(answersOf(mergeOf(ours, theirs, highlighted))).toEqual({ ours, theirs });
  });

  it('a note and the overlay that the other side highlights it in: one question', () => {
    const ours = version(base, takeOff(REGIONS), deleteOverlay(TEAM));
    const theirs = version(base, highlight(REGIONS, TEAM, RED));
    const result = mergeOf(ours, theirs);
    expect(result.conflicts).toHaveLength(1);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('two notes that the other side reconnects one line to: one question, because the line cannot have one of its ends', () => {
    const ours = version(base, takeOff(REGIONS), takeOff(OWNED));
    const theirs = version(base, reconnectLine(REFUNDS_LINE, REGIONS, OWNED));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual([expect.stringMatching(/^deleted by ours: .*node-owned and node-regions$/)]);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('a note and an overlay, and the other side moves a line into the overlay and reconnects it to the note: one question', () => {
    const ours = version(base, takeOff(OWNED), deleteOverlay(TEAM));
    const theirs = version(base, moveInto(TEAM, REGIONS_LINE), reconnectLine(REGIONS_LINE, OWNED, PORTAL_BOX));
    const result = mergeOf(ours, theirs);
    expect(result.conflicts).toHaveLength(1);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('a group on one side and the note in it on the other, each changed by the side that has it: two questions that do not depend on each other', () => {
    const ours = version(base, takeOff(DECIDE), place(BUDGET, 500, 300));
    const theirs = version(base, takeOff(BUDGET), write(DECIDE, 'Still to decide'));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual(['deleted by theirs: node-budget', 'deleted by ours: node-decide']);
    expect(answersOf(result)).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      // Both are kept, but no longer one inside the other.
      'ours theirs': version(base, putInside(BUDGET, undefined), place(BUDGET, 500, 300), write(DECIDE, 'Still to decide')),
      'theirs ours': version(base, takeOff(BUDGET), takeOff(DECIDE)),
    });
  });

  it('a group with its note, and the other side changes the note: the note comes back in no group', () => {
    const ours = version(base, takeOff(DECIDE), takeOff(BUDGET));
    const theirs = version(base, write(BUDGET, 'Which budget?'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs: version(base, takeOff(DECIDE), write(BUDGET, 'Which budget?')) });
  });

  it('a group, and the other side renames it and deletes the note in it: the group comes back without the note', () => {
    const ours = version(base, takeOff(DECIDE));
    const theirs = version(base, write(DECIDE, 'Still to decide'), takeOff(BUDGET));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours: version(base, takeOff(DECIDE), takeOff(BUDGET)), theirs });
  });

  it('two notes joined by a line, and the other side changes one of them: that note comes back without the line', () => {
    const joined = version(base, drawLine('joining', REGIONS, OWNED));
    const ours = version(joined, takeOff(REGIONS), takeOff(OWNED));
    const theirs = version(joined, write(OWNED, 'Owned by Sales and Finance'));
    expect(answersOf(mergeOf(ours, theirs, joined))).toEqual({ ours, theirs: version(joined, takeOff(REGIONS), write(OWNED, 'Owned by Sales and Finance')) });
  });

  it('two notes with one look between them, and the other side changes the text of one: only that note comes back, with the look', () => {
    // The editor gives every note a look of its own. Another tool can write one look for several notes, and delete it
    // with the last of them.
    const look = nn(`${SHOP}looks/plain`);
    const shared = version(base, drawNote('first'), drawNote('second'), () =>
      store.addQuads([triple(look, T.rdfType, T.Style), ...['first', 'second'].map((name) => triple(nn(nodeIri(name)), T.visStyle, look))]),
    );
    const ours = version(shared, takeOff(nodeIri('first')), takeOff(nodeIri('second')), () => store.removeQuads(store.getQuads(look)));
    const theirs = version(shared, write(nodeIri('second'), 'Changed'));
    expect(answersOf(mergeOf(ours, theirs, shared))).toEqual({ ours, theirs: version(shared, takeOff(nodeIri('first')), write(nodeIri('second'), 'Changed')) });
  });

  it('an element that the deleting side reconnected a relationship away from first: the relationship keeps its new end', () => {
    const ours = version(base, reconnect(SERVING, CRM), deleteElement(PORTAL));
    const theirs = version(base, rename(PORTAL, 'Customer portal'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs: version(base, reconnect(SERVING, CRM), rename(PORTAL, 'Customer portal')) });
  });

  it('an element that the other side reconnects a relationship to, which the deleting side makes a flow: one question settles both', () => {
    const ours = version(base, retype(SERVING, FLOW_CLASS), deleteElement(CRM));
    const theirs = version(base, reconnect(SERVING, CRM));
    const result = mergeOf(ours, theirs);
    expect(questionsOf(result)).toEqual(['deleted by ours: crm and node-crm']);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('an element with a relationship that the other side deletes as well: the relationship stays deleted', () => {
    const ours = version(base, deleteElement(PORTAL));
    const theirs = version(base, deleteRelationship(SERVING), rename(PORTAL, 'Customer portal'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs });
  });

  it('a named style that the deleting side based a look on another one than first: the look follows the other one', () => {
    let strategic = '';
    let critical = '';
    const basedOn = (style: string): Edit => () => views.setAppearance(OVERVIEW, REGIONS, { basedOn: style });
    const styled = version(base, () => {
      const set = newStyleSetChange(store, MODEL, 'Looks of the shop');
      const styles = [newNamedStyleChange(set.iri, 'Strategic', { fillColor: YELLOW }), newNamedStyleChange(set.iri, 'Critical', { fillColor: RED })];
      [strategic, critical] = styles.map((style) => style.iri);
      for (const change of [set, ...styles]) apply(change);
      basedOn(strategic)();
    });
    const recolour: Edit = () => apply(namedStyleChange(store, strategic, { fillColor: GREEN }));
    const ours = version(styled, basedOn(critical), () => apply(deleteNamedStyleChange(store, strategic)));
    const theirs = version(styled, recolour);
    expect(answersOf(mergeOf(ours, theirs, styled))).toEqual({ ours, theirs: version(styled, basedOn(critical), recolour) });
  });
});

describe('something that both sides deleted', () => {
  it('a relationship, because each side deleted one of its ends and renamed the other: it comes back only with both ends', () => {
    const [renameBilling, renamePortal] = [rename(BILLING, 'Billing and dunning'), rename(PORTAL, 'Customer portal')];
    const ours = version(base, deleteElement(BILLING), renamePortal);
    const theirs = version(base, deleteElement(PORTAL), renameBilling);
    const result = mergeOf(ours, theirs);
    expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([
      ['deleted', 'ours'],
      ['deleted', 'theirs'],
    ]);
    const bothKept = version(base, renameBilling, renamePortal);
    expect(result.merged).toEqual(bothKept);
    expect(answersOf(result)).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      'theirs ours': bothKept,
      'ours theirs': version(base, deleteElement(BILLING), deleteElement(PORTAL)),
    });
  });

  it('a line, because one side deleted the overlay of its note and the other the element at its other end: it comes back only with both', () => {
    const [renameBilling, rewrite] = [rename(BILLING, 'Billing and dunning'), write(REFUNDS, 'Finance owns the refunds')];
    const ours = version(base, deleteOverlay(TEAM), renameBilling);
    const theirs = version(base, deleteElement(BILLING), rewrite);
    const result = mergeOf(ours, theirs);
    expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([
      ['deleted', 'theirs'],
      ['deleted', 'ours'],
    ]);
    const bothKept = version(base, renameBilling, rewrite);
    expect(result.merged).toEqual(bothKept);
    expect(answersOf(result)).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      'ours theirs': bothKept,
      'theirs ours': version(base, deleteElement(BILLING), deleteOverlay(TEAM)),
    });
  });

  it('a line whose note one side also moved into another overlay: it stays deleted, because it would come back in the overlay that the note left', () => {
    const [moveNote, renameBilling] = [moveInto(BOARD, REFUNDS), rename(BILLING, 'Billing and dunning')];
    const ours = version(base, moveNote, deleteElement(BILLING));
    const theirs = version(base, takeOff(REFUNDS), renameBilling);
    expect(answersOf(mergeOf(ours, theirs))).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      'theirs ours': version(base, moveNote, renameBilling, takeOff(REFUNDS_LINE), takeOff(WHY_LINE)),
      'ours theirs': version(base, deleteElement(BILLING), takeOff(REFUNDS)),
    });
  });

  it('a relationship, which one side deleted with both its ends and the other side by itself: it stays deleted, and each end is a question of its own', () => {
    const [renameBilling, renamePortal] = [rename(BILLING, 'Billing and dunning'), rename(PORTAL, 'Customer portal')];
    const ours = version(base, deleteElement(BILLING), deleteElement(PORTAL));
    const theirs = version(base, deleteRelationship(SERVING), renameBilling, renamePortal);
    const result = mergeOf(ours, theirs);
    expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([
      ['deleted', 'ours'],
      ['deleted', 'ours'],
    ]);
    expect(answersOf(result)).toEqual({
      'ours ours': ours,
      'theirs theirs': theirs,
      'ours theirs': version(base, deleteElement(BILLING), renamePortal),
      'theirs ours': version(base, deleteElement(PORTAL), renameBilling),
    });
  });
});

describe('an element placed on the diagram by both sides', () => {
  it('leaves nothing of the placement that is not chosen: its look and its highlight go with it', () => {
    const placeCrm = (name: string): Edit => () => void views.addElementToView(OVERVIEW, CRM, box(900, 0), { iri: nodeIri(name) });
    const without = version(base, takeOff(CRM_BOX));
    const ours = version(without, placeCrm('ours'), paint(nodeIri('ours'), RED), highlight(nodeIri('ours'), TEAM, RED));
    const theirs = version(without, placeCrm('theirs'), highlight(nodeIri('theirs'), BOARD, GREEN));
    const result = mergeOf(ours, theirs, without);
    expect(result.conflicts.map((c) => c.kind)).toEqual(['placement']);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });
});

describe('any edits of a diagram with overlays', () => {
  /** What a side can change, by a name for what the edit draws anew. */
  const CHANGES: Array<[string, (name: string) => Edit]> = [
    ['draws a note in the workshop', (name) => drawNote(name, TEAM)],
    ['draws a note in the workshop’s group', (name) => drawNote(name, TEAM, DECIDE)],
    ['draws a note in the board review', (name) => drawNote(name, BOARD)],
    ['draws a note', (name) => drawNote(name)],
    ['draws a line from the refunds note to Portal', (name) => drawLine(name, REFUNDS, PORTAL_BOX)],
    ['draws a line from the budget note to the refunds note’s line', (name) => drawLine(name, BUDGET, REFUNDS_LINE)],
    ['draws a line in the workshop between the boxes', (name) => drawLine(name, BILLING_BOX, PORTAL_BOX, TEAM)],
    ['draws a line from the regions note to the refunds note', (name) => drawLine(name, REGIONS, REFUNDS)],
    ['moves the refunds note into the board review', () => moveInto(BOARD, REFUNDS)],
    ['makes the refunds note part of the diagram', () => moveOut(REFUNDS)],
    ['moves the group of the workshop into the board review', () => moveInto(BOARD, DECIDE)],
    ['moves the budget note into the board review', () => moveInto(BOARD, BUDGET)],
    ['moves the provider note into the workshop', () => moveInto(TEAM, PROVIDER)],
    ['moves the regions note into the workshop', () => moveInto(TEAM, REGIONS)],
    ['moves the regions note into the board review', () => moveInto(BOARD, REGIONS)],
    ['moves the Sales note into the workshop', () => moveInto(TEAM, OWNED)],
    ['highlights Billing in the workshop', () => highlight(BILLING_BOX, TEAM, RED)],
    ['removes the highlight of Billing in the workshop', () => highlight(BILLING_BOX, TEAM, null)],
    ['highlights Portal in the workshop', () => highlight(PORTAL_BOX, TEAM, RED)],
    ['highlights the regions note in the workshop', () => highlight(REGIONS, TEAM, RED)],
    ['highlights the refunds note in the board review', () => highlight(REFUNDS, BOARD, RED)],
    ['moves the refunds note on the drawing', () => place(REFUNDS, 500, 300)],
    ['moves Billing on the drawing', () => place(BILLING_BOX, 40, 40)],
    ['changes the text of the refunds note', () => write(REFUNDS, 'Finance owns the refunds')],
    ['changes the look of the refunds note', () => paint(REFUNDS, RED)],
    ['gives the budget note a look', () => paint(BUDGET, RED)],
    ['puts the refunds note inside the group of the workshop', () => putInside(REFUNDS, DECIDE)],
    ['takes the budget note out of its group', () => putInside(BUDGET, undefined)],
    ['reconnects the refunds note’s line to Portal', () => reconnectLine(REFUNDS_LINE, REFUNDS, PORTAL_BOX)],
    ['reconnects the refunds note’s line to the provider note', () => reconnectLine(REFUNDS_LINE, PROVIDER, BILLING_BOX)],
    ['reroutes the refunds note’s line', () => reroute(REFUNDS_LINE, 10)],
    ['renames the workshop', () => renameOverlay(TEAM, 'Team workshop, March')],
    ['renames Portal', () => rename(PORTAL, 'Customer portal')],
    ['makes the serving a flow', () => retype(SERVING, FLOW_CLASS)],
    ['reconnects the serving to CRM', () => reconnect(SERVING, CRM)],
  ];
  /** What a side can delete. */
  const DELETIONS: Array<[string, () => Edit]> = [
    ['deletes the workshop', () => deleteOverlay(TEAM)],
    ['deletes the board review', () => deleteOverlay(BOARD)],
    ...([
      ['the refunds note', REFUNDS],
      ['the group of the workshop', DECIDE],
      ['the budget note', BUDGET],
      ['the provider note', PROVIDER],
      ['the regions note', REGIONS],
      ['Billing', BILLING_BOX],
      ['the line of the serving', SERVING_LINE],
      ['the refunds note’s line', REFUNDS_LINE],
    ].map(([what, iri]) => [`takes off ${what}`, () => takeOff(iri)]) as Array<[string, () => Edit]>),
    ['deletes Portal', () => deleteElement(PORTAL)],
    ['deletes CRM', () => deleteElement(CRM)],
    ['deletes the serving', () => deleteRelationship(SERVING)],
  ];
  const changes = fc.array(fc.constantFrom(...CHANGES), { minLength: 1, maxLength: 4 });
  const deletionsAndChanges = fc.array(fc.oneof({ weight: 2, arbitrary: fc.constantFrom(...DELETIONS) }, { weight: 3, arbitrary: fc.constantFrom(...CHANGES) }), {
    minLength: 1,
    maxLength: 4,
  });
  const versionBy = (side: string, edits: ReadonlyArray<[string, (name: string) => Edit]>) => version(base, ...edits.map(([, edit], n) => edit(`${side}-${n}`)));

  /** Runs per property; `MERGE_RUNS=1000 npx vitest …` for a longer search. */
  const RUNS = { numRuns: Number(process.env.MERGE_RUNS ?? 60) };

  it('leave nothing in pieces and nothing that names what is gone, if one side deletes: in the merged model and after any answers in any order', () => {
    fc.assert(
      fc.property(deletionsAndChanges, changes, (ourEdits, theirEdits) => {
        const result = mergedBothWays(base, versionBy('ours', ourEdits), versionBy('theirs', theirEdits), { singleValued: shapesRules });
        expect(faultsOf(result.merged)).toEqual([]);
        answeredEveryWay(result, faultsOf);
      }),
      RUNS,
    );
  });

  // If both sides delete, a thing can lose both the place that it had and the place that it was given: the overlay that
  // a note was in and the one that it was moved into, or the two elements that a relationship led to before and after.
  const PLACES = [IRI.visSource, IRI.visTarget, IRI.inOverlay, IRI.inNode, IRI.source, IRI.target];
  const isPlaceGone = (fault: string) => PLACES.some((p) => fault.includes(` names something that the model does not have: <${p}> `));

  it('leave nothing else wrong than a thing in a place that is gone, if both sides delete, and nothing at all while the conflicts are open', () => {
    fc.assert(
      fc.property(deletionsAndChanges, deletionsAndChanges, (ourEdits, theirEdits) => {
        const result = mergedBothWays(base, versionBy('ours', ourEdits), versionBy('theirs', theirEdits), { singleValued: shapesRules });
        expect(faultsOf(result.merged)).toEqual([]);
        answeredEveryWay(result, (lines) => faultsOf(lines).filter((fault) => !isPlaceGone(fault)));
      }),
      RUNS,
    );
  });

  it('give a version back when it is merged with itself or with an unchanged base', () => {
    fc.assert(
      fc.property(deletionsAndChanges, (edits) => {
        const edited = versionBy('ours', edits);
        const options = { singleValued: shapesRules };
        expect(mergeSnapshots(base, edited, edited, options)).toEqual({ merged: edited, conflicts: [] });
        expect(mergeSnapshots(base, base, edited, options)).toEqual({ merged: edited, conflicts: [] });
        expect(mergeSnapshots(base, edited, base, options)).toEqual({ merged: edited, conflicts: [] });
      }),
      RUNS,
    );
  });
});
