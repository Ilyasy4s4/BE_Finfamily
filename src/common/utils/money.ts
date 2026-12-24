function groupDigits(digits: string): string {
  let out = '';
  for (let i = 0; i < digits.length; i++) {
    const fromEnd = digits.length - i;
    out += digits[i];
    if (fromEnd > 1 && fromEnd % 3 === 1) out += '.';
  }
  return out;
}

/** 1500000 -> "1.500.000" (negatif: "-500.000"). */
export function formatNumber(value: number): string {
  const grouped = groupDigits(String(Math.abs(Math.trunc(value))));
  return value < 0 ? `-${grouped}` : grouped;
}

/** 1500000 -> "Rp 1.500.000" (negatif: "-Rp 500.000"). */
export function formatRupiah(value: number): string {
  const grouped = groupDigits(String(Math.abs(Math.trunc(value))));
  return value < 0 ? `-Rp ${grouped}` : `Rp ${grouped}`;
}

/**
 * Pembagian bulat dengan pembulatan ke atas pada 0,5
 * (setara `(a * 2 + b) ~/ (b * 2)` di Dart untuk bilangan positif).
 */
export function divRoundHalfUp(numerator: number, denominator: number): number {
  return Math.floor((numerator * 2 + denominator) / (2 * denominator));
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
