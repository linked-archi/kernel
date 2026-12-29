/**
 * Model Manager layer interfaces.
 *
 * CRUD operations on architecture model elements, relationships, views and the
 * diagram geometry inside views. All mutations go through this layer to keep
 * the RDF store consistent; the store (not the canvas) is the model of record.
 */

import type { NamedNode, Quad, Term } from '@rdfjs/types';
import type { RelationshipTypeInfo } from '../metamodel-manager/interfaces.js';
import type { Appearance, AppearanceChanges } from './appearance.js';

export type { Appearance, AppearanceChanges } from './appearance.js';

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

/** Position and size of a diagram element. */
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A waypoint on a link's route. */
export interface Point {
  x: number;
  y: number;
}

/** The three kinds of `arch:View`. */
export type ViewKind = 'Diagram' | 'Catalog' | 'Matrix';

/** Metadata about a view resource. */
export interface ViewInfo {
  /** IRI of the view resource. */
  iri: string;
  /** Display label (`skos:prefLabel`). */
  label: string;
  /** View type: Diagram, Catalog, or Matrix. */
  type: ViewKind;
  /** Viewpoint the view conforms to (`arch:viewConformsToViewpoint`). */
  viewpointIri?: string;
  /** Model the view belongs to (`arch:inModel`). */
  modelIri?: string;
}

/** One element's placement in a diagram view (`arch-vis:ArchNode`) — or a figure's. */
/** A placement's own label expression: its text, and the presentation context it is for — every context when absent. */
export interface LabelExpressionInfo {
  context?: string;
  expression: string;
}

export interface NodeInfo {
  /** How it looks in each presentation context it has a style for (core-vis 0.7), over {@link appearance}. */
  contextAppearances?: Record<string, Appearance>;
  /**
   * The looks for every presentation context of the styles its styles are based on (core-vis 0.11's
   * `arch-vis:basedOn`): a style set's named style, its concept's saved look — by the based-on style's IRI. With
   * {@link basedOnContextLooks}, what `drawnLook` fills its own styles in from.
   */
  basedOnLooks?: Record<string, Appearance>;
  /**
   * Their looks for each presentation context, by the based-on style's IRI, then the context's: a named style's — the
   * styles of its set based on it, each for a context — its concept's own looks for each (`arch-vis:conceptStyle`).
   */
  basedOnContextLooks?: Record<string, Record<string, Appearance>>;
  /** What its label says, as its own style gives it: one expression a presentation context, one for every context. */
  labelExpressions?: LabelExpressionInfo[];
  nodeIri: string;
  /** The element the node draws; for a figure, which stands for none, the node itself. */
  elementIri: string;
  bounds: Bounds;
  /** The element — or figure — whose node this one is drawn inside (`arch-vis:inNode`), if any. */
  parentElementIri?: string;
  /** The node it is drawn inside — which of that element's placements, when it has several. */
  parentNodeIri?: string;
  /**
   * Its drawing order among the nodes drawn in the same place (`arch-vis:zOrder`, core-vis 0.10): above those with a
   * lower one; absent, 0 — `drawing-order.ts`.
   */
  zOrder?: number;
  /** Set when the node stands for no model element. */
  figure?: FigureInfo;
  /** How an element's placement looks, from its own style; a figure's is in its {@link figure}. */
  appearance?: Appearance;
  /**
   * The overlay it is in (core-vis 0.13's `arch-vis:inOverlay`): a group, a shape or a note drawn over the diagram
   * to present it, and drawn only where that overlay is. Absent, it is the diagram's own. Never set for an element's
   * placement or a reference: what stands for a model concept is in no overlay.
   */
  overlay?: string;
  /**
   * How each overlay that lays a style over it has it look (core-vis 0.13's `arch-vis:styleFor`), by the overlay's
   * IRI: a highlight, drawn where that overlay is, before every other look (`drawnLook`).
   */
  overlayAppearances?: Record<string, Appearance>;
}

/**
 * What a figure is: no model element behind it.
 *
 * - `group` — a box holding others, its name at the top (`arch-vis:ContainerNode`);
 * - `shape` — a core-vis shape type (`arch-vis:ContainerNode` whose `arch-vis:style`
 *   gives `arch-vis:shapeType`), which may hold others too;
 * - `note` — a sticky note: free-standing text (`arch-vis:LabelNode` no element's
 *   `arch-vis:label` points at);
 * - `reference` — another view, which it opens (`arch-vis:ViewReferenceNode`, core-vis
 *   0.9). It stands for that view, its {@link FigureInfo.view},
 *   which is presented in this one (`arch:inView`), and holds nothing.
 *
 * Its text is its `skos:prefLabel`.
 */
export type FigureKind = 'group' | 'shape' | 'note' | 'reference';

export interface FigureInfo extends Appearance {
  kind: FigureKind;
  /** The core-vis shape type of a `shape`. */
  shapeType?: string;
  /** The view a `reference` opens (`arch-vis:referencesView`). */
  view?: string;
  text?: string;
}

/** A reference to a view (an `arch-vis:ViewReferenceNode` naming it by `arch-vis:referencesView`), and its holder. */
export interface ViewReferenceInfo {
  /** The reference's node. */
  nodeIri: string;
  /** The view it is drawn in (`arch-vis:view`): its holder. */
  holderIri: string;
}

/** A figure's colours (`#rrggbb`), on its own core-vis style; absent, the figure's default. */
export interface FigureColours {
  fillColor?: string;
  lineColor?: string;
  fontColor?: string;
}

/** One relationship drawn in a diagram view (`arch-vis:Link`). */
export interface LinkInfo {
  /** How the line looks in each presentation context it has a style for (core-vis 0.7), over {@link appearance}. */
  contextAppearances?: Record<string, Appearance>;
  /** The looks its styles are based on, by IRI (core-vis 0.11), as a node's {@link NodeInfo.basedOnLooks}. */
  basedOnLooks?: Record<string, Appearance>;
  /** Their looks for each presentation context (core-vis 0.11), as a node's {@link NodeInfo.basedOnContextLooks}. */
  basedOnContextLooks?: Record<string, Record<string, Appearance>>;
  linkIri: string;
  relationshipIri: string;
  /** What the link starts at: a node, or the link of the relationship it starts at. */
  sourceNodeIri: string;
  /** What the link ends at: a node, or the link of the relationship it ends at. */
  targetNodeIri: string;
  /** The concept it starts at: an element, or a relationship. */
  sourceElementIri: string;
  /** The concept it ends at: an element, or a relationship. */
  targetElementIri: string;
  /** Persisted route, empty when the layouter should compute one. */
  waypoints: Point[];
  /**
   * A line standing for no relationship — a core-vis `arch-vis:Link` with no
   * `arch-vis:archRelationship`, drawn from a note or another figure to what it
   * points at. Its `relationshipIri` is then the link's own IRI, and its ends'
   * `…ElementIri` a figure's node where the end is a figure. An end may be a
   * line (core-vis 0.13): a note about a relationship points at its line. That
   * end's `…ElementIri` is the relationship the line draws, or, for a line that
   * draws none, that line's own IRI.
   */
  connector?: boolean;
  /**
   * The overlay a line standing for no relationship is in (core-vis 0.13's `arch-vis:inOverlay`), drawn only
   * where that overlay is. A line with an end in an overlay is in that overlay.
   */
  overlay?: string;
  /** How each overlay that lays a style over the line has it look, as a node's {@link NodeInfo.overlayAppearances}. */
  overlayAppearances?: Record<string, Appearance>;
  /** A connector's text (`skos:prefLabel`): what a line from a note says. */
  text?: string;
  /**
   * Where the relationship's name was moved to: its `arch-vis:LabelNode`'s
   * bounds, in the diagram's coordinates. Absent, the name is at the middle of
   * the route.
   */
  label?: Bounds;
  /** How the line looks, from its own style. */
  appearance?: Appearance;
}

/** A qualified relationship as read from the store. */
export interface RelationshipInfo {
  iri: string;
  /** The `arch:QualifiedRelationship` subclass (e.g. `am4:Serving`). */
  classIri: string;
  /** The unqualified predicate (e.g. `am4:serves`), when the metamodel maps one. */
  predicateIri?: string;
  sourceIri: string;
  targetIri: string;
  label?: string;
}

// ---------------------------------------------------------------------------
// Element Manager
// ---------------------------------------------------------------------------

/** Options for {@link ElementManager.createElement}. */
export interface CreateElementOptions {
  /** `skos:prefLabel`, written language-tagged. Omit for none. */
  label?: string;
  /** Use this IRI instead of minting one (redo, import, collaboration). */
  iri?: string;
  /** Language of the label; `en` by default. */
  language?: string;
}

/** Manages architecture model elements in the RDF store. */
export interface ElementManager {
  /**
   * Create an element: `rdf:type`, `arch:inModel` and (optionally) a label.
   * Placing it in a view is the view manager's job.
   */
  createElement(typeIri: string, modelIri: string, options?: CreateElementOptions): NamedNode;
  updateProperty(elementIri: string, property: string, value: Term): void;
  /** Delete the element from the *model*: every view, every relationship. */
  deleteElement(elementIri: string): void;
  /** The quads {@link deleteElement} would remove — for undo snapshots. */
  collectElementQuads?(elementIri: string): Quad[];
  /**
   * Legacy layout sink for a canvas that has no view manager (an embedded
   * diagram with nowhere to put an `arch-vis:ArchNode`). The Oxigraph manager
   * does not implement it: layout belongs to views.
   */
  updateLayout?(elementIri: string, bounds: Bounds): void;
}

// ---------------------------------------------------------------------------
// Relationship Manager
// ---------------------------------------------------------------------------

/** Request for {@link RelationshipManager.createQualifiedRelationship}. */
export interface CreateRelationshipRequest {
  /** Relationship class (`am4:Serving`) or its unqualified predicate (`am4:serves`). */
  typeIri: string;
  /** The unqualified predicate, when the caller already knows it. */
  predicateIri?: string;
  sourceIri: string;
  targetIri: string;
  modelIri?: string;
  label?: string;
  /** Use this IRI instead of minting one. */
  iri?: string;
}

/** Manages relationships between architecture elements. */
export interface RelationshipManager {
  getValidRelationships(sourceTypeIri: string, targetTypeIri: string): RelationshipTypeInfo[];
  /**
   * Legacy form: a direct triple (returns `null`) or a bare qualified resource.
   * New code uses {@link createQualifiedRelationship}.
   */
  createRelationship(
    typeIri: string,
    sourceIri: string,
    targetIri: string,
    qualified?: boolean,
  ): NamedNode | null;
  /**
   * Create a relationship the way the Linked.Archi pattern prescribes: a
   * qualified resource typed with its class, *and* the unqualified triple.
   */
  createQualifiedRelationship?(request: CreateRelationshipRequest): RelationshipInfo;
  /** Delete a qualified relationship from the model, with its triple and links. */
  deleteRelationship(relationshipIri: string): void;
  /** The quads {@link deleteRelationship} would remove — for undo snapshots. */
  collectRelationshipQuads?(relationshipIri: string): Quad[];
  /** Read one qualified relationship. */
  getRelationship?(relationshipIri: string): RelationshipInfo | undefined;
  /** Every qualified relationship with the element at either end. */
  getRelationshipsOf?(elementIri: string): RelationshipInfo[];
  /**
   * Change a relationship's kind in place: same IRI, same properties, new class
   * type and unqualified triple.
   */
  retypeRelationship?(relationshipIri: string, typeIri: string): RelationshipInfo | undefined;
  /**
   * Move a relationship's ends to other elements (a connection reattached on
   * the canvas): `arch:source`/`arch:target` and the unqualified triple follow.
   */
  reconnectRelationship?(relationshipIri: string, sourceIri: string, targetIri: string): RelationshipInfo | undefined;
}

// ---------------------------------------------------------------------------
// View Manager
// ---------------------------------------------------------------------------

/** Manages architecture views (Diagram, Catalog, Matrix) and their geometry. */
export interface ViewManager {
  createView(
    type: ViewKind,
    viewpointIri?: string,
    options?: { label?: string; modelIri?: string; iri?: string },
  ): NamedNode;
  getViews(modelIri?: string): ViewInfo[];
  getView(viewIri: string): ViewInfo | undefined;
  renameView(viewIri: string, label: string): void;
  setViewpoint(viewIri: string, viewpointIri: string | undefined): void;
  /** Delete the view, its geometry and its placements' and lines' own styles; the concepts it showed stay in the model. */
  deleteView(viewIri: string): void;
  collectViewQuads(viewIri: string): Quad[];
  duplicateView(viewIri: string, label?: string): NamedNode;

  /**
   * Place an element: idempotent per view — the node it has — unless `another`
   * asks for one more placement of it. Returns the node IRI.
   *
   * Wherever an element's IRI keys a node (`getNode`, `updateNodeBounds`,
   * `setNodeParent`, `removeElementFromView`, `collectNodeQuads`), a node's IRI
   * does too, and names that one placement.
   */
  /**
   * Place an element in a view. `another` places it again beside a placement it has; `iri` names the node,
   * where an import keeps its source's names — otherwise it is minted in the view's IRI, `{view}#node-{uuid}`.
   */
  addElementToView(viewIri: string, elementIri: string, bounds?: Bounds, options?: { another?: boolean; iri?: string }): string;
  /**
   * Remove the element's nodes, their links, and its `arch:inView` for this
   * view — or, given a node, that placement alone (`arch:inView` with its last).
   */
  removeElementFromView(viewIri: string, elementIri: string): void;
  /**
   * Draw an element's node inside another's in the view (`arch-vis:inNode`), or
   * — `undefined` — inside nothing. Bounds are not changed.
   */
  setNodeParent?(viewIri: string, elementIri: string, parentElementIri: string | undefined): void;
  /**
   * Draw a figure in a diagram view — a group, a shape, a note — standing for
   * no model element; `parentIri` names the element or figure it is drawn
   * inside. Returns the node's IRI, which is the figure's key wherever an
   * element's IRI keys a node (`getNode`, `updateNodeBounds`, `setNodeParent`,
   * `removeElementFromView`). `overlay` puts it in one of the model's overlays
   * (core-vis 0.13) — not a reference, which stands for a view — and it is then
   * drawn inside `parentIri` only when that node is in the same overlay.
   */
  addFigure?(viewIri: string, figure: FigureInfo & { bounds: Bounds; parentIri?: string; overlay?: string }, iri?: string): string;
  /** A figure's text (`skos:prefLabel`), or none. */
  setFigureText?(viewIri: string, nodeIri: string, text: string | undefined): void;
  /** A node's drawing order (`arch-vis:zOrder`, core-vis 0.10), by node IRI; 0 or `undefined` writes none. */
  setNodeZOrder?(viewIri: string, nodeIri: string, zOrder: number | undefined): void;
  /**
   * The references to a view — the nodes that open it (`arch-vis:referencesView`) — in every view, each with the
   * view it is drawn in; by holder, then by node. A reference is its view's placement: wherever a concept's IRI keys
   * its nodes (`getNode`, `removeElementFromView`, a link's ends), a view's IRI keys its references in that view.
   */
  referencesTo?(viewIri: string): ViewReferenceInfo[];
  /**
   * Point a reference drawn in `holderIri` at another view (`arch-vis:referencesView`). The view it opened leaves
   * the holder (`arch:inView`) with its last reference there, and `viewIri` is presented there unless it is the
   * holder — the rule {@link addFigure} and {@link collectNodeQuads} follow. Its text of its own stays. Nothing
   * changes for a node that is not a reference of the holder, or a `viewIri` that is not a view.
   */
  setReferenceView?(holderIri: string, nodeIri: string, viewIri: string): void;
  /** The quads {@link setReferenceView} removes and adds, read before anything changes. */
  setReferenceViewQuads?(holderIri: string, nodeIri: string, viewIri: string): { removed: Quad[]; added: Quad[] };
  /**
   * The views that refine a concept — `V arch:refines X`, or `X arch:refinedInto V` — by name: what zooming in
   * from it opens.
   */
  viewsRefining?(conceptIri: string): ViewInfo[];
  /** A connector's text (its `skos:prefLabel`); none removes it. */
  setConnectorText?(viewIri: string, linkIri: string, text: string | undefined): void;
  /** Set a figure's colours on its own style — `null` takes one back to the default. */
  setFigureColours?(viewIri: string, nodeIri: string, colours: { [K in keyof FigureColours]?: string | null }): void;
  /**
   * Set how one thing drawn in the view looks, on its own style: a node (an
   * element's placement, a figure) or a link (a relationship's line, a line
   * from a note), by its IRI. `null` takes a value back to the default. A
   * style it shares, or one another tool wrote as a blank node, is copied to
   * its own first, so the change is to it alone — but a style set's named
   * style, or its concept's saved look, is based on (core-vis 0.11), so it
   * keeps following it. `basedOn` names the style its values are taken from
   * where it sets none; `null` bases it on nothing.
   */
  setAppearance?(viewIri: string, iri: string, changes: AppearanceChanges, context?: string): void;
  /**
   * What a placement's label says (core-vis 0.7's `arch-vis:labelExpression`):
   * its expression for one presentation context (core's
   * `arch:inPresentationContext`), or — `context` absent — for every context;
   * `null` or empty takes it away. On the node's own style.
   */
  setLabelExpression?(viewIri: string, nodeIri: string, context: string | undefined, expression: string | null): void;
  /** Every picture (`arch-vis:image`) any style of the model draws, once each, in order: to pick one again. */
  usedImages?(): string[];
  /**
   * Draw a line standing for no relationship between two nodes of a diagram
   * view (placements or figures; an element's IRI names its first placement)
   * — a note pointing at what it is about. An end may be a line of the view
   * (core-vis 0.13), by its link's IRI or its relationship's: a note about a
   * relationship points at its line.
   * Returns the link's IRI, its key wherever a relationship's IRI keys a link
   * (`updateLinkWaypoints`, `setLinkLabel`, `removeRelationshipFromView`), or
   * `undefined` when an end is not a node or a line of the view.
   *
   * `overlay` puts the line in one of the model's overlays. A line with an end
   * in an overlay is in that overlay, whatever is asked for; one whose ends
   * are in two overlays is not made (core-vis-shapes 0.9.0).
   */
  addConnector?(
    viewIri: string,
    ends: { sourceNodeIri: string; targetNodeIri: string },
    waypoints?: Point[],
    iri?: string,
    overlay?: string,
  ): string | undefined;
  /**
   * Re-point such a line's ends at other nodes or lines of its view. The line goes into the overlay an end is in,
   * with the lines that end on it; nothing changes where its ends would be in two overlays, or where an end is the
   * line itself or a line that ends on it.
   */
  reconnectConnector?(viewIri: string, linkIri: string, ends: { sourceNodeIri: string; targetNodeIri: string }): void;
  /**
   * Move a figure — a group, a shape, a note — or a line standing for no relationship into one of the model's
   * overlays, or, `undefined`, out of its overlay into the diagram (core-vis 0.13's `arch-vis:inOverlay`). What
   * keeps the diagram whole goes with it (core-vis-shapes 0.9.0): the nodes drawn inside it, at any depth; the
   * lines that end on any of them, and the lines that end on those — a line moved out stays where its other end is
   * in the overlay. A node whose container does not move with it is drawn inside nothing afterwards.
   *
   * `iri` may be a list of figures and lines, which are moved together. Two notes joined by a line go into another
   * overlay only in one list: if one of them went alone, the line would have an end in each overlay. Either
   * everything in the list goes into the overlay, or nothing changes.
   *
   * Nothing changes for an element's placement, a reference or a relationship's line; for a figure that holds one
   * of them, moved into an overlay; for an IRI that is no overlay of the model; or where a line would have its
   * ends in two overlays. If one figure or line of a list is of another view, nothing changes for any of them.
   */
  setOverlay?(viewIri: string, iri: string | readonly string[], overlayIri: string | undefined): void;
  /** The quads {@link setOverlay} removes and adds, read before anything changes. */
  setOverlayQuads?(viewIri: string, iri: string | readonly string[], overlayIri: string | undefined): { removed: Quad[]; added: Quad[] };
  /**
   * Set how one of the model's overlays has a node or a link of the view look: a highlight (core-vis 0.13), a
   * style that names the overlay and what it is laid over (`arch-vis:styleFor`), and is none of that diagram
   * element's own styles. As {@link setAppearance}: a value sets it, `null` takes it away, and a style left saying
   * nothing goes. For every presentation context. `basedOn` may name a style set's style, and no other.
   *
   * A highlight of an overlay that the model does not have can be taken away, but not made or changed: nothing
   * happens unless every change is `null`. Merging or editing a model's file as text can leave such a highlight.
   */
  setOverlayAppearance?(viewIri: string, iri: string, overlayIri: string, changes: AppearanceChanges): void;
  collectNodeQuads(viewIri: string, elementIri: string): Quad[];
  getNodes(viewIri: string): NodeInfo[];
  getNode(viewIri: string, elementIri: string): NodeInfo | undefined;
  updateNodeBounds(viewIri: string, elementIri: string, bounds: Bounds): void;

  /**
   * Draw a relationship between its two ends: placed elements, or — for an end
   * that is a relationship — that relationship's link. `ends` names the
   * placements, when an element has several (its first otherwise). Idempotent
   * per view — the link it has — unless `another` asks for one more line of it.
   * `undefined` if an end is not drawn in the view.
   *
   * Wherever a relationship's IRI keys a link (`updateLinkWaypoints`,
   * `setLinkLabel`, `removeRelationshipFromView`, `collectLinkQuads`), a link's
   * IRI does too, and names that one line.
   */
  addRelationshipToView(
    viewIri: string,
    relationshipIri: string,
    waypoints?: Point[],
    ends?: { sourceNodeIri?: string; targetNodeIri?: string },
    options?: { another?: boolean; iri?: string },
  ): string | undefined;
  removeRelationshipFromView(viewIri: string, relationshipIri: string): void;
  collectLinkQuads(viewIri: string, relationshipIri: string): Quad[];
  getLinks(viewIri: string): LinkInfo[];
  updateLinkWaypoints(viewIri: string, relationshipIri: string, waypoints: Point[]): void;
  /**
   * Keep where a relationship's name is drawn in a view — an
   * `arch-vis:LabelNode` hung on its link with `arch-vis:label` — or, with no
   * bounds, drop it: the name goes back to the middle of the route.
   */
  setLinkLabel?(viewIri: string, relationshipIri: string, bounds: Bounds | undefined): void;

  /** Views presenting a concept (by `arch:inView` or by geometry). */
  viewsContaining(conceptIri: string): string[];
  /** The concepts a view presents (`arch:inView`). */
  getMembers?(viewIri: string): string[];
  /** Present a concept in a catalog or matrix: `arch:inView` alone (idempotent). */
  addMember?(viewIri: string, conceptIri: string): void;
  /** Stop presenting it there: its `arch:inView`. */
  removeMember?(viewIri: string, conceptIri: string): void;
  /**
   * After a relationship's ends changed: re-point its links at the nodes of
   * the new ends in every view, and remove the link where an end is not placed.
   */
  refreshLinksOf?(relationshipIri: string): void;
}
