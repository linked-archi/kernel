/**
 * A folder's rename (KReq 4.26, KD-45): the name the folder is shown by is replaced, in that name's language, and a
 * name it has in another language stays — as a folder has once a file that names it in several is imported.
 */
import { describe, it, expect } from 'vitest';
import { Parser } from 'n3';
import type { Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { applyFolderChange, renameFolder } from '../folders.js';
import { readFolders } from '../model-queries.js';
import { nn } from '../vocabulary.js';

const EX = 'https://example.org/shop/';
const FOLDER = `${EX}folder/business`;

/** A store with one folder, named as `names` says in Turtle: `schema:name "Business"@en`. */
function folderNamed(names: string): OxigraphRdfStore {
  const store = new OxigraphRdfStore();
  const turtle = `
    @prefix arch:    <${NAMESPACES.arch}> .
    @prefix dcterms: <${NAMESPACES.dcterms}> .
    @prefix schema:  <https://schema.org/> .
    @prefix sdo:     <http://schema.org/> .
    @prefix ex:      <${EX}> .
    ex:model a arch:Model .
    <${FOLDER}> a arch:Folder ; dcterms:isPartOf ex:model ${names ? `; ${names}` : ''} .
  `;
  store.addQuads(new Parser().parse(turtle) as unknown as Quad[]);
  return store;
}

/** The folder's names as written, in order: `"Business"@en`, and `sdo:` before one under schema.org's older address. */
function namesOf(store: OxigraphRdfStore): string[] {
  return store
    .getQuads(nn(FOLDER), null, null)
    .filter((q) => q.predicate.value.endsWith('schema.org/name'))
    .map((q) => {
      const language = (q.object as { language?: string }).language;
      return `${q.predicate.value.startsWith('http://') ? 'sdo:' : ''}"${q.object.value}"${language ? `@${language}` : ''}`;
    })
    .sort();
}

const rename = (store: OxigraphRdfStore, name: string) => applyFolderChange(store, renameFolder(store, FOLDER, name));
const shown = (store: OxigraphRdfStore) => readFolders(store).find((f) => f.iri === FOLDER)?.label;

describe("a folder's rename (KReq 4.26)", () => {
  it('replaces the name the folder is shown by, and leaves its name in another language', () => {
    const store = folderNamed('schema:name "Bedrijf"@nl , "Business"@en');
    expect(shown(store)).toBe('Business');
    rename(store, 'Sales');
    expect(namesOf(store)).toEqual(['"Bedrijf"@nl', '"Sales"@en']);
    expect(shown(store)).toBe('Sales');
  });

  it('writes the new name in the language of the one it replaces', () => {
    const store = folderNamed('schema:name "Bedrijf"@nl');
    rename(store, 'Zaken');
    expect(namesOf(store)).toEqual(['"Zaken"@nl']);
    expect(shown(store)).toBe('Zaken');
  });

  it('replaces a name in no language by one in none, a name in a third language staying', () => {
    const store = folderNamed('schema:name "Business" , "Entreprise"@fr');
    expect(shown(store)).toBe('Business');
    rename(store, 'Sales');
    expect(namesOf(store)).toEqual(['"Entreprise"@fr', '"Sales"']);
  });

  it('gives a folder with no name one in English', () => {
    const store = folderNamed('');
    rename(store, 'Sales');
    expect(namesOf(store)).toEqual(['"Sales"@en']);
  });

  it('replaces every name in that language, under the address of schema.org the shown one has', () => {
    const store = folderNamed('sdo:name "Business"@en , "Commerce"@en , "Bedrijf"@nl');
    rename(store, 'Sales');
    expect(namesOf(store).filter((n) => n.endsWith('@en'))).toHaveLength(1);
    expect(namesOf(store)).toContain('sdo:"Bedrijf"@nl');
    expect(shown(store)).toBe('Sales');
  });

  it('changes nothing where the name is the one it has', () => {
    const store = folderNamed('schema:name "Business"@en , "Bedrijf"@nl');
    expect(renameFolder(store, FOLDER, 'Business')).toEqual({ remove: [], add: [] });
  });
});
