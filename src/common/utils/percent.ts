/**
 * Membagi nilai menjadi persen dalam satuan sepersepuluh (1000 = 100,0%).
 * Memakai metode sisa terbesar sehingga jumlahnya selalu tepat 1000
 * (sama dengan `sharesInTenths` di aplikasi Flutter).
 */
export function sharesInTenths(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);

  const shares = values.map((value) => Math.trunc((value * 1000) / total));
  const remainders = values.map((value) => (value * 1000) % total);
  let left = 1000 - shares.reduce((sum, value) => sum + value, 0);

  const order = values.map((_, index) => index);
  order.sort((a, b) => remainders[b] - remainders[a]);

  for (let i = 0; left > 0 && i < order.length; i++, left--) {
    shares[order[i]] += 1;
  }
  return shares;
}

/** 696 -> "69,6%" */
export function formatTenths(tenths: number): string {
  return `${Math.trunc(tenths / 10)},${tenths % 10}%`;
}
