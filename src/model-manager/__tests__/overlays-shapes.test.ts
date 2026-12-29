/**
 * What the kernel writes of overlays (core-vis 0.13; KReq 4.28) conforms to the bundled core-vis-shapes 0.9.0, its SPARQL rules
 * included — and what breaks them is reported by the rule it breaks.
 */
import { describe, it, expect } from 'vitest';
import type { Quad } from '@rdfjs/types';
import { BundledAssetSource } from '../../metamodel-manager/asset-sources.js';
import { N3MetamodelLoader } from '../../metamodel-manager/metamodel-loader.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { encodeQuads } from '../../rdf-engine/term-codec.js';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { SingleValued } from '../../rdf-engine/single-valued.js';
import { InlineValidationService } from '../../rdf-engine/validation-service.js';
import { OxigraphElementManager } from '../element-manager.js';
import { applyChoice, mergeSnapshots, quadsOfSnapshot } from '../model-merge.js';
import { modelQuads } from '../model-queries.js';
import { deleteOverlayChange, newOverlayChange } from '../overlays.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { newNamedStyleChange, newStyleSetChange } from '../style-sets.js';
import { snapshotOf } from '../version-history.js';
import { OxigraphViewManager } from '../view-manager.js';
import { T, nn, triple } from '../vocabulary.js';

const SHAPES = 'https://meta.linked.archi/core-vis-shapes#';
const MODEL = 'https://example.org/m/model';
const COMPONENT = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';
const box = (x: number, y: number) => ({ x, y, width: 185, height: 80 });

interface Parts {
  store: OxigraphRdfStore;
  views: OxigraphViewManager;
  apply: (change: { remove: Quad[]; add: Quad[] }) => void;
  view: string;
  nodes: { booking: string; crm: string };
  link: string;
  /** A note that is part of the diagram, and a group that is. */
  note: string;
  group: string;
  board: string;
  review: string;
  strategic: string;
  name: (key: string, iri: string) => string;
}

/**
 * The findings core-vis-shapes reports of a model built by `build`: its rule's name and its focus, sorted. A focus
 * `build` names (`name`) is reported by that name: the IRIs are random.
 */
async function findings(build: (parts: Parts) => void): Promise<string[]> {
  const store = await OxigraphRdfStore.create();
  const validator = new InlineValidationService();
  try {
    const core = await new N3MetamodelLoader(new N3TtlParser(), store, new BundledAssetSource()).loadCoreAssets();
    store.addQuads([triple(nn(MODEL), T.rdfType, T.Model)]);
    const elements = new OxigraphElementManager(store);
    const views = new OxigraphViewManager(store);
    const relationships = new OxigraphRelationshipManager(store);
    const apply = (change: { remove: Quad[]; add: Quad[] }) => {
      if (change.remove.length > 0) store.removeQuads(change.remove);
      if (change.add.length > 0) store.addQuads(change.add);
    };
    const view = views.createView('Diagram', undefined, { modelIri: MODEL, label: 'Landscape' }).value;
    const booking = elements.createElement(COMPONENT, MODEL, { label: 'Booking System' }).value;
    const crm = elements.createElement(COMPONENT, MODEL, { label: 'CRM' }).value;
    const serving = relationships.createQualifiedRelationship({ typeIri: 'https://meta.linked.archi/archimate4/onto#Serving', sourceIri: booking, targetIri: crm, modelIri: MODEL }).iri;
    // No metamodel is loaded to say Serving is one: a line's relationship is a qualified relationship (:LinkShape).
    store.addQuads([triple(nn(serving), T.rdfType, T.QualifiedRelationship)]);
    const set = newStyleSetChange(store, MODEL, 'Acme standard looks');
    apply(set);
    const strategic = newNamedStyleChange(set.iri, 'Strategic', { fillColor: '#ffd600', fontStyle: 'bold' });
    apply(strategic);
    const nodes = {
      booking: views.addElementToView(view, booking, { x: 0, y: 0, width: 120, height: 55 }),
      crm: views.addElementToView(view, crm, { x: 300, y: 0, width: 120, height: 55 }),
    };
    const link = views.addRelationshipToView(view, serving)!;
    const note = views.addFigure(view, { kind: 'note', text: 'Owned by Sales', bounds: box(0, 200) });
    const group = views.addFigure(view, { kind: 'group', text: 'Sales', bounds: { x: 0, y: 400, width: 400, height: 200 } });
    const board = newOverlayChange(store, MODEL, 'Board review');
    apply(board);
    const review = newOverlayChange(store, MODEL, 'Architecture review');
    apply(review);
    const names = new Map<string, string>();
    const name = (key: string, iri: string) => {
      names.set(iri, key);
      return iri;
    };
    build({ store, views, apply, view, nodes, link, note, group, board: board.iri, review: review.iri, strategic: strategic.iri, name });

    const graphs = new Set(core.coreShapes ?? []);
    const shapes = [...graphs].flatMap((graph) => store.getQuads(null, null, null, nn(graph)));
    const context = store.getQuads().filter((quad) => quad.graph.termType !== 'DefaultGraph');
    validator.setup({
      shapes: encodeQuads(shapes),
      hierarchy: encodeQuads(context.filter((quad) => quad.predicate.value === NAMESPACES.rdfs + 'subClassOf')),
      outsideTypes: encodeQuads(context.filter((quad) => quad.predicate.value === NAMESPACES.rdf + 'type')),
      unqualifiedForms: [],
      tables: null,
      sparqlContext: encodeQuads(context),
    });
    validator.load(encodeQuads(modelQuads(store)));
    return validator
      .validate()
      .results.map((r) => `${(r.withinShape ?? r.sourceShape).value.replace(SHAPES, ':')} ${names.get(r.focusNode.value) ?? r.focusNode.value}`)
      .filter((finding) => finding.startsWith(':'))
      .sort();
  } finally {
    validator.dispose();
    store.dispose();
  }
}

/** Everything the kernel writes of an overlay, in one view. */
function annotate({ views, view, nodes, link, note, board, review, strategic }: Parts): { pointer: string; frame: string; inside: string; arrow: string } {
  const pointer = views.addFigure(view, { kind: 'note', text: 'Retiring in 2027', bounds: box(0, 700), overlay: board });
  const frame = views.addFigure(view, { kind: 'group', text: 'To decide', bounds: { x: 500, y: 400, width: 400, height: 200 }, overlay: board });
  const inside = views.addFigure(view, { kind: 'note', text: 'Budget?', bounds: box(520, 420), overlay: board, parentIri: frame });
  views.addFigure(view, { kind: 'shape', shapeType: `${NAMESPACES['arch-vis']}Ellipse`, bounds: box(500, 0), overlay: review });
  // A line from a note of the overlay to an element, one onto a relationship's line, one onto that line, and one
  // drawn over two elements of the diagram.
  const arrow = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: nodes.crm }, [{ x: 360, y: 400 }])!;
  const toLine = views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: link })!;
  views.addConnector(view, { sourceNodeIri: inside, targetNodeIri: toLine });
  views.addConnector(view, { sourceNodeIri: nodes.booking, targetNodeIri: nodes.crm }, undefined, undefined, review);
  // Highlights: an element's node, in two overlays; a relationship's line, based on a set's style; a note of the
  // diagram; a note of another overlay.
  views.setOverlayAppearance(view, nodes.crm, board, { fillColor: '#ffd600', lineWidth: 3 });
  views.setOverlayAppearance(view, nodes.crm, review, { lineColor: '#1a73e8' });
  views.setOverlayAppearance(view, link, board, { lineWidth: 3, basedOn: strategic });
  views.setOverlayAppearance(view, note, board, { fillColor: '#fff59d' });
  views.setOverlayAppearance(view, pointer, review, { fontStyle: 'bold' });
  views.setAppearance(view, pointer, { fillColor: '#fff59d' });
  return { pointer, frame, inside, arrow };
}

describe('overlays, against core-vis-shapes 0.9.0', () => {
  it('conform as the kernel writes them: figures and lines in an overlay, lines that end on lines, highlights', async () => {
    expect(await findings((parts) => void annotate(parts))).toEqual([]);
  });

  it('conform after what is in one is moved, copied and deleted', async () => {
    expect(
      await findings((parts) => {
        const { store, views, apply, view, note, group, board, review } = parts;
        const { pointer, inside } = annotate(parts);
        // A note of the diagram with its line, into an overlay; a nested note, out of its group's; a note nested in
        // a group of the diagram, into one.
        views.addConnector(view, { sourceNodeIri: note, targetNodeIri: parts.nodes.booking });
        views.setOverlay(view, note, review);
        views.setOverlay(view, inside, undefined);
        const nested = views.addFigure(view, { kind: 'note', text: 'Sales owns this', bounds: box(20, 420), parentIri: group });
        views.setOverlay(view, nested, review);
        views.reconnectConnector(view, views.getLinks(view).find((l) => l.connector && l.sourceNodeIri === pointer && l.targetNodeIri === parts.nodes.crm)!.linkIri, {
          sourceNodeIri: pointer,
          targetNodeIri: parts.link,
        });
        const copy = views.duplicateView(view).value;
        views.removeElementFromView(copy, views.getNodes(copy).find((n) => !n.figure)!.elementIri);
        apply(deleteOverlayChange(store, views, board));
      }),
    ).toEqual([]);
  });

  it.each([
    ['before the conflict is answered', undefined],
    ['after the overlay is deleted', 'ours'],
    ['after the overlay is kept', 'theirs'],
  ] as const)('conform when two versions are merged of which one deleted an overlay and the other used it, %s', async (_, answer) => {
    expect(
      await findings((parts) => {
        const { store, views, apply, view, nodes, link, note, board, review } = parts;
        const { inside, frame } = annotate(parts);
        const read = () => snapshotOf(modelQuads(store));
        const write = (lines: readonly string[]) => {
          store.removeQuads(modelQuads(store));
          store.addQuads(quadsOfSnapshot(lines));
        };
        const base = read();
        const versionWith = (edit: () => void) => {
          write(base);
          edit();
          return read();
        };
        const ours = versionWith(() => apply(deleteOverlayChange(store, views, board)));
        const theirs = versionWith(() => {
          const added = views.addFigure(view, { kind: 'note', text: 'Decided in March', bounds: box(520, 480), overlay: board, parentIri: frame });
          views.addConnector(view, { sourceNodeIri: added, targetNodeIri: link });
          views.setOverlayAppearance(view, nodes.booking, board, { fillColor: '#ffd600' });
          views.setOverlay(view, note, board);
          views.setOverlay(view, inside, review);
        });
        const { merged, conflicts } = mergeSnapshots(base, ours, theirs, { singleValued: SingleValued.from(store) });
        expect(conflicts.map((c) => c.kind)).toContain('deleted');
        write(answer ? conflicts.reduce((lines, conflict) => applyChoice(lines, conflict, answer), merged) : merged);
      }),
    ).toEqual([]);
  });

  it('report what stands for a model concept in an overlay, an overlay with no name, and a line left out of its end’s overlay', async () => {
    const reported = await findings(({ store, views, view, nodes, link, note, board, name }) => {
      const pointer = views.addFigure(view, { kind: 'note', text: 'Retiring in 2027', bounds: box(0, 700), overlay: board });
      // Reported once for each end that is in an overlay: this line has one such end.
      const arrow = name('arrow', views.addConnector(view, { sourceNodeIri: pointer, targetNodeIri: nodes.booking })!);
      name('own', views.addConnector(view, { sourceNodeIri: note, targetNodeIri: nodes.booking })!);
      store.removeQuads([triple(nn(arrow), T.inOverlay, nn(board))]);
      store.addQuads([
        triple(nn(name('element', nodes.crm)), T.inOverlay, nn(board)),
        triple(nn(name('relationship', link)), T.inOverlay, nn(board)),
        triple(nn(name('unnamed', 'https://example.org/m/overlay/unnamed')), T.rdfType, T.Overlay),
      ]);
    });
    expect(reported).toEqual([
      ':OverlayLineShape arrow',
      ':OverlayMemberKindShape element',
      ':OverlayMemberRelationshipShape relationship',
      ':OverlayNameShape unnamed',
    ]);
  });

  it('report a node drawn inside a node of another overlay, and a line with its ends in two', async () => {
    const reported = await findings(({ store, views, view, group, board, review, name }) => {
      const inDiagramGroup = name('in a group of the diagram', views.addFigure(view, { kind: 'note', text: 'Why here?', bounds: box(20, 420), overlay: board }));
      const first = views.addFigure(view, { kind: 'note', text: 'First', bounds: box(0, 700), overlay: board });
      const second = views.addFigure(view, { kind: 'note', text: 'Second', bounds: box(300, 700), overlay: review });
      const between = name('between two', views.addConnector(view, { sourceNodeIri: first, targetNodeIri: inDiagramGroup })!);
      store.removeQuads(store.getQuads(nn(between), T.visTarget, null));
      store.addQuads([triple(nn(between), T.visTarget, nn(second)), triple(nn(inDiagramGroup), T.inNode, nn(group))]);
    });
    expect(reported).toEqual([':OverlayLineShape between two', ':OverlayNestingShape in a group of the diagram']);
  });

  it('report a highlight that is its element’s own style, that is for a context, or one of two of its overlay', async () => {
    const reported = await findings(({ store, views, view, nodes, board, name }) => {
      views.setOverlayAppearance(view, nodes.crm, board, { fillColor: '#ffd600' });
      const [highlight] = store.getQuads(null, T.styleFor, nn(nodes.crm)).map((q) => q.subject.value);
      store.addQuads([triple(nn(nodes.crm), T.visStyle, nn(name('also its own', highlight!)))]);
      views.setOverlayAppearance(view, nodes.booking, board, { fillColor: '#ffd600' });
      const [second] = store.getQuads(null, T.styleFor, nn(nodes.booking)).map((q) => q.subject.value);
      const third = 'https://example.org/m/looks/second-highlight';
      store.addQuads([
        triple(nn(name('for a context', second!)), T.inPresentationContext, nn('https://example.org/contexts#Executive')),
        triple(nn(third), T.rdfType, T.Style),
        triple(nn(third), T.inOverlay, nn(board)),
        triple(nn(third), T.styleFor, nn(name('highlighted twice', nodes.booking))),
      ]);
    });
    expect(reported).toEqual([':OverlayStyleContextShape for a context', ':OverlayStyleOwnShape also its own', ':OverlayStylesShape highlighted twice']);
  });
});
