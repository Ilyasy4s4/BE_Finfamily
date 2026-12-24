export type FamilyRole = 'kepala' | 'pasangan' | 'anak';

export const FAMILY_ROLE_LABELS: Record<FamilyRole, string> = {
  kepala: 'Kepala Keluarga',
  pasangan: 'Pasangan',
  anak: 'Anak',
};

export interface UserPermissions {
  /** Undang anggota, ubah peran, atur jatah, keluarkan anggota, ganti nama keluarga. */
  manageFamily: boolean;
  /** Simpan / ubah Pengaturan Keuangan (ruang keluarga). */
  editFinanceSetup: boolean;
  /** Lihat pengaturan keuangan & analisis keuangan keluarga. */
  viewFamilyFinance: boolean;
  /** Tambah/ubah/hapus pemasukan tambahan & Plan beserta setorannya. */
  manageIncomes: boolean;
  managePlans: boolean;
  /** Catat transaksi keluarga (bukan pribadi Anak). */
  recordFamilyTransaction: boolean;
  /** Catat transaksi pribadi yang mengurangi jatah. */
  recordPersonalTransaction: boolean;
  /** Pantau jatah & riwayat transaksi Anak. */
  monitorChildren: boolean;
  /** Lihat laporan/analisis Anak. */
  viewChildReports: boolean;
  viewNotifications: boolean;
}

export function permissionsFor(role: FamilyRole): UserPermissions {
  if (role === 'kepala') {
    return {
      manageFamily: true,
      editFinanceSetup: true,
      viewFamilyFinance: true,
      manageIncomes: true,
      managePlans: true,
      recordFamilyTransaction: true,
      recordPersonalTransaction: false,
      monitorChildren: true,
      viewChildReports: true,
      viewNotifications: true,
    };
  }
  if (role === 'pasangan') {
    return {
      manageFamily: false,
      editFinanceSetup: false,
      viewFamilyFinance: true,
      manageIncomes: true,
      managePlans: true,
      recordFamilyTransaction: true,
      recordPersonalTransaction: false,
      monitorChildren: false,
      viewChildReports: true,
      viewNotifications: true,
    };
  }
  return {
    manageFamily: false,
    editFinanceSetup: false,
    viewFamilyFinance: false,
    manageIncomes: false,
    managePlans: false,
    recordFamilyTransaction: false,
    recordPersonalTransaction: true,
    monitorChildren: false,
    viewChildReports: false,
    viewNotifications: false,
  };
}

/**
 * Identitas pengguna yang sudah ditautkan ke ruang aktif (keluarga).
 * `familyId` = ruang tempat data keuangan sedang dibaca/ditulis
 * (ruang pribadi milik sendiri atau ruang Kepala Keluarga tempat bergabung).
 */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: FamilyRole;
  /** Ruang aktif (keluarga). */
  familyId: string;
  familyName: string;
  /** Email Kepala Keluarga pemilik ruang aktif (spaceId di Flutter). */
  spaceId: string;
  spaceOwnerName: string;
  /** Keluarga pribadi milik pengguna sendiri (selalu ada). */
  ownFamilyId: string;
  ownSpaceId: string;
  /** Jatah bulanan (hanya berarti untuk peran Anak). */
  allowance: number;
  /** true jika pengguna adalah Kepala Keluarga di ruang aktif. */
  isOwner: boolean;
  /** true jika sedang berada di keluarga orang lain atau keluarganya punya anggota lain. */
  isInFamily: boolean;
  /** Efektif: sudah pernah menyimpan pengaturan atau sedang bergabung di keluarga orang lain. */
  setupDone: boolean;
  permissions: UserPermissions;
}

export interface JwtPayload {
  sub: string;
  email: string;
}
