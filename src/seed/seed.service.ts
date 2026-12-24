import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import bcrypt from 'bcryptjs';
import { DataSource, Repository } from 'typeorm';
import { buildFamilyName } from '../auth/auth.service.js';
import { User } from '../auth/entities/user.entity.js';
import type { FamilyRole } from '../common/interfaces/auth-user.interface.js';
import {
  firstDayMonthsAgo,
  toIsoDate,
  todayParts,
  type DateParts,
} from '../common/utils/date-only.js';
import type { Kategori } from '../domain/classification.js';
import {
  planDeadline,
  type PlanGoal,
} from '../domain/plan.js';
import { FamilyMember } from '../families/entities/family-member.entity.js';
import { Family } from '../families/entities/family.entity.js';
import { FinanceSetup } from '../finance/entities/finance-setup.entity.js';
import { PlanDeposit } from '../plans/entities/plan-deposit.entity.js';
import { Plan } from '../plans/entities/plan.entity.js';
import { Transaction } from '../transactions/entities/transaction.entity.js';

export const SEED_PASSWORD = 'Keluarga123';

export interface SeedResult {
  seeded: boolean;
  message: string;
}

interface SeedUser {
  key: 'ilyas' | 'siti' | 'andi';
  name: string;
  email: string;
}

interface SeedTransaction {
  name: string;
  amount: number;
  kategori: Kategori;
  /** n hari sebelum hari ini (dibatasi tanggal 1 bila melewati awal bulan). */
  ago: number;
  author: SeedUser['key'];
  personal: boolean;
}

interface SeedPlan {
  goal: PlanGoal;
  name: string;
  targetAmount: number;
  years: number;
  /** Tanggal mulai = tanggal 1, sekian bulan lalu. */
  startMonthsAgo: number;
  /** Jumlah setoran bulanan (bulan lalu, tanpa setoran bulan berjalan). */
  depositMonths: number;
  depositAmount: number;
}

const SEED_USERS: readonly SeedUser[] = [
  { key: 'ilyas', name: 'Ilyas', email: 'ilyas@gmail.com' },
  { key: 'siti', name: 'Siti Santoso', email: 'siti.santoso@example.com' },
  { key: 'andi', name: 'Andi Santoso', email: 'gusti@gmail.com' },
];

/** Urutan dari yang terlama ke terbaru (createdAt naik). */
const SEED_TRANSACTIONS: readonly SeedTransaction[] = [
  // Transaksi pribadi Anak (Andi): terpakai Rp450.000 dari jatah Rp1.000.000.
  { name: 'Transport kampus', amount: 312_000, kategori: 'primer', ago: 3, author: 'andi', personal: true },
  { name: 'Buku kuliah', amount: 85_000, kategori: 'primer', ago: 2, author: 'andi', personal: true },
  { name: 'Boba', amount: 28_000, kategori: 'sekunder', ago: 1, author: 'andi', personal: true },
  { name: 'Makan siang', amount: 25_000, kategori: 'primer', ago: 0, author: 'andi', personal: true },
  // Transaksi keluarga: Primer 2.400.000, Sekunder 650.000, Tersier 400.000.
  { name: 'Bensin', amount: 400_000, kategori: 'primer', ago: 9, author: 'ilyas', personal: false },
  { name: 'Jajan anak', amount: 198_000, kategori: 'sekunder', ago: 8, author: 'siti', personal: false },
  { name: 'Parfum', amount: 400_000, kategori: 'tersier', ago: 7, author: 'siti', personal: false },
  { name: 'Transportasi', amount: 515_000, kategori: 'primer', ago: 6, author: 'ilyas', personal: false },
  { name: 'Langganan streaming', amount: 54_000, kategori: 'sekunder', ago: 5, author: 'siti', personal: false },
  { name: 'Makan di luar', amount: 350_000, kategori: 'sekunder', ago: 4, author: 'ilyas', personal: false },
  { name: 'Belanja bulanan', amount: 1_100_000, kategori: 'primer', ago: 3, author: 'siti', personal: false },
  { name: 'Token listrik', amount: 200_000, kategori: 'primer', ago: 2, author: 'siti', personal: false },
  { name: 'Kopi kafe', amount: 48_000, kategori: 'sekunder', ago: 1, author: 'ilyas', personal: false },
  { name: 'Beras dan minyak', amount: 185_000, kategori: 'primer', ago: 0, author: 'siti', personal: false },
];

/**
 * Tiga rencana contoh. Total kebutuhan bulanan = 350.000 + 400.000 + 250.000
 * = Rp1.000.000, sehingga batas belanja keluarga = 2.500.000 - 1.000.000
 * = Rp1.500.000 dan pemakaian keluarga 1.050.000 = 70% (Waspada).
 */
const SEED_PLANS: readonly SeedPlan[] = [
  {
    goal: 'pendidikan',
    name: 'Kuliah Anak',
    targetAmount: 38_000_000,
    years: 10,
    startMonthsAgo: 40,
    depositMonths: 40,
    depositAmount: 250_000,
  },
  {
    goal: 'darurat',
    name: 'Dana Darurat',
    targetAmount: 18_000_000,
    years: 2,
    startMonthsAgo: 6,
    depositMonths: 6,
    depositAmount: 1_800_000,
  },
  {
    goal: 'liburan',
    name: 'Liburan Keluarga',
    targetAmount: 9_000_000,
    years: 1,
    startMonthsAgo: 6,
    depositMonths: 6,
    depositAmount: 1_250_000,
  },
];

/** Tanggal transaksi contoh: hari ini dikurangi `ago`, minimal tanggal 1. */
function seedTransactionDate(today: DateParts, ago: number): string {
  return toIsoDate({
    year: today.year,
    month: today.month,
    day: today.day > ago ? today.day - ago : 1,
  });
}

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SeedService.name);

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.configService.get<boolean>('SEED_ON_START') !== true) return;
    try {
      const result = await this.seedIfEmpty();
      this.logger.log(result.message);
    } catch (error) {
      this.logger.error(
        'Seed data awal gagal',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Isi data contoh (akun Ilyas, Siti, Andi beserta keluarga, Plan, dan
   * transaksi) hanya jika tabel pengguna masih kosong. Aman dipanggil berulang.
   */
  async seedIfEmpty(): Promise<SeedResult> {
    const existing = await this.users.count();
    if (existing > 0) {
      return {
        seeded: false,
        message: `Seed dilewati: sudah ada ${existing} pengguna di database.`,
      };
    }

    const passwordHash = await bcrypt.hash(SEED_PASSWORD, 10);
    const today = todayParts();
    const baseTime = Date.now() - 60_000;

    await this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const familyRepo = manager.getRepository(Family);
      const memberRepo = manager.getRepository(FamilyMember);
      const setupRepo = manager.getRepository(FinanceSetup);
      const planRepo = manager.getRepository(Plan);
      const depositRepo = manager.getRepository(PlanDeposit);
      const txRepo = manager.getRepository(Transaction);

      // 1) Pengguna + keluarga pribadi masing-masing.
      const savedUsers = {} as Record<SeedUser['key'], User>;
      const ownFamilies = {} as Record<SeedUser['key'], Family>;
      for (const seed of SEED_USERS) {
        const user = await userRepo.save(
          userRepo.create({
            name: seed.name,
            email: seed.email,
            passwordHash,
            setupDone: false,
            activeFamilyId: null,
          }),
        );
        const family = await familyRepo.save(
          familyRepo.create({
            name: buildFamilyName(seed.name),
            ownerId: user.id,
          }),
        );
        savedUsers[seed.key] = user;
        ownFamilies[seed.key] = family;
      }

      const ilyas = savedUsers.ilyas;
      const mainFamily = ownFamilies.ilyas;

      // 2) Ilyas = Kepala Keluarga; Siti (Pasangan) & Andi (Anak) bergabung
      //    ke keluarga Ilyas. Keluarga pribadi Siti & Andi tetap ada tanpa anggota.
      const joinRole: Record<SeedUser['key'], FamilyRole | null> = {
        ilyas: 'kepala',
        siti: 'pasangan',
        andi: 'anak',
      };
      // Waktu bergabung dibuat berurutan agar urutan anggota deterministik.
      const joinOffsetDays: Record<SeedUser['key'], number> = {
        ilyas: 3,
        siti: 2,
        andi: 1,
      };
      for (const seed of SEED_USERS) {
        const user = savedUsers[seed.key];
        await memberRepo.save(
          memberRepo.create({
            familyId: mainFamily.id,
            userId: user.id,
            role: joinRole[seed.key]!,
            allowance: seed.key === 'andi' ? 1_000_000 : 0,
            joinedAt: new Date(
              baseTime - joinOffsetDays[seed.key] * 24 * 60 * 60 * 1000,
            ),
          }),
        );
        user.activeFamilyId = mainFamily.id;
        user.setupDone = seed.key === 'ilyas';
        await userRepo.save(user);
      }

      // 3) Pengaturan Keuangan keluarga Ilyas:
      //    sisa = 8.000.000 - 4.000.000 - 1.500.000 = 2.500.000.
      await setupRepo.save(
        setupRepo.create({
          familyId: mainFamily.id,
          gaji: 8_000_000,
          kebutuhan: 4_000_000,
          cicilan: 1_500_000,
          tabungan: 0,
          tagihanLain: 0,
          housing: 'milikSendiri',
          anggota: 1,
          anakSekolah: 0,
          sekunderPercent: 70,
          updatedById: ilyas.id,
        }),
      );

      // 4) Plan Masa Depan + setoran bulanan (mulai bulan lalu, tanpa bulan ini).
      for (const seed of SEED_PLANS) {
        const startDate = firstDayMonthsAgo(seed.startMonthsAgo, today);
        const plan = await planRepo.save(
          planRepo.create({
            familyId: mainFamily.id,
            goal: seed.goal,
            name: seed.name,
            targetAmount: seed.targetAmount,
            years: seed.years,
            startDate,
            deadline: planDeadline(startDate, seed.years),
            createdById: ilyas.id,
          }),
        );
        const deposits = [];
        for (let monthsAgo = seed.depositMonths; monthsAgo >= 1; monthsAgo--) {
          deposits.push(
            depositRepo.create({
              planId: plan.id,
              amount: seed.depositAmount,
              date: firstDayMonthsAgo(monthsAgo, today),
              note: 'Setoran bulanan',
            }),
          );
        }
        if (deposits.length > 0) {
          await depositRepo.save(deposits);
        }
      }

      // 5) Transaksi contoh: paling lama dulu dengan createdAt yang naik.
      const transactions = SEED_TRANSACTIONS.map((seed, index) =>
        txRepo.create({
          familyId: mainFamily.id,
          name: seed.name,
          amount: seed.amount,
          kategori: seed.kategori,
          date: seedTransactionDate(today, seed.ago),
          note: '',
          authorId: savedUsers[seed.author].id,
          isPersonal: seed.personal,
          createdAt: new Date(baseTime + index * 1000),
        }),
      );
      await txRepo.save(transactions);
    });

    return {
      seeded: true,
      message:
        'Seed selesai: 3 pengguna demo (password Keluarga123), 3 Plan, 14 transaksi.',
    };
  }
}
