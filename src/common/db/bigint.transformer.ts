import type { ValueTransformer } from 'typeorm';

/**
 * Kolom uang disimpan sebagai BIGINT (rupiah selalu bilangan bulat).
 * Driver pg mengembalikan BIGINT sebagai string, jadi kita konversi ke number.
 * Batas aman number (9e15) jauh di atas batas nominal yang divalidasi DTO.
 */
export const bigintNumber: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | number | null | undefined) =>
    value === null || value === undefined ? null : Number(value),
};
