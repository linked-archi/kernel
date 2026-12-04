/**
 * Style sets of named styles to share (core-vis 0.11, `style-sets.ts`), and the styles based on them.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import type { Quad } from '@rdfjs/types';
import { OxigraphRdfStore } from '../../rdf-engine/rdf-store.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';
import { conceptStyleChange } from '../concept-styles.js';
import { OxigraphElementManager } from '../element-manager.js';
import { OxigraphViewManager } from '../view-manager.js';
import { drawnLook } from '../appearance.js';
import {
  definitionChange,
  deleteNamedStyleChange,
  deleteStyleSetChange,
  mayBaseOn,
  namedStyleChange,
  namedStyleLookIri,
  namedStyleOf,
  newNamedStyleChange,
  newStyleSetChange,
  removeNamedStyleLookChange,
  renameChange,
  styleSetsEditChange,
  styleSetsOf,
} from '../style-sets.js';
import { detachChange, stylesBasedOn } from '../style-values.js';
import { nn, triple } from '../vocabulary.js';

const VIS = NAMESPACES['arch-vis'];
const SKOS = NAMESPACES.skos;
const RDF_TYPE = NAMESPACES.rdf + 'type';
const MODEL = 'https://example.org/m/model';
const OTHER_MODEL = 'https://example.org/n/model';
const EXECUTIVE = 'https://example.org/contexts#Executive';

let store: OxigraphRdfStore;
let views: OxigraphViewManager;
let view: string;
let crm: string;
let node: string;

const objects = (s: string, p: string) => store.getQuads(nn(s), nn(p), null).map((q) => q.object.value);
const apply = <C extends { remove: Quad[]; add: Quad[] }>(change: C): C => {
  if (change.remove.length > 0) store.removeQuads(change.remove);
  if (change.add.length > 0) store.addQuads(change.add);
  return change;
};

beforeEach(() => {
  store = new OxigraphRdfStore();
  views = new OxigraphViewManager(store);
  crm = new OxigraphElementManager(store).createElement('https://example.org/lang#ApplicationComponent', MODEL, { label: 'CRM' }).value;
  view = views.createView('Diagram', undefined, { modelIri: MODEL }).value;
  node = views.addElementToView(view, crm, { x: 0, y: 0, width: 120, height: 55 });
});

describe('a style set', () => {
  it('is minted in the model’s namespace, named, and used by the model; its styles named under it, by name', () => {
    const set = apply(newStyleSetChange(store, MODEL, 'Acme standard looks')).iri;
    expect(set).toMatch(/^https:\/\/example\.org\/m\/styleset\/[0-9a-f-]{36}$/);
    expect(objects(set, RDF_TYPE)).toEqual([VIS + 'StyleSet']);
    expect(store.getQuads(nn(set), nn(SKOS + 'prefLabel'))[0]?.object).toMatchObject({ value: 'Acme standard looks', language: 'en' });
    expect(objects(MODEL, VIS + 'usesStyleSet')).toEqual([set]);
    const retire = apply(newNamedStyleChange(set, 'To retire', { fillColor: '#e0e0e0', borderStyle: 'DashedLine', basedOn: 'https://example.org/x' }, { definition: 'Applications to be retired' })).iri;
    const strategic = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600' })).iri;
    expect(retire).toMatch(new RegExp(`^${set}/style/[0-9a-f-]{36}$`));
    // A set's style is for every context and based on no other.
    expect(objects(retire, VIS + 'basedOn')).toEqual([]);
    expect(objects(retire, VIS + 'inStyleSet')).toEqual([set]);
    expect(styleSetsOf(store, MODEL)).toEqual([
      {
        iri: set,
        name: 'Acme standard looks',
        styles: [
          { iri: strategic, name: 'Strategic', set, look: { fillColor: '#ffd600' } },
          { iri: retire, name: 'To retire', definition: 'Applications to be retired', set, look: { fillColor: '#e0e0e0', borderStyle: 'DashedLine' } },
        ],
      },
    ]);
    expect(styleSetsOf(store, OTHER_MODEL)).toEqual([]);
  });

  it('renamed in a language, its other names kept; what a style is for said and taken away', () => {
    const set = apply(newStyleSetChange(store, MODEL, 'Looks')).iri;
    const style = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600' })).iri;
    apply(renameChange(store, style, 'Stratégique', 'fr'));
    apply(renameChange(store, style, 'Strategic platform'));
    expect(renameChange(store, style, '  ')).toEqual({ remove: [], add: [] });
    expect(namedStyleOf(store, style)?.name).toBe('Strategic platform');
    expect(namedStyleOf(store, style, 'fr')?.name).toBe('Stratégique');
    apply(definitionChange(store, style, 'Where we invest'));
    expect(namedStyleOf(store, style)?.definition).toBe('Where we invest');
    apply(definitionChange(store, style, null));
    expect(namedStyleOf(store, style)?.definition).toBeUndefined();
    expect(namedStyleOf(store, crm)).toBeUndefined();
  });
});

describe('a diagram element based on a named style', () => {
  let set: string;
  let strategic: string;
  beforeEach(() => {
    set = apply(newStyleSetChange(store, MODEL, 'Looks')).iri;
    strategic = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600', lineWidth: 3 })).iri;
  });

  it('takes its values where its own style sets none, and follows the named style as it changes', () => {
    views.setAppearance(view, node, { lineWidth: 1, basedOn: strategic });
    expect(objects(`${node}-style`, VIS + 'basedOn')).toEqual([strategic]);
    expect(views.getNode(view, node)).toMatchObject({
      appearance: { lineWidth: 1, basedOn: strategic },
      basedOnLooks: { [strategic]: { fillColor: '#ffd600', lineWidth: 3 } },
    });
    apply(namedStyleChange(store, strategic, { fillColor: '#ff6f00', basedOn: 'https://example.org/x' }));
    expect(objects(strategic, VIS + 'basedOn')).toEqual([]);
    expect(views.getNode(view, node)?.basedOnLooks).toEqual({ [strategic]: { fillColor: '#ff6f00', lineWidth: 3 } });
    expect(stylesBasedOn(store, nn(strategic)).map((s) => s.value)).toEqual([`${node}-style`]);
    // Based on nothing again: the style goes with what it said.
    views.setAppearance(view, node, { lineWidth: null, basedOn: null });
    expect(objects(node, VIS + 'style')).toEqual([]);
  });

  it('pointed at the named style itself, by another tool: based on it at the first change, not a copy of it', () => {
    store.addQuads([triple(nn(node), nn(VIS + 'style'), nn(strategic))]);
    expect(views.getNode(view, node)?.appearance).toEqual({ fillColor: '#ffd600', lineWidth: 3 });
    views.setAppearance(view, node, { fontColor: '#000000' });
    expect(objects(node, VIS + 'style')).toEqual([`${node}-style`]);
    expect(objects(`${node}-style`, VIS + 'basedOn')).toEqual([strategic]);
    expect(objects(`${node}-style`, VIS + 'inStyleSet')).toEqual([]);
    expect(objects(`${node}-style`, SKOS + 'prefLabel')).toEqual([]);
    expect(views.getNode(view, node)?.appearance).toEqual({ fontColor: '#000000', basedOn: strategic });
    expect(objects(strategic, VIS + 'inStyleSet')).toEqual([set]);
  });

  it('is copied with its view still based on it', () => {
    views.setAppearance(view, node, { basedOn: strategic });
    const copy = views.duplicateView(view).value;
    expect(views.getNodes(copy)[0]?.appearance).toEqual({ basedOn: strategic });
  });

  it('keeps the named style’s values when it is deleted, or its set', () => {
    const other = views.addElementToView(view, crm, { x: 0, y: 200, width: 120, height: 55 }, { another: true });
    const retire = apply(newNamedStyleChange(set, 'To retire', { borderStyle: 'DashedLine' })).iri;
    views.setAppearance(view, node, { lineWidth: 1, basedOn: strategic });
    views.setAppearance(view, other, { basedOn: retire }, EXECUTIVE);
    apply(deleteNamedStyleChange(store, strategic));
    expect(store.getQuads(nn(strategic), null, null)).toEqual([]);
    expect(views.getNode(view, node)?.appearance).toEqual({ fillColor: '#ffd600', lineWidth: 1 });
    apply(deleteStyleSetChange(store, set));
    expect(store.getQuads(nn(set), null, null)).toEqual([]);
    expect(store.getQuads(nn(retire), null, null)).toEqual([]);
    expect(objects(MODEL, VIS + 'usesStyleSet')).toEqual([]);
    expect(views.getNode(view, other)?.contextAppearances).toEqual({ [EXECUTIVE]: { borderStyle: 'DashedLine' } });
    expect(store.getQuads(null, nn(VIS + 'basedOn'), null)).toEqual([]);
  });

  it('may be based on a style of a set its model uses, or on its concept’s saved look — on nothing else', () => {
    expect(mayBaseOn(store, MODEL, crm, strategic)).toBe(true);
    expect(mayBaseOn(store, OTHER_MODEL, crm, strategic)).toBe(false);
    expect(mayBaseOn(store, MODEL, undefined, strategic)).toBe(true);
    apply(conceptStyleChange(store, crm, undefined, { fillColor: '#1b5e20' }));
    apply(conceptStyleChange(store, crm, EXECUTIVE, { fillColor: '#000000' }));
    expect(mayBaseOn(store, MODEL, crm, `${crm}/style`)).toBe(true);
    expect(mayBaseOn(store, MODEL, 'https://example.org/m/element/other', `${crm}/style`)).toBe(false);
    expect(mayBaseOn(store, MODEL, undefined, `${crm}/style`)).toBe(false);
    const forExecutives = store.getQuads(nn(crm), nn(VIS + 'conceptStyle')).map((q) => q.object.value).find((s) => s !== `${crm}/style`)!;
    expect(mayBaseOn(store, MODEL, crm, forExecutives)).toBe(false);
    // Another diagram element's own style is no base, nor a named style's look for one context.
    views.setAppearance(view, node, { fillColor: '#123456' });
    expect(mayBaseOn(store, MODEL, crm, `${node}-style`)).toBe(false);
    expect(mayBaseOn(store, MODEL, crm, 'https://example.org/missing')).toBe(false);
    apply(namedStyleChange(store, strategic, { fillColor: '#000000' }, EXECUTIVE));
    expect(mayBaseOn(store, MODEL, crm, namedStyleLookIri(strategic, EXECUTIVE))).toBe(false);
  });
});

describe('a named style’s look for a presentation context', () => {
  const DEVELOPER = 'https://example.org/contexts#Developer';
  let set: string;
  let strategic: string;
  beforeEach(() => {
    set = apply(newStyleSetChange(store, MODEL, 'Looks')).iri;
    strategic = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600', lineWidth: 3 })).iri;
  });

  it('is another style of its set, for the context, based on it — and part of it, not a style of the set to pick', () => {
    apply(namedStyleChange(store, strategic, { fillColor: '#d93025', fontStyle: 'bold' }, EXECUTIVE));
    const look = namedStyleLookIri(strategic, EXECUTIVE);
    expect(look).toMatch(new RegExp(`^${strategic}/[0-9a-f]{8}$`));
    expect(objects(look, RDF_TYPE)).toEqual([VIS + 'Style']);
    expect(objects(look, VIS + 'inStyleSet')).toEqual([set]);
    expect(objects(look, NAMESPACES.arch + 'inPresentationContext')).toEqual([EXECUTIVE]);
    expect(objects(look, VIS + 'basedOn')).toEqual([strategic]);
    expect(objects(look, SKOS + 'prefLabel')).toEqual([]);
    expect(styleSetsOf(store, MODEL)[0]?.styles).toEqual([
      { iri: strategic, name: 'Strategic', set, look: { fillColor: '#ffd600', lineWidth: 3 }, contextLooks: { [EXECUTIVE]: { fillColor: '#d93025', fontStyle: 'bold' } } },
    ]);
    expect(namedStyleOf(store, look)).toBeUndefined();
    // Not what is based on the style: those are diagram elements' styles.
    expect(stylesBasedOn(store, nn(strategic))).toEqual([]);
    // Changed in what differs; emptied, it goes.
    const change = namedStyleChange(store, strategic, { fontStyle: null }, EXECUTIVE);
    expect([change.remove.map((q) => q.predicate.value), change.add.map((q) => q.predicate.value)]).toEqual([[VIS + 'fontStyle'], []]);
    apply(change);
    apply(namedStyleChange(store, strategic, { fillColor: null }, EXECUTIVE));
    expect(store.getQuads(nn(look), null, null)).toEqual([]);
    expect(namedStyleOf(store, strategic)?.contextLooks).toBeUndefined();
    expect(namedStyleChange(store, strategic, { fillColor: null }, EXECUTIVE)).toEqual({ remove: [], add: [] });
  });

  it('is drawn for that context on what is based on the style, before the style’s look for every context', () => {
    apply(namedStyleChange(store, strategic, { fillColor: '#d93025' }, EXECUTIVE));
    views.setAppearance(view, node, { basedOn: strategic });
    const info = views.getNode(view, node)!;
    expect(info.basedOnContextLooks).toEqual({ [strategic]: { [EXECUTIVE]: { fillColor: '#d93025' } } });
    expect([drawnLook(info), drawnLook(info, EXECUTIVE), drawnLook(info, DEVELOPER)]).toEqual([
      { fillColor: '#ffd600', lineWidth: 3 },
      { fillColor: '#d93025', lineWidth: 3 },
      { fillColor: '#ffd600', lineWidth: 3 },
    ]);
    // Taken away: what is based on the style is drawn there as for every context.
    apply(removeNamedStyleLookChange(store, strategic, EXECUTIVE));
    expect(drawnLook(views.getNode(view, node)!, EXECUTIVE)).toEqual({ fillColor: '#ffd600', lineWidth: 3 });
  });

  it('is made with the style, and goes with it: what was based on it keeps what it gave, in every context', () => {
    const retire = apply(
      newNamedStyleChange(set, 'To retire', { fillColor: '#fce8e6' }, { contextLooks: { [EXECUTIVE]: { fillColor: '#f28b82' }, [DEVELOPER]: {} } }),
    ).iri;
    expect(namedStyleOf(store, retire)?.contextLooks).toEqual({ [EXECUTIVE]: { fillColor: '#f28b82' } });
    expect(store.getQuads(nn(namedStyleLookIri(retire, DEVELOPER)), null, null)).toEqual([]);
    const other = views.addElementToView(view, crm, { x: 0, y: 200, width: 120, height: 55 }, { another: true });
    views.setAppearance(view, node, { lineWidth: 1, basedOn: retire });
    // Based on two that go together: its style for executives on the other.
    views.setAppearance(view, other, { basedOn: retire });
    views.setAppearance(view, other, { basedOn: strategic }, EXECUTIVE);
    apply(namedStyleChange(store, strategic, { fontColor: '#ffffff' }, EXECUTIVE));
    const before = [views.getNode(view, node)!, views.getNode(view, other)!];
    apply(deleteStyleSetChange(store, set));
    expect(store.getQuads(null, nn(VIS + 'inStyleSet'), null)).toEqual([]);
    expect(store.getQuads(null, nn(VIS + 'basedOn'), null)).toEqual([]);
    const after = [views.getNode(view, node)!, views.getNode(view, other)!];
    expect(after[0]).toMatchObject({ appearance: { fillColor: '#fce8e6', lineWidth: 1 }, contextAppearances: { [EXECUTIVE]: { fillColor: '#f28b82' } } });
    for (const context of [undefined, EXECUTIVE, DEVELOPER]) {
      expect(after.map((info) => drawnLook(info, context))).toEqual(before.map((info) => drawnLook(info, context)));
    }
  });

  it('a diagram element detached from the style, in the scope asked, keeps what it gave there', () => {
    apply(namedStyleChange(store, strategic, { fillColor: '#d93025' }, EXECUTIVE));
    views.setAppearance(view, node, { basedOn: strategic });
    const before = views.getNode(view, node)!;
    apply(detachChange(store, nn(`${node}-style`)));
    const after = views.getNode(view, node)!;
    expect(after.appearance).toEqual({ fillColor: '#ffd600', lineWidth: 3 });
    expect(after.contextAppearances).toEqual({ [EXECUTIVE]: { fillColor: '#d93025' } });
    for (const context of [undefined, EXECUTIVE]) expect(drawnLook(after, context)).toEqual(drawnLook(before, context));
  });
});

describe('the model’s style sets as edited (File › Settings… › Styles)', () => {
  let set: string;
  let strategic: string;
  let retire: string;
  beforeEach(() => {
    set = apply(newStyleSetChange(store, MODEL, 'Looks')).iri;
    strategic = apply(newNamedStyleChange(set, 'Strategic', { fillColor: '#ffd600' }, { contextLooks: { [EXECUTIVE]: { fillColor: '#d93025' } } })).iri;
    retire = apply(newNamedStyleChange(set, 'To retire', { fillColor: '#fce8e6' })).iri;
  });

  it('written as one change: renamed, given looks, a look for a context taken away, a style made and one deleted', () => {
    views.setAppearance(view, node, { basedOn: retire });
    const change = styleSetsEditChange(store, MODEL, [
      {
        iri: set,
        name: 'Acme looks',
        styles: [
          { iri: strategic, name: 'Strategic', look: { fillColor: '#ffd600', lineWidth: 2 } },
          { name: 'New', look: { fontColor: '#1a73e8' }, contextLooks: { [EXECUTIVE]: { fontStyle: 'bold' } } },
        ],
      },
    ]);
    apply(change);
    const [edited] = styleSetsOf(store, MODEL);
    expect(edited?.name).toBe('Acme looks');
    expect(edited?.styles.map((s) => [s.name, s.look, s.contextLooks])).toEqual([
      ['New', { fontColor: '#1a73e8' }, { [EXECUTIVE]: { fontStyle: 'bold' } }],
      ['Strategic', { fillColor: '#ffd600', lineWidth: 2 }, undefined],
    ]);
    // The style deleted leaves its look with what was based on it.
    expect(namedStyleOf(store, retire)).toBeUndefined();
    expect(views.getNode(view, node)?.appearance).toEqual({ fillColor: '#fce8e6' });
    // As written again: nothing to change.
    const again = styleSetsEditChange(
      store,
      MODEL,
      styleSetsOf(store, MODEL).map((s) => ({ iri: s.iri, name: s.name, styles: s.styles.map((st) => ({ iri: st.iri, name: st.name, look: st.look, ...(st.contextLooks ? { contextLooks: st.contextLooks } : {}) })) })),
    );
    expect(again).toEqual({ remove: [], add: [] });
  });

  it('a set left without a style goes, and one made without a style is not made; a new set is used by the model', () => {
    apply(
      styleSetsEditChange(store, MODEL, [
        { iri: set, name: 'Looks', styles: [] },
        { name: 'Empty', styles: [] },
        { name: 'Team looks', styles: [{ name: 'Mine', look: { fillColor: '#000000' } }] },
      ]),
    );
    const sets = styleSetsOf(store, MODEL);
    expect(sets.map((s) => [s.name, s.styles.map((st) => st.name)])).toEqual([['Team looks', ['Mine']]]);
    expect(store.getQuads(nn(set), null, null)).toEqual([]);
    expect(objects(MODEL, VIS + 'usesStyleSet')).toEqual([sets[0]!.iri]);
  });
});
