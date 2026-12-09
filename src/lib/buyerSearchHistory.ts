import type { BuyerProperty } from './buyerMatching';

const propertyKey = (property: BuyerProperty) => `${property.source}:${property.id}`;

/** Latest search first, followed by earlier saved results without duplicates. */
export function mergeBuyerSearchHistory(latest: BuyerProperty[], earlier: BuyerProperty[][]): BuyerProperty[] {
  return [...latest, ...earlier.flat()].filter((property, index, all) =>
    all.findIndex(other => propertyKey(other) === propertyKey(property)) === index,
  );
}
