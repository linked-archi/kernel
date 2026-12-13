/**
 * Copy and paste, store-side (`clipboard.ts`; the copy-paste task's R1–R14).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { DataFactory, Parser } from 'n3';
import type { NamedNode, Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { ObservableRdfStore } from '../../rdf-engine/observable-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { OxigraphElementManager } from '../element-manager.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { OxigraphViewManager } from '../view-manager.js';
import { applyFolderChange, moveToFolder, newFolder } from '../folders.js';
import { snapshotOf } from '../version-history.js';
import { IDENTIFYING_PREDICATES, IRI, T, langLiteral, nn, triple } from '../vocabulary.js';
import { EDIT_STAMP_PREDICATES, EditProvenance } from '../provenance.js';
import { conceptStyleChange } from '../concept-styles.js';
import { namedStyleChange, namedStyleLookIri, newNamedStyleChange, newStyleSetChange } from '../style-sets.js';
import {
  copyConcepts,
  copyFromView,
  fragmentTurtle,
  pasteFragment,
  readFragment,
  unknownTypesIn,
  writeFragment,
  type ClipboardFragment,
  type PasteDeps,
} from '../clipboard.js';

const MODEL = 'https://model.example.com/m/model';
const OTHER_MODEL = 'https://model.example.com/n/model';
const AM4 = 'https://meta.linked.archi/archimate4/onto#';
const COMPONENT = `${AM4}ApplicationComponent`;
const SERVING = `${AM4}Serving`;
const SERVES = `${AM4}serves`;
const ASSOCIATION = `${AM4}Association`;
const ASSOCIATED = `${AM4}associatedWith`;
const IDENTIFIER = NAMESPACES.dcterms + 'identifier';
const NOTE = NAMESPACES.skos + 'note';
const box = (x: number, y: number) => ({ x, y, width: 120, height: 55 });

let store: ObservableRdfStore;
let deps: PasteDeps & { elements: OxigraphElementManager; relationships: OxigraphRelationshipManager; views: OxigraphViewManager };
let a: string, b: string, c: string, r1: string, r2: string, v1: string, v2: string;

const objects = (s: string, p: string) => store.getQuads(nn(s), nn(p), null).map((q) => q.object.value);
const source = (viewIri: string, modelIri = MODEL) => ({ modelIri, viewIri, metamodelIris: [], version: 'test' });
const nodeOf = (view: string, element: string) => deps.views.getNodes(view).find((n) => n.elementIri === element)!.nodeIri;
const modelElements = () =>
  store
    .getQuads(null, T.inModel, nn(MODEL))
    .map((q) => q.subject.value)
    .filter((s) => store.getQuads(nn(s), T.rdfType, T.View).length === 0);

beforeEach(() => {
  store = new ObservableRdfStore(new OxigraphRdfStore());
  deps = {
    store,
    elements: new OxigraphElementManager(store),
    relationships: new OxigraphRelationshipManager(store),
    views: new OxigraphViewManager(store),
  };
  [a, b, c] = ['A', 'B', 'C'].map((label) => deps.elements.createElement(COMPONENT, MODEL, { label }).value);
  store.addQuads([
    triple(nn(a), T.prefLabel, langLiteral('A-fr', 'fr')),
    triple(nn(a), T.definition, langLiteral('What A is')),
    triple(nn(a), nn(IDENTIFIER), DataFactory.literal('APP-1') as unknown as NamedNode),
  ]);
  const relate = (s: string, t: string) =>
    deps.relationships.createQualifiedRelationship({ typeIri: SERVING, predicateIri: SERVES, sourceIri: s, targetIri: t, modelIri: MODEL }).iri;
  r1 = relate(a, b);
  r2 = relate(b, c);
  v1 = deps.views.createView('Diagram', undefined, { modelIri: MODEL }).value;
  v2 = deps.views.createView('Diagram', undefined, { modelIri: MODEL }).value;
  deps.views.addElementToView(v1, a, box(100, 100));
  deps.views.addElementToView(v1, b, box(300, 100));
  deps.views.addElementToView(v1, c, box(500, 100));
  deps.views.addRelationshipToView(v1, r1, [{ x: 220, y: 127 }, { x: 260, y: 140 }, { x: 300, y: 127 }]);
  deps.views.addRelationshipToView(v1, r2);
  deps.views.setLinkLabel!(v1, r1, { x: 230, y: 90, width: 60, height: 13 });
});

describe('the copy (R1, R3)', () => {
  it('holds the selected placements, the links between them and the concepts they draw — not a relationship with one end left', () => {
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    expect(new Set(copy.concepts)).toEqual(new Set([a, b, r1]));
    expect(copy.nodes).toHaveLength(2);
    expect(copy.links).toHaveLength(1);
    expect(copy.concepts).not.toContain(r2);
  });

  it("holds a concept's properties, its folder and a relationship's triple — not what places it", () => {
    const folder = newFolder(store, MODEL, 'Applications');
    applyFolderChange(store, folder.change);
    applyFolderChange(store, moveToFolder(store, a, folder.iri, MODEL));
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const has = (s: string, p: string, o?: string) => copy.quads.some((q) => q.subject.value === s && q.predicate.value === p && (!o || q.object.value === o));
    expect(has(a, IDENTIFIER)).toBe(true);
    expect(has(a, IRI.dctermsIsPartOf, folder.iri)).toBe(true);
    expect(has(a, SERVES, b)).toBe(true);
    expect(has(a, IRI.inView)).toBe(false);
    expect(has(a, IRI.inModel)).toBe(false);
    expect(has(r1, IRI.reifies)).toBe(true);
  });

  it('takes what is nested in a copied placement with it', () => {
    const group = deps.views.addFigure!(v1, { kind: 'group', text: 'Front end', bounds: { x: 80, y: 80, width: 400, height: 200 } });
    deps.views.setNodeParent!(v1, nodeOf(v1, a), group);
    const copy = copyFromView(store, deps.views, source(v1), [group]);
    expect(copy.nodes).toContain(nodeOf(v1, a));
    expect(copy.concepts).toEqual([a]);
  });

  it('is written in la-gram\'s format and read back the same, and is valid Turtle as text (R4)', () => {
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const back = readFragment(writeFragment(copy))!;
    expect(back.source).toEqual(copy.source);
    expect(back.concepts).toEqual(copy.concepts);
    expect(snapshotOf(back.quads)).toEqual(snapshotOf(copy.quads));
    expect(readFragment('{"format":"something else"}')).toBeUndefined();
    expect(readFragment('not JSON')).toBeUndefined();
    const turtle = fragmentTurtle(copy, { am4: AM4, skos: NAMESPACES.skos, m: 'https://model.example.com/m/' });
    expect(() => new Parser({ format: 'text/turtle' }).parse(turtle)).not.toThrow();
    expect(turtle).toContain('am4:ApplicationComponent');
  });
});

describe('pasting (R5–R10)', () => {
  let copy: ClipboardFragment;
  beforeEach(() => {
    copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
  });

  it('into another view of the same model: the same concepts placed again, no new concept (R5)', () => {
    const concepts = modelElements().length;
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 });
    expect(result.mode).toBe('references');
    expect(modelElements()).toHaveLength(concepts);
    expect(new Set(deps.views.getNodes(v2).map((n) => n.elementIri))).toEqual(new Set([a, b]));
    expect(deps.views.getLinks(v2).map((l) => l.relationshipIri)).toEqual([r1]);
    expect(result).toMatchObject({ elementsPlaced: 2, relationshipsPlaced: 1, elementsCopied: 0, relationshipsCopied: 0 });
  });

  it('into the same view: copies with their names and definitions only, nothing pointing at the originals (R5, R7)', () => {
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 });
    expect(result.mode).toBe('copies');
    // A's identifier is the original's: not the copy's, and no property left out (KReq 4.21).
    expect(result).toMatchObject({ elementsCopied: 2, relationshipsCopied: 1, elementsPlaced: 2, relationshipsPlaced: 1, propertiesLeftOut: 0 });
    const a2 = result.copied.get(a)!;
    const b2 = result.copied.get(b)!;
    const r12 = result.copied.get(r1)!;
    expect(a2.startsWith('https://model.example.com/m/')).toBe(true);
    expect(objects(a2, IRI.rdfType)).toContain(COMPONENT);
    expect(new Set(objects(a2, IRI.prefLabel))).toEqual(new Set(['A', 'A-fr']));
    expect(objects(a2, IRI.definition)).toEqual(['What A is']);
    expect(objects(a2, IDENTIFIER)).toEqual([]);
    expect(objects(r12, IRI.source)).toEqual([a2]);
    expect(objects(r12, IRI.target)).toEqual([b2]);
    expect(objects(a2, SERVES)).toEqual([b2]);
    const pointsAtOriginals = store.getQuads(null, null, null).filter(
      (q) => [a2, b2, r12].includes(q.subject.value) && [a, b, r1].includes(q.object.value),
    );
    expect(pointsAtOriginals).toEqual([]);
    expect(new Set(deps.views.getNodes(v1).filter((n) => result.nodes.includes(n.nodeIri)).map((n) => n.elementIri))).toEqual(new Set([a2, b2]));
  });

  it('a copy has nothing of what identifies the original, and that is no property left out; another property is (KReq 4.21)', () => {
    const text = (value: string) => DataFactory.literal(value) as unknown as NamedNode;
    const elsewhere = nn('https://catalogue.example.com/app/1');
    // Each identifying term on the element, and one on the relationship; a note on each, which is a property.
    store.addQuads([
      ...[...IDENTIFYING_PREDICATES].filter((p) => p.endsWith('identifier')).map((p) => triple(nn(a), nn(p), text('APP-1'))),
      ...[...IDENTIFYING_PREDICATES].filter((p) => p.endsWith('sameAs')).map((p) => triple(nn(a), nn(p), elsewhere)),
      triple(nn(a), nn(NOTE), text('Owned by the platform team')),
      triple(nn(r1), nn(IDENTIFIER), text('REL-1')),
      triple(nn(r1), nn(NOTE), text('Since the second release')),
    ]);
    expect([...IDENTIFYING_PREDICATES].sort()).toEqual([
      'http://purl.org/dc/terms/identifier',
      'http://schema.org/identifier',
      'http://schema.org/sameAs',
      'http://www.w3.org/2002/07/owl#sameAs',
      'https://schema.org/identifier',
      'https://schema.org/sameAs',
    ]);
    const fresh = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    // The copy on the clipboard holds them: they are left by the paste, where a copy is made, not by the copying.
    expect(fresh.quads.filter((q) => IDENTIFYING_PREDICATES.has(q.predicate.value))).toHaveLength(7);

    const result = pasteFragment(deps, fresh, { modelIri: MODEL, viewIri: v1 });
    expect(result).toMatchObject({ mode: 'copies', elementsCopied: 2, relationshipsCopied: 1, propertiesLeftOut: 2 });
    const [a2, r12] = [result.copied.get(a)!, result.copied.get(r1)!];
    for (const copy of [a2, r12]) {
      for (const p of IDENTIFYING_PREDICATES) expect(objects(copy, p)).toEqual([]);
      expect(objects(copy, NOTE)).toEqual([]);
    }
    // The originals keep theirs.
    expect(objects(a, IDENTIFIER)).toEqual(['APP-1']);
    expect(objects(r1, IDENTIFIER)).toEqual(['REL-1']);

    // Placed again, the concept is the same one, with its identifier: nothing left out, nothing to count.
    const placed = pasteFragment(deps, fresh, { modelIri: MODEL, viewIri: v2 });
    expect(placed).toMatchObject({ mode: 'references', elementsCopied: 0, propertiesLeftOut: 0 });
    expect(objects(a, IDENTIFIER)).toEqual(['APP-1']);
  });

  it('a copy has no stamp of the original, and a stamp is no property left out; the copy is stamped as it is made (KReq 4.22)', () => {
    const text = (value: string) => DataFactory.literal(value) as unknown as NamedNode;
    expect([...EDIT_STAMP_PREDICATES].sort()).toEqual([
      'http://purl.org/dc/terms/created',
      'http://purl.org/dc/terms/modified',
      'http://www.w3.org/ns/prov#generatedAtTime',
      'http://www.w3.org/ns/prov#wasGeneratedBy',
    ]);

    // Dates a file holds for an element, where nothing stamps: not the copy's, and not counted.
    store.addQuads([
      triple(nn(a), T.dctermsCreated, text('2020-05-01T08:00:00Z')),
      triple(nn(a), T.dctermsModified, text('2021-06-01T08:00:00Z')),
    ]);
    const held = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a)]);
    const fromFile = pasteFragment(deps, held, { modelIri: MODEL, viewIri: v1 });
    expect(fromFile).toMatchObject({ mode: 'copies', elementsCopied: 1, propertiesLeftOut: 0 });
    for (const p of EDIT_STAMP_PREDICATES) expect(objects(fromFile.copied.get(a)!, p)).toEqual([]);
    expect(objects(a, IRI.dctermsCreated)).toEqual(['2020-05-01T08:00:00Z']);

    // An element made as an edit has the four; a note beside them is a property.
    let now = new Date('2026-01-10T09:00:00Z');
    const provenance = new EditProvenance(store, {
      software: { iri: 'https://tool.example.com/v1', name: 'Tool', version: '1' },
      modelIri: () => MODEL,
      namespace: () => 'https://model.example.com/m/',
      editor: () => undefined,
      now: () => now,
    });
    store.setStamper((diff) => provenance.stamp(diff));
    const d = deps.elements.createElement(COMPONENT, MODEL, { label: 'D' }).value;
    store.addQuads([triple(nn(d), nn(NOTE), text('Owned by the platform team'))]);
    deps.views.addElementToView(v1, d, box(700, 100));
    const stampsOf = (iri: string) => [...EDIT_STAMP_PREDICATES].sort().map((p) => objects(iri, p));
    const original = stampsOf(d);
    expect(original.map((values) => values.length)).toEqual([1, 1, 1, 1]);

    now = new Date('2026-02-20T09:00:00Z');
    const fresh = copyFromView(store, deps.views, source(v1), [nodeOf(v1, d)]);
    expect(fresh.quads.filter((q) => q.subject.value === d && EDIT_STAMP_PREDICATES.has(q.predicate.value))).toHaveLength(4);
    const result = pasteFragment(deps, fresh, { modelIri: MODEL, viewIri: v1 });
    expect(result).toMatchObject({ mode: 'copies', elementsCopied: 1, propertiesLeftOut: 1 });

    // The copy's stamps are of its own making, on the later day; the original's are as they were.
    const d2 = result.copied.get(d)!;
    expect(objects(d2, IRI.dctermsCreated)).toEqual([expect.stringContaining('2026-02-20')]);
    expect(objects(d2, IRI.dctermsModified)).toEqual([expect.stringContaining('2026-02-20')]);
    expect(objects(d2, NOTE)).toEqual([]);
    expect(stampsOf(d)).toEqual(original);
    expect(objects(d, IRI.dctermsCreated)).toEqual([expect.stringContaining('2026-01-10')]);
  });

  it('a copy in the same model is filed in the original\'s folder (R7)', () => {
    const folder = newFolder(store, MODEL, 'Applications');
    applyFolderChange(store, folder.change);
    applyFolderChange(store, moveToFolder(store, a, folder.iri, MODEL));
    const fresh = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a)]);
    const result = pasteFragment(deps, fresh, { modelIri: MODEL, viewIri: v1 }, { mode: 'copies' });
    expect(objects(result.copied.get(a)!, IRI.dctermsIsPartOf)).toEqual([folder.iri]);
  });

  it('forced: copies into another view, references into the same one (R6)', () => {
    expect(pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 }, { mode: 'copies' }).elementsCopied).toBe(2);
    const again = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 }, { mode: 'references' });
    expect(again).toMatchObject({ mode: 'references', elementsCopied: 0, elementsPlaced: 2 });
    expect(deps.views.getNodes(v1).filter((n) => n.elementIri === a)).toHaveLength(2);
  });

  it('at the pointer: the top-left there, routes and moved names moved with it (R10)', () => {
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 }, { at: { x: 600, y: 400 } });
    const nodes = deps.views.getNodes(v2);
    expect(Math.min(...nodes.map((n) => n.bounds.x))).toBe(600);
    expect(Math.min(...nodes.map((n) => n.bounds.y))).toBe(400);
    const link = deps.views.getLinks(v2).find((l) => result.links.includes(l.linkIri))!;
    expect(link.waypoints[1]).toEqual({ x: 760, y: 440 });
    expect(link.label).toMatchObject({ x: 730, y: 390 });
  });

  it('otherwise by the offset given (R10)', () => {
    pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 }, { offset: { x: 20, y: 20 } });
    expect(deps.views.getNode(v2, a)!.bounds).toMatchObject({ x: 120, y: 120 });
  });

  it('a reference no longer in the model is pasted as a copy, and said so (R8)', () => {
    deps.relationships.deleteRelationship(r1);
    deps.elements.deleteElement(b);
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 });
    expect(result.mode).toBe('references');
    expect(result.copied.has(a)).toBe(false);
    expect(result.copied.has(b)).toBe(true);
    expect(result.copied.has(r1)).toBe(true);
    expect(objects(result.copied.get(r1)!, IRI.source)).toEqual([a]);
    expect(result.notes.map((n) => n.reason)).toEqual(['no-longer-in-model', 'no-longer-in-model']);
  });

  it('is undone exactly: the store as it was (R13)', () => {
    const before = snapshotOf(store.getQuads());
    const { added, removed } = store.record(() => pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 }));
    expect(added.length).toBeGreaterThan(0);
    store.applyDiff({ added, removed }, true);
    expect(snapshotOf(store.getQuads())).toEqual(before);
  });
});

describe('links on links, connectors and figures', () => {
  it('a relationship ending on a copied relationship goes with it, and ends on its copy', () => {
    const assoc = deps.relationships.createQualifiedRelationship({ typeIri: ASSOCIATION, predicateIri: ASSOCIATED, sourceIri: c, targetIri: r1, modelIri: MODEL }).iri;
    const r1Link = deps.views.getLinks(v1).find((l) => l.relationshipIri === r1)!.linkIri;
    deps.views.addRelationshipToView(v1, assoc, undefined, { sourceNodeIri: nodeOf(v1, c), targetNodeIri: r1Link });
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b), nodeOf(v1, c)]);
    expect(copy.concepts).toContain(assoc);
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 }, { mode: 'copies' });
    expect(objects(result.copied.get(assoc)!, IRI.target)).toEqual([result.copied.get(r1)]);
    const pastedLinks = deps.views.getLinks(v1).filter((l) => result.links.includes(l.linkIri));
    expect(pastedLinks).toHaveLength(3);
    const r1Copy = pastedLinks.find((l) => l.relationshipIri === result.copied.get(r1))!;
    expect(pastedLinks.find((l) => l.relationshipIri === result.copied.get(assoc))!.targetNodeIri).toBe(r1Copy.linkIri);
  });

  it('a connector between copied figures, with its text', () => {
    const n1 = deps.views.addFigure!(v1, { kind: 'note', text: 'One', bounds: box(100, 400) });
    const n2 = deps.views.addFigure!(v1, { kind: 'note', text: 'Two', bounds: box(300, 400) });
    const connector = deps.views.addConnector!(v1, { sourceNodeIri: n1, targetNodeIri: n2 })!;
    deps.views.setConnectorText!(v1, connector, 'leads to');
    const copy = copyFromView(store, deps.views, source(v1), [n1, n2]);
    expect(copy.concepts).toEqual([]);
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 });
    const pasted = deps.views.getLinks(v2);
    expect(pasted).toHaveLength(1);
    expect(pasted[0]).toMatchObject({ connector: true, text: 'leads to' });
    expect(deps.views.getNodes(v2).map((n) => n.figure?.text).sort()).toEqual(['One', 'Two']);
    expect(result.nodes).toHaveLength(2);
  });
});

describe('a reference to a view, copied with its view’s relationships (VC-11)', () => {
  const REFINES = NAMESPACES.arch + 'refines';
  let detail: string;
  let reference: string;
  let refines: string;
  beforeEach(() => {
    detail = deps.views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Detail' }).value;
    reference = deps.views.addFigure!(v1, { kind: 'reference', view: detail, bounds: box(100, 300) });
    refines = deps.relationships.createQualifiedRelationship({
      typeIri: NAMESPACES.arch + 'Refines',
      predicateIri: REFINES,
      sourceIri: detail,
      targetIri: a,
      modelIri: MODEL,
    }).iri;
    deps.views.addRelationshipToView(v1, refines);
  });

  it('holds the relationship with the view when both placements are copied — not the view itself', () => {
    const copy = copyFromView(store, deps.views, source(v1), [reference, nodeOf(v1, a)]);
    expect(new Set(copy.concepts)).toEqual(new Set([a, refines]));
    expect(copy.links).toHaveLength(1);
  });

  it('pasted in the same model, the line ends on the same view — the relationship itself, or a copy of it', () => {
    const copy = copyFromView(store, deps.views, source(v1), [reference, nodeOf(v1, a)]);
    const placed = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 });
    expect(placed).toMatchObject({ mode: 'references', relationshipsCopied: 0, relationshipsPlaced: 1 });
    const [link] = deps.views.getLinks(v2);
    expect(link).toMatchObject({ relationshipIri: refines, sourceElementIri: detail, targetElementIri: a });
    expect(deps.views.getNode(v2, link!.sourceNodeIri)?.figure).toEqual({ kind: 'reference', view: detail });
    const copied = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 }, { mode: 'copies' });
    const refinesCopy = copied.copied.get(refines)!;
    expect(objects(refinesCopy, IRI.source)).toEqual([detail]);
    expect(objects(refinesCopy, IRI.target)).toEqual([copied.copied.get(a)]);
    expect(deps.views.getLinks(v1).find((l) => l.relationshipIri === refinesCopy)?.sourceElementIri).toBe(detail);
  });

  it('pasted into another model, where the view is not, the reference is a note and the relationship is left out', () => {
    const otherStore = new ObservableRdfStore(new OxigraphRdfStore());
    const other = {
      store: otherStore,
      elements: new OxigraphElementManager(otherStore),
      relationships: new OxigraphRelationshipManager(otherStore),
      views: new OxigraphViewManager(otherStore),
    };
    const otherView = other.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const copy = copyFromView(store, deps.views, source(v1), [reference, nodeOf(v1, a)]);
    const result = pasteFragment(other, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(result.notes).toEqual([{ iri: refines, reason: 'end-left-out' }]);
    expect(other.views.getLinks(otherView)).toEqual([]);
    expect(other.views.getNodes(otherView).map((n) => n.figure?.kind ?? 'element').sort()).toEqual(['element', 'note']);
  });
});

describe('into another model (R9)', () => {
  let otherView: string;
  beforeEach(() => {
    otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
  });

  it('always copies, in its namespace; references asked for are copies, said so', () => {
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const result = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView }, { mode: 'references' });
    expect(result).toMatchObject({ mode: 'copies', referencesImpossible: true, elementsCopied: 2, relationshipsCopied: 1 });
    expect(result.copied.get(a)!.startsWith('https://model.example.com/n/')).toBe(true);
    expect(objects(result.copied.get(a)!, IRI.inModel)).toEqual([OTHER_MODEL]);
  });

  it('an element of a type no metamodel defines: kept, or left out with what ends on it, as chosen', () => {
    const metamodel = nn('https://meta.linked.archi/archimate4/onto');
    store.addQuads([DataFactory.quad(nn(COMPONENT), T.rdfType, nn(NAMESPACES.owl + 'Class'), metamodel) as never]);
    const thing = deps.elements.createElement('https://model.example.com/vocabulary#Thing', MODEL, { label: 'Thing' }).value;
    deps.views.addElementToView(v1, thing, box(100, 300));
    const r3 = deps.relationships.createQualifiedRelationship({ typeIri: SERVING, predicateIri: SERVES, sourceIri: a, targetIri: thing, modelIri: MODEL }).iri;
    deps.views.addRelationshipToView(v1, r3);
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, thing)]);

    const kept = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(kept.elementsCopied).toBe(2);

    const skipped = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView }, { unknownTypes: 'skip' });
    expect(skipped.elementsCopied).toBe(1);
    expect(skipped.notes).toEqual([
      { iri: thing, reason: 'unknown-type' },
      { iri: r3, reason: 'end-left-out' },
    ]);
  });
});

describe('a style based on another (core-vis 0.11; meta’s DD-47)', () => {
  let strategic: string;
  let set: string;
  let saved: string;
  let copy: ClipboardFragment;
  const apply = (change: { remove: Quad[]; add: Quad[] }) => {
    if (change.remove.length > 0) store.removeQuads(change.remove);
    if (change.add.length > 0) store.addQuads(change.add);
  };
  beforeEach(() => {
    const made = newStyleSetChange(store, MODEL, 'Looks');
    apply(made);
    set = made.iri;
    const style = newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600', lineWidth: 3 });
    apply(style);
    strategic = style.iri;
    apply(conceptStyleChange(store, b, undefined, { fillColor: '#1b5e20' }));
    saved = `${b}/style`;
    deps.views.setAppearance!(v1, nodeOf(v1, a), { lineWidth: 1, basedOn: strategic });
    deps.views.setAppearance!(v1, nodeOf(v1, b), { basedOn: saved });
    copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
  });

  it('is copied with what it is based on, which a paste writes in where it may not stay based on it', () => {
    const held = new Set(copy.quads.map((q) => q.subject.value));
    expect(held.has(strategic)).toBe(true);
    expect(held.has(saved)).toBe(true);
    // Not the set itself: a paste never makes one.
    expect(held.has(set)).toBe(false);
  });

  it('into another view of the model: still based on the set’s style and on the concept’s saved look', () => {
    pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 });
    expect(deps.views.getNode(v2, a)?.appearance).toEqual({ lineWidth: 1, basedOn: strategic });
    expect(deps.views.getNode(v2, b)?.appearance).toEqual({ basedOn: saved });
  });

  it('into the same view, as copies: still based on the set’s style; the copy has no saved look, so it takes its values', () => {
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 });
    const placed = result.nodes.map((n) => deps.views.getNode(v1, n)!);
    const ofA = placed.find((n) => n.elementIri === result.copied.get(a))!;
    const ofB = placed.find((n) => n.elementIri === result.copied.get(b))!;
    expect(ofA.appearance).toEqual({ lineWidth: 1, basedOn: strategic });
    expect(ofB.appearance).toEqual({ fillColor: '#1b5e20' });
  });

  it('into another model, with looks for a presentation: written in for that presentation too', () => {
    const EXECUTIVE = 'https://example.org/contexts#Executive';
    apply(namedStyleChange(store, strategic, { fillColor: '#d93025' }, EXECUTIVE));
    apply(conceptStyleChange(store, b, EXECUTIVE, { fontColor: '#ffffff' }));
    const withLooks = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const held = new Set(withLooks.quads.map((q) => q.subject.value));
    expect(held.has(namedStyleLookIri(strategic, EXECUTIVE))).toBe(true);
    const otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const pasted = pasteFragment(deps, withLooks, { modelIri: OTHER_MODEL, viewIri: otherView }).nodes.map((n) => deps.views.getNode(otherView, n)!);
    expect(pasted.map((n) => [n.appearance, n.contextAppearances])).toEqual(
      expect.arrayContaining([
        [{ fillColor: '#ffd600', lineWidth: 1 }, { [EXECUTIVE]: { fillColor: '#d93025' } }],
        [{ fillColor: '#1b5e20' }, { [EXECUTIVE]: { fontColor: '#ffffff' } }],
      ]),
    );
    expect(store.getQuads(null, nn(NAMESPACES['arch-vis'] + 'basedOn'), null).filter((q) => q.subject.value.startsWith(otherView))).toEqual([]);
  });

  it('into another model: the values written in — unless it uses the set too', () => {
    const otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const first = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    const looks = first.nodes.map((n) => deps.views.getNode(otherView, n)!.appearance);
    expect(looks).toEqual(expect.arrayContaining([{ fillColor: '#ffd600', lineWidth: 1 }, { fillColor: '#1b5e20' }]));
    store.addQuads([triple(nn(OTHER_MODEL), T.usesStyleSet, nn(set))]);
    const second = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(second.nodes.map((n) => deps.views.getNode(otherView, n)!.appearance)).toEqual(
      expect.arrayContaining([{ lineWidth: 1, basedOn: strategic }, { fillColor: '#1b5e20' }]),
    );
  });
});

describe('into another model, a relationship its rules do not permit (R9)', () => {
  it('is left out, and listed', () => {
    const otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const metamodel = nn('https://meta.linked.archi/archimate4/onto');
    const q = (s: string, p: string, o: string) => DataFactory.quad(nn(s), nn(p), nn(o), metamodel) as never;
    store.addQuads([
      q(COMPONENT, IRI.rdfType, NAMESPACES.owl + 'Class'),
      q(COMPONENT, NAMESPACES.rdfs + 'subClassOf', IRI.Element),
      q(SERVING, IRI.rdfType, NAMESPACES.owl + 'Class'),
      q(SERVING, NAMESPACES.rdfs + 'subClassOf', IRI.QualifiedRelationship),
      q(SERVING, IRI.unqualifiedForm, SERVES),
      // Serving only from a service, here: never between two components.
      q(SERVING, NAMESPACES.arch + 'domainIncludes', `${AM4}ApplicationService`),
    ]);
    expect(deps.relationships.getValidRelationships(COMPONENT, COMPONENT).map((r) => r.iri)).not.toContain(SERVING);
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const result = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(result).toMatchObject({ elementsCopied: 2, relationshipsCopied: 0, relationshipsPlaced: 0 });
    expect(result.notes).toEqual([{ iri: r1, reason: 'not-permitted' }]);
    expect(deps.views.getLinks(otherView)).toEqual([]);
  });
});

describe('a relationship typed with a class beside its own, a profile that is no specialization (KReq 4.18)', () => {
  const QUALIFIED_SERVING = `${AM4}qualifiedServing`;
  // Several: the store gives a resource's types in an order of its own, and one at least comes before its class.
  const PROFILES = ['Audited', 'Critical', 'Interim', 'Leased', 'Planned', 'Seasonal'].map((name) => `https://model.example.com/kinds#${name}`);
  const metamodel = nn('https://meta.linked.archi/archimate4/onto');
  const said = (s: string, p: string, o: string) => DataFactory.quad(nn(s), nn(p), nn(o), metamodel) as never;

  beforeEach(() => {
    // The language says what a serving is, and that a component may serve one; the profiles are under no relationship class.
    store.addQuads([
      said(COMPONENT, IRI.rdfType, NAMESPACES.owl + 'Class'),
      said(COMPONENT, NAMESPACES.rdfs + 'subClassOf', IRI.Element),
      said(SERVING, IRI.rdfType, NAMESPACES.owl + 'Class'),
      said(SERVING, NAMESPACES.rdfs + 'subClassOf', IRI.QualifiedRelationship),
      said(SERVING, IRI.unqualifiedForm, SERVES),
      said(SERVING, NAMESPACES.arch + 'domainIncludes', COMPONENT),
      said(SERVING, NAMESPACES.arch + 'rangeIncludes', COMPONENT),
      said(QUALIFIED_SERVING, NAMESPACES.rdfs + 'range', SERVING),
      said(QUALIFIED_SERVING, IRI.unqualifiedForm, SERVES),
    ]);
    store.addQuads(PROFILES.flatMap((profile) => [triple(nn(profile), T.rdfType, nn(NAMESPACES.owl + 'Class')), triple(nn(r1), T.rdfType, nn(profile))]));
  });

  it('is copied as of its class — reached from its source by its class’s property — and of its profiles too', () => {
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v1 });
    expect(result).toMatchObject({ mode: 'copies', relationshipsCopied: 1 });
    const [a2, b2, r12] = [a, b, r1].map((iri) => result.copied.get(iri)!);
    expect(deps.relationships.getRelationship(r12)).toMatchObject({ classIri: SERVING, predicateIri: SERVES, sourceIri: a2, targetIri: b2 });
    expect(objects(a2, QUALIFIED_SERVING)).toEqual([r12]);
    expect(objects(a2, IRI.hasQualifiedRelationship)).toEqual([]);
    expect(objects(a2, SERVES)).toEqual([b2]);
    expect(new Set(objects(r12, IRI.rdfType))).toEqual(new Set([SERVING, ...PROFILES]));
  });

  it('into another model, is permitted where its class is: not left out for a profile no rule names', () => {
    expect(deps.relationships.getValidRelationships(COMPONENT, COMPONENT).map((r) => r.iri)).toContain(SERVING);
    const otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    const result = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(result.notes).toEqual([]);
    expect(result).toMatchObject({ elementsCopied: 2, relationshipsCopied: 1, relationshipsPlaced: 1 });
    expect(deps.relationships.getRelationship(result.copied.get(r1)!)).toMatchObject({ classIri: SERVING, predicateIri: SERVES });
  });
});

describe('an element typed with a class beside its own, a profile that is no specialization (KReq 4.19)', () => {
  // Several, and declared nowhere, as in a model they are not in: a store gives a resource's types in an order of its
  // own, and one at least comes before the element's type.
  const PROFILES = ['Audited', 'Critical', 'Interim', 'Leased', 'Planned', 'Seasonal'].map((name) => `https://model.example.com/kinds#${name}`);
  const metamodel = nn('https://meta.linked.archi/archimate4/onto');
  const said = (s: string, p: string, o: string) => DataFactory.quad(nn(s), nn(p), nn(o), metamodel) as never;
  /** An element's types in the order the paste reads them: from a store of the copy's statements alone. */
  const typesAsPasted = (copy: ClipboardFragment, iri: string) => {
    const scratch = new OxigraphRdfStore();
    try {
      scratch.addQuads(copy.quads);
      return scratch.getQuads(nn(iri), T.rdfType, null).map((q) => q.object.value);
    } finally {
      scratch.dispose();
    }
  };
  const profileFirst = (copy: ClipboardFragment) => [a, b].some((iri) => PROFILES.includes(typesAsPasted(copy, iri)[0]!));
  /** Serving, between two components or only from a service. */
  const serving = (from: string) => [
    said(SERVING, IRI.rdfType, NAMESPACES.owl + 'Class'),
    said(SERVING, NAMESPACES.rdfs + 'subClassOf', IRI.QualifiedRelationship),
    said(SERVING, IRI.unqualifiedForm, SERVES),
    said(SERVING, NAMESPACES.arch + 'domainIncludes', from),
    said(SERVING, NAMESPACES.arch + 'rangeIncludes', COMPONENT),
  ];

  beforeEach(() => {
    store.addQuads([said(COMPONENT, IRI.rdfType, NAMESPACES.owl + 'Class'), said(COMPONENT, NAMESPACES.rdfs + 'subClassOf', IRI.Element)]);
    store.addQuads([a, b].flatMap((iri) => PROFILES.map((profile) => triple(nn(iri), T.rdfType, nn(profile)))));
  });

  it('into another model, is not asked about for a profile that model does not declare, in whichever order the copy gives its types', () => {
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    // The question reads the copy's statements in their order: as given and the other way round, a profile is first in one.
    for (const quads of [copy.quads, [...copy.quads].reverse()]) expect(unknownTypesIn(store, { ...copy, quads }, OTHER_MODEL)).toEqual([]);
  });

  it('into another model, is of its type: not left out for a profile that model does not declare', () => {
    store.addQuads(serving(COMPONENT));
    const otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    expect(profileFirst(copy), 'no profile before the type: the test needs other names').toBe(true);
    const result = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView }, { unknownTypes: 'skip' });
    expect(result.notes).toEqual([]);
    expect(result).toMatchObject({ elementsCopied: 2, relationshipsCopied: 1 });
    expect(new Set(objects(result.copied.get(a)!, IRI.rdfType))).toEqual(new Set([COMPONENT, ...PROFILES]));
  });

  it('into another model, a relationship at it is asked of the rules by its type: left out where they do not permit it', () => {
    store.addQuads(serving(`${AM4}ApplicationService`));
    expect(deps.relationships.getValidRelationships(COMPONENT, COMPONENT).map((r) => r.iri)).not.toContain(SERVING);
    const otherView = deps.views.createView('Diagram', undefined, { modelIri: OTHER_MODEL }).value;
    const copy = copyFromView(store, deps.views, source(v1), [nodeOf(v1, a), nodeOf(v1, b)]);
    expect(profileFirst(copy), 'no profile before the type: the test needs other names').toBe(true);
    const result = pasteFragment(deps, copy, { modelIri: OTHER_MODEL, viewIri: otherView });
    expect(result).toMatchObject({ elementsCopied: 2, relationshipsCopied: 0 });
    expect(result.notes).toEqual([{ iri: r1, reason: 'not-permitted' }]);
  });

  it('from the model tree, is placed at the size of its type', () => {
    const copy = copyConcepts(store, { modelIri: MODEL, metamodelIris: [] }, [a, b]);
    expect(profileFirst(copy), 'no profile before the type: the test needs other names').toBe(true);
    const sizeOf = (type: string) => (type === COMPONENT ? { width: 100, height: 40 } : undefined);
    pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 }, { at: { x: 50, y: 60 }, sizeOf });
    expect(deps.views.getNodes(v2).map((n) => [n.bounds.width, n.bounds.height])).toEqual([
      [100, 40],
      [100, 40],
    ]);
  });
});

describe('from the model tree (R14)', () => {
  it('copies the concepts chosen and the relationships between them; pasted in rows of six, with those relationships', () => {
    const copy = copyConcepts(store, { modelIri: MODEL, metamodelIris: [] }, [a, b]);
    expect(new Set(copy.concepts)).toEqual(new Set([a, b, r1]));
    expect(copy.nodes).toEqual([]);
    const result = pasteFragment(deps, copy, { modelIri: MODEL, viewIri: v2 }, { at: { x: 50, y: 60 }, sizeOf: () => ({ width: 100, height: 40 }) });
    expect(result.mode).toBe('references');
    const nodes = deps.views.getNodes(v2);
    expect(nodes.map((n) => n.bounds).sort((p, q) => p.x - q.x)).toEqual([
      { x: 50, y: 60, width: 100, height: 40 },
      { x: 220, y: 60, width: 100, height: 40 },
    ]);
    expect(deps.views.getLinks(v2).map((l) => l.relationshipIri)).toEqual([r1]);
  });
});
