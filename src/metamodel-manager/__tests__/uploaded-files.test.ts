/**
 * An upload of several files — a folder — as one metamodel whose IRIs resolve nowhere (KReq 3.6–3.8, KD-27).
 */
import { describe, it, expect } from 'vitest';
import { DataFactory } from 'n3';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { N3TtlParser } from '../../rdf-engine/ttl-parser.js';
import { N3MetamodelLoader } from '../metamodel-loader.js';
import {
  BundledAssetSource,
  ChainedAssetSource,
  RemoteAssetSource,
  UploadedAssetSource,
  uploadFileKind,
  type FetchLike,
  type UploadedFile,
} from '../asset-sources.js';

const { namedNode } = DataFactory;

const PREFIXES = `
  @prefix arch: <https://meta.linked.archi/core#> .
  @prefix arch-vis: <https://meta.linked.archi/core-vis#> .
  @prefix owl: <http://www.w3.org/2002/07/owl#> .
  @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
  @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
  @prefix sh: <http://www.w3.org/ns/shacl#> .
  @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
`;

/**
 * Acme's metamodel as a folder: the manifest names its ontology with a `#` the ontology does not write, a notation
 * set in a slash namespace in a file that names no ontology, and shapes; the notation's icon is beside it.
 */
function acmeFolder(): UploadedFile[] {
  return [
    // Out of order on purpose: the shapes before the manifest, the manifest before the ontology.
    {
      path: 'acme/shapes.ttl',
      text: `${PREFIXES}
        <https://acme.example/ea/shapes#> a owl:Ontology .
        <https://acme.example/ea/shapes#ActorShape> a sh:NodeShape ; sh:targetClass <https://acme.example/ea/onto#Actor> .`,
    },
    {
      path: 'acme/metamodel.ttl',
      text: `${PREFIXES}
        <https://acme.example/ea/metamodel#> a owl:Ontology .
        <https://acme.example/ea/metamodel#Acme> a arch:Metamodel ;
          skos:prefLabel "Acme Metamodel"@en, "Acme-Metamodell"@de ;
          arch:modelConcepts <https://acme.example/ea/onto#> ;
          arch:notationSet <https://acme.example/ea/notation/Standard> ;
          arch:formalRules <https://acme.example/ea/shapes#> .`,
    },
    {
      path: 'acme/onto.ttl',
      text: `${PREFIXES}
        <https://acme.example/ea/onto> a owl:Ontology .
        <https://acme.example/ea/onto#Actor> a owl:Class ; rdfs:subClassOf arch:Element .`,
    },
    {
      path: 'acme/notation/standard.ttl',
      text: `${PREFIXES}
        <https://acme.example/ea/notation/Standard> a arch-vis:NotationSet .
        <https://acme.example/ea/notation/ActorLook> a arch-vis:VisualNotation ;
          arch-vis:iconSymbol "https://acme.example/ea/icons/actor.svg"^^xsd:anyURI .`,
    },
    { path: 'acme/icons/actor.svg' },
    { path: 'acme/README.md', text: '# Acme' },
    { path: 'acme/.DS_Store', text: '' },
  ];
}

/** A language the kernel does not bundle, as published: its presentation contexts' file names its scheme alone. */
function backstageContexts(): UploadedFile {
  return {
    path: 'backstage/backstage-presentation-contexts.ttl',
    text: `${PREFIXES}
      @prefix bspc: <https://meta.linked.archi/backstage/presentation-contexts#> .
      bspc:BackstagePresentationContexts a skos:ConceptScheme .
      bspc:OwnerContext a skos:Concept ; skos:inScheme bspc:BackstagePresentationContexts .`,
  };
}

/** A remote source that records what it is asked, and never has anything. */
function countingRemote(): RemoteAssetSource & { asked: string[] } {
  const asked: string[] = [];
  const fetchImpl = (async (url: string) => {
    asked.push(url);
    return { ok: false, status: 404, statusText: 'Not Found', url, headers: { get: () => null }, text: async () => '' };
  }) as FetchLike;
  return Object.assign(new RemoteAssetSource({ fetchImpl }), { asked });
}

describe('UploadedAssetSource.addFiles', () => {
  it('reports what it read, kept and left out, file by file', () => {
    const uploads = new UploadedAssetSource();
    const report = uploads.addFiles([
      ...acmeFolder(),
      { path: 'acme/package.json', text: '{"name":"acme"}' },
      { path: 'acme/broken.ttl', text: '<https://a> <https://b> .' },
      { path: 'acme/example-model.ttl', text: `${PREFIXES} <https://acme.example/m/1> a arch:Model .` },
    ]);

    expect(report.documents.map((d) => [d.path, d.documentIri])).toEqual([
      ['acme/metamodel.ttl', 'https://acme.example/ea/metamodel#'],
      ['acme/notation/standard.ttl', 'https://acme.example/ea/notation/'],
      ['acme/onto.ttl', 'https://acme.example/ea/onto'],
      ['acme/shapes.ttl', 'https://acme.example/ea/shapes#'],
    ]);
    expect(report.metamodels).toEqual([
      { iri: 'https://acme.example/ea/metamodel#Acme', label: 'Acme Metamodel', path: 'acme/metamodel.ttl', batch: report.batch },
    ]);
    expect(report.images).toEqual(['acme/icons/actor.svg']);
    expect(report.models).toEqual(['acme/example-model.ttl']);
    expect(report.leftOut.sort()).toEqual(['acme/.DS_Store', 'acme/README.md', 'acme/package.json']);
    expect(report.unreadable.map((u) => u.path)).toEqual(['acme/broken.ttl']);
    expect(report.conflicts).toEqual([]);
  });

  it('finds a file by every IRI it can be referred to by', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles(acmeFolder());

    // The ontology says `<…/onto>`; the manifest asks for `<…/onto#>`: the file's own name comes back.
    const onto = await uploads.fetch('https://acme.example/ea/onto#');
    expect(onto).toMatchObject({ documentIri: 'https://acme.example/ea/onto', origin: 'uploaded', location: 'acme/onto.ttl' });
    // An individual in a slash namespace, in a file that names no ontology: by what it types.
    expect((await uploads.fetch('https://acme.example/ea/notation/Standard'))?.location).toBe('acme/notation/standard.ttl');
    // By the namespace of what it types.
    expect((await uploads.fetch('https://acme.example/ea/notation/'))?.location).toBe('acme/notation/standard.ttl');
    // The manifest by its arch:Metamodel, and by its document.
    expect((await uploads.fetch('https://acme.example/ea/metamodel#'))?.location).toBe('acme/metamodel.ttl');
    expect(await uploads.fetch('https://acme.example/ea/elsewhere#')).toBeNull();
  });

  it('finds a file by the document its name is in, as the loader asks for an individual a manifest names', async () => {
    const uploads = new UploadedAssetSource();
    // A published language's file that names its scheme alone: what it types under the published site is not indexed.
    uploads.addFiles([backstageContexts()]);

    expect(await uploads.fetch('https://meta.linked.archi/backstage/presentation-contexts#')).toMatchObject({
      documentIri: 'https://meta.linked.archi/backstage/presentation-contexts#BackstagePresentationContexts',
      location: 'backstage/backstage-presentation-contexts.ttl',
    });
  });

  it('prefers a file that says it is a document to one whose name is in that document', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([
      { path: 'a-scheme.ttl', text: `${PREFIXES} <https://acme.example/tax#Scheme> a skos:ConceptScheme .` },
      { path: 'b-tax.ttl', text: `${PREFIXES} <https://acme.example/tax#> a owl:Ontology .` },
    ]);
    expect((await uploads.fetch('https://acme.example/tax#'))?.location).toBe('b-tax.ttl');
    expect((await uploads.fetch('https://acme.example/tax#Scheme'))?.location).toBe('a-scheme.ttl');
  });

  it('does not stand for a vocabulary a file only mentions', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([
      {
        path: 'onto.ttl',
        text: `${PREFIXES}
          <https://acme.example/onto#> a owl:Ontology .
          skos:prefLabel a owl:AnnotationProperty .
          arch:Element a owl:Class .`,
      },
    ]);
    expect(await uploads.fetch('http://www.w3.org/2004/02/skos/core#')).toBeNull();
    expect(await uploads.fetch('https://meta.linked.archi/core#')).toBeNull();
  });

  it('reports two files of one upload saying they are one IRI, and uses the first by path', async () => {
    const uploads = new UploadedAssetSource();
    const ontology = (label: string) => `${PREFIXES} <https://acme.example/onto#> a owl:Ontology ; rdfs:label "${label}" .`;
    const report = uploads.addFiles([
      { path: 'b/onto.ttl', text: ontology('b') },
      { path: 'a/onto.ttl', text: ontology('a') },
    ]);
    expect(report.conflicts).toEqual([{ iri: 'https://acme.example/onto#', paths: ['a/onto.ttl', 'b/onto.ttl'] }]);
    expect((await uploads.fetch('https://acme.example/onto#'))?.location).toBe('a/onto.ttl');

    // A later upload stands for it in place of the earlier.
    uploads.addFiles([{ path: 'c/onto.ttl', text: ontology('c') }]);
    expect((await uploads.fetch('https://acme.example/onto#'))?.location).toBe('c/onto.ttl');
  });

  it('lists the metamodels, newest upload first, and forgets them all', () => {
    const uploads = new UploadedAssetSource();
    const manifest = (iri: string, label: string) =>
      `${PREFIXES} <${iri}> a arch:Metamodel ; rdfs:label "${label}"@en .`;
    uploads.addFiles([{ path: 'one.ttl', text: manifest('https://one.example/mm#One', 'One') }]);
    uploads.addFiles([{ path: 'two.ttl', text: manifest('https://two.example/mm#Two', 'Two') }]);
    expect(uploads.metamodels().map((m) => m.label)).toEqual(['Two', 'One']);
    expect(uploads.files().map((f) => f.path)).toEqual(['one.ttl', 'two.ttl']);

    uploads.clear();
    expect(uploads.metamodels()).toEqual([]);
    expect(uploads.list()).toEqual([]);
  });

  it('sorts files by what an upload does with them', () => {
    expect(uploadFileKind('acme/onto.ttl')).toBe('rdf');
    expect(uploadFileKind('acme/Shapes.TTL')).toBe('rdf');
    expect(uploadFileKind('acme/icons/a.svg')).toBe('image');
    expect(uploadFileKind('acme/README.md')).toBe('other');
    expect(uploadFileKind('acme/.git/config.ttl')).toBe('other');
  });
});

describe('claims', () => {
  it('claims an uploaded manifest\'s namespace, and never the published site\'s', () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles(acmeFolder());
    expect(uploads.claims('https://acme.example/ea/derivation#')).toBe(true);
    expect(uploads.claims('https://acme.example/other/onto#')).toBe(false);

    uploads.addFiles([
      { path: 'am4/metamodel.ttl', text: `${PREFIXES} <https://meta.linked.archi/archimate4/metamodel#Copy> a arch:Metamodel .` },
    ]);
    expect(uploads.claims('https://meta.linked.archi/archimate4/onto#')).toBe(false);
  });

  it('a lone ontology claims nothing, nor does a manifest uploaded alone', () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([{ path: 'onto.ttl', text: `${PREFIXES} <https://acme.example/ea/onto#> a owl:Ontology .` }]);
    expect(uploads.claims('https://acme.example/ea/shapes#')).toBe(false);

    // Its parts are published somewhere: they come from the usual sources.
    uploads.addFiles([acmeFolder().find((f) => f.path === 'acme/metamodel.ttl') as UploadedFile]);
    expect(uploads.claims('https://acme.example/ea/shapes#')).toBe(false);
  });

  it('the chain does not ask the network for a claimed IRI, and still asks the bundle', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles(acmeFolder());
    const remote = countingRemote();
    const asked: string[] = [];
    const bundled = { kind: 'bundled' as const, fetch: async (iri: string) => (asked.push(iri), null) };
    const chain = new ChainedAssetSource([uploads, bundled, remote]);

    expect(await chain.fetch('https://acme.example/ea/derivation#')).toBeNull();
    expect(remote.asked).toEqual([]);
    expect(asked).toEqual(['https://acme.example/ea/derivation#']);

    await chain.fetch('https://other.example/onto#');
    expect(remote.asked).toEqual(['https://other.example/onto']);
  });
});

describe('N3MetamodelLoader with an uploaded folder', () => {
  it('loads every part from the upload, into the graph each file names, without asking the network', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles(acmeFolder());
    const remote = countingRemote();
    const store = new OxigraphRdfStore();
    const loader = new N3MetamodelLoader(new N3TtlParser(), store, new ChainedAssetSource([uploads, new BundledAssetSource(), remote]));

    const loaded = await loader.loadMetamodelByIri('https://acme.example/ea/metamodel#Acme');

    expect(loaded.info.name).toBe('Acme Metamodel');
    expect(loaded.assets.map((a) => [a.role, a.outcome, a.documentIri, a.location])).toEqual([
      ['manifest', 'loaded', 'https://acme.example/ea/metamodel#', 'acme/metamodel.ttl'],
      ['ontology', 'loaded', 'https://acme.example/ea/onto', 'acme/onto.ttl'],
      ['notation', 'loaded', 'https://acme.example/ea/notation/', 'acme/notation/standard.ttl'],
      ['shapes', 'loaded', 'https://acme.example/ea/shapes#', 'acme/shapes.ttl'],
    ]);
    expect(loaded.graphsByRole.ontology).toEqual(['https://acme.example/ea/onto']);
    expect(store.getQuads(null, null, null, namedNode('https://acme.example/ea/onto')).length).toBeGreaterThan(0);
    expect(store.getQuads(null, null, null, namedNode('https://acme.example/ea/onto#'))).toHaveLength(0);
    expect(remote.asked).toEqual([]);
  });

  it('reports a part the upload lacks as not among the uploaded files', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles(acmeFolder().filter((f) => f.path !== 'acme/shapes.ttl'));
    const remote = countingRemote();
    const loader = new N3MetamodelLoader(
      new N3TtlParser(),
      new OxigraphRdfStore(),
      new ChainedAssetSource([uploads, new BundledAssetSource(), remote]),
    );

    const loaded = await loader.loadMetamodelByIri('https://acme.example/ea/metamodel#Acme');

    expect(loaded.assets.find((a) => a.role === 'shapes')).toMatchObject({
      outcome: 'unavailable',
      message: 'Not among the uploaded files: <https://acme.example/ea/shapes#>',
    });
    expect(remote.asked).toEqual([]);
  });

  it('loads a part a manifest names by an individual from the file that names it, without asking the network', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([
      {
        path: 'backstage/backstage-metamodel.ttl',
        text: `${PREFIXES}
          <https://meta.linked.archi/backstage/metamodel#> a owl:Ontology .
          <https://meta.linked.archi/backstage/metamodel#BackstageCatalog> a arch:Metamodel ;
            arch:presentationContextScheme <https://meta.linked.archi/backstage/presentation-contexts#BackstagePresentationContexts> .`,
      },
      backstageContexts(),
    ]);
    const remote = countingRemote();
    const loader = new N3MetamodelLoader(
      new N3TtlParser(),
      new OxigraphRdfStore(),
      new ChainedAssetSource([uploads, new BundledAssetSource(), remote]),
    );

    const loaded = await loader.loadMetamodelByIri('https://meta.linked.archi/backstage/metamodel#BackstageCatalog');

    expect(loaded.assets.find((a) => a.role === 'presentationContexts')).toMatchObject({
      outcome: 'loaded',
      documentIri: 'https://meta.linked.archi/backstage/presentation-contexts#BackstagePresentationContexts',
      location: 'backstage/backstage-presentation-contexts.ttl',
    });
    expect(remote.asked).toEqual([]);
  });

  it('loads a file reached by two spellings once', async () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([
      {
        path: 'mm.ttl',
        text: `${PREFIXES}
          <https://acme.example/mm#> a owl:Ontology .
          <https://acme.example/mm#M> a arch:Metamodel ;
            arch:modelConcepts <https://acme.example/onto#> ;
            arch:conceptClassification <https://acme.example/onto> .`,
      },
      { path: 'onto.ttl', text: `${PREFIXES} <https://acme.example/onto> a owl:Ontology . <https://acme.example/onto#A> a owl:Class .` },
    ]);
    const loader = new N3MetamodelLoader(new N3TtlParser(), new OxigraphRdfStore(), new ChainedAssetSource([uploads]));

    const loaded = await loader.loadMetamodelByIri('https://acme.example/mm#M');

    expect(loaded.assets.slice(1).map((a) => [a.outcome, a.documentIri])).toEqual([
      ['loaded', 'https://acme.example/onto'],
      ['already-loaded', 'https://acme.example/onto'],
    ]);
  });
});

describe('resourcePathFor', () => {
  it('maps an icon IRI to the uploaded image at the matching path', () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles(acmeFolder());
    expect(uploads.resourcePathFor('https://acme.example/ea/icons/actor.svg')).toBe('acme/icons/actor.svg');
    expect(uploads.resourcePathFor('https://acme.example/ea/icons/actor.svg?v=2')).toBe('acme/icons/actor.svg');
    expect(uploads.resourcePathFor('https://acme.example/ea/icons/missing.svg')).toBeNull();
  });

  it('maps a published layout copied as a folder', () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([
      { path: 'meta/acme/notation.ttl', text: `${PREFIXES} <https://example.org/acme/notation#> a owl:Ontology .` },
      { path: 'meta/acme/icons/a.svg' },
    ]);
    expect(uploads.resourcePathFor('https://example.org/acme/icons/a.svg')).toBe('meta/acme/icons/a.svg');
  });

  it('falls back to the one uploaded image of that name, and to none when there are two', () => {
    const uploads = new UploadedAssetSource();
    uploads.addFiles([{ path: 'onto.ttl', text: `${PREFIXES} <https://acme.example/onto#> a owl:Ontology .` }, { path: 'pics/actor.svg' }]);
    expect(uploads.resourcePathFor('https://icons.example/set/actor.svg')).toBe('pics/actor.svg');

    uploads.addFiles([{ path: 'other/actor.svg' }]);
    expect(uploads.resourcePathFor('https://icons.example/set/actor.svg')).toBeNull();
  });
});
