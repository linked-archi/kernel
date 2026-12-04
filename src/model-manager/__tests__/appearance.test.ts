import { describe, it, expect } from 'vitest';
import {
  APPEARANCE_KEYS,
  STYLE_KEYS,
  appearanceObject,
  appearanceOrNone,
  appearanceValue,
  baseLook,
  colourAlpha,
  cssColour,
  detachedLook,
  detachedLooks,
  drawnLook,
  fontStyleOf,
  hexColour,
  imageUri,
  lookOf,
  lookValues,
  parseColour,
  sameAppearance,
  withAlpha,
} from '../appearance.js';
import { NAMESPACES } from '../../rdf-engine/namespaces.js';

const VIS = NAMESPACES['arch-vis'];

describe('a colour’s alpha, read as meant', () => {
  it('is CSS’s 0–1, a percentage up to 100 — as converters write the exchange format’s — and out of 255 beyond', () => {
    expect(['rgba(10,20,30,0.5)', 'rgba(10,20,30,50)', 'rgba(10,20,30,100)', 'rgba(10,20,30,255)', 'rgba(10,20,30,50%)', 'rgb(10,20,30)'].map(colourAlpha)).toEqual([
      0.5, 0.5, 1, 1, 0.5, 1,
    ]);
    expect(parseColour('#11223380')).toEqual({ r: 17, g: 34, b: 51, a: 0.502 });
  });

  it('is written #rrggbb when opaque, #rrggbbaa otherwise; a colour la-gram cannot read is kept', () => {
    expect(cssColour('rgba(255,247,179,100)')).toBe('#fff7b3');
    expect(cssColour('rgba(255,247,179,50)')).toBe('#fff7b380');
    expect(cssColour('red')).toBe('red');
    expect(withAlpha('#336699', 1)).toBe('#336699');
    expect(withAlpha('#336699', 0)).toBe('#33669900');
    expect(hexColour('#33669980')).toBe('#336699');
  });
});

describe('whether a placement shows its element’s picture as its icon (core-vis 0.8)', () => {
  it('is a boolean: written as one, read from true, false, 1 or 0 — nothing else', () => {
    expect(appearanceObject('useElementPicture', true)).toEqual({ boolean: true });
    expect(appearanceObject('useElementPicture', 'yes' as never)).toBeUndefined();
    expect(appearanceValue('useElementPicture', { termType: 'Literal', value: 'true' })).toBe(true);
    expect(appearanceValue('useElementPicture', { termType: 'Literal', value: '0' })).toBe(false);
    expect(appearanceValue('useElementPicture', { termType: 'Literal', value: 'yes' })).toBeUndefined();
    expect(appearanceValue('useElementPicture', { termType: 'NamedNode', value: 'true' })).toBeUndefined();
  });
});

describe('an appearance’s values, as core-vis writes them', () => {
  it('enumerations as their members, sizes as positive integers, a font style as its known keywords in order', () => {
    expect(appearanceObject('textAlignment', 'left')).toEqual({ iri: VIS + 'AlignLeft' });
    expect(appearanceObject('textPosition', 'bottom')).toEqual({ iri: VIS + 'PositionBottom' });
    expect(appearanceObject('borderStyle', 'DashedLine')).toEqual({ iri: VIS + 'DashedLine' });
    expect(appearanceObject('gradient', 'left')).toEqual({ iri: VIS + 'GradientLeft' });
    // A line from a note's style and ends: core-vis's own members, as a relationship's notation says them.
    expect(appearanceObject('lineStyle', 'DottedLine')).toEqual({ iri: VIS + 'DottedLine' });
    expect(appearanceObject('targetDecor', 'ClosedArrowhead')).toEqual({ iri: VIS + 'ClosedArrowhead' });
    expect(appearanceObject('sourceDecor', 'Bogus' as never)).toBeUndefined();
    expect(appearanceObject('iconColor', '#1a237e')).toEqual({ string: '#1a237e' });
    expect(appearanceObject('lineWidth', 2.4)).toEqual({ integer: 2 });
    expect(appearanceObject('fontSize', 0)).toBeUndefined();
    expect(appearanceObject('fontStyle', 'Italic  BOLD plain')).toEqual({ string: 'bold italic' });
    expect(fontStyleOf('plain')).toBeUndefined();
  });

  it('are read back; what is not one of a key’s is not', () => {
    const iri = (value: string) => ({ termType: 'NamedNode', value });
    const literal = (value: string) => ({ termType: 'Literal', value });
    expect(appearanceValue('textAlignment', iri(VIS + 'AlignRight'))).toBe('right');
    expect(appearanceValue('textAlignment', iri(VIS + 'TopRight'))).toBeUndefined();
    expect(appearanceValue('gradient', iri(VIS + 'GradientBottom'))).toBe('bottom');
    expect(appearanceValue('iconColor', literal('rgba(26,35,126,1)'))).toBe('#1a237e');
    expect(appearanceValue('lineWidth', literal('3'))).toBe(3);
    expect(appearanceValue('fontSize', literal('-1'))).toBeUndefined();
    expect(appearanceValue('fillColor', literal('rgba(181,201,255,100)'))).toBe('#b5c9ff');
    expect(sameAppearance({ fillColor: '#ffffff' }, { fillColor: '#ffffff' })).toBe(true);
    expect(sameAppearance({ fillColor: '#ffffff' }, undefined)).toBe(false);
  });

  it('where a line’s text sits, and a node’s picture and where: core-vis 0.7’s members, a picture as an xsd:anyURI', () => {
    expect(appearanceObject('labelAnchor', 'source')).toEqual({ iri: VIS + 'AnchorSource' });
    expect(appearanceValue('labelAnchor', { termType: 'NamedNode', value: VIS + 'AnchorTarget' })).toBe('target');
    expect(appearanceObject('imagePosition', 'BottomRight')).toEqual({ iri: VIS + 'BottomRight' });
    expect(appearanceObject('imagePosition', 'Fill')).toEqual({ iri: VIS + 'Fill' });
    expect(appearanceValue('imagePosition', { termType: 'NamedNode', value: VIS + 'MiddleLeft' })).toBe('MiddleLeft');
    expect(appearanceObject('image', ' https://example.org/logo.png ')).toEqual({ uri: 'https://example.org/logo.png' });
    expect(appearanceValue('image', { termType: 'Literal', value: 'https://example.org/logo.png' })).toBe('https://example.org/logo.png');
    // An IRI object is not a picture's address as core-vis writes it.
    expect(appearanceValue('image', { termType: 'NamedNode', value: 'https://example.org/logo.png' })).toBeUndefined();
  });

  it('a picture only from an http(s) URL or a data: URI of an image — nothing else is written or drawn', () => {
    expect(imageUri('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(imageUri('data:image/svg+xml,%3Csvg%3E')).toBe('data:image/svg+xml,%3Csvg%3E');
    expect(imageUri('http://example.org/a.gif')).toBe('http://example.org/a.gif');
    for (const refused of ['javascript:alert(1)', 'file:///etc/passwd', 'logo.png', 'data:text/html,<b>', '', '  ']) {
      expect(imageUri(refused)).toBeUndefined();
    }
    expect(appearanceObject('image', 'javascript:alert(1)')).toBeUndefined();
  });

  it('a placement’s own icon, a picture as the image is; a notation’s glyph is no look to take over', () => {
    expect(appearanceObject('iconSymbol', 'https://example.org/logo.png')).toEqual({ uri: 'https://example.org/logo.png' });
    expect(appearanceObject('iconSymbol', 'file:///logo.png')).toBeUndefined();
    expect(appearanceValue('iconSymbol', { termType: 'Literal', value: 'data:image/png;base64,iVBORw0KGgo=' })).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(lookOf({ iconSymbol: 'https://meta.linked.archi/archimate4/icons/glyphs/actor.svg', fillColor: '#ffffb5' })).toEqual({ fillColor: '#ffffb5' });
  });
});

describe('a style based on another (core-vis 0.11)', () => {
  const STRATEGIC = 'https://example.org/m/styleset/s1/style/strategic';
  const SAVED = 'https://example.org/m/element/booking/style';
  const EXECUTIVE = 'https://example.org/contexts#Executive';
  const DEVELOPER = 'https://example.org/contexts#Developer';

  it('names the style it is based on by IRI — a style that says it, not a value of the look', () => {
    expect(appearanceObject('basedOn', STRATEGIC)).toEqual({ iri: STRATEGIC });
    expect(appearanceObject('basedOn', 'not an IRI')).toBeUndefined();
    expect(appearanceValue('basedOn', { termType: 'NamedNode', value: STRATEGIC })).toBe(STRATEGIC);
    expect(appearanceValue('basedOn', { termType: 'Literal', value: STRATEGIC })).toBeUndefined();
    expect(STYLE_KEYS).toEqual([...APPEARANCE_KEYS, 'basedOn']);
    expect(APPEARANCE_KEYS).not.toContain('basedOn');
    // A notation's look never has one; a style based on one says something; two based on different ones differ.
    expect(lookOf({ fillColor: '#ffffb5', basedOn: STRATEGIC })).toEqual({ fillColor: '#ffffb5' });
    expect(appearanceOrNone({ basedOn: STRATEGIC })).toEqual({ basedOn: STRATEGIC });
    expect(sameAppearance({ basedOn: STRATEGIC }, { basedOn: SAVED })).toBe(false);
    expect(lookValues({ fillColor: '#ffffb5', basedOn: STRATEGIC })).toEqual({ fillColor: '#ffffb5' });
  });

  it('is drawn value by value: its style for the context, then its base’s look for the context and for every context; its style for every context, then its base, the same way', () => {
    const sources = {
      appearance: { lineWidth: 2, basedOn: SAVED },
      contextAppearances: { [EXECUTIVE]: { fontStyle: 'bold', basedOn: STRATEGIC } },
      basedOnLooks: {
        [SAVED]: { fillColor: '#1b5e20', lineWidth: 4, fontColor: '#ffffff' },
        [STRATEGIC]: { fillColor: '#ffd600', fontStyle: 'italic', textPosition: 'top' as const },
      },
      basedOnContextLooks: {
        [STRATEGIC]: { [EXECUTIVE]: { textPosition: 'bottom' as const } },
        [SAVED]: { [EXECUTIVE]: { fontName: 'Georgia', lineWidth: 6 }, [DEVELOPER]: { fontColor: '#00ff00' } },
      },
    };
    expect(drawnLook(sources, EXECUTIVE)).toEqual({
      fontStyle: 'bold', // 1: its style for the context
      textPosition: 'bottom', // 1: the style that one is based on, its look for the context…
      fillColor: '#ffd600', // …then for every context
      lineWidth: 2, // 2: its style for every context, over its base's look for the context
      fontName: 'Georgia', // 2: the style that one is based on, its look for the context…
      fontColor: '#ffffff', // …then for every context
    });
    // Drawn for another context: its style for every context, then its base for that context and for every one.
    expect(drawnLook(sources, DEVELOPER)).toEqual({ lineWidth: 2, fillColor: '#1b5e20', fontColor: '#00ff00' });
    // For none: its style for every context, then its base for every context.
    expect(drawnLook(sources)).toEqual({ lineWidth: 2, fillColor: '#1b5e20', fontColor: '#ffffff' });
    expect(baseLook(sources, SAVED, EXECUTIVE)).toEqual({ fillColor: '#1b5e20', lineWidth: 6, fontColor: '#ffffff', fontName: 'Georgia' });
    expect(baseLook(sources, undefined, EXECUTIVE)).toEqual({});
    // A base that is not there gives nothing; nothing at all is no look.
    expect(drawnLook({ appearance: { basedOn: STRATEGIC } })).toBeUndefined();
    expect(drawnLook({}, EXECUTIVE)).toBeUndefined();
  });

  it('detached, it keeps its own values and takes its base’s where it sets none', () => {
    expect(detachedLook({ lineWidth: 2, basedOn: SAVED }, { fillColor: '#1b5e20', lineWidth: 4 })).toEqual({ fillColor: '#1b5e20', lineWidth: 2 });
    expect(detachedLook({ basedOn: SAVED }, undefined)).toEqual({});
  });

  it('detached from its bases, a diagram element is drawn as it was for every context: their looks for each written on its style for it', () => {
    const sources = {
      appearance: { lineWidth: 2, basedOn: SAVED },
      contextAppearances: { [EXECUTIVE]: { fontStyle: 'bold', basedOn: STRATEGIC } },
      basedOnLooks: {
        [SAVED]: { fillColor: '#1b5e20', lineWidth: 4 },
        [STRATEGIC]: { fillColor: '#ffd600' },
      },
      basedOnContextLooks: {
        [SAVED]: { [EXECUTIVE]: { fillColor: '#000000', fontName: 'Georgia', lineWidth: 6 }, [DEVELOPER]: { fontColor: '#00ff00' } },
      },
    };
    const contexts = [undefined, EXECUTIVE, DEVELOPER, 'https://example.org/contexts#Other'];
    const same = (after: ReturnType<typeof detachedLooks>) => {
      for (const context of contexts) expect(drawnLook({ ...sources, ...after }, context), context ?? 'no context').toEqual(drawnLook(sources, context));
    };
    // Its style for every context detached: its base's looks for each go to its style for that context, under what
    // is drawn before them there — its style for executives keeps its own base, which gives the fill.
    const fromSaved = detachedLooks(sources, (base, context) => base === SAVED && context === undefined);
    expect(fromSaved).toEqual({
      appearance: { fillColor: '#1b5e20', lineWidth: 2 },
      contextAppearances: {
        [DEVELOPER]: { fontColor: '#00ff00' },
        [EXECUTIVE]: { fontStyle: 'bold', basedOn: STRATEGIC, fontName: 'Georgia' },
      },
    });
    same(fromSaved);
    // Both detached, as from another model's paste: based on nothing, drawn the same.
    const fromBoth = detachedLooks(sources, () => true);
    expect(fromBoth.contextAppearances?.[EXECUTIVE]).toEqual({ fillColor: '#ffd600', fontStyle: 'bold', fontName: 'Georgia' });
    same(fromBoth);
    // Nothing detached: as it was.
    expect(detachedLooks(sources, () => false)).toEqual({ appearance: sources.appearance, contextAppearances: sources.contextAppearances });
  });
});
