import type { BundledAssetOptions } from './bundled-assets.js';
/**
 * Where metamodel documents come from.
 *
 * The loader follows a manifest's `arch:*` references and `owl:imports` and asks
 * an {@link AssetSource} for each document IRI it discovers. Three sources exist,
 * and the application chains them:
 *
 * - {@link UploadedAssetSource} — documents the user supplied (file upload or a
 *   pasted IRI whose content was already fetched). Consulted first, so a local
 *   edit of a published file overrides the published one. An upload of several
 *   files — a folder — is indexed by every IRI each file can be referred to by,
 *   and an uploaded manifest's namespace is not asked of the network (KD-27).
 * - {@link RemoteAssetSource} — dereferences the IRI over HTTP with
 *   `Accept: text/turtle`. `meta.linked.archi` serves every document with
 *   `Access-Control-Allow-Origin: *`, so the browser needs no proxy.
 * - {@link BundledAssetSource} — the copies under `assets/`, which mirror the
 *   published site. The offline fallback, and the only source in tests.
 *
 * ## Why the Accept header is a single type
 *
 * `meta.linked.archi` content-negotiates on the literal header value; a
 * multi-valued header with quality parameters (`text/turtle;q=1, *\/*;q=0.1`)
 * is answered with a 404 rather than the best match. One exact type is sent.
 */

import { Parser as N3Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import * as oxigraph from 'oxigraph';
import {
  BUNDLED_CATALOGUE_PATH,
  CATALOGUE_IRI,
  fetchAssetText,
  getAssetByIri,
  type BundledAssetRole,
} from './bundled-assets.js';

/** Serialization of a fetched document, as far as the loader cares. */
export type AssetFormat =
  | 'text/turtle'
  | 'application/trig'
  | 'application/n-triples'
  | 'application/n-quads'
  | 'application/ld+json'
  | 'application/rdf+xml';

/** Where a document was found. */
export type AssetOrigin = 'bundled' | 'remote' | 'uploaded';

/** A document as returned by a source. */
export interface AssetDocument {
  /**
   * The document's name as the source has it — the named-graph key. The IRI asked for, except from an upload, which
   * answers with the file's own name: `<…/onto>` asked for as `<…/onto#>` (KD-27).
   */
  documentIri: string;
  /** Raw text. */
  text: string;
  /** Serialization of {@link text}. */
  format: AssetFormat;
  /** Which source answered. */
  origin: AssetOrigin;
  /** The URL actually read, when it differs from the IRI (bundled path, redirect). */
  location?: string;
  /** Role, when the source knows it (the bundle registry does). */
  role?: BundledAssetRole;
}

/** Something that can turn a document IRI into its content. */
export interface AssetSource {
  /** A short name for status reporting. */
  readonly kind: AssetOrigin | 'chain';
  /**
   * The document behind `documentIri`, or `null` when this source does not
   * have it. Throws only for a real failure (the source *should* have it but
   * could not read it), so a chain can tell "absent" from "broken".
   */
  fetch(documentIri: string): Promise<AssetDocument | null>;
  /**
   * Whether this source stands for every document under the IRI's namespace, so that one it does not have is not to
   * be asked of the network ({@link ChainedAssetSource}): an uploaded metamodel's (KReq 3.7).
   */
  claims?(documentIri: string): boolean;
}

/** The URL to dereference for a document IRI: the IRI without its fragment. */
export function dereferenceUrl(documentIri: string): string {
  const hash = documentIri.indexOf('#');
  return hash === -1 ? documentIri : documentIri.slice(0, hash);
}

/**
 * Guess a format from a media type and, failing that, a file name.
 *
 * Returns `text/turtle` when nothing matches: Turtle is what every Linked.Archi
 * document is published as, and N-Triples is a subset of it.
 */
export function detectFormat(contentType: string | null | undefined, name?: string): AssetFormat {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  if (type === 'application/trig') return 'application/trig';
  if (type === 'application/n-quads') return 'application/n-quads';
  if (type === 'application/n-triples') return 'application/n-triples';
  if (type === 'application/ld+json' || type === 'application/json') return 'application/ld+json';
  if (type === 'application/rdf+xml' || type === 'application/xml' || type === 'text/xml') {
    return 'application/rdf+xml';
  }
  const lower = (name ?? '').toLowerCase();
  if (lower.endsWith('.trig')) return 'application/trig';
  if (lower.endsWith('.nq')) return 'application/n-quads';
  if (lower.endsWith('.nt')) return 'application/n-triples';
  if (lower.endsWith('.jsonld') || lower.endsWith('.json')) return 'application/ld+json';
  if (lower.endsWith('.rdf') || lower.endsWith('.owl') || lower.endsWith('.xml')) {
    return 'application/rdf+xml';
  }
  return 'text/turtle';
}

/**
 * Parse any supported serialization into quads.
 *
 * Turtle-family formats go through n3 (fast, keeps prefixes available to the
 * caller); JSON-LD and RDF/XML go through a throw-away Oxigraph store, which
 * parses both natively. Terms come back as n3 terms either way.
 */
export function parseRdf(text: string, format: AssetFormat, baseIri?: string): Quad[] {
  if (format === 'application/ld+json' || format === 'application/rdf+xml') {
    const scratch = new oxigraph.Store();
    scratch.load(text, { format, ...(baseIri ? { base_iri: baseIri } : {}) });
    const nquads = scratch.dump({ format: 'application/n-quads' });
    return new N3Parser({ format: 'application/n-quads' }).parse(nquads) as unknown as Quad[];
  }
  const parser = new N3Parser({ format, ...(baseIri ? { baseIRI: baseIri } : {}) });
  return parser.parse(text) as unknown as Quad[];
}

// ── Bundled ─────────────────────────────────────────────────────────────

/** Reads the copies shipped under `assets/` — the registry's files, and the catalogue. */
export class BundledAssetSource implements AssetSource {
  readonly kind = 'bundled' as const;

  constructor(private readonly options: BundledAssetOptions = {}) {}

  async fetch(documentIri: string): Promise<AssetDocument | null> {
    if (documentIri === CATALOGUE_IRI) {
      const text = await fetchAssetText(BUNDLED_CATALOGUE_PATH, this.options);
      return { documentIri, text, format: 'text/turtle', origin: 'bundled', location: BUNDLED_CATALOGUE_PATH };
    }
    const asset = getAssetByIri(documentIri);
    if (!asset) return null;
    const text = await fetchAssetText(asset, this.options);
    return {
      documentIri,
      text,
      format: 'text/turtle',
      origin: 'bundled',
      location: asset.path,
      role: asset.role,
    };
  }
}

// ── Remote ──────────────────────────────────────────────────────────────

/** The part of `fetch` this module uses; injectable for tests. */
export type FetchLike = (
  url: string,
  init?: { headers?: Record<string, string>; signal?: AbortSignal; cache?: 'no-cache' },
) => Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  url?: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

/** Options for {@link RemoteAssetSource}. */
export interface RemoteAssetSourceOptions {
  /** Defaults to the global `fetch`. */
  fetchImpl?: FetchLike;
  /** Per-request timeout. A slow network must not stall startup indefinitely. */
  timeoutMs?: number;
  /**
   * Only dereference IRIs under these prefixes. Empty means "any http(s) IRI".
   * Keeps a manifest that `owl:imports` the whole web from fanning out.
   */
  allowedPrefixes?: readonly string[];
}

/** Dereferences document IRIs over HTTP. */
export class RemoteAssetSource implements AssetSource {
  readonly kind = 'remote' as const;
  private readonly fetchImpl: FetchLike | undefined;
  private readonly timeoutMs: number;
  private readonly allowedPrefixes: readonly string[];

  constructor(options: RemoteAssetSourceOptions = {}) {
    this.fetchImpl =
      options.fetchImpl ??
      (typeof fetch === 'function' ? (fetch.bind(globalThis) as unknown as FetchLike) : undefined);
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.allowedPrefixes = options.allowedPrefixes ?? [];
  }

  async fetch(documentIri: string): Promise<AssetDocument | null> {
    if (!this.fetchImpl) return null;
    if (!/^https?:\/\//.test(documentIri)) return null;
    if (
      this.allowedPrefixes.length > 0 &&
      !this.allowedPrefixes.some((prefix) => documentIri.startsWith(prefix))
    ) {
      return null;
    }

    const url = dereferenceUrl(documentIri);
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const timer = controller ? setTimeout(() => controller.abort(), this.timeoutMs) : undefined;
    try {
      const response = await this.fetchImpl(url, {
        headers: { Accept: 'text/turtle' },
        // Always ask the server: meta.linked.archi sends no Cache-Control, so a
        // browser would otherwise keep a "fresh" copy for hours after a publish.
        // An unchanged document costs a 304.
        cache: 'no-cache',
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!response.ok) {
        // A 404 is "not here", not "broken": the chain moves on to the bundle.
        if (response.status === 404 || response.status === 410) return null;
        throw new Error(`${response.status} ${response.statusText} for <${url}>`);
      }
      const text = await response.text();
      const format = detectFormat(response.headers.get('content-type'), url);
      if (/^\s*<!doctype html|^\s*<html/i.test(text)) {
        // A site answering an unknown path with its HTML 404 page.
        return null;
      }
      return {
        documentIri,
        text,
        format,
        origin: 'remote',
        location: response.url || url,
      };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
}

// ── Uploaded ────────────────────────────────────────────────────────────

/** The extensions of the RDF files an upload reads (KReq 3.6). */
export const UPLOAD_RDF_EXTENSIONS: readonly string[] = ['.ttl', '.trig', '.jsonld', '.json', '.rdf', '.owl', '.nt', '.nq'];

/** The extensions of the images an upload keeps, by their path, as possible icons (KReq 3.8). */
export const UPLOAD_IMAGE_EXTENSIONS: readonly string[] = ['.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp'];

/**
 * What an upload does with a file, by its path: reads it (`rdf`), keeps its path (`image`) or leaves it out
 * (`other`) — as it does a hidden one, a name starting with `.` anywhere in the path.
 */
export function uploadFileKind(path: string): 'rdf' | 'image' | 'other' {
  if (path.split('/').some((segment) => segment.startsWith('.'))) return 'other';
  const lower = path.toLowerCase();
  if (UPLOAD_RDF_EXTENSIONS.some((ext) => lower.endsWith(ext))) return 'rdf';
  if (UPLOAD_IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext))) return 'image';
  return 'other';
}

/** A file of an upload. */
export interface UploadedFile {
  /** Its path in the upload, `/`-separated: `acme/onto.ttl` from a folder, a bare name otherwise. */
  path: string;
  /** Its text; absent for an image, which is kept by its path alone. */
  text?: string;
}

/** An RDF file an upload read. */
export interface UploadedDocumentInfo {
  path: string;
  /** The graph it loads into: its `owl:Ontology`, else its `skos:ConceptScheme`, else its first `arch:Metamodel`'s
   *  document, else the namespace most of what it types is in; `null` when it types nothing. */
  documentIri: string | null;
  /** The IRIs it says it is, as written. */
  names: string[];
  format: AssetFormat;
  /** The upload it came with. */
  batch: number;
}

/** An `arch:Metamodel` an upload declares. */
export interface UploadedMetamodelInfo {
  iri: string;
  /** Its `skos:prefLabel`, `rdfs:label` or `dcterms:title`, English first; its IRI's local name when none. */
  label: string;
  path: string;
  batch: number;
}

/** What an upload held, file by file (KReq 3.6). */
export interface UploadReport {
  batch: number;
  documents: UploadedDocumentInfo[];
  metamodels: UploadedMetamodelInfo[];
  /** Images kept, by path. */
  images: string[];
  /** RDF files that declare an `arch:Model`: models, not metamodel documents. */
  models: string[];
  /** Hidden files, other kinds of file, and RDF files that hold no statement. */
  leftOut: string[];
  unreadable: Array<{ path: string; message: string }>;
  /** An IRI two files of the upload say they are; the first path is the one used. */
  conflicts: Array<{ iri: string; paths: string[] }>;
}

const RDF_TYPE_IRI = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const OWL_NS = 'http://www.w3.org/2002/07/owl#';
const SKOS_NS = 'http://www.w3.org/2004/02/skos/core#';
const ARCH_NS = 'https://meta.linked.archi/core#';
/** The published site: never claimed, and never matched by what a file merely types (KD-27). */
const PUBLISHED_BASE = 'https://meta.linked.archi/';
const LABEL_PREDICATES = [
  SKOS_NS + 'prefLabel',
  'http://www.w3.org/2000/01/rdf-schema#label',
  'http://purl.org/dc/terms/title',
];

/** An IRI as an upload's index keys it: without a trailing `#` or `/`. */
function uploadKey(iri: string): string {
  return iri.replace(/[#/]+$/, '');
}

/** An absolute IRI: one with a scheme. A file with `<onto#>` and no `@base` names nothing it can be found by. */
function isAbsoluteIri(iri: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(iri);
}

/** Up to and including the last `#` or `/`: the namespace an IRI is in. */
function namespaceOf(iri: string): string {
  const at = Math.max(iri.lastIndexOf('#'), iri.lastIndexOf('/'));
  return at === -1 ? iri : iri.slice(0, at + 1);
}

/**
 * The document the loader asks for an individual named in a manifest, up to and including its `#`
 * (`documentIriFor`): `<…/presentation-contexts#>` for `bspc:BackstagePresentationContexts`. `null` for an IRI that
 * is a document itself.
 */
function documentOf(iri: string): string | null {
  const hash = iri.indexOf('#');
  return hash === -1 || hash === iri.length - 1 ? null : iri.slice(0, hash + 1);
}

/** Up to and including the last `/` of the IRI without its fragment (`:` for a URN): where its document sits. */
function baseOf(iri: string): string {
  const hash = iri.indexOf('#');
  const document = hash === -1 ? iri : iri.slice(0, hash);
  const authority = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]*/.exec(document);
  if (authority) {
    const slash = document.lastIndexOf('/');
    return slash < authority[0].length ? `${authority[0]}/` : document.slice(0, slash + 1);
  }
  return document.slice(0, document.lastIndexOf(':') + 1);
}

/**
 * The IRI base and the folder that stand for each other, judged from one file: the IRI's path segments (fragment and
 * trailing `/` dropped) and the file's (extension dropped) matched from the end; what is left of each is the pair. When
 * nothing matches, the IRI's last segment and the file's name are taken to correspond (KD-27).
 */
function basePair(iri: string, path: string): { iriBase: string; folder: string } | null {
  const hash = iri.indexOf('#');
  const url = (hash === -1 ? iri : iri.slice(0, hash)).replace(/\/+$/, '');
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]+\/)(.*)$/.exec(url.includes('/', url.indexOf('//') + 2) ? url : `${url}/`);
  if (!match) return null;
  const iriSegments = match[2] ? match[2].split('/') : [];
  const fileSegments = path.split('/');
  fileSegments[fileSegments.length - 1] = fileSegments[fileSegments.length - 1].replace(/\.[^.]*$/, '');
  let common = 0;
  while (
    common < iriSegments.length &&
    common < fileSegments.length &&
    iriSegments[iriSegments.length - 1 - common] === fileSegments[fileSegments.length - 1 - common]
  ) {
    common++;
  }
  if (common === 0 && iriSegments.length > 0) common = 1;
  const join = (segments: string[]) => segments.map((s) => `${s}/`).join('');
  return {
    iriBase: match[1] + join(iriSegments.slice(0, iriSegments.length - common)),
    folder: join(fileSegments.slice(0, fileSegments.length - common)),
  };
}

/** An RDF file of an upload, indexed. */
interface IndexedFile {
  batch: number;
  path: string;
  text: string;
  format: AssetFormat;
  documentIri: string | null;
  /**
   * Each kept by {@link uploadKey}: what it says it is; the documents those names are in, as the loader asks for
   * them; what it types; their namespaces.
   */
  names: Set<string>;
  documents: Set<string>;
  typed: Set<string>;
  namespaces: Set<string>;
}

/** One upload. */
interface Batch {
  id: number;
  files: IndexedFile[];
  images: Set<string>;
  metamodels: UploadedMetamodelInfo[];
  /** The bases of its manifests, outside the published site: what it claims (KD-27). */
  claimed: string[];
  /** IRI base ↔ folder, longest IRI base first, for its images. */
  pairs: Array<{ iriBase: string; folder: string }>;
}

/**
 * Documents the user handed over: one at a time under an IRI the caller names ({@link add}), or an upload of several
 * files — a folder — each found by every IRI it can be referred to by ({@link addFiles}, KReq 3.6, KD-27).
 */
export class UploadedAssetSource implements AssetSource {
  readonly kind = 'uploaded' as const;
  private readonly documents = new Map<string, AssetDocument>();
  private readonly batchList: Batch[] = [];
  private nextBatch = 1;

  /** Register a document under an IRI (normally the file's `owl:Ontology`). */
  add(documentIri: string, text: string, format: AssetFormat = 'text/turtle', name?: string): void {
    this.documents.set(documentIri, {
      documentIri,
      text,
      format,
      origin: 'uploaded',
      ...(name ? { location: name } : {}),
    });
  }

  /**
   * Take an upload: every file is read and indexed before any is looked up, so the order they come in does not
   * matter. A later upload stands for an IRI in place of an earlier one; within one, the first file by path does.
   */
  addFiles(files: readonly UploadedFile[]): UploadReport {
    const batch: Batch = { id: this.nextBatch++, files: [], images: new Set(), metamodels: [], claimed: [], pairs: [] };
    const report: UploadReport = {
      batch: batch.id,
      documents: [],
      metamodels: [],
      images: [],
      models: [],
      leftOut: [],
      unreadable: [],
      conflicts: [],
    };
    const firstByName = new Map<string, { iri: string; paths: string[] }>();
    const typedByFile: Array<{ file: IndexedFile; typed: string[] }> = [];
    const manifestBases: Array<{ base: string; path: string }> = [];

    for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
      const kind = uploadFileKind(file.path);
      if (kind === 'image') {
        batch.images.add(file.path);
        report.images.push(file.path);
        continue;
      }
      if (kind === 'other' || file.text === undefined) {
        report.leftOut.push(file.path);
        continue;
      }
      const format = detectFormat(null, file.path);
      let quads: Quad[];
      try {
        quads = parseRdf(file.text, format);
      } catch (err: unknown) {
        report.unreadable.push({ path: file.path, message: err instanceof Error ? err.message : String(err) });
        continue;
      }
      if (quads.length === 0) {
        report.leftOut.push(file.path);
        continue;
      }

      const ontologies: string[] = [];
      const schemes: string[] = [];
      const metamodels: string[] = [];
      const versions: string[] = [];
      const typed: string[] = [];
      let model = false;
      for (const q of quads) {
        if (q.subject.termType !== 'NamedNode') continue;
        const subject = q.subject.value;
        if (q.predicate.value === OWL_NS + 'versionIRI' && q.object.termType === 'NamedNode') versions.push(q.object.value);
        if (q.predicate.value !== RDF_TYPE_IRI) continue;
        typed.push(subject);
        const type = q.object.value;
        if (type === OWL_NS + 'Ontology') ontologies.push(subject);
        else if (type === SKOS_NS + 'ConceptScheme') schemes.push(subject);
        else if (type === ARCH_NS + 'Metamodel') metamodels.push(subject);
        else if (type === ARCH_NS + 'Model') model = true;
      }
      if (model && metamodels.length === 0) {
        report.models.push(file.path);
        continue;
      }

      const names = [...new Set([...ontologies, ...versions, ...schemes, ...metamodels])].filter(isAbsoluteIri);
      const documentIri =
        ontologies.find(isAbsoluteIri) ??
        schemes.find(isAbsoluteIri) ??
        (metamodels.find(isAbsoluteIri) ? namespaceOf(metamodels.find(isAbsoluteIri) as string) : undefined) ??
        mostCommonNamespace(typed.filter(isAbsoluteIri));
      const indexed: IndexedFile = {
        batch: batch.id,
        path: file.path,
        text: file.text,
        format,
        documentIri,
        names: new Set(names.map(uploadKey)),
        documents: new Set(names.flatMap((name) => documentOf(name) ?? []).map(uploadKey)),
        typed: new Set(),
        namespaces: new Set(),
      };
      batch.files.push(indexed);
      typedByFile.push({ file: indexed, typed: typed.filter(isAbsoluteIri) });
      report.documents.push({ path: file.path, documentIri, names, format, batch: batch.id });

      for (const name of names) {
        const key = uploadKey(name);
        const seen = firstByName.get(key);
        if (!seen) firstByName.set(key, { iri: name, paths: [file.path] });
        else if (!seen.paths.includes(file.path)) seen.paths.push(file.path);
      }
      for (const iri of metamodels.filter(isAbsoluteIri)) {
        const info: UploadedMetamodelInfo = { iri, label: labelIn(quads, iri), path: file.path, batch: batch.id };
        batch.metamodels.push(info);
        report.metamodels.push(info);
        const base = baseOf(iri);
        if (!base.startsWith(PUBLISHED_BASE)) manifestBases.push({ base, path: file.path });
      }
      // By the file's own name only: a version IRI (`…/onto/4.0#`) does not end as the file's path does.
      const pair = documentIri ? basePair(documentIri, file.path) : null;
      if (pair && !batch.pairs.some((p) => p.iriBase === pair.iriBase && p.folder === pair.folder)) batch.pairs.push(pair);
    }

    // What a file types is indexed only under the bases the upload's own names are in, and never on the published
    // site: a file that also declares `skos:prefLabel` an annotation property must not stand for SKOS (KD-27).
    const bases = new Set(
      batch.files
        .flatMap((f) => [...f.names, ...(f.documentIri ? [uploadKey(f.documentIri)] : [])])
        .map((key) => baseOf(key))
        .filter((base) => base !== '' && !base.startsWith(PUBLISHED_BASE)),
    );
    for (const { file, typed } of typedByFile) {
      for (const iri of typed) {
        if (iri.startsWith(PUBLISHED_BASE) || ![...bases].some((base) => iri.startsWith(base))) continue;
        file.typed.add(uploadKey(iri));
        file.namespaces.add(uploadKey(namespaceOf(iri)));
      }
    }
    // A manifest claims its base when the upload brings another of its documents with it: a manifest uploaded alone
    // still has its parts from the usual sources (KD-27).
    for (const { base, path } of manifestBases) {
      const brought = batch.files.some((f) => f.path !== path && f.documentIri?.startsWith(base));
      if (brought && !batch.claimed.includes(base)) batch.claimed.push(base);
    }
    batch.pairs.sort((a, b) => b.iriBase.length - a.iriBase.length);
    report.conflicts = [...firstByName.values()].filter((c) => c.paths.length > 1);
    this.batchList.push(batch);
    return report;
  }

  /** Forget a document registered with {@link add}. */
  remove(documentIri: string): void {
    this.documents.delete(documentIri);
  }

  /** Forget everything: the documents registered with {@link add} and every upload. */
  clear(): void {
    this.documents.clear();
    this.batchList.length = 0;
  }

  /** IRIs currently registered: with {@link add}, and the name of each uploaded file that has one. */
  list(): string[] {
    const names = [...this.documents.keys()];
    for (const file of this.batchList.flatMap((b) => b.files)) {
      if (file.documentIri && !names.includes(file.documentIri)) names.push(file.documentIri);
    }
    return names;
  }

  /** The RDF files of every upload, oldest upload first, each by path. */
  files(): Array<{ path: string; documentIri: string | null; batch: number }> {
    return this.batchList.flatMap((b) => b.files.map((f) => ({ path: f.path, documentIri: f.documentIri, batch: b.id })));
  }

  /** The metamodels the uploads declare, newest upload's first; each IRI once. */
  metamodels(): UploadedMetamodelInfo[] {
    const seen = new Set<string>();
    const result: UploadedMetamodelInfo[] = [];
    for (const batch of [...this.batchList].reverse()) {
      for (const m of batch.metamodels) {
        if (seen.has(m.iri)) continue;
        seen.add(m.iri);
        result.push(m);
      }
    }
    return result;
  }

  /**
   * Whether an IRI is under the base of an uploaded manifest — its document IRI up to the last `/` — that came with
   * another document under that base, and so not to be asked of the network: the metamodel is here, and what is not
   * among its files is not anywhere (KReq 3.7).
   */
  claims(documentIri: string): boolean {
    return this.batchList.some((b) => b.claimed.some((base) => documentIri.startsWith(base)));
  }

  /**
   * The path of the uploaded image an IRI stands for (KReq 3.8): under an uploaded document's IRI base, the image at
   * the matching path in its folder; failing that, the one uploaded image of that file name. `null` when none.
   */
  resourcePathFor(iri: string): string | null {
    const clean = iri.replace(/[?#].*$/, '');
    for (const batch of [...this.batchList].reverse()) {
      for (const pair of batch.pairs) {
        if (!clean.startsWith(pair.iriBase)) continue;
        const candidate = pair.folder + clean.slice(pair.iriBase.length);
        if (batch.images.has(candidate)) return candidate;
      }
    }
    const name = clean.slice(clean.lastIndexOf('/') + 1);
    if (!name) return null;
    const named = new Set(
      this.batchList.flatMap((b) => [...b.images]).filter((path) => path === name || path.endsWith(`/${name}`)),
    );
    return named.size === 1 ? [...named][0] : null;
  }

  async fetch(documentIri: string): Promise<AssetDocument | null> {
    const registered = this.documents.get(documentIri);
    if (registered) return registered;
    const file = this.find(documentIri);
    if (!file) return null;
    return {
      documentIri: file.documentIri ?? documentIri,
      text: file.text,
      format: file.format,
      origin: 'uploaded',
      location: file.path,
    };
  }

  /**
   * The file an IRI stands for: by what files say they are, then the documents those names are in, then what they
   * type, then its namespace (KD-27).
   */
  private find(iri: string): IndexedFile | undefined {
    const key = uploadKey(iri);
    const newestFirst = [...this.batchList].reverse();
    for (const level of ['names', 'documents', 'typed', 'namespaces'] as const) {
      for (const batch of newestFirst) {
        const file = batch.files.find((f) => f[level].has(key));
        if (file) return file;
      }
    }
    return undefined;
  }
}

/** The namespace most of these IRIs are in; `null` for none. */
function mostCommonNamespace(iris: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const iri of iris) counts.set(namespaceOf(iri), (counts.get(namespaceOf(iri)) ?? 0) + 1);
  let best: string | null = null;
  let most = 0;
  for (const [namespace, count] of counts) {
    if (count > most) {
      best = namespace;
      most = count;
    }
  }
  return best;
}

/** A subject's label in a file: English first, then any; its local name when it has none. */
function labelIn(quads: readonly Quad[], subject: string): string {
  for (const predicate of LABEL_PREDICATES) {
    const literals = quads.filter(
      (q) => q.subject.value === subject && q.predicate.value === predicate && q.object.termType === 'Literal',
    );
    const english = literals.find((q) => (q.object as { language?: string }).language?.toLowerCase().startsWith('en'));
    const chosen = english ?? literals[0];
    if (chosen) return chosen.object.value;
  }
  return subject.slice(Math.max(subject.lastIndexOf('#'), subject.lastIndexOf('/')) + 1) || subject;
}

// ── Chain ───────────────────────────────────────────────────────────────

/**
 * Asks each source in turn; the first non-null answer wins.
 *
 * A source that *throws* is recorded and skipped, so a flaky network falls back
 * to the bundle. When every source either lacks the document or failed, the
 * last error is rethrown (so the loader reports `error`), or `null` is returned
 * when nobody failed (so the loader reports `not-bundled`/`unavailable`).
 *
 * An IRI a source claims ({@link AssetSource.claims}) is not asked of a remote
 * source: it is asked of the others — the bundle still stands behind a local copy
 * of a published file (KReq 3.7, KD-27).
 */
export class ChainedAssetSource implements AssetSource {
  readonly kind = 'chain' as const;

  constructor(readonly sources: readonly AssetSource[]) {}

  claims(documentIri: string): boolean {
    return this.sources.some((source) => source.claims?.(documentIri) ?? false);
  }

  async fetch(documentIri: string): Promise<AssetDocument | null> {
    let lastError: unknown;
    const claimed = this.claims(documentIri);
    for (const source of this.sources) {
      if (claimed && source.kind === 'remote') continue;
      try {
        const doc = await source.fetch(documentIri);
        if (doc) return doc;
      } catch (err) {
        lastError = err;
      }
    }
    if (lastError !== undefined) throw lastError;
    return null;
  }
}

/** How the application should resolve metamodel documents. */
export type AssetMode = 'bundled-first' | 'remote-first' | 'offline';

/**
 * The application's source chain.
 *
 * - `remote-first` (default when online): the published version wins, the
 *   bundle covers outages. What a user of a live metamodel expects.
 * - `bundled-first`: the bundle wins, remote covers what is not bundled. Faster
 *   and deterministic; what tests and demos want.
 * - `offline`: bundle only.
 */
export function createAssetSource(
  mode: AssetMode,
  uploaded: UploadedAssetSource = new UploadedAssetSource(),
  remoteOptions?: RemoteAssetSourceOptions,
  bundledOptions?: BundledAssetOptions,
): ChainedAssetSource {
  const bundled = new BundledAssetSource(bundledOptions);
  if (mode === 'offline') return new ChainedAssetSource([uploaded, bundled]);
  const remote = new RemoteAssetSource(remoteOptions);
  return mode === 'remote-first'
    ? new ChainedAssetSource([uploaded, remote, bundled])
    : new ChainedAssetSource([uploaded, bundled, remote]);
}
