const grouped = new Intl.NumberFormat(undefined);
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

/**
 * A count for people to read: 21,363 with separators, and 1.2M from a million up so a big
 * organization's numbers never overflow a card.
 */
export function formatCount(n: number): string {
  return Math.abs(n) >= 1_000_000 ? compact.format(n) : grouped.format(n);
}
