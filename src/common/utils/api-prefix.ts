/** Rapikan prefix API: tanpa garis miring di awal/akhir, default `api/v1`. */
export function normalizeApiPrefix(value: string | undefined): string {
  const trimmed = (value ?? '').trim().replace(/^\/+|\/+$/g, '');
  return trimmed.length > 0 ? trimmed : 'api/v1';
}
