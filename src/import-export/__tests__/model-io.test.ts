import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { DataFactory, Parser as N3Parser } from 'n3';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { N3MetamodelLoader } from '../../metamodel-manager/metamodel-loader.js';
import { OxigraphElementManager } from '../../model-manager/element-manager.js';
import { OxigraphRelationshipManager } from '../../model-manager/relationship-manager.js';
import { OxigraphViewManager } from '../../model-manager/view-manager.js';
import { ModelSession } from '../../model-manager/model-session.js';
import { modelQuads } from '../../model-manager/model-queries.js';
import { readModelNamespace } from '../../model-manager/model-namespace.js';
import { ModelIO, MODEL_FORMATS, partitionGraphs, partitionModel, storePartitionContext } from '../model-io.js';
import { sha256Hex } from '../../model-manager/short-hash.js';

const AM4 = 'https://meta.linked.archi/archimate4/onto#';

/**
 * One store with the metamodel for the whole file; each test replaces only the
 * model data (the default graph). Copying 40 000 metamodel quads per test would
 * dominate the run.
 */
let shared: OxigraphRdfStore;
beforeAll(async () => {
  shared = new OxigraphRdfStore();
  await new N3MetamodelLoader(new N3TtlParser(), shared).loadBundledMetamodel('archimate4');
}, 30_000);
afterAll(() => shared.dispose());

/** A small model: two components, a serving relationship, one view with a routed link. */
function buildModel() {
  const store = shared;
  const elements = new OxigraphElementManager(store);
  const rels = new OxigraphRelationshipManager(store);
  const views = new OxigraphViewManager(store);
  const session = new ModelSession(store, elements, views);
  const { modelIri, viewIri } = session.newModel({
    label: 'Shop',
    metamodelIris: ['https://meta.linked.archi/archimate4/metamodel#ArchiMate4'],
  });
  const a = elements.createElement(AM4 + 'ApplicationComponent', modelIri, { label: 'Web' }).value;
  const b = elements.createElement(AM4 + 'ApplicationComponent', modelIri, { label: 'API' }).value;
  const rel = rels.createQualifiedRelationship({ typeIri: AM4 + 'Serving', sourceIri: b, targetIri: a, modelIri });
  views.addElementToView(viewIri, a, { x: 0, y: 0, width: 120, height: 55 });
  views.addElementToView(viewIri, b, { x: 200, y: 0, width: 120, height: 55 });
  views.addRelationshipToView(viewIri, rel.iri, [{ x: 200, y: 27 }, { x: 120, y: 27 }]);
  return { store, modelIri, viewIri, session, io: new ModelIO(store), views, namespace: readModelNamespace(store, modelIri).namespace, elements: [a, b], relationship: rel.iri };
}

describe('ModelIO', () => {
  let ctx: ReturnType<typeof buildModel>;
  beforeEach(() => {
    ctx = buildModel();
  });

  it('writes only the model, never the metamodel', () => {
    const ttl = ctx.io.serialize(ctx.modelIri, { format: 'turtle' });
    const quads = new N3Parser().parse(ttl);
    expect(quads.length).toBe(modelQuads(ctx.store).length);
    expect(ttl).not.toContain('owl:Ontology');
  });

  it('uses prefixes the loaded vocabularies declare via vann, and only those it needs', () => {
    const ttl = ctx.io.serialize(ctx.modelIri, { format: 'turtle' });
    expect(ttl).toContain('@prefix am4: <https://meta.linked.archi/archimate4/onto#>');
    expect(ttl).toContain('am4:ApplicationComponent');
    expect(ttl).not.toContain('@prefix sh:');
  });

  it('writes the model IRIs as prefixed names, a prefix per kind and per view, and names the namespace on the model', () => {
    const ttl = ctx.io.serialize(ctx.modelIri, { format: 'turtle' });
    expect(ttl).toContain(`@prefix m: <${ctx.namespace}>.`);
    expect(ttl).toContain(`@prefix me: <${ctx.namespace}element/>.`);
    expect(ttl).toMatch(/^m:model a arch:Model;/m);
    expect(ttl).toMatch(/^me:[0-9a-f-]{36} a am4:ApplicationComponent;/m);
    expect(ttl).toMatch(/^mv[0-9a-f]{8}:link-[0-9a-f-]{36}-points-0 rdf:first mv[0-9a-f]{8}:link-[0-9a-f-]{36}-point-0;/m);
    expect(ttl).toContain(`vann:preferredNamespaceUri "${ctx.namespace}"`);
    // Nothing of the model is left as a full IRI, nor needs one relative to @base: the namespace is only in @prefix.
    const statements = ttl.split('\n').filter((line) => !line.startsWith('@')).join('\n');
    expect(statements).not.toContain(`<${ctx.namespace}`);
    expect(ttl).not.toContain('@base');
  });

  it('writes the vocabularies\' prefixes in the same order whatever order the metamodels were loaded in (Req 9.12)', () => {
    // The store returns the prefix declarations in the order their graphs were added, and the
    // metamodels arrive in whatever order their files do: here and on a CI runner, not the same.
    const vann = 'http://purl.org/vocab/vann/';
    const vocabularies = [
      ['https://meta.linked.archi/archimate4/viewpoints', 'am4vp', 'https://meta.linked.archi/archimate4/viewpoints#'],
      ['https://meta.linked.archi/archimate4/onto', 'am4', AM4],
      ['https://meta.linked.archi/archimate4/metamodel', 'am4mm', 'https://meta.linked.archi/archimate4/metamodel#'],
    ] as const;
    const model = [
      '@prefix arch: <https://meta.linked.archi/core#>.',
      '@prefix m: <https://example.org/acme/shop/>.',
      'm:model a arch:Model; arch:modelConformsToMetamodel <https://meta.linked.archi/archimate4/metamodel#ArchiMate4>.',
      `m:web a <${AM4}ApplicationComponent>; arch:inModel m:model.`,
      'm:view a arch:Diagram; arch:viewConformsToViewpoint <https://meta.linked.archi/archimate4/viewpoints#Layered>; arch:inModel m:model.',
    ].join('\n');
    const written = (order: readonly number[]) => {
      const store = new OxigraphRdfStore();
      try {
        for (const i of order) {
          const [graph, prefix, uri] = vocabularies[i]!;
          const g = DataFactory.namedNode(graph);
          store.addQuads([
            DataFactory.quad(g, DataFactory.namedNode(`${vann}preferredNamespacePrefix`), DataFactory.literal(prefix), g),
            DataFactory.quad(g, DataFactory.namedNode(`${vann}preferredNamespaceUri`), DataFactory.literal(uri), g),
          ] as never);
        }
        const io = new ModelIO(store);
        io.load(model, 'shop.ttl');
        return io.serialize('https://example.org/acme/shop/model', { format: 'turtle' });
      } finally {
        store.dispose();
      }
    };
    const first = written([0, 1, 2]);
    expect(first.split('\n').filter((line) => line.startsWith('@prefix am4'))).toEqual([
      `@prefix am4: <${AM4}>.`,
      '@prefix am4mm: <https://meta.linked.archi/archimate4/metamodel#>.',
      '@prefix am4vp: <https://meta.linked.archi/archimate4/viewpoints#>.',
    ]);
    for (const order of [[2, 1, 0], [1, 0, 2], [2, 0, 1]]) expect(written(order)).toBe(first);
  });

  it('uses the prefix the model declares', () => {
    ctx.session.setNamespace(ctx.namespace, { prefix: 'shop' });
    const ttl = ctx.io.serialize(ctx.modelIri, { format: 'turtle' });
    expect(ttl).toContain(`@prefix shop: <${ctx.namespace}>.`);
    expect(ttl).toMatch(/^shop:model a arch:Model;/m);
    expect(ttl).not.toContain('@prefix m:');
  });

  it('partitions TriG into the DD-15 model / semantic / views graphs', () => {
    const trig = ctx.io.serialize(ctx.modelIri, { format: 'trig' });
    const quads = new N3Parser({ format: 'application/trig' }).parse(trig);
    // DD-15: `{base}{notation}/{modelId}/graph/…`, the namespace being `{base}{notation}/{modelId}/`.
    const graphs = partitionGraphs(ctx.namespace);
    expect(graphs.views).toBe(`${ctx.namespace}graph/views`);
    const byGraph = (g: string) => quads.filter((q) => q.graph.value === g);
    expect(byGraph(graphs.model).every((q) => q.subject.value === ctx.modelIri)).toBe(true);
    expect(byGraph(graphs.views).length).toBeGreaterThan(0);
    // Every subject there is a shape named in its view (DD-41), or a part of one.
    expect(
      byGraph(graphs.views).every((q) => /^view\/[^#/]+#(?:node|link)-/.test(q.subject.value.slice(ctx.namespace.length))),
    ).toBe(true);
    // The arch:View resource is a model concept: semantic, not views.
    expect(byGraph(graphs.semantic).some((q) => q.subject.value === ctx.viewIri)).toBe(true);
    expect(byGraph(graphs.model).length + byGraph(graphs.semantic).length + byGraph(graphs.views).length).toBe(
      quads.length,
    );
  });

  it('drops the geometry in the no-geometry profile and keeps the views and membership', () => {
    const ttl = ctx.io.serialize(ctx.modelIri, { format: 'turtle', profile: 'no-geometry' });
    expect(ttl).not.toContain('arch-vis:');
    expect(ttl).toContain('arch:inView');
    expect(ttl).toContain('arch:Diagram');
  });

  it.each(MODEL_FORMATS.map((f) => f.id))('round-trips through %s', (format) => {
    const before = modelQuads(ctx.store).length;
    // JSON-LD cannot carry the relationships' rdf:reifies (an RDF 1.2 triple
    // term); everything else does. Loading the model in the app puts it back.
    const reifies = modelQuads(ctx.store).filter((q) => q.predicate.value === NAMESPACES.rdf + 'reifies').length;
    expect(reifies).toBeGreaterThan(0);
    const expected = format === 'json-ld' ? before - reifies : before;
    const text = ctx.io.serialize(ctx.modelIri, { format });
    const info = MODEL_FORMATS.find((f) => f.id === format)!;
    const result = ctx.io.load(text, `model.${info.extension}`);
    expect(result.quadCount).toBe(expected);
    // Everything lands back in the default graph, and the view is intact.
    expect(modelQuads(ctx.store).length).toBe(expected);
    expect(ctx.views.getLinks(ctx.viewIri)[0].waypoints).toHaveLength(2);
  });

  it('is deterministic: the same model serializes to the same text', () => {
    expect(ctx.io.serialize(ctx.modelIri, { format: 'trig' })).toBe(ctx.io.serialize(ctx.modelIri, { format: 'trig' }));
  });

  it('partitions point-list cells with the geometry they belong to', () => {
    const partition = partitionModel(modelQuads(ctx.store), ctx.modelIri);
    const rdfFirst = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#first';
    expect(partition.semantic.some((q) => q.predicate.value === rdfFirst)).toBe(false);
    expect(partition.views.some((q) => q.predicate.value === rdfFirst)).toBe(true);
  });
});

describe('ModelIO, the IRI layout (DD-41)', () => {
  const VIS = NAMESPACES['arch-vis'];
  const RDF_TYPE = NAMESPACES.rdf + 'type';

  /** The model of {@link buildModel} with a view drawn in the layout, a compound id and a converter's nested node. */
  function withLayout() {
    const ctx = buildModel();
    const ns = ctx.namespace;
    const view = `${ns}view/v1`;
    const node = `${view}#node-n1`;
    const { namedNode: iri, quad: q } = DataFactory;
    const added = [
      q(iri(view), iri(RDF_TYPE), iri(NAMESPACES.arch + 'Diagram')),
      q(iri(view), iri(NAMESPACES.arch + 'inModel'), iri(ctx.modelIri)),
      q(iri(node), iri(RDF_TYPE), iri(VIS + 'ArchNode')),
      q(iri(node), iri(VIS + 'view'), iri(view)),
      q(iri(node), iri(VIS + 'style'), iri(`${node}-style`)),
      q(iri(`${node}-style`), iri(RDF_TYPE), iri(VIS + 'Style')),
      q(iri(`${ns}element/component/default/payments`), iri(RDF_TYPE), iri(AM4 + 'ApplicationComponent')),
      q(iri(`${ns}view/id-v77/node/id-n42`), iri(RDF_TYPE), iri(VIS + 'ArchNode')),
    ];
    ctx.store.addQuads(added as never);
    return { ...ctx, view, prefix: `mv${sha256Hex(view).slice(0, 8)}` };
  }

  it('writes a shape by its view, and what no prefix fits relative to @base', () => {
    const ctx = withLayout();
    const ttl = ctx.io.serialize(ctx.modelIri, { format: 'turtle' });
    expect(ttl.startsWith(`@base <${ctx.namespace}>.\n`)).toBe(true);
    expect(ttl).toContain(`@prefix ${ctx.prefix}: <${ctx.view}#>.`);
    expect(ttl).toContain(`${ctx.prefix}:node-n1 a arch-vis:ArchNode`);
    expect(ttl).toContain(`${ctx.prefix}:node-n1-style a arch-vis:Style`);
    expect(ttl).toContain('<element/component/default/payments> a am4:ApplicationComponent');
    expect(ttl).toContain('<view/id-v77/node/id-n42> a arch-vis:ArchNode');
    // What la-gram minted: an element by the kind's prefix.
    expect(ttl).toMatch(/me:[0-9a-f-]{36} a am4:ApplicationComponent/);
  });

  it('writes the DD-15 graphs by their prefix in TriG', () => {
    const ctx = withLayout();
    const trig = ctx.io.serialize(ctx.modelIri, { format: 'trig' });
    expect(trig).toContain(`@prefix mg: <${ctx.namespace}graph/>.`);
    for (const graph of ['model', 'semantic', 'views']) expect(trig).toContain(`mg:${graph} {`);
  });

  it.each(['turtle', 'trig'] as const)('reads back what it wrote in %s', (format) => {
    const ctx = withLayout();
    const before = modelQuads(ctx.store).map((q) => `${q.subject.value} ${q.predicate.value} ${q.object.value}`).sort();
    const text = ctx.io.serialize(ctx.modelIri, { format });
    ctx.io.load(text, format === 'turtle' ? 'model.ttl' : 'model.trig');
    expect(modelQuads(ctx.store).map((q) => `${q.subject.value} ${q.predicate.value} ${q.object.value}`).sort()).toEqual(before);
    expect(ctx.io.serialize(ctx.modelIri, { format })).toBe(text);
  });
});

describe('ModelIO, the DD-15 graphs as the converters fill them (KD-24)', () => {
  const { namedNode: iri, blankNode, literal, quad: q } = DataFactory;
  const RDF_TYPE = NAMESPACES.rdf + 'type';
  const SCHEMA = 'https://schema.org/';
  const DCT = NAMESPACES.dcterms;
  const FORMER = 'https://example.org/la/shop';

  /** {@link buildModel}'s model filed as a converter files one: folders, list entries, a former name. */
  function filed() {
    const ctx = buildModel();
    const ns = ctx.namespace;
    const [web, api] = ctx.elements;
    const root = `${ns}folder/am-root`;
    const folder = `${ns}folder/Elements`;
    const entry = `${folder}/item/1`;
    const blank = blankNode('entry2');
    ctx.store.addQuads([
      q(iri(root), iri(RDF_TYPE), iri(NAMESPACES.arch + 'Folder')),
      q(iri(root), iri(SCHEMA + 'name'), literal('Shop')),
      q(iri(root), iri(DCT + 'isPartOf'), iri(ctx.modelIri)),
      q(iri(folder), iri(RDF_TYPE), iri(NAMESPACES.arch + 'Folder')),
      q(iri(folder), iri(SCHEMA + 'name'), literal('Elements')),
      q(iri(folder), iri(DCT + 'isPartOf'), iri(root)),
      q(iri(folder), iri(SCHEMA + 'itemListElement'), iri(entry)),
      q(iri(folder), iri(SCHEMA + 'itemListElement'), blank),
      q(iri(entry), iri(RDF_TYPE), iri(SCHEMA + 'ListItem')),
      q(iri(entry), iri(SCHEMA + 'position'), literal('1', iri(NAMESPACES.xsd + 'integer'))),
      q(iri(entry), iri(SCHEMA + 'item'), iri(web)),
      // An older converter's list entry: a blank node.
      q(blank, iri(RDF_TYPE), iri(SCHEMA + 'ListItem')),
      q(blank, iri(SCHEMA + 'item'), iri(api)),
      q(iri(web), iri(DCT + 'isPartOf'), iri(folder)),
      q(iri(api), iri(DCT + 'isPartOf'), iri(folder)),
      // Part of something that is not a folder, and the same as something elsewhere: the model's own statements.
      q(iri(web), iri(DCT + 'isPartOf'), iri('https://example.org/platform')),
      q(iri(web), iri(NAMESPACES.owl + 'sameAs'), iri('https://example.org/catalogue/web')),
      // The model's former IRI, as the converters say it.
      q(iri(ctx.modelIri), iri(DCT + 'replaces'), iri(FORMER)),
      q(iri(FORMER), iri(NAMESPACES.owl + 'sameAs'), iri(ctx.modelIri)),
      q(iri(FORMER), iri(DCT + 'isReplacedBy'), iri(ctx.modelIri)),
    ] as never);
    return { ...ctx, web, api, folder };
  }

  /** The text's statements by graph, each as `subject predicate object`, the graph's local name the key. */
  function byGraph(text: string, namespace: string) {
    const graphs = new Map<string, string[]>();
    for (const quad of new N3Parser({ format: 'application/trig' }).parse(text)) {
      const graph = quad.graph.value.slice(`${namespace}graph/`.length);
      const term = (t: { termType: string; value: string }) => (t.termType === 'BlankNode' ? '_' : t.value);
      graphs.set(graph, [...(graphs.get(graph) ?? []), `${term(quad.subject)} ${quad.predicate.value} ${term(quad.object)}`]);
    }
    return graphs;
  }

  it('puts the folders, their list entries and each concept\'s place in a folder in the model graph', () => {
    const ctx = filed();
    const graphs = byGraph(ctx.io.serialize(ctx.modelIri, { format: 'trig' }), ctx.namespace);
    const model = graphs.get('model')!;
    // Every statement about the folders and their entries — the blank one too.
    expect(model.filter((t) => t.startsWith(ctx.folder + ' '))).toHaveLength(5);
    expect(model.filter((t) => t.includes(`${SCHEMA}item `))).toHaveLength(2);
    expect(model).toContain(`${ctx.web} ${DCT}isPartOf ${ctx.folder}`);
    expect(model).toContain(`${ctx.api} ${DCT}isPartOf ${ctx.folder}`);
    expect(model.some((t) => t.startsWith(ctx.modelIri + ' '))).toBe(true);
    // Nothing else: what is part of something that is not a folder stays with the concept.
    const semantic = graphs.get('semantic')!;
    expect(semantic).toContain(`${ctx.web} ${DCT}isPartOf https://example.org/platform`);
    expect(semantic.some((t) => t.includes('folder/'))).toBe(false);
  });

  it('puts what replaced what in the provenance graph, and leaves the model\'s own owl:sameAs where it was', () => {
    const ctx = filed();
    const graphs = byGraph(ctx.io.serialize(ctx.modelIri, { format: 'trig' }), ctx.namespace);
    expect(graphs.get('provenance')).toEqual([
      `${FORMER} ${DCT}isReplacedBy ${ctx.modelIri}`,
      `${FORMER} ${NAMESPACES.owl}sameAs ${ctx.modelIri}`,
      `${ctx.modelIri} ${DCT}replaces ${FORMER}`,
    ].sort((a, b) => (a < b ? -1 : 1)));
    expect(graphs.get('semantic')).toContain(`${ctx.web} ${NAMESPACES.owl}sameAs https://example.org/catalogue/web`);
  });

  it('writes a part of the model in the graphs the whole would put it in', () => {
    const ctx = filed();
    const own = modelQuads(ctx.store).filter((quad) => quad.subject.value === ctx.web);
    const graphs = byGraph(ctx.io.serialize(ctx.modelIri, { format: 'trig', quads: own }), ctx.namespace);
    // The folder is not among the statements written: the store says it is one.
    expect(graphs.get('model')).toEqual([`${ctx.web} ${DCT}isPartOf ${ctx.folder}`]);
    expect(graphs.get('semantic')!.some((t) => t.startsWith(`${ctx.web} ${RDF_TYPE} `))).toBe(true);
  });

  it('partitions the quads given by what they say of themselves, unless told the model\'s', () => {
    const ctx = filed();
    const own = modelQuads(ctx.store).filter((quad) => quad.subject.value === ctx.web);
    const membership = (part: ReturnType<typeof partitionModel>) => part.model.filter((quad) => quad.predicate.value === DCT + 'isPartOf');
    expect(membership(partitionModel(own, ctx.modelIri))).toEqual([]);
    expect(membership(partitionModel(own, ctx.modelIri, storePartitionContext(ctx.store)))).toHaveLength(1);
    // The whole model: the two concepts' places and the two folders' own.
    expect(membership(partitionModel(modelQuads(ctx.store), ctx.modelIri))).toHaveLength(4);
  });
});
