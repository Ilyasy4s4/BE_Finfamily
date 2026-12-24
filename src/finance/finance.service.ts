import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../auth/entities/user.entity.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import {
  buildFinanceSetupView,
  buildRecommendation,
  normalizeFinanceSetup,
  sisaUangBebas,
  type FinanceSetupValues,
  type FinanceSetupView,
  type Recommendation,
} from '../domain/finance.js';
import {
  FinanceSetupBaseDto,
  PreviewFinanceSetupDto,
  SaveFinanceSetupDto,
} from './dto/finance-setup.dto.js';
import { FinanceSetup } from './entities/finance-setup.entity.js';

export interface FinancePreviewResult {
  setup: FinanceSetupView;
  recommendation: Recommendation;
}

@Injectable()
export class FinanceService {
  constructor(
    @InjectRepository(FinanceSetup)
    private readonly setups: Repository<FinanceSetup>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  /** Validasi aturan bisnis yang tidak cukup di DTO. */
  private toValues(dto: FinanceSetupBaseDto): FinanceSetupValues {
    const tabungan = dto.tabungan ?? 0;
    if (tabungan !== 0) {
      throw new BadRequestException(
        'Tabungan tidak diisi di Pengaturan Keuangan. Menabung dikelola lewat Plan Masa Depan',
      );
    }
    const values = normalizeFinanceSetup({
      gaji: dto.gaji,
      kebutuhan: dto.kebutuhan ?? 0,
      cicilan: dto.cicilan ?? 0,
      tabungan: 0,
      tagihanLain: dto.tagihanLain ?? 0,
      housing: dto.housing ?? 'milikSendiri',
      anggota: dto.anggota ?? 1,
      anakSekolah: dto.anakSekolah ?? 0,
    });
    if (values.anakSekolah >= values.anggota) {
      throw new BadRequestException(
        'Jumlah anak sekolah harus lebih kecil dari jumlah anggota keluarga',
      );
    }
    return values;
  }

  /** Pengaturan Keuangan keluarga aktif; null jika belum pernah disimpan. */
  async getSetup(user: AuthUser): Promise<FinanceSetupView | null> {
    const row = await this.setups.findOneBy({ familyId: user.familyId });
    if (!row) return null;
    return buildFinanceSetupView(
      {
        gaji: row.gaji,
        kebutuhan: row.kebutuhan,
        cicilan: row.cicilan,
        tabungan: row.tabungan,
        tagihanLain: row.tagihanLain,
        housing: row.housing,
        anggota: row.anggota,
        anakSekolah: row.anakSekolah,
      },
      row.sekunderPercent,
    );
  }

  /** Hitung rekomendasi porsi Sekunder/Tersier + saran tanpa menyimpan. */
  preview(user: AuthUser, dto: PreviewFinanceSetupDto): FinancePreviewResult {
    void user;
    const values = this.toValues(dto);
    const recommendation = buildRecommendation(values);
    const percent =
      sisaUangBebas(values) > 0 ? recommendation.sekunderPercent : 0;
    return {
      setup: buildFinanceSetupView(values, percent),
      recommendation,
    };
  }

  /** Simpan Pengaturan Keuangan (hanya Kepala Keluarga). */
  async save(
    user: AuthUser,
    dto: SaveFinanceSetupDto,
  ): Promise<FinanceSetupView> {
    const values = this.toValues(dto);
    const recommendation = buildRecommendation(values);
    const sisa = sisaUangBebas(values);
    // Jika sisa <= 0, tidak ada yang bisa dibagi ke Sekunder/Tersier.
    const sekunderPercent =
      sisa > 0 ? (dto.sekunderPercent ?? recommendation.sekunderPercent) : 0;

    let row = await this.setups.findOneBy({ familyId: user.familyId });
    if (!row) {
      row = this.setups.create({ familyId: user.familyId });
    }
    row.gaji = values.gaji;
    row.kebutuhan = values.kebutuhan;
    row.cicilan = values.cicilan;
    row.tabungan = 0;
    row.tagihanLain = values.tagihanLain;
    row.housing = values.housing;
    row.anggota = values.anggota;
    row.anakSekolah = values.anakSekolah;
    row.sekunderPercent = sekunderPercent;
    row.updatedById = user.id;
    await this.setups.save(row);

    if (!user.setupDone) {
      await this.users.update({ id: user.id }, { setupDone: true });
    }

    return buildFinanceSetupView(values, sekunderPercent);
  }
}
