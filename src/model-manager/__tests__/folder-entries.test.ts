import { describe, it, expect } from 'vitest';
import { folderEntryIri } from '../folders.js';

describe('folderEntryIri', () => {
  it('is the IRI the converters give a folder’s entry: the digest of the folder, `item` and the member', () => {
    // From the ArchiMate converter's output for an exchange file's folders (its `PartIri.listItem`).
    const ns = 'https://example.org/la/model/payment-platform/';
    expect(folderEntryIri(`${ns}folder/business`, `${ns}element/id-ba-merchant`)).toBe(
      `${ns}folder/business/item/eae7cb7c089fc241b0fc`,
    );
    expect(folderEntryIri(`${ns}folder/application`, `${ns}element/id-ac-gateway`)).toBe(
      `${ns}folder/application/item/89be14847404886c2188`,
    );
  });

  it('is one entry for a member however often it is named, another for another member or folder', () => {
    const ns = 'https://example.org/m/';
    const entry = folderEntryIri(`${ns}folder/a`, `${ns}element/e1`);
    expect(folderEntryIri(`${ns}folder/a`, `${ns}element/e1`)).toBe(entry);
    expect(folderEntryIri(`${ns}folder/a`, `${ns}element/e2`)).not.toBe(entry);
    expect(folderEntryIri(`${ns}folder/b`, `${ns}element/e1`)).not.toBe(entry);
    expect(entry).toMatch(/^https:\/\/example\.org\/m\/folder\/a\/item\/[0-9a-f]{20}$/);
  });

  it('is joined to its folder with `-` under a `#`, as every part', () => {
    expect(folderEntryIri('https://example.org/m#folder/a', 'https://example.org/m#e1')).toMatch(
      /^https:\/\/example\.org\/m#folder\/a-item-[0-9a-f]{20}$/,
    );
  });
});
