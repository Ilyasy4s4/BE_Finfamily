import { describe, expect, it } from 'vitest';
import {
  buildFinanceSetupView,
  buildFinancialInsight,
  buildRecommendation,
  classifyFinanceCondition,
  jumlahTanggungan,
  kebutuhanPokokModel,
  normalizeFinanceSetup,
  pengeluaranTetap,
  sekunderShareFor,
  sisaUangBebas,
} from './finance.js';

describe('domain/finance', () => {
  it('mengisi nilai bawaan untuk field opsional', () => {
    expect(
      normalizeFinanceSetup({ gaji: 5_000_000, kebutuhan: 2_000_000, cicilan: 500_000 }),
    ).toEqual({
      gaji: 5_000_000,
      kebutuhan: 2_000_000,
      cicilan: 500_000,
      tabungan: 0,
      tagihanLain: 0,
      housing: 'milikSendiri',
      anggota: 1,
      anakSekolah: 0,
    });
  });

  it('menghitung pengeluaran tetap, sisa, tanggungan, dan kebutuhan pokok model', () => {
    const setup = normalizeFinanceSetup({
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
      tagihanLain: 250_000,
      anggota: 4,
    });
    expect(pengeluaranTetap(setup)).toBe(5_750_000);
    expect(sisaUangBebas(setup)).toBe(2_250_000);
    expect(jumlahTanggungan(setup)).toBe(3);
    expect(kebutuhanPokokModel(setup)).toBe(4_250_000);
  });

  it('mengklasifikasikan kondisi keuangan sesuai ambang batas', () => {
    // Data seed: biaya tetap 5,5jt dari 8jt = 68,75% -> aman.
    expect(
      classifyFinanceCondition(
        normalizeFinanceSetup({ gaji: 8_000_000, kebutuhan: 4_000_000, cicilan: 1_500_000 }),
      ),
    ).toBe('aman');
    // 75% -> cukup.
    expect(
      classifyFinanceCondition(
        normalizeFinanceSetup({ gaji: 4_000_000, kebutuhan: 2_500_000, cicilan: 500_000 }),
      ),
    ).toBe('cukup');
    // 95% dengan cicilan kecil -> kritis.
    expect(
      classifyFinanceCondition(
        normalizeFinanceSetup({ gaji: 4_000_000, kebutuhan: 3_400_000, cicilan: 400_000 }),
      ),
    ).toBe('kritis');
    // Cicilan 50% dari pemasukan -> overleveraged.
    expect(
      classifyFinanceCondition(
        normalizeFinanceSetup({ gaji: 4_000_000, kebutuhan: 1_000_000, cicilan: 2_000_000 }),
      ),
    ).toBe('overleveraged');
    // Pengeluaran tetap melebihi pemasukan -> overleveraged.
    expect(
      classifyFinanceCondition(
        normalizeFinanceSetup({ gaji: 3_000_000, kebutuhan: 3_500_000, cicilan: 0 }),
      ),
    ).toBe('overleveraged');
    expect(
      classifyFinanceCondition(
        normalizeFinanceSetup({ gaji: 0, kebutuhan: 0, cicilan: 0 }),
      ),
    ).toBe('kritis');
  });

  it('menentukan porsi Sekunder menurut kondisi', () => {
    expect(sekunderShareFor('aman')).toBe(70);
    expect(sekunderShareFor('cukup')).toBe(75);
    expect(sekunderShareFor('kritis')).toBe(85);
    expect(sekunderShareFor('overleveraged')).toBe(90);
  });

  it('menyusun rekomendasi porsi + insight', () => {
    const rec = buildRecommendation({
      gaji: 8_000_000,
      kebutuhan: 4_000_000,
      cicilan: 1_500_000,
    });
    expect(rec.condition).toBe('aman');
    expect(rec.sekunderPercent).toBe(70);
    expect(rec.tersierPercent).toBe(30);
    expect(rec.source).toBe('default-rule');
    expect(rec.insight.headline).toBe('Keuanganmu cukup sehat');
    expect(rec.insight.summary).toContain('Rp 8.000.000');
    expect(rec.insight.summary).toContain('Rp 5.500.000');
    expect(rec.insight.summary).toContain('Rp 2.500.000');
    expect(rec.insight.actions[0]).toContain('Pertahankan pola ini');
  });

  it('menambah saran saat cicilan, tagihan, sewa, atau tanggungan memberatkan', () => {
    const insight = buildFinancialInsight({
      gaji: 10_000_000,
      kebutuhan: 3_000_000,
      cicilan: 3_500_000,
      tagihanLain: 2_000_000,
      housing: 'sewa',
      anggota: 3,
    });
    const actions = insight.actions.join('\n');
    expect(insight.condition).toBe('cukup');
    expect(actions).toContain('Cicilan 35% dari pemasukan');
    expect(actions).toContain('Tagihan rutin 20% dari pemasukan');
    expect(actions).toContain('tempat tinggal masih sewa/kontrak');
    expect(actions).toContain('Dengan 2 tanggungan');
  });

  it('menyusun tampilan pengaturan + angka turunannya', () => {
    const view = buildFinanceSetupView(
      { gaji: 8_000_000, kebutuhan: 4_000_000, cicilan: 1_500_000 },
      70,
    );
    expect(view.pengeluaranTetap).toBe(5_500_000);
    expect(view.sisa).toBe(2_500_000);
    expect(view.tanggungan).toBe(0);
    expect(view.kebutuhanPokokModel).toBe(4_000_000);
    expect(view.housingLabel).toBe('Rumah sendiri');
    expect(view.housingModelValue).toBe('Milik Sendiri');
    expect(view.sekunderPercent).toBe(70);
    expect(view.tersierPercent).toBe(30);
    expect(view.validForModel).toBe(true);

    const zeroShare = buildFinanceSetupView(
      { gaji: 8_000_000, kebutuhan: 4_000_000, cicilan: 1_500_000 },
      0,
    );
    expect(zeroShare.tersierPercent).toBe(0);

    const invalid = buildFinanceSetupView(
      { gaji: 2_000_000, kebutuhan: 2_000_000, cicilan: 500_000, anggota: 1, anakSekolah: 1 },
      70,
    );
    expect(invalid.sisa).toBe(-500_000);
    expect(invalid.validForModel).toBe(false);
  });
});
