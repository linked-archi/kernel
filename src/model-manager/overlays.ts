/**
 * Overlays (core-vis 0.13; KReq 4.28, KD-48): what is drawn over a model's diagrams to present them, and may be
 * left out — a post-it by a system, a note that points at a relationship, one line drawn heavier for a meeting. An
 * `arch-vis:Overlay` is a named set of such things, the model's: it may hold annotations in several of its views.
 * What is in it says so (`arch-vis:inOverlay`): a group, a shape, a note, a line that draws no relationship, or a
 * style laid over a node or a line (`arch-vis:styleFor`), a highlight. Nothing in it stands for a model concept, so
 * a diagram drawn without its overlays lacks nothing of the model.
 *
 * Overlays are optional: a model need have none, and what is part of a diagram is in no overlay. Whether an overlay
 * is drawn is the choice of whoever draws — on screen, in an export, in a page — and is not in the model: nothing
 * here keeps it.
 *
 * la-gram keeps an overlay in the model, `{ns}overlay/{uuid}` (DD-41), found there by its type: no statement leads
 * from the model to it. What is in an overlay is made, moved and highlighted through the view manager
 * (`addFigure`, `addConnector`, `setOverlay`, `setOverlayAppearance`); this module lists the model's overlays and
 * makes, renames and deletes one. Each change is returned to be applied in one step, as a style set's is
 * (`style-sets.ts`), so that it is undone in one.
 */

import { DataFactory } from 'n3';
import type { NamedNode, Quad } from '@rdfjs/types';
import type { RdfStore } from '../rdf-engine/interfaces.js';
import { mintIri } from '../rdf-engine/iri.js';
import type { ViewManager } from './interfaces.js';
import { modelNamespace } from './model-namespace.js';
import { modelNameOf } from './model-queries.js';
import { IRI, T, dedupe, humanize, langLiteral, localName, netChange, nn, triple } from './vocabulary.js';

/** The default graph: the model. */
const MODEL_GRAPH = DataFactory.defaultGraph() as unknown as NamedNode;

/** One of the model's overlays. */
export interface OverlayInfo {
  iri: string;
  /** Its name, in the language asked for where it has one. */
  name: string;
  /** How many nodes and lines are in it, in every view: what deleting it removes from the diagrams. */
  members: number;
  /** How many styles it lays over a node or a line: its highlights. */
  highlights: number;
}

/** The model's overlays, by name: every `arch-vis:Overlay` the model holds. None is the usual case. */
export function overlaysOf(store: RdfStore, language = 'en'): OverlayInfo[] {
  const overlays: OverlayInfo[] = [];
  const seen = new Set<string>();
  for (const q of store.getQuads(null, T.rdfType, T.Overlay, MODEL_GRAPH)) {
    if (q.subject.termType !== 'NamedNode' || seen.has(q.subject.value)) continue;
    seen.add(q.subject.value);
    const within = store.getQuads(null, T.inOverlay, q.subject, MODEL_GRAPH);
    const highlights = within.filter((m) => isLaidOver(store, m.subject as NamedNode)).length;
    overlays.push({
      iri: q.subject.value,
      name: modelNameOf(store, q.subject.value, language) ?? humanize(localName(q.subject.value)),
      members: within.length - highlights,
      highlights,
    });
  }
  return overlays.sort((a, b) => a.name.localeCompare(b.name) || a.iri.localeCompare(b.iri));
}

/** Whether `iri` is one of the model's overlays. */
export function isOverlay(store: RdfStore, iri: string): boolean {
  return store.getQuads(nn(iri), T.rdfType, T.Overlay, MODEL_GRAPH).length > 0;
}

/**
 * What adds a new overlay to the model, named: `{ns}overlay/{uuid}`. An overlay has a name (core-vis-shapes 0.9.0);
 * an empty one is given `fallback`, which the caller words.
 */
export function newOverlayChange(
  store: RdfStore,
  modelIri: string | undefined,
  name: string,
  options: { language?: string; fallback?: string } = {},
): { iri: string; remove: Quad[]; add: Quad[] } {
  const iri = mintIri(modelNamespace(store, modelIri), 'overlay');
  const overlay = nn(iri);
  const text = name.trim() || options.fallback?.trim() || 'Overlay';
  return {
    iri,
    remove: [],
    add: [triple(overlay, T.rdfType, T.Overlay), triple(overlay, T.prefLabel, langLiteral(text, options.language ?? 'en'))],
  };
}

/** What renames an overlay in `language`: its `skos:prefLabel` there replaced. An empty name changes nothing. */
export function renameOverlayChange(store: RdfStore, overlayIri: string, name: string, language = 'en'): { remove: Quad[]; add: Quad[] } {
  const text = name.trim();
  if (!text || !isOverlay(store, overlayIri)) return { remove: [], add: [] };
  const overlay = nn(overlayIri);
  const remove = store
    .getQuads(overlay, nn(IRI.prefLabel), null, MODEL_GRAPH)
    .filter((q) => q.object.termType === 'Literal' && ((q.object as { language?: string }).language ?? '') === language);
  return netChange({ remove, add: [triple(overlay, T.prefLabel, langLiteral(text, language))] });
}

/**
 * What deletes an overlay with everything in it, in every view: its notes, shapes and groups, with their own
 * styles; its lines, with their routes; the styles it lays over nodes and lines; then the overlay. The diagrams
 * under it are untouched: nothing in an overlay stands for a model concept, and a highlight is none of its diagram
 * element's own styles.
 *
 * Where the model says otherwise, which core-vis-shapes 0.9.0 reports, the diagram is still kept: an element's
 * placement, a reference, a relationship's line, a line's moved name or a diagram element's own style said to be
 * in the overlay stays, in no overlay. A line of the diagram that ends on one of the overlay's nodes goes with that
 * node, as a line whose end is removed does.
 */
export function deleteOverlayChange(
  store: RdfStore,
  views: Pick<ViewManager, 'collectNodeQuads' | 'collectLinkQuads'>,
  overlayIri: string,
): { remove: Quad[]; add: Quad[] } {
  if (!isOverlay(store, overlayIri)) return { remove: [], add: [] };
  const overlay = nn(overlayIri);
  const remove: Quad[] = [];
  for (const member of store.getQuads(null, T.inOverlay, overlay, MODEL_GRAPH)) {
    const subject = member.subject as NamedNode;
    const has = (predicate: NamedNode, object: NamedNode | null = null) => store.getQuads(subject, predicate, object, MODEL_GRAPH).length > 0;
    const named = (predicate: NamedNode) => store.getQuads(null, predicate, subject, MODEL_GRAPH).length > 0;
    // A diagram element's own style, wrongly said to be the overlay's: it stays that element's, laid over nothing.
    if (named(T.visStyle)) {
      remove.push(...store.getQuads(subject, T.styleFor, null, MODEL_GRAPH));
      continue;
    }
    // A highlight: the style itself. Its diagram element says nothing of it.
    if (isLaidOver(store, subject) || has(T.rdfType, T.Style)) {
      remove.push(...store.getQuads(subject, null, null, MODEL_GRAPH));
      continue;
    }
    // The diagram's, wrongly said to be in the overlay: it stays, in no overlay.
    if (has(T.archElement) || has(T.archRelationship) || has(T.rdfType, T.ViewReferenceNode) || named(T.visLabel)) continue;
    // A node or a line, in the view it is drawn in, as when it is removed from that view alone.
    const isLine = has(T.rdfType, T.Link);
    for (const view of store.getQuads(subject, T.visView, null, MODEL_GRAPH)) {
      remove.push(...(isLine ? views.collectLinkQuads(view.object.value, subject.value) : views.collectNodeQuads(view.object.value, subject.value)));
    }
    // One drawn in no view goes too.
    remove.push(...store.getQuads(subject, null, null, MODEL_GRAPH));
  }
  remove.push(...store.getQuads(overlay, null, null, MODEL_GRAPH), ...store.getQuads(null, null, overlay, MODEL_GRAPH));
  return { remove: dedupe(remove), add: [] };
}

/** Whether a member of an overlay is a style laid over a node or a line: a highlight. */
function isLaidOver(store: RdfStore, subject: NamedNode): boolean {
  return store.getQuads(subject, T.styleFor, null, MODEL_GRAPH).length > 0;
}
