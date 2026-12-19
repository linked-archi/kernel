/**
 * Placing a view's nodes and links again, in another view or the same one — what *Duplicate view*
 * (`ViewManager.duplicateView`) and paste (`clipboard.ts`) both do, in one place.
 *
 * Node by node: a figure is a figure; an element placed twice is placed twice (`another: true`), what was
 * inside a node inside its copy; each with its appearance, its appearances per presentation, its label
 * expressions and its drawing order (core-vis 0.10). Then link by link, in passes — a link ending on another link waits for that one's copy: a
 * connector between the copied figures, a relationship between the copied placements of its ends, each with
 * its route, its looks and a name moved off its line. The source and the target may be different stores:
 * paste reads a copy's placements through a view manager over the copy and places them in the open view.
 *
 * A style based on another (core-vis 0.11) stays based on it where the target may be (`keepsBase`), and is
 * detached otherwise — the base's looks for each presentation written on the copy's style for it — so that a copy
 * looks as its original did either way, in every presentation.
 *
 * What is in an overlay (core-vis 0.13; KD-48) is copied into that overlay where the target has it, as the same model
 * does. Where it has not — another model, or the overlay deleted since the copy was made — the target's view
 * manager puts a figure or a line in the diagram, and writes no style for the overlay: a highlight is nothing
 * without its overlay.
 */

import { baseLook, detachedLook, detachedLooks, type LookSources } from './appearance.js';
import type { Bounds, FigureInfo, LinkInfo, Point, ViewManager } from './interfaces.js';

/**
 * A figure as the target can place it. A reference opens a view of its own model: pasted into a model without
 * that view it would open nothing, so it is placed as a note with its text (core-vis-shapes 0.5.0).
 */
function placeable(figure: FigureInfo | undefined, target: ViewManager): FigureInfo | undefined {
  if (figure?.kind !== 'reference' || !figure.view || target.getView(figure.view)) return figure;
  const note: FigureInfo = { ...figure, kind: 'note' };
  delete note.view;
  return note;
}

export interface PlacementCopyOptions {
  /** Only these placements of the source view, by node IRI; every node when absent. */
  nodes?: ReadonlySet<string>;
  /** Only these links, by link IRI; every link when absent. A link is copied only when both its ends are. */
  links?: ReadonlySet<string>;
  /** The concept a copied placement draws in the target: a copy's IRI for its original's. The same by default. */
  concept?: (iri: string) => string;
  /** Every position moved by this much. */
  offset?: Point;
  /**
   * Whether a copied style may stay based on `base` (core-vis 0.11's `arch-vis:basedOn`) where the copy draws
   * `concept` in the target — none for a figure, a reference's view for a reference. Every base is kept when
   * absent: in the same model, as *Duplicate view* copies. A style that may not is detached — the base's values
   * written in where it sets none — so the copy looks as the original did.
   */
  keepsBase?: (base: string, concept: string | undefined) => boolean;
}

/** The placements made, by the source placement they copy. */
export interface PlacementCopy {
  nodes: Map<string, string>;
  links: Map<string, string>;
}

export function copyPlacements(
  source: ViewManager,
  sourceViewIri: string,
  target: ViewManager,
  targetViewIri: string,
  options: PlacementCopyOptions = {},
): PlacementCopy {
  const concept = options.concept ?? ((iri: string) => iri);
  const dx = options.offset?.x ?? 0;
  const dy = options.offset?.y ?? 0;
  const moved = (b: Bounds): Bounds => ({ ...b, x: b.x + dx, y: b.y + dy });
  const route = (points: Point[]): Point[] => points.map((p) => ({ x: p.x + dx, y: p.y + dy }));

  const keepsBase = options.keepsBase ?? (() => true);
  /**
   * A copy's looks — for every presentation and for each — as the target can take them: still based on their bases,
   * or with what a base gave written in (`detachedLooks`), its looks for each presentation too.
   */
  const copiedLooks = (sources: LookSources, drawn: string | undefined) => detachedLooks(sources, (base) => !keepsBase(base, drawn));
  /**
   * The styles the overlays lay over a node or a line, on its copy — written for an overlay the target has, and
   * for no other. One based on a set's style stays so where the target may be — as a figure's style is, never on a
   * concept's own look — and has the base's values for every presentation written in otherwise.
   */
  const copyHighlights = (sources: LookSources, copied: string) => {
    for (const [overlay, look] of Object.entries(sources.overlayAppearances ?? {})) {
      const detached = look.basedOn && !keepsBase(look.basedOn, undefined);
      target.setOverlayAppearance?.(targetViewIri, copied, overlay, detached ? detachedLook(look, baseLook(sources, look.basedOn)) : look);
    }
  };

  const nodes = source.getNodes(sourceViewIri).filter((node) => !options.nodes || options.nodes.has(node.nodeIri));
  const copies = new Map<string, string>();
  for (const node of nodes) {
    const figure = placeable(node.figure, target);
    // The concept the copy draws in the target: what a base of its concept's own may be (`keepsBase`).
    const drawn = figure ? (figure.kind === 'reference' ? figure.view : undefined) : concept(node.elementIri);
    // A figure's look for every presentation is in it: copied with it, based on what it was or detached.
    const looks = copiedLooks({ ...node, appearance: figure ?? node.appearance }, drawn);
    const copied = figure
      ? target.addFigure!(targetViewIri, {
          ...figure,
          basedOn: undefined,
          ...looks.appearance,
          bounds: moved(node.bounds),
          // A group, a shape or a note of an overlay, in that overlay where the target has it.
          ...(node.overlay ? { overlay: node.overlay } : {}),
        })
      : target.addElementToView(targetViewIri, concept(node.elementIri), moved(node.bounds), { another: true });
    copies.set(node.nodeIri, copied);
    // Looking as it did: a figure's appearance is copied with it; its label saying what it said.
    if (!figure && looks.appearance) target.setAppearance!(targetViewIri, copied, looks.appearance);
    for (const [context, look] of Object.entries(looks.contextAppearances ?? {})) target.setAppearance!(targetViewIri, copied, look, context);
    for (const label of node.labelExpressions ?? []) target.setLabelExpression!(targetViewIri, copied, label.context, label.expression);
    if (node.zOrder) target.setNodeZOrder?.(targetViewIri, copied, node.zOrder);
    copyHighlights(node, copied);
  }
  for (const node of nodes) {
    const parent = node.parentNodeIri ? copies.get(node.parentNodeIri) : undefined;
    if (parent) target.setNodeParent!(targetViewIri, copies.get(node.nodeIri)!, parent);
  }

  const linkCopies = new Map<string, string>();
  /** A line's looks — for every presentation and for each — on its copy, drawing `drawn` (none for a line from a note). */
  const copyLinkLooks = (link: LinkInfo, copied: string, drawn: string | undefined) => {
    const looks = copiedLooks(link, drawn);
    if (looks.appearance) target.setAppearance!(targetViewIri, copied, looks.appearance);
    for (const [context, look] of Object.entries(looks.contextAppearances ?? {})) target.setAppearance!(targetViewIri, copied, look, context);
    copyHighlights(link, copied);
  };
  let pending = source.getLinks(sourceViewIri).filter((link) => !options.links || options.links.has(link.linkIri));
  for (;;) {
    const waiting = pending.filter((link) => {
      const end = (iri: string) => copies.get(iri) ?? linkCopies.get(iri);
      const sourceNodeIri = end(link.sourceNodeIri);
      const targetNodeIri = end(link.targetNodeIri);
      // A connector joins nodes, copied already, or lines (core-vis 0.13): it waits for a line it ends on, and is
      // left out where an end is never copied. In its overlay where the target has it; an end's overlay decides.
      if (link.connector) {
        if (!sourceNodeIri || !targetNodeIri) return true;
        const copied = target.addConnector!(targetViewIri, { sourceNodeIri, targetNodeIri }, route(link.waypoints), undefined, link.overlay);
        if (!copied) return false;
        linkCopies.set(link.linkIri, copied);
        copyLinkLooks(link, copied, undefined);
        if (link.text) target.setConnectorText!(targetViewIri, copied, link.text);
        if (link.label) target.setLinkLabel!(targetViewIri, copied, moved(link.label));
        return false;
      }
      // Copied only between copied ends: a link to a placement not copied is left out (the selection
      // decides; *Duplicate view* copies every node). Its ends may yet be copied in a later pass.
      if (options.nodes && (!sourceNodeIri || !targetNodeIri)) return true;
      const copied = target.addRelationshipToView(
        targetViewIri,
        concept(link.relationshipIri),
        route(link.waypoints),
        { ...(sourceNodeIri ? { sourceNodeIri } : {}), ...(targetNodeIri ? { targetNodeIri } : {}) },
        { another: true },
      );
      if (!copied) return true;
      linkCopies.set(link.linkIri, copied);
      copyLinkLooks(link, copied, concept(link.relationshipIri));
      // A name moved off the middle of its line stays where it was put.
      if (link.label) target.setLinkLabel!(targetViewIri, copied, moved(link.label));
      return false;
    });
    if (waiting.length === 0 || waiting.length === pending.length) break;
    pending = waiting;
  }
  return { nodes: copies, links: linkCopies };
}
