export type PriceTier = 'BASE' | 'ALL';
export type PricePreview = {
  token: string;
  changes: { id: string; name: string; sku: string; previous: number[]; next: number[] }[];
};

export function validPriceChange(percent: number, tier: PriceTier) {
  return Number.isFinite(percent) && percent !== 0 && percent >= -100 && percent <= 500
    && (tier === 'BASE' || tier === 'ALL');
}
