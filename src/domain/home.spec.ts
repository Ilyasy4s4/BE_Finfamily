import { describe, expect, it } from 'vitest';
import { buildBudgetSnapshot, buildUsageSummary } from './budget.js';
import { buildChildAlert, buildChildTip, buildHomeTip } from './home.js';

const NOW = { year: 2026, month: 12, day: 22 } as const;

const SEED_BUDGET = buildBudgetSnapshot({
  baseSisa: 2_500_000,
  extra: 0,
  planAllocation: 1_000_000,
});

describe('domain/home', () => {
  it('menyusun tip beranda keluarga sesuai status pemakaian', () => {
    const summary = buildUsageSummary(1_050_000, 1_500_000);
    expect(
      buildHomeTip({
        isKepala: true,
        budget: SEED_BUDGET,
        summary,
        remaining: 450_000,
        now: NOW,
      }),
    ).toBe(
      'Tersisa Rp 450.000 untuk 10 hari ke depan (sekitar Rp 45.000 per hari). Disarankan rem jajan santai ya!',
    );

    const aman = buildUsageSummary(500_000, 1_500_000);
    expect(
      buildHomeTip({
        isKepala: false,
        budget: SEED_BUDGET,
        summary: aman,
        remaining: 1_000_000,
        now: NOW,
      }),
    ).toContain('Pengeluaran masih terkendali.');

    const merah = buildUsageSummary(1_400_000, 1_500_000);
    expect(
      buildHomeTip({
        isKepala: true,
        budget: SEED_BUDGET,
        summary: merah,
        remaining: 100_000,
        now: NOW,
      }),
    ).toContain('Batas hampir habis, rem belanja Sekunder dan Tersier.');

    const melebihi = buildUsageSummary(1_600_000, 1_500_000);
    expect(
      buildHomeTip({
        isKepala: true,
        budget: SEED_BUDGET,
        summary: melebihi,
        remaining: -100_000,
        now: NOW,
      }),
    ).toBe('Pengeluaran sudah melewati batas bulan ini. Tahan dulu belanja Sekunder dan Tersier.');
  });

  it('menyusun tip beranda keluarga saat alokasi Plan berlebih atau batas belum ada', () => {
    expect(
      buildHomeTip({
        isKepala: true,
        budget: buildBudgetSnapshot({ baseSisa: 1_000_000, extra: 0, planAllocation: 1_200_000 }),
        summary: buildUsageSummary(0, 0),
        remaining: 0,
        now: NOW,
      }),
    ).toContain('Alokasi Plan melebihi uang bulanan');

    expect(
      buildHomeTip({
        isKepala: true,
        budget: buildBudgetSnapshot({ baseSisa: 0, extra: 0, planAllocation: 0 }),
        summary: buildUsageSummary(0, 0),
        remaining: 0,
        now: NOW,
      }),
    ).toBe('Batas belanja belum ada. Lengkapi Pengaturan Keuangan dulu.');

    expect(
      buildHomeTip({
        isKepala: false,
        budget: buildBudgetSnapshot({ baseSisa: 0, extra: 0, planAllocation: 0 }),
        summary: buildUsageSummary(0, 0),
        remaining: 0,
        now: NOW,
      }),
    ).toBe(
      'Batas belanja belum ada. Minta Kepala Keluarga melengkapi Pengaturan Keuangan.',
    );
  });

  it('menyusun tip & kotak peringatan beranda Anak', () => {
    expect(
      buildChildTip(buildUsageSummary(450_000, 1_000_000), 550_000, NOW),
    ).toBe(
      'Tersisa Rp 550.000 untuk 10 hari ke depan (sekitar Rp 55.000 per hari). Pengeluaranmu masih aman.',
    );
    expect(
      buildChildTip(buildUsageSummary(750_000, 1_000_000), 250_000, NOW),
    ).toContain('Mulai kurangi jajan ya.');
    expect(
      buildChildTip(buildUsageSummary(1_100_000, 1_000_000), -100_000, NOW),
    ).toBeNull();
    expect(buildChildTip(buildUsageSummary(0, 0), 0, NOW)).toBeNull();

    expect(buildChildAlert(buildUsageSummary(0, 0), false)).toEqual({
      level: 'info',
      status: null,
      label: null,
      message: 'Jatah belum ditetapkan oleh Kepala Keluarga.',
    });
    expect(buildChildAlert(buildUsageSummary(450_000, 1_000_000), true)).toBeNull();
    expect(buildChildAlert(buildUsageSummary(750_000, 1_000_000), true)).toMatchObject({
      level: 'warning',
      status: 'waspada',
      label: 'Waspada 70%',
    });
    expect(buildChildAlert(buildUsageSummary(920_000, 1_000_000), true)).toMatchObject({
      level: 'danger',
      status: 'merah',
      label: 'Merah 90%',
    });
    expect(buildChildAlert(buildUsageSummary(1_100_000, 1_000_000), true)).toMatchObject({
      level: 'danger',
      status: 'melebihi',
      message: 'Pengeluaranmu sudah melewati jatah bulan ini.',
    });
  });
});
