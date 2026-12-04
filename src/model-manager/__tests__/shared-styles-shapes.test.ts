/**
 * What the kernel writes of the looks to share and a concept's own (core-vis 0.11) conforms to the bundled
 * core-vis-shapes 0.7.0, its SPARQL rules included — and what breaks them is reported by the rule it breaks.
 */
import { describe, it, expect } from 'vitest';
import type { Quad } from '@rdfjs/types';
import { BundledAssetSource } from '../../metamodel-manager/asset-sources.js';
import { N3MetamodelLoader } from '../../metamodel-manager/metamodel-loader.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { encodeQuads } from '../../rdf-engine/term-codec.js';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { InlineValidationService } from '../../rdf-engine/validation-service.js';
import { conceptStyleChange } from '../concept-styles.js';
import { OxigraphElementManager } from '../element-manager.js';
import { modelQuads } from '../model-queries.js';
import { OxigraphRelationshipManager } from '../relationship-manager.js';
import { namedStyleChange, namedStyleLookIri, newNamedStyleChange, newStyleSetChange } from '../style-sets.js';
import { OxigraphViewManager } from '../view-manager.js';
import { T, nn, triple } from '../vocabulary.js';

const SHAPES = 'https://meta.linked.archi/core-vis-shapes#';
const MODEL = 'https://example.org/m/model';
const EXECUTIVE = 'https://example.org/contexts#Executive';
const COMPONENT = 'https://meta.linked.archi/archimate4/onto#ApplicationComponent';

/** The findings core-vis-shapes reports of a model built by `build`: its rule's name and its focus, sorted. */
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
    const strategic = newNamedStyleChange(set.iri, 'Strategic', { fillColor: '#ffd600', fontStyle: 'bold' }, { definition: 'Where we invest' });
    apply(strategic);
    const nodes = {
      booking: views.addElementToView(view, booking, { x: 0, y: 0, width: 120, height: 55 }),
      crm: views.addElementToView(view, crm, { x: 300, y: 0, width: 120, height: 55 }),
    };
    const link = views.addRelationshipToView(view, serving)!;
    const note = views.addFigure(view, { kind: 'note', text: 'Retiring in 2027', bounds: { x: 0, y: 200, width: 185, height: 80 } });
    build({ store, views, apply, view, booking, crm, serving, nodes, link, note, set: set.iri, strategic: strategic.iri });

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
      .results.map((r) => `${(r.withinShape ?? r.sourceShape).value.replace(SHAPES, ':')} ${r.focusNode.value}`)
      .filter((finding) => finding.startsWith(':'))
      .sort();
  } finally {
    validator.dispose();
    store.dispose();
  }
}

interface Parts {
  store: OxigraphRdfStore;
  views: OxigraphViewManager;
  apply: (change: { remove: Quad[]; add: Quad[] }) => void;
  view: string;
  booking: string;
  crm: string;
  serving: string;
  nodes: { booking: string; crm: string };
  link: string;
  note: string;
  set: string;
  strategic: string;
}

describe('looks to share and a concept’s own, against core-vis-shapes 0.7.0', () => {
  it('conform as the kernel writes them: a set and its style, a concept’s looks, diagram elements based on either', async () => {
    expect(
      await findings(({ store, views, apply, view, booking, crm, serving, nodes, link, note, strategic }) => {
        apply(conceptStyleChange(store, booking, undefined, { fillColor: '#1b5e20' }));
        apply(conceptStyleChange(store, booking, EXECUTIVE, { fillColor: '#000000', fontColor: '#ffffff' }));
        apply(conceptStyleChange(store, serving, undefined, { lineColor: '#1a73e8' }));
        // A look for executives alone: its saved look made with it, saying nothing.
        apply(conceptStyleChange(store, crm, EXECUTIVE, { fillColor: '#7a0019' }));
        // A named style's look for executives.
        apply(namedStyleChange(store, strategic, { fillColor: '#d93025' }, EXECUTIVE));
        views.setAppearance(view, nodes.booking, { lineWidth: 2, basedOn: `${booking}/style` });
        views.setAppearance(view, nodes.crm, { basedOn: `${crm}/style` });
        views.setAppearance(view, nodes.crm, { basedOn: strategic }, EXECUTIVE);
        views.setAppearance(view, link, { basedOn: `${serving}/style` });
        views.setAppearance(view, note, { basedOn: strategic });
      }),
    ).toEqual([]);
  });

  it('report a diagram element based on a named style’s look for one context, and a look for a context of no style of its set', async () => {
    const reported = await findings(({ store, views, apply, view, nodes, strategic }) => {
      apply(namedStyleChange(store, strategic, { fillColor: '#d93025' }, EXECUTIVE));
      views.setAppearance(view, nodes.crm, { basedOn: namedStyleLookIri(strategic, EXECUTIVE) });
      const other = newStyleSetChange(store, MODEL, 'Other looks');
      apply(other);
      const elsewhere = newNamedStyleChange(other.iri, 'Elsewhere', { fillColor: '#000000' });
      apply(elsewhere);
      // Strategic's set, a look for executives based on a style of another set.
      store.addQuads([triple(nn(namedStyleLookIri(strategic, EXECUTIVE)), T.basedOn, nn(elsewhere.iri))]);
      store.removeQuads([triple(nn(namedStyleLookIri(strategic, EXECUTIVE)), T.basedOn, nn(strategic))]);
    });
    expect(reported).toEqual(
      expect.arrayContaining([expect.stringMatching(/^:BasedOnShape .*#node-.*-style$/), expect.stringMatching(/^:NamedStyleLookShape .*\/style\/.*\/[0-9a-f]{8}$/)]),
    );
    expect(reported).toHaveLength(2);
  });

  it('report a style based on another diagram element’s style, or on a concept’s look for one context', async () => {
    const reported = await findings(({ store, views, apply, view, booking, nodes }) => {
      views.setAppearance(view, nodes.crm, { fillColor: '#123456' });
      views.setAppearance(view, nodes.booking, { basedOn: `${nodes.crm}-style` });
      apply(conceptStyleChange(store, booking, EXECUTIVE, { fillColor: '#000000' }));
      const forExecutives = store
        .getQuads(nn(booking), T.conceptStyle)
        .map((q) => q.object.value)
        .find((style) => style !== `${booking}/style`)!;
      views.setAppearance(view, nodes.crm, { basedOn: forExecutives }, EXECUTIVE);
    });
    // In either order: the nodes' names are random.
    expect(reported).toHaveLength(2);
    expect(reported).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^:BasedOnShape .*#node-.*-style$/),
        expect.stringMatching(/^:BasedOnShape .*#node-.*-style-[0-9a-f]{8}$/),
      ]),
    );
  });

  it('report a concept with two looks for one context, and a set’s style based on another', async () => {
    const reported = await findings(({ store, booking, strategic }) => {
      store.addQuads([
        triple(nn(booking), T.conceptStyle, nn('https://example.org/m/looks/second')),
        triple(nn('https://example.org/m/looks/second'), T.rdfType, T.Style),
        triple(nn(booking), T.conceptStyle, nn('https://example.org/m/looks/first')),
        triple(nn('https://example.org/m/looks/first'), T.rdfType, T.Style),
        triple(nn(strategic), T.basedOn, nn('https://example.org/m/looks/first')),
      ]);
    });
    expect(reported).toEqual(
      expect.arrayContaining([expect.stringMatching(/^:ConceptStyleUseShape /), expect.stringMatching(/^:NamedStyleBasedOnShape .*\/style\//)]),
    );
  });
});
