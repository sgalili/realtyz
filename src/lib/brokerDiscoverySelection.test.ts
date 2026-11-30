import { describe, expect, it } from 'vitest';
import { mergeDiscoverySelection } from './brokerDiscoverySelection';

describe('incremental discovery selection', () => {
  it('selects the initial eligible cards', () => {
    expect(mergeDiscoverySelection(undefined, ['one', 'two']).selected).toEqual(['one', 'two']);
  });
  it('includes new cards without restoring deselected old cards', () => {
    expect(mergeDiscoverySelection({ selected: ['one'], seen: ['one', 'two'] }, ['one', 'two', 'three'])).toEqual({ selected: ['one', 'three'], seen: ['one', 'two', 'three'] });
  });
  it('removes records no longer eligible and never duplicates a selected ID', () => {
    expect(mergeDiscoverySelection({ selected: ['one', 'two'], seen: ['one', 'two'] }, ['two', 'three', 'three']).selected).toEqual(['two', 'three']);
  });
});