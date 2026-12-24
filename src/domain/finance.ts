import { formatRupiah } from '../common/utils/money.js';

export type HousingStatus = 'milikSendiri' | 'sewa' | 'menumpang';
export type FinancialCondition = 'aman' | 'cukup' | 'kritis' | 'overleveraged';

export const HOUSING_VALUES: readonly HousingStatus[] = [
  'milikSendiri',
  'sewa',
  'menumpang',
];

export const HOUSING_LABELS: Record<HousingStatus, string> = {
  milikSendiri: 'Rumah sendiri',
  sewa: 'Kontrak / sewa',
  menumpang: 'Menumpang',
};

/** Nilai kategori persis seperti dataset/model (kolom `status_rumah`). */
export const HOUSING_MODEL_VALUES: Record<HousingStatus, string> = {
  milikSendiri: 'Milik Sendiri',
  sewa: 'Sewa/Kontrak',
  menumpang: 'Menumpang',
};

export interface FinanceSetupInput {
  gaji: number;
  kebutuhan: number;
  cicilan: number;
  tabungan?: number;
  tagihanLain?: number;
  housing?: HousingStatus;
  anggota?: number;
  anakSekolah?: number;
}

/** Nilai Pengaturan Keuangan yang sudah dinormalisasi (field opsional terisi). */
export interface FinanceSetupValues {
  gaji: number;
  kebutuhan: number;
  cicilan: number;
  tabungan: number;
  tagihanLain: number;
  housing: HousingStatus;
  anggota: number;
  anakSekolah: number;
}

export interface FinancialInsight {
  condition: FinancialCondition;
  headline: string;
  summary: string;
  actions: string[];
  income: number;
  fixedCost: number;
  remaining: number;
  hasData: boolean;
}

export interface Recommendation {
  condition: FinancialCondition;
  sekunderPercent: number;
  tersierPercent: number;
  source: 'default-rule' | 'model';
  insight: FinancialInsight;
}

export function normalizeFinanceSetup(
  input: FinanceSetupInput,
): FinanceSetupValues {
  return {
    gaji: input.gaji,
    kebutuhan: input.kebutuhan,
    cicilan: input.cicilan,
    tabungan: input.tabungan ?? 0,
    tagihanLain: input.tagihanLain ?? 0,
    housing: input.housing ?? 'milikSendiri',
    anggota: input.anggota ?? 1,
    anakSekolah: input.anakSekolah ?? 0,
  };
}

/** kebutuhan + cicilan + tabungan + tagihan lain. */
export function pengeluaranTetap(setup: FinanceSetupValues): number {
  return (
    setup.kebutuhan + setup.cicilan + setup.tabungan + setup.tagihanLain
  );
}

/** Sisa uang bebas belanja = gaji - pengeluaran tetap (bisa negatif). */
export function sisaUangBebas(setup: FinanceSetupValues): number {
  return setup.gaji - pengeluaranTetap(setup);
}

/** Jumlah tanggungan selain pengguna sendiri. */
export function jumlahTanggungan(setup: FinanceSetupValues): number {
  return setup.anggota > 1 ? setup.anggota - 1 : 0;
}

/** Kebutuhan pokok versi model: kebutuhan + tagihan rutin. */
export function kebutuhanPokokModel(setup: FinanceSetupValues): number {
  return setup.kebutuhan + setup.tagihanLain;
}

export function classifyFinanceCondition(
  setup: FinanceSetupValues,
): FinancialCondition {
  const income = setup.gaji;
  const fixedCost = pengeluaranTetap(setup);
  const remaining = income - fixedCost;
  const debtRatio = income > 0 ? setup.cicilan / income : 0;
  const fixedRatio = income > 0 ? fixedCost / income : 1;

  if (income <= 0) return 'kritis';
  if (remaining < 0 || debtRatio > 0.4) return 'overleveraged';
  if (fixedRatio >= 0.9) return 'kritis';
  if (fixedRatio >= 0.7) return 'cukup';
  return 'aman';
}

/**
 * Porsi sisa uang untuk Sekunder. Semakin ketat kondisi keuangan, semakin
 * kecil porsi Tersier. Kelas kondisi tidak ditampilkan sebagai label di UI.
 */
export function sekunderShareFor(condition: FinancialCondition): number {
  switch (condition) {
    case 'aman':
      return 70;
    case 'cukup':
      return 75;
    case 'kritis':
      return 85;
    case 'overleveraged':
      return 90;
  }
}

function percentText(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** Mengolah data Pengaturan Keuangan menjadi saran yang bisa dibaca pengguna. */
export function buildFinancialInsight(
  input: FinanceSetupInput,
): FinancialInsight {
  const setup = normalizeFinanceSetup(input);
  const income = setup.gaji;
  const fixedCost = pengeluaranTetap(setup);
  const remaining = income - fixedCost;
  const debtRatio = income > 0 ? setup.cicilan / income : 0;
  const billRatio = income > 0 ? setup.tagihanLain / income : 0;
  const tanggungan = jumlahTanggungan(setup);
  const condition = classifyFinanceCondition(setup);

  const actions: string[] = [
    condition === 'aman'
      ? 'Pertahankan pola ini, lalu lanjutkan target tabungan dan rencana jangka panjang.'
      : condition === 'cukup'
        ? 'Pertahankan kebutuhan primer, lalu kurangi porsi Sekunder dan Tersier bulan ini.'
        : condition === 'kritis'
          ? 'Fokus kebutuhan primer dulu. Tunda belanja Sekunder dan Tersier sampai ada sisa yang aman.'
          : 'Fokus kebutuhan primer dan tunda komitmen baru sampai pengeluaran tetap lebih kecil dari pemasukan.',
  ];

  if (income <= 0) {
    actions.push(
      'Isi pemasukan atau uang saku bulan ini agar batas belanja bisa dihitung.',
    );
  }

  if (remaining < 0) {
    actions.push(
      `Pengeluaran tetap melebihi pemasukan ${formatRupiah(-remaining)}. ` +
        'Kurangi atau negosiasi tagihan tetap terlebih dahulu.',
    );
  }

  if (debtRatio > 0.3) {
    actions.push(
      `Cicilan ${percentText(debtRatio)} dari pemasukan. ` +
        'Targetkan total cicilan di bawah 30%.',
    );
  }

  if (billRatio > 0.15) {
    actions.push(
      `Tagihan rutin ${percentText(billRatio)} dari pemasukan. ` +
        'Audit langganan dan tagihan yang bisa ditunda.',
    );
  }

  if (setup.housing === 'sewa') {
    actions.push(
      'Karena tempat tinggal masih sewa/kontrak, sisihkan dana darurat ' +
        'minimal 3-6 bulan biaya tetap.',
    );
  } else if (setup.housing === 'menumpang') {
    actions.push(
      'Manfaatkan biaya tempat tinggal yang rendah untuk memperkuat ' +
        'tabungan dan dana darurat.',
    );
  }

  if (tanggungan > 0) {
    actions.push(
      `Dengan ${tanggungan} tanggungan, prioritaskan kebutuhan primer ` +
        'dan siapkan dana darurat keluarga.',
    );
  }

  const headline =
    condition === 'aman'
      ? 'Keuanganmu cukup sehat'
      : condition === 'cukup'
        ? 'Rapikan porsi belanja bulan ini'
        : condition === 'kritis'
          ? 'Fokus kebutuhan primer dulu'
          : 'Beban tetap perlu segera dikurangi';

  const summary =
    income <= 0
      ? 'Belum ada pemasukan yang bisa dihitung. Isi pemasukan atau uang saku bulan ini.'
      : `Pemasukan ${formatRupiah(income)} · biaya tetap ${formatRupiah(fixedCost)} · sisa ${formatRupiah(remaining)}.`;

  return {
    condition,
    headline,
    summary,
    actions,
    income,
    fixedCost,
    remaining,
    hasData: income > 0 || fixedCost > 0,
  };
}

/** Rekomendasi porsi Sekunder/Tersier + saran (pengganti layanan klasifikasi). */
export function buildRecommendation(input: FinanceSetupInput): Recommendation {
  const setup = normalizeFinanceSetup(input);
  const insight = buildFinancialInsight(setup);
  const condition = insight.condition;
  const sekunderPercent = sekunderShareFor(condition);
  return {
    condition,
    sekunderPercent,
    tersierPercent: 100 - sekunderPercent,
    source: 'default-rule',
    insight,
  };
}

export interface FinanceSetupView extends FinanceSetupValues {
  pengeluaranTetap: number;
  sisa: number;
  tanggungan: number;
  kebutuhanPokokModel: number;
  housingLabel: string;
  housingModelValue: string;
  sekunderPercent: number;
  tersierPercent: number;
  validForModel: boolean;
}

export function buildFinanceSetupView(
  input: FinanceSetupInput,
  sekunderPercent: number,
): FinanceSetupView {
  const setup = normalizeFinanceSetup(input);
  const sisa = sisaUangBebas(setup);
  return {
    ...setup,
    pengeluaranTetap: pengeluaranTetap(setup),
    sisa,
    tanggungan: jumlahTanggungan(setup),
    kebutuhanPokokModel: kebutuhanPokokModel(setup),
    housingLabel: HOUSING_LABELS[setup.housing],
    housingModelValue: HOUSING_MODEL_VALUES[setup.housing],
    sekunderPercent,
    tersierPercent: sekunderPercent > 0 ? 100 - sekunderPercent : 0,
    validForModel:
      setup.gaji > 0 &&
      sisa >= 0 &&
      setup.anggota >= 1 &&
      setup.anakSekolah < setup.anggota,
  };
}
