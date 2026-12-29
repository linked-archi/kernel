/**
 * The three-way merge of a model on which one side deletes an element, a box or
 * a view that the other side used.
 *
 * An element is more than its own statements. It has custom properties, names
 * and pictures for each audience, and a look of its own, each a resource that
 * goes with it. A box has a look and what its label says. If the answer is to
 * keep the element, all of these come back with it, and if the answer is to
 * delete it, none of what the other side added to it is left (KReq 5.6).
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
import { conceptStyleChange, savedLookOf } from '../concept-styles.js';
import { contextNameChange } from '../context-names.js';
import {
  CUSTOM_PROPERTY,
  PAIR_NAME,
  PAIR_VALUE,
  PROPERTY_VALUE,
  addCustomProperty,
  customPropertiesOf,
  removeCustomProperty,
  setCustomPropertyValue,
} from '../custom-properties.js';
import { OxigraphElementManager } from '../element-manager.js';
import { pictureChange } from '../element-pictures.js';
import { quadsOfSnapshot, type MergeResult } from '../model-merge.js';
import { modelQuads } from '../model-queries.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { snapshotOf } from '../version-history.js';
import { OxigraphViewManager } from '../view-manager.js';
import { IRI, T, langLiteral, nn, triple } from '../vocabulary.js';
import { answeredEveryWay, drawnFaults, mergedBothWays, partFaults, presenceFaults, relationshipFaults, type WrittenWith } from './merge-checks.js';

const SHOP = 'https://example.org/shop/';
const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const SERVING_CLASS = `${AM4}Serving`;
const CLASSES: Record<string, WrittenWith> = { [SERVING_CLASS]: { plain: `${AM4}serves`, qualified: `${AM4}qualifiedServing` } };
const [MODEL, OVERVIEW, DETAIL, BILLING, PORTAL, CRM, INVOICES, BOARD] = [
  'model',
  'overview',
  'detail',
  'billing',
  'portal',
  'crm',
  'invoices',
  'context/board',
].map((name) => `${SHOP}${name}`);
const [BILLING_BOX, PORTAL_BOX, DETAIL_REFERENCE] = ['billing', 'portal', 'detail'].map((name) => `${OVERVIEW}#node-${name}`);
const [BILLING_DETAIL, CRM_DETAIL] = ['billing', 'crm'].map((name) => `${DETAIL}#node-${name}`);
const INVOICES_LINE = `${OVERVIEW}#link-invoices`;
const box = (x: number, y: number) => ({ x, y, width: 120, height: 55 });

// One store with the metamodel for the whole file. A version is built in it and read off as lines.
let store: OxigraphRdfStore;
let elements: OxigraphElementManager;
let relationships: OxigraphRelationshipManager;
let views: OxigraphViewManager;
let shapesRules: SingleValued;
/**
 * The model that the versions start from. Billing serves Portal (Invoices). The view "Overview" draws both, and a
 * reference that opens the view "Detail", which draws Billing and CRM.
 *
 * Billing has all that an element can have: two custom properties, of which one is an amount in euros, a name and a
 * picture for the board, a picture for everybody, and a look of its own, which its box on "Overview" is based on. The
 * label of that box is written with an expression.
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

const apply = (change: { remove: Quad[]; add: Quad[] }) => {
  if (change.remove.length > 0) store.removeQuads(change.remove);
  if (change.add.length > 0) store.addQuads(change.add);
};
/** Returns an edit of the things named. It changes nothing in a version that lacks one of them. */
const editOf =
  (iris: readonly string[], make: () => void): Edit =>
  () => {
    if (iris.every((iri) => store.getQuads(nn(iri)).length > 0)) make();
  };
const deleteElement = (element: string) => editOf([element], () => elements.deleteElement(element));
const deleteView = (view: string) => editOf([view], () => views.deleteView(view));
const takeOff = (view: string, iri: string) =>
  editOf([iri], () => (iri.includes('#link-') ? views.removeRelationshipFromView(view, iri) : views.removeElementFromView(view, iri)));
const place = (view: string, node: string, x: number, y: number) => editOf([view, node], () => views.updateNodeBounds(view, node, box(x, y)));
const draw = (view: string, element: string, name: string) =>
  editOf([view, element], () => void views.addElementToView(view, element, box(500, 500), { iri: `${view}#node-${name}`, another: true }));
const refer = (view: string, opened: string, name: string) =>
  editOf([view, opened], () => void views.addFigure(view, { kind: 'reference', view: opened, bounds: box(700, 0) }, `${view}#node-${name}`));
const rename = (concept: string, name: string) =>
  editOf([concept], () => apply({ remove: store.getQuads(nn(concept), T.prefLabel), add: [triple(nn(concept), T.prefLabel, langLiteral(name))] }));
const reroute = (x: number) => editOf([INVOICES_LINE], () => views.updateLinkWaypoints(OVERVIEW, INVOICES_LINE, [{ x, y: 5 }]));
const reconnect = (relationship: string, to: string) =>
  editOf([relationship, to], () => {
    relationships.reconnectRelationship(relationship, BILLING, to);
    views.refreshLinksOf(relationship);
  });
const addProperty = (owner: string, name: string, value: string, currency?: string) =>
  editOf([owner], () => void addCustomProperty(store, owner, name, value, undefined, undefined, currency));
/** The pair that holds an element's custom property. */
const pairOf = (owner: string, name: string) => customPropertiesOf(store, owner).find((property) => property.name === name)?.iri;
const setProperty = (owner: string, name: string, value: string): Edit => () => {
  const pair = pairOf(owner, name);
  if (pair) setCustomPropertyValue(store, pair, value);
};
const dropProperty = (owner: string, name: string): Edit => () => {
  const pair = pairOf(owner, name);
  if (pair) removeCustomProperty(store, owner, pair);
};
const nameForBoard = (concept: string, name: string | null) => editOf([concept], () => apply(contextNameChange(store, concept, BOARD, name)));
const picture = (concept: string, context: string | undefined, url: string | null) =>
  editOf([concept], () => apply(pictureChange(store, concept, context, url)));
const ownLook = (concept: string, fillColor: string) => editOf([concept], () => apply(conceptStyleChange(store, concept, undefined, { fillColor })));
const takeOwnLook = (view: string, node: string, concept: string): Edit =>
  editOf([node, concept], () => {
    const look = savedLookOf(store, concept);
    if (look) views.setAppearance(view, node, { basedOn: look.iri });
  });
const labelWith = (view: string, node: string, expression: string | null) => editOf([node], () => views.setLabelExpression(view, node, undefined, expression));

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
      relationships.createQualifiedRelationship({ iri: INVOICES, typeIri: SERVING_CLASS, sourceIri: BILLING, targetIri: PORTAL, modelIri: MODEL, label: 'Invoices' });
      views.createView('Diagram', undefined, { iri: OVERVIEW, modelIri: MODEL, label: 'Overview' });
      views.createView('Diagram', undefined, { iri: DETAIL, modelIri: MODEL, label: 'Detail' });
      views.addElementToView(OVERVIEW, BILLING, box(0, 0), { iri: BILLING_BOX });
      views.addElementToView(OVERVIEW, PORTAL, box(300, 0), { iri: PORTAL_BOX });
      views.addRelationshipToView(OVERVIEW, INVOICES, [{ x: 200, y: 20 }], {}, { iri: INVOICES_LINE });
      views.addElementToView(DETAIL, BILLING, box(0, 0), { iri: BILLING_DETAIL });
      views.addElementToView(DETAIL, CRM, box(300, 0), { iri: CRM_DETAIL });
    },
    refer(OVERVIEW, DETAIL, 'detail'),
    addProperty(BILLING, 'Cost center', '4711'),
    addProperty(BILLING, 'Budget', '1200.00', 'EUR'),
    nameForBoard(BILLING, 'Invoicing'),
    picture(BILLING, undefined, 'https://example.org/pictures/billing.svg'),
    picture(BILLING, BOARD, 'https://example.org/pictures/billing-board.svg'),
    ownLook(BILLING, '#fff59d'),
    takeOwnLook(OVERVIEW, BILLING_BOX, BILLING),
    labelWith(OVERVIEW, BILLING_BOX, '{skos:prefLabel} (billing)'),
  );
}, 30_000);
afterAll(() => store.dispose());

/** Everything that is wrong with a model. Every view of these models is a diagram, so `presenceFaults` can be asked. */
const faultsOf = (lines: readonly string[]) => [...relationshipFaults(lines, CLASSES), ...drawnFaults(lines), ...partFaults(lines), ...presenceFaults(lines)];

/** Merges two versions of `base` and checks that neither of them nor the merged model has a fault. */
function mergeOf(ours: readonly string[], theirs: readonly string[], from = base, singleValued = shapesRules): MergeResult {
  for (const lines of [from, ours, theirs]) expect(faultsOf(lines)).toEqual([]);
  const result = mergedBothWays(from, ours, theirs, { singleValued });
  expect(faultsOf(result.merged)).toEqual([]);
  return result;
}

/** What each combination of answers ends with, checked after every answer: `{ ours: [...], theirs: [...] }`. */
const answersOf = (result: MergeResult) => Object.fromEntries(answeredEveryWay(result, faultsOf));

/** The conflicts by what they are about, such as `deleted by ours: billing`. */
const questionsOf = (result: MergeResult) =>
  result.conflicts.map((c) => `${c.kind}${c.deletedBy ? ` by ${c.deletedBy}` : ''}: ${c.subjects.map((iri) => iri.replace(/^.*[/#]/, '')).join(' and ')}`);

describe('an element deleted on one side and used on the other', () => {
  const USES: Array<[string, Edit]> = [
    ['renames it', rename(BILLING, 'Billing and dunning')],
    ['changes the value of its custom property', setProperty(BILLING, 'Cost center', '4712')],
    ['changes the amount of its custom property', setProperty(BILLING, 'Budget', '1500.00')],
    ['adds a custom property to it', addProperty(BILLING, 'Owner', 'Finance')],
    ['adds an amount to it', addProperty(BILLING, 'Fee', '3.50', 'EUR')],
    ['changes its name for the board', nameForBoard(BILLING, 'Invoices and dunning')],
    ['changes its picture for the board', picture(BILLING, BOARD, 'https://example.org/pictures/other.svg')],
    ['changes its look', ownLook(BILLING, '#c8e6c9')],
    ['changes the label of its box', labelWith(OVERVIEW, BILLING_BOX, '{skos:prefLabel}')],
    ['gives its other box a label', labelWith(DETAIL, BILLING_DETAIL, '{skos:prefLabel}')],
    ['gives its other box its look', takeOwnLook(DETAIL, BILLING_DETAIL, BILLING)],
    ['moves its box', place(OVERVIEW, BILLING_BOX, 40, 40)],
    ['draws it once more', draw(OVERVIEW, BILLING, 'again')],
    ['reroutes the line of its relationship', reroute(210)],
  ];
  for (const [which, rulesOf] of [
    ['with the rules that the shapes give', () => shapesRules],
    ['with the built-in rules', () => SingleValued.builtIn()],
  ] as const) {
    it.each(USES)(`${which}, the other side %s: one conflict, and each answer gives the whole of one side’s version`, (_, use) => {
      const ours = version(base, deleteElement(BILLING));
      const theirs = version(base, use);
      const result = mergeOf(ours, theirs, base, rulesOf());
      expect(result.conflicts.map((c) => [c.kind, c.deletedBy])).toEqual([['deleted', 'ours']]);
      expect(result.merged).toEqual(theirs);
      expect(answersOf(result)).toEqual({ ours, theirs });
    });
  }

  it('asks about the element, and does not list its parts', () => {
    const ours = version(base, deleteElement(BILLING));
    const theirs = version(base, setProperty(BILLING, 'Budget', '1500.00'));
    const [question] = mergeOf(ours, theirs).conflicts;
    expect(question.subjects).toContain(BILLING);
    expect(question.subjects.filter((iri) => iri.startsWith(`${BILLING}/`))).toEqual([]);
  });

  it('the other side only takes a property and a name away: no conflict, and the element is deleted', () => {
    const ours = version(base, deleteElement(BILLING));
    const theirs = version(base, dropProperty(BILLING, 'Cost center'), nameForBoard(BILLING, null));
    expect(mergeOf(ours, theirs)).toEqual({ merged: ours, conflicts: [] });
  });

  it('the other side takes a property away and renames it: it comes back without that property', () => {
    const ours = version(base, deleteElement(BILLING));
    const theirs = version(base, dropProperty(BILLING, 'Budget'), rename(BILLING, 'Billing and dunning'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs });
  });
});

describe('what an element that is kept does not bring back', () => {
  it('another element that a custom property of it links to, if both were deleted', () => {
    const property = nn(`${BILLING}/property/successor`);
    const linked = version(base, () =>
      store.addQuads([
        triple(nn(BILLING), nn(CUSTOM_PROPERTY), property),
        triple(property, T.rdfType, nn(PROPERTY_VALUE)),
        triple(property, nn(PAIR_NAME), langLiteral('Successor')),
        triple(property, nn(PAIR_VALUE), nn(CRM)),
      ]),
    );
    const ours = version(linked, deleteElement(BILLING), deleteElement(CRM));
    const theirs = version(linked, rename(BILLING, 'Billing and dunning'));
    const result = mergedBothWays(linked, ours, theirs, { singleValued: shapesRules });
    expect(result.conflicts).toHaveLength(1);
    expect(result.merged.filter((line) => line.startsWith(`<${CRM}>`))).toEqual([]);
    expect(result.merged).toContain(`<${BILLING}> <${CUSTOM_PROPERTY}> <${property.value}> .`);
  });

  it('its place in a view, if the box of it that the deleting side took off first is not kept', () => {
    const ours = version(base, takeOff(OVERVIEW, PORTAL_BOX), deleteElement(BILLING));
    const theirs = version(base, rename(BILLING, 'Billing and dunning'));
    // The relationship comes back in the model. The view does not draw it without the box of Portal, nor present it.
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs: version(base, takeOff(OVERVIEW, PORTAL_BOX), rename(BILLING, 'Billing and dunning')) });
  });
});

describe('a part deleted on one side and changed on the other, on an element that both sides keep', () => {
  it.each<[string, Edit, Edit]>([
    ['a custom property', dropProperty(BILLING, 'Cost center'), setProperty(BILLING, 'Cost center', '4712')],
    ['a picture for the board', picture(BILLING, BOARD, null), picture(BILLING, BOARD, 'https://example.org/pictures/other.svg')],
    ['a label of a box', labelWith(OVERVIEW, BILLING_BOX, null), labelWith(OVERVIEW, BILLING_BOX, '{skos:prefLabel}')],
  ])('%s: one conflict about the part, and keeping it gives it back to the element', (_, remove, change) => {
    const renameIt = rename(BILLING, 'Billing and dunning');
    const ours = version(base, remove, renameIt);
    const theirs = version(base, change);
    const result = mergeOf(ours, theirs);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]).toMatchObject({ kind: 'deleted', deletedBy: 'ours' });
    expect(answersOf(result)).toEqual({ ours, theirs: version(base, change, renameIt) });
  });
});

describe('a picture that two elements share', () => {
  // The editor gives every element a picture of its own. Another tool can write one for several elements.
  const SHARED = `${SHOP}pictures/shared`;
  const show = (concept: string): Edit => () =>
    store.addQuads([
      triple(nn(concept), T.prefVisNotation, nn(SHARED)),
      triple(nn(SHARED), T.rdfType, nn(IRI.ImageObject)),
      triple(nn(SHARED), nn(IRI.contentUrl), nn('https://example.org/pictures/shared.svg')),
    ]);

  it('stays with the element that is not deleted, if the other side gave it to both', () => {
    const ours = version(base, deleteElement(PORTAL));
    const theirs = version(base, show(PORTAL), show(CRM));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours: version(base, deleteElement(PORTAL), show(CRM)), theirs });
  });

  it('brings back only the element that the other side changed, if both were deleted', () => {
    const shared = version(base, show(PORTAL), show(CRM));
    const ours = version(shared, deleteElement(PORTAL), deleteElement(CRM));
    const theirs = version(shared, rename(CRM, 'Customers'));
    expect(answersOf(mergeOf(ours, theirs, shared))).toEqual({ ours, theirs: version(shared, deleteElement(PORTAL), rename(CRM, 'Customers')) });
  });
});

describe('a part that brings back what has it', () => {
  // The names decide in which order the merge comes to the label and to the boxes.
  it.each(['a-label', 'z-label'])('a label that two boxes share through one look, named %s: a change of it brings both back', (name) => {
    const [look, label] = [`${SHOP}looks/shared`, `${SHOP}${name}`].map(nn);
    const boxes = [CRM_DETAIL, BILLING_DETAIL];
    const shared = version(base, () =>
      store.addQuads([
        triple(look, T.rdfType, T.Style),
        triple(look, T.labelExpression, label),
        triple(label, T.rdfType, T.LabelExpression),
        triple(label, T.expression, langLiteral('{skos:prefLabel}')),
        ...boxes.map((node) => triple(nn(node), T.visStyle, look)),
      ]),
    );
    const ours = version(shared, ...boxes.map((node) => takeOff(DETAIL, node)), () => store.removeQuads([...store.getQuads(look), ...store.getQuads(label)]));
    const theirs = version(shared, place(DETAIL, CRM_DETAIL, 9, 9), () => {
      store.removeQuads(store.getQuads(label, T.expression));
      store.addQuads([triple(label, T.expression, langLiteral('{skos:prefLabel}!'))]);
    });
    expect(answersOf(mergeOf(ours, theirs, shared))).toEqual({ ours, theirs });
  });

  it('the label of a line, which another tool refers to: the line comes back with it', () => {
    const label = nn(`${INVOICES_LINE}-label`);
    const labelled = version(base, () =>
      store.addQuads([triple(nn(INVOICES_LINE), T.visLabel, label), triple(label, T.rdfType, T.LabelNode), triple(label, T.visView, nn(OVERVIEW))]),
    );
    const ours = version(labelled, takeOff(OVERVIEW, INVOICES_LINE));
    const theirs = version(labelled, () => store.addQuads([triple(nn(CRM), nn('https://example.org/tool/remark'), label)]));
    expect(answersOf(mergeOf(ours, theirs, labelled))).toEqual({ ours, theirs });
  });
});

describe('what a view presents', () => {
  it.each<[string, Edit, Edit]>([
    ['a box that the other side moved', takeOff(OVERVIEW, PORTAL_BOX), place(OVERVIEW, PORTAL_BOX, 400, 0)],
    ['a line that the other side rerouted', takeOff(OVERVIEW, INVOICES_LINE), reroute(210)],
    ['a reference that the other side moved', takeOff(OVERVIEW, DETAIL_REFERENCE), place(OVERVIEW, DETAIL_REFERENCE, 700, 90)],
  ])('%s and one side took off: the view presents its concept again when it is kept', (_, remove, change) => {
    const [ours, theirs] = [version(base, remove), version(base, change)];
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs });
  });

  it('an element that a catalog presents without drawing it: the catalog presents it again when the element is kept', () => {
    const CATALOG = `${SHOP}catalog`;
    const listed = version(base, () => {
      views.createView('Catalog', undefined, { iri: CATALOG, modelIri: MODEL, label: 'Applications' });
      views.addMember(CATALOG, BILLING);
    });
    const ours = version(listed, deleteElement(BILLING));
    const theirs = version(listed, rename(BILLING, 'Billing and dunning'));
    expect(Object.fromEntries(answeredEveryWay(mergedBothWays(listed, ours, theirs, { singleValued: shapesRules }), partFaults))).toEqual({ ours, theirs });
  });

  it('a box taken off on one side and a second one of its element drawn on the other: the element stays in the view, without a conflict', () => {
    const ours = version(base, takeOff(DETAIL, CRM_DETAIL));
    const theirs = version(base, draw(DETAIL, CRM, 'again'));
    const result = mergeOf(ours, theirs);
    expect(result).toEqual({ merged: version(base, draw(DETAIL, CRM, 'again'), takeOff(DETAIL, CRM_DETAIL)), conflicts: [] });
  });

  it('two boxes of one element taken off, and both moved on the other side: one question, because the view presents the element for both', () => {
    const twice = version(base, draw(DETAIL, CRM, 'again'));
    const again = `${DETAIL}#node-again`;
    const ours = version(twice, takeOff(DETAIL, CRM_DETAIL), takeOff(DETAIL, again));
    const theirs = version(twice, place(DETAIL, CRM_DETAIL, 9, 9), place(DETAIL, again, 8, 8));
    const result = mergeOf(ours, theirs, twice);
    expect(questionsOf(result)).toEqual(['deleted by ours: node-again and node-crm']);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('a box taken off, which the other side moved and drew a second one beside: the element stays in the view for the second one', () => {
    const ours = version(base, takeOff(DETAIL, CRM_DETAIL));
    const theirs = version(base, place(DETAIL, CRM_DETAIL, 9, 9), draw(DETAIL, CRM, 'again'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours: version(base, draw(DETAIL, CRM, 'again'), takeOff(DETAIL, CRM_DETAIL)), theirs });
  });

  it('two lines of one relationship, which the other side drew from two boxes that were taken off: one question', () => {
    const [again, portal] = [`${DETAIL}#node-again`, `${DETAIL}#node-portal`];
    // The third box of Billing stays, so the view presents Billing whatever is answered.
    const twice = version(base, draw(DETAIL, BILLING, 'again'), draw(DETAIL, BILLING, 'third'), draw(DETAIL, PORTAL, 'portal'));
    const lineFrom = (node: string, name: string): Edit => () =>
      void views.addRelationshipToView(DETAIL, INVOICES, [], { sourceNodeIri: node, targetNodeIri: portal }, { iri: `${DETAIL}#link-${name}`, another: true });
    const ours = version(twice, takeOff(DETAIL, BILLING_DETAIL), takeOff(DETAIL, again));
    const theirs = version(twice, lineFrom(BILLING_DETAIL, 'one'), lineFrom(again, 'two'));
    const result = mergeOf(ours, theirs, twice);
    expect(result.conflicts).toHaveLength(1);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  // An editor writes `arch:inView` with what it draws. A file edited by hand can have one without the other.
  it.each<[string, Edit[], Edit[]]>([
    ['the other side moved the box and removed the statement', [takeOff(DETAIL, CRM_DETAIL)], [place(DETAIL, CRM_DETAIL, 9, 9), () => views.removeMember(DETAIL, CRM)]],
    ['the deleting side left the statement', [takeOff(DETAIL, CRM_DETAIL), () => views.addMember(DETAIL, CRM)], [place(DETAIL, CRM_DETAIL, 9, 9)]],
  ])('a statement that was edited by hand, because %s: each answer still gives the whole of one side’s version', (_, our, their) => {
    const [ours, theirs] = [version(base, ...our), version(base, ...their)];
    const result = mergedBothWays(base, ours, theirs, { singleValued: shapesRules });
    expect(Object.fromEntries(answeredEveryWay(result, partFaults))).toEqual({ ours, theirs });
  });

  it('an element that both sides draw in a view: the label of the box that is not chosen goes with it', () => {
    const [mine, yours] = ['mine', 'yours'].map((name) => `${OVERVIEW}#node-${name}`);
    const ours = version(base, draw(OVERVIEW, CRM, 'mine'), labelWith(OVERVIEW, mine, '{skos:prefLabel} (mine)'));
    const theirs = version(base, draw(OVERVIEW, CRM, 'yours'), labelWith(OVERVIEW, yours, '{skos:prefLabel} (yours)'));
    const result = mergeOf(ours, theirs);
    expect(result.conflicts.map((c) => c.kind)).toEqual(['placement']);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it('two boxes of one element, of which the deleting side keeps a third: each is a question of its own', () => {
    const again = `${DETAIL}#node-again`;
    const thrice = version(base, draw(DETAIL, CRM, 'again'), draw(DETAIL, CRM, 'third'));
    const ours = version(thrice, takeOff(DETAIL, CRM_DETAIL), takeOff(DETAIL, again));
    const theirs = version(thrice, place(DETAIL, CRM_DETAIL, 9, 9), place(DETAIL, again, 8, 8));
    const result = mergeOf(ours, theirs, thrice);
    expect(result.conflicts).toHaveLength(2);
    answersOf(result);
  });
});

describe('a view deleted on one side', () => {
  it('a new reference to it on the other side: it goes with the view, or both are there', () => {
    const ours = version(base, deleteView(DETAIL));
    const theirs = version(base, refer(OVERVIEW, DETAIL, 'detail-again'));
    const result = mergeOf(ours, theirs);
    expect(result.conflicts).toHaveLength(1);
    expect(answersOf(result)).toEqual({ ours, theirs });
  });

  it.each([
    ['with the rules that the shapes give', () => shapesRules],
    ['with the built-in rules', () => SingleValued.builtIn()],
  ])('a reference that the other side pointed at it, %s: it opens the view that it opened before, or the one that is kept', (_, rulesOf) => {
    const THIRD = `${SHOP}third`;
    const withThird = version(base, () => void views.createView('Diagram', undefined, { iri: THIRD, modelIri: MODEL, label: 'Third' }));
    const ours = version(withThird, deleteView(THIRD));
    const theirs = version(withThird, () => views.setReferenceView(OVERVIEW, DETAIL_REFERENCE, THIRD));
    expect(answersOf(mergeOf(ours, theirs, withThird, rulesOf()))).toEqual({ ours, theirs });
  });

  it('one of two references that the other side pointed at it: the view that the other one opens stays presented, however often the answer changes', () => {
    const THIRD = `${SHOP}third`;
    const withThird = version(base, () => void views.createView('Diagram', undefined, { iri: THIRD, modelIri: MODEL, label: 'Third' }), refer(OVERVIEW, DETAIL, 'second'));
    const ours = version(withThird, deleteView(THIRD));
    const theirs = version(withThird, () => views.setReferenceView(OVERVIEW, DETAIL_REFERENCE, THIRD));
    expect(answersOf(mergeOf(ours, theirs, withThird))).toEqual({ ours, theirs });
  });

  it('the other side renames it: it comes back with the references to it', () => {
    const ours = version(base, deleteView(DETAIL));
    const theirs = version(base, rename(DETAIL, 'Billing in detail'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs });
  });
});

describe('a relationship that the deleting side reconnected first', () => {
  it('to an element that the view does not draw: its line does not come back between the old boxes', () => {
    const ours = version(base, reconnect(INVOICES, CRM), takeOff(OVERVIEW, INVOICES_LINE), deleteElement(PORTAL));
    const theirs = version(base, rename(PORTAL, 'Customer portal'));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({
      ours,
      theirs: version(base, reconnect(INVOICES, CRM), takeOff(OVERVIEW, INVOICES_LINE), rename(PORTAL, 'Customer portal')),
    });
  });

  it('and whose line it only took off: the line comes back with the box, because it still leads between these two', () => {
    const ours = version(base, takeOff(OVERVIEW, PORTAL_BOX));
    const theirs = version(base, place(OVERVIEW, PORTAL_BOX, 400, 0));
    expect(answersOf(mergeOf(ours, theirs))).toEqual({ ours, theirs });
  });
});

describe('any edits of elements and their parts', () => {
  /** What a side can change, by a name for what the edit draws anew. */
  const CHANGES: Array<[string, (name: string) => Edit]> = [
    ['renames Billing', () => rename(BILLING, 'Billing and dunning')],
    ['renames Portal', () => rename(PORTAL, 'Customer portal')],
    ['renames the detail view', () => rename(DETAIL, 'Billing in detail')],
    ['changes the cost center', () => setProperty(BILLING, 'Cost center', '4712')],
    ['changes the budget', () => setProperty(BILLING, 'Budget', '1500.00')],
    ['takes the budget away', () => dropProperty(BILLING, 'Budget')],
    ['adds an owner to Billing', () => addProperty(BILLING, 'Owner', 'Finance')],
    ['adds a fee to Portal', () => addProperty(PORTAL, 'Fee', '3.50', 'EUR')],
    ['names Portal for the board', () => nameForBoard(PORTAL, 'Shop')],
    ['changes the picture for the board', () => picture(BILLING, BOARD, 'https://example.org/pictures/other.svg')],
    ['takes the picture for everybody away', () => picture(BILLING, undefined, null)],
    ['gives Portal a picture', () => picture(PORTAL, undefined, 'https://example.org/pictures/portal.svg')],
    ['changes the look of Billing', () => ownLook(BILLING, '#c8e6c9')],
    ['gives the detail box the look of Billing', () => takeOwnLook(DETAIL, BILLING_DETAIL, BILLING)],
    ['changes the label of the box', () => labelWith(OVERVIEW, BILLING_BOX, '{skos:prefLabel}')],
    ['takes the label of the box away', () => labelWith(OVERVIEW, BILLING_BOX, null)],
    ['gives the detail box a label', () => labelWith(DETAIL, BILLING_DETAIL, '{skos:prefLabel}')],
    ['moves the box of Billing', () => place(OVERVIEW, BILLING_BOX, 40, 40)],
    ['moves the box of Portal', () => place(OVERVIEW, PORTAL_BOX, 400, 40)],
    ['moves the detail box of CRM', () => place(DETAIL, CRM_DETAIL, 400, 40)],
    ['moves the reference', () => place(OVERVIEW, DETAIL_REFERENCE, 700, 90)],
    ['draws Billing once more', (name) => draw(OVERVIEW, BILLING, name)],
    ['draws CRM once more in the detail view', (name) => draw(DETAIL, CRM, name)],
    ['draws Portal in the detail view', (name) => draw(DETAIL, PORTAL, name)],
    ['draws CRM on the overview', (name) => draw(OVERVIEW, CRM, name)],
    ['refers to the detail view once more', (name) => refer(OVERVIEW, DETAIL, name)],
    ['refers to the overview', (name) => refer(DETAIL, OVERVIEW, name)],
    ['reroutes the line', () => reroute(210)],
    ['reconnects the relationship to CRM', () => reconnect(INVOICES, CRM)],
  ];
  /** What a side can delete. */
  const DELETIONS: Array<[string, () => Edit]> = [
    ['deletes Billing', () => deleteElement(BILLING)],
    ['deletes Portal', () => deleteElement(PORTAL)],
    ['deletes CRM', () => deleteElement(CRM)],
    ['deletes the detail view', () => deleteView(DETAIL)],
    ['takes off the box of Billing', () => takeOff(OVERVIEW, BILLING_BOX)],
    ['takes off the box of Portal', () => takeOff(OVERVIEW, PORTAL_BOX)],
    ['takes off the detail box of CRM', () => takeOff(DETAIL, CRM_DETAIL)],
    ['takes off the reference', () => takeOff(OVERVIEW, DETAIL_REFERENCE)],
    ['takes off the line', () => takeOff(OVERVIEW, INVOICES_LINE)],
  ];
  const changes = fc.array(fc.constantFrom(...CHANGES), { minLength: 1, maxLength: 4 });
  const deletionsAndChanges = fc.array(fc.oneof({ weight: 2, arbitrary: fc.constantFrom(...DELETIONS) }, { weight: 3, arbitrary: fc.constantFrom(...CHANGES) }), {
    minLength: 1,
    maxLength: 4,
  });
  const versionBy = (side: string, edits: ReadonlyArray<[string, (name: string) => Edit]>) => version(base, ...edits.map(([, edit], n) => edit(`${side}-${n}`)));

  /** Runs per property; `MERGE_RUNS=1000 npx vitest …` for a longer search. */
  const RUNS = { numRuns: Number(process.env.MERGE_RUNS ?? 60) };

  it('leave no part without its element and no element without its parts, if one side deletes: in the merged model and after any answers', () => {
    fc.assert(
      fc.property(deletionsAndChanges, changes, (ourEdits, theirEdits) => {
        const result = mergedBothWays(base, versionBy('ours', ourEdits), versionBy('theirs', theirEdits), { singleValued: shapesRules });
        expect(faultsOf(result.merged)).toEqual([]);
        answeredEveryWay(result, faultsOf);
      }),
      RUNS,
    );
  });

  // If both sides delete, a relationship can lose both the element that it led to and the one that it was reconnected to.
  const ENDS = [IRI.source, IRI.target, IRI.visSource, IRI.visTarget];
  const isEndGone = (fault: string) => ENDS.some((p) => fault.includes(` names something that the model does not have: <${p}> `));

  it('leave nothing else wrong than a relationship with an end that is gone, if both sides delete', () => {
    fc.assert(
      fc.property(deletionsAndChanges, deletionsAndChanges, (ourEdits, theirEdits) => {
        const result = mergedBothWays(base, versionBy('ours', ourEdits), versionBy('theirs', theirEdits), { singleValued: shapesRules });
        expect(faultsOf(result.merged)).toEqual([]);
        answeredEveryWay(result, (lines) => faultsOf(lines).filter((fault) => !isEndGone(fault)));
      }),
      RUNS,
    );
  });
});
