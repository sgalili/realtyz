import { describe, expect, it } from 'vitest';
import { applyDemoPhotoMap, demoPhotoMap } from './demoPropertyPhotos';

describe('demo photo pool', () => {
  it('swaps every missing demo photo by deal type, in place, across shared arrays', () => {
    const sale = [['https://x/s1.jpg', 'https://x/s2.jpg']];
    const rent = [['https://x/r1.jpg']];
    const map = demoPhotoMap({ sale, rent }, ['sale', 'rent']);
    const photos = ['https://host/demo/properties/p1-2.jpg', 'https://host/demo/properties/p2-1.jpg'];
    const store = { listings: [{ photos, image_url: 'https://host/demo/properties/p1-1.jpg' }], campaign_logs: [{ media_urls: photos }] };
    applyDemoPhotoMap(store, map);
    expect(store.listings[0]!.image_url).toBe('https://x/s1.jpg');
    expect(store.campaign_logs[0]!.media_urls).toEqual(['https://x/s2.jpg', 'https://x/r1.jpg']);
  });
});
