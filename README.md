# FinFamily API

Backend REST API untuk aplikasi **FinFamily** (proyek Capstone). Dibangun dengan
**NestJS 12 + TypeScript (ESM) + PostgreSQL + TypeORM**, `ValidationPipe` ketat,
envelope respons seragam, filter error global, middleware log HTTP, validasi
environment dengan Joi, Swagger, dan seed data contoh.

Semua fitur aplikasi Flutter FinFamily dilayani oleh API ini: autentikasi &
profil, keluarga/peran/undangan, Pengaturan Keuangan, transaksi (keluarga &
pribadi Anak), pemasukan tambahan, Plan Masa Depan beserta setorannya, analisis
& beranda, notifikasi, scan struk (OCR/mode demo/manual), umpan balik pengguna
beserta panel admin, dan helper AI berbasis aturan.

---

## 1. Prasyarat

- **Node.js 20+** (diuji dengan Node 24.11.1) dan npm
- **Docker Desktop** (untuk PostgreSQL) atau PostgreSQL lokal
- Port yang dipakai: **3000** (API) dan **5434** (PostgreSQL di host)

## 2. Menjalankan

```bash
# 1) Nyalakan PostgreSQL (container finfamily_postgres_container, port host 5434)
docker compose up -d

# 2) Install dependency
npm install

# 3) Salin & sesuaikan environment (jika .env belum ada)
cp .env.example .env      # PowerShell: Copy-Item .env.example .env

# 4) Jalankan mode development (auto reload + sinkronisasi skema + seed)
npm run start:dev
```

Alternatif container untuk API (opsional, butuh PostgreSQL berjalan):

```bash
docker build -t finfamily-api .
docker run --rm -p 3000:3000 --env-file .env finfamily-api
```

Alamat penting:

| Alamat | Keterangan |
| --- | --- |
| `http://localhost:3000/api/v1` | Base URL API |
| `http://localhost:3000/api/v1/health` | Cek kesehatan + koneksi database |
| `http://localhost:3000/docs` | Swagger UI (jika `SWAGGER_ENABLED=true`) |

### Script npm

| Script | Fungsi |
| --- | --- |
| `npm run build` | Kompilasi TypeScript ke `dist/` |
| `npm run start` | Jalankan sekali (`nest start`) |
| `npm run start:dev` | Development + watch |
| `npm run start:prod` | Jalankan hasil build (`node dist/main`) |
| `npm run seed` | Isi data contoh jika tabel `users` masih kosong |
| `npm test` | Unit test domain (Vitest, tanpa database) |
| `npm run test:e2e` | E2E test lengkap terhadap PostgreSQL test |
| `npm run lint` | Lint dengan oxlint (`src/` dan `test/`) |
| `npm run format` | Rapikan format dengan Prettier |

## 3. Environment (`.env`)

Validasi env dilakukan Joi saat aplikasi start (gagal cepat bila salah).

| Variabel | Default / contoh | Keterangan |
| --- | --- | --- |
| `PORT` | `3000` | Port HTTP API |
| `NODE_ENV` | `development` | `development` / `staging` / `production` / `test` |
| `CORS_ORIGIN` | `*` | Origin yang diizinkan, pisahkan dengan koma; `*` = semua |
| `API_PREFIX` | `api/v1` | Prefix global semua endpoint |
| `DB_HOST` | `localhost` | Host PostgreSQL |
| `DB_PORT` | `5434` | Samakan dengan `docker-compose.yml` (`5434:5432`) |
| `DB_USERNAME` | `postgres` | User database |
| `DB_PASSWORD` | `supersecretpassword` | Password database |
| `DB_DATABASE` | `finfamily_db` | Nama database |
| `DB_SYNCHRONIZE` | (kosong) | Kosong = `true` hanya saat `development`; production sebaiknya `false` |
| `JWT_SECRET` | minimal 32 karakter | Kunci tanda tangan JWT |
| `JWT_EXPIRES_IN` | `7d` | Masa berlaku token |
| `GOOGLE_WEB_CLIENT_ID` | (wajib) | Web OAuth Client ID untuk verifikasi `idToken` login Google; samakan dengan `config/dev.json` Flutter |
| `SEED_ON_START` | `true` | Isi data contoh saat aplikasi start bila DB kosong |
| `ADMIN_API_KEY` | `finfamily-admin-dev-key` | Kunci header `x-admin-key` untuk endpoint admin |
| `OCR_SERVICE_URL` | (kosong) | URL layanan OCR struk; kosong = upload foto membalas `503`. Contoh dev: `http://127.0.0.1:5001/ocr` (lihat `../OCR/README.md`) |
| `OCR_TIMEOUT_MS` | `30000` | Timeout panggilan OCR (1000–120000 ms) |
| `SWAGGER_ENABLED` | `true` | Aktif/nonaktifkan Swagger di `/docs` |

## 4. Akun & data contoh (seed)

Seed berjalan otomatis saat start (`SEED_ON_START=true`) atau lewat
`npm run seed`, hanya jika tabel `users` masih kosong.

| Peran | Nama | Email | Password |
| --- | --- | --- | --- |
| Kepala Keluarga | Ilyas | `ilyas@gmail.com` | `Keluarga123` |
| Pasangan | Siti Santoso | `siti.santoso@example.com` | `Keluarga123` |
| Anak (jatah Rp 1.000.000) | Andi Santoso | `gusti@gmail.com` | `Keluarga123` |

Data yang dibuat:

- Keluarga **Keluarga Ilyas** (`spaceId` = email Kepala Keluarga) berisi 3 anggota.
- Pengaturan Keuangan: gaji 8.000.000; kebutuhan 4.000.000; cicilan 1.500.000;
  tabungan/tagihan lain 0; `milikSendiri`; 1 anggota; `sekunderPercent` 70.
  → pengeluaran tetap 5.500.000; sisa 2.500.000; alokasi Plan 1.000.000;
  batas belanja 1.500.000.
- 3 Plan Masa Depan: **Liburan Keluarga** (tujuan `liburan`), **Dana Darurat**
  (`darurat`), **Kuliah Anak** (`pendidikan`) beserta setoran bulanan.
- 10 transaksi keluarga (6 dicatat Siti) + 4 transaksi pribadi Andi.
- Pemakaian batas belanja bulan berjalan: 1.050.000 dari 1.500.000 (70%,
  `waspada`), sisa 450.000.
- Notifikasi tidak disimpan sebagai baris data; dihitung dari kondisi keuangan
  saat ini. Yang disimpan hanya status "sudah dibaca"
  (`notification_reads`).

Tanggal transaksi seed relatif terhadap hari ini, sehingga angka bulan berjalan
selalu konsisten kapan pun seed dijalankan. Bulan lain (mis. `?month=2025-01`)
memakai alokasi Plan bulan tersebut.

## 5. Format respons & error

Sukses (dibungkus `TransformResponseInterceptor`):

```json
{
  "success": true,
  "message": "Berhasil",
  "statusCode": 200,
  "data": {}
}
```

Error (ditangani `AllExceptionsFilter`):

```json
{
  "success": false,
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Nama barang wajib diisi",
  "path": "/api/v1/transactions",
  "timestamp": "2026-12-23T03:00:00.000Z"
}
```

- `message` bisa berupa string atau array pesan validasi.
- `ValidationPipe` global memakai `whitelist: true`, `forbidNonWhitelisted: true`,
  `transform: true`: field asing ditolak (`property <nama> should not exist`)
  dan tipe dikonversi sesuai DTO.
- Upload melebihi 10MB → `413` `Ukuran file terlalu besar (maksimal 10MB)`.
- ID yang bukan UUID pada route `:id` → `404` `<param> tidak ditemukan`.

## 6. Autentikasi, peran, dan ruang aktif

- **JWT Bearer** (`Authorization: Bearer <accessToken>`). Tanpa token → `401`
  `Token autentikasi wajib dikirim`.
- Setiap pengguna selalu punya **ruang pribadi** (keluarga sendiri, peran
  `kepala`). Saat bergabung ke keluarga lain lewat undangan, `familyId` aktif
  berpindah ke keluarga tersebut (jika belum pernah onboarding, `setupDone`
  menjadi `true`). Keluar/dikeluarkan mengembalikan pengguna ke ruang pribadinya
  sebagai `kepala` dengan jatah 0. Data keluarga lama tidak dihapus/dicampur.
- `spaceId` = email Kepala Keluarga dari keluarga aktif.
- Field `permissions` pada objek pengguna dihitung dari peran:

| Permission | kepala | pasangan | anak |
| --- | :-: | :-: | :-: |
| `manageFamily` | ✅ | – | – |
| `editFinanceSetup` | ✅ | – | – |
| `viewFamilyFinance` | ✅ | ✅ | – |
| `manageIncomes` | ✅ | ✅ | – |
| `managePlans` | ✅ | ✅ | – |
| `recordFamilyTransaction` | ✅ | ✅ | – |
| `recordPersonalTransaction` | – | – | ✅ |
| `monitorChildren` | ✅ | – | – |
| `viewChildReports` | ✅ | ✅ | – |
| `viewNotifications` | ✅ | ✅ | – |

Pesan penolakan peran: `Akses ditolak. Fitur ini hanya untuk <peran>.` dengan
label `Kepala Keluarga`, `Pasangan`, `Anak`, atau `Kepala Keluarga / Pasangan`.

- **Transaksi pribadi** hanya dimiliki Anak: dibuat otomatis saat Anak mencatat
  transaksi, tidak dihitung ke keuangan keluarga, hanya dapat diubah/dihapus
  oleh pencatatnya (`Transaksi pribadi hanya dapat diubah oleh pencatatnya`).
- **Logout** bersifat stateless: endpoint mengembalikan `null`; klien membuang
  tokennya sendiri (token tetap valid sampai kedaluwarsa).
- Password di-hash dengan bcryptjs. Ganti password: `currentPassword` salah →
  `401 Password saat ini salah`; password baru sama → `409`.

## 7. Ringkasan aturan keuangan

- `pengeluaranTetap = kebutuhan + cicilan + tabungan + tagihanLain`
- `baseSisa = gaji - pengeluaranTetap` (bisa negatif)
- `extra` = porsi `spendingAllocation` dari pemasukan tambahan bulan tersebut
  (bawaan saat mencatat pemasukan: seluruh nominal, jadi pemasukan langsung
  menambah sisa uang bebas belanja; pengguna bisa menyisihkan sebagian)
- `planAllocation` = jumlah `monthlyNeed` Plan yang `remaining > 0` pada bulan acuan
- `beforePlan = baseSisa + extra`; `unallocated = beforePlan - planAllocation`;
  `overAllocated = unallocated < 0`; `limit = max(0, unallocated)`
- `used` (keluarga) = total transaksi keluarga kategori **Sekunder + Tersier**
- Status pemakaian: `< 70%` `aman` (Aman), `≥ 70%` `waspada` (Waspada 70%),
  `≥ 90%` `merah` (Merah 90%), `≥ 100%` `melebihi` (Melebihi 100%)
- Anak: `used` = total transaksi pribadi semua kategori; `needs` = Primer;
  `wants` = Sekunder + Tersier; jatah `0` dianggap belum ditetapkan
  (`hasJatah: false`).
- Plan: `saved` = jumlah setoran, `remaining = max(0, targetAmount - saved)`,
  `monthlySaving = ceil(targetAmount / (years * 12))`,
  `monthlyNeed` = kebutuhan per bulan menuju tenggat pada bulan acuan,
  `available = beforePlan - (planAllocation - monthlyNeed)`,
  `yearsNeeded = available > 0 ? ceil(remaining / (available * 12)) : null`.
  Saran (`savingAdvice`) dihitung dari sisa belum teralokasi; `advice` pada Plan
  terisi bila uang tersedia tidak cukup.
- Notifikasi dihitung dari kondisi bulan acuan: kondisi overleveraged
  (`fixed-<bulan>`), batas belanja (`budget-<bulan>-<persen>`), aman
  (`safe-<bulan>`), Plan belum tercapai (`plan-<id>`), dan pengaturan kosong
  (`empty-<bulan>`).
- Klasifikasi kategori & sentimen memakai aturan kata kunci di
  `src/domain/classification.ts` (mis. `beras` → primer, `kopi`/`jajan` →
  sekunder, `emas`/`parfum` → tersier; default sekunder).

## 8. Daftar endpoint

Semua path di bawah ini relatif terhadap `/api/v1`. Kolom **Akses**: `Publik`,
`Semua` (semua peran login), `Kepala`, `Kepala/Pasangan`, `Anak`, atau
`x-admin-key`.

### Status

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/` | Publik | Info layanan, prefix, lokasi docs & health |
| GET | `/health` | Publik | Status layanan + koneksi database |

### Auth (`/auth`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| POST | `/register` | Publik | Body `{name,email,password}` → `201` token + user + ruang pribadi |
| POST | `/login` | Publik | Body `{email,password}` → `200` `{accessToken,user}` |
| GET | `/me` | Semua | Profil, peran, ruang aktif, jatah, `permissions` |
| PATCH | `/me` | Semua | Ubah nama tampilan `{name}` |
| POST | `/change-password` | Semua | `{currentPassword,newPassword}` → `200` |
| POST | `/logout` | Semua | `200` `data: null` (stateless) |

### Keluarga & undangan

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/families/me` | Semua | Detail keluarga aktif + daftar anggota |
| PATCH | `/families/me` | Kepala | Ganti nama keluarga `{name}` |
| GET | `/families/me/members` | Semua | Array anggota (Kepala dulu, lalu urutan bergabung) |
| PATCH | `/families/me/members/:id/role` | Kepala | `{role: 'pasangan'\|'anak'}`; ganti peran mereset jatah ke 0 |
| PATCH | `/families/me/members/:id/allowance` | Kepala | `{allowance}` hanya untuk anggota berperan Anak |
| DELETE | `/families/me/members/:id` | Kepala | Keluarkan anggota (bukan Kepala Keluarga) |
| POST | `/families/leave` | Semua | Keluar dari keluarga (Kepala → `400`) → `AuthUser` |
| POST | `/families/invites` | Kepala | Buat kode `{role?: 'pasangan'\|'anak'}` → `201`; kode `SMART-XXXXX`, berlaku 7 hari |
| GET | `/families/invites` | Kepala | Daftar undangan keluarga (terbaru dulu) + `status` `active/used/expired` |
| DELETE | `/families/invites/:id` | Kepala | Cabut undangan (sudah dipakai → `409`) |
| GET | `/invites/:code` | Semua | Pratinjau undangan, selalu `200` `{valid,reason,message,...}` |
| POST | `/invites/:code/join` | Semua | Gabung keluarga → `200` `{joined,role,roleLabel,familyId,familyName,ownerName,ownerEmail,user}` |

Catatan undangan:

- Kode dinormalisasi (`trim` + huruf besar). Pratinjau selalu `200` dengan
  `valid: false` dan alasan berurutan prioritas: `invalid` → `own_family` →
  `family_inactive` → `already_member` → `used` → `expired`.
- Join memakai transaksi + lock baris undangan; kegagalan: `404` kode tidak
  valid, `400` milik sendiri, `409` sudah tergabung / sudah dipakai / keluarga
  nonaktif, `410` kedaluwarsa.
- Join tidak menggabungkan atau menghapus data pribadi/keluarga lama.

### Pengaturan Keuangan (`/finance`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/finance/setup` | Kepala/Pasangan | Pengaturan keluarga + turunan; `null` bila belum diisi |
| PUT | `/finance/setup` | Kepala | Simpan pengaturan `{gaji, kebutuhan?, cicilan?, tabungan?, tagihanLain?, housing?, anggota?, anakSekolah?, sekunderPercent?}` |
| POST | `/finance/preview` | Kepala/Pasangan | Pratinjau `{setup, recommendation}` tanpa menyimpan |

`housing`: `milikSendiri` | `sewa` | `menumpang`; `anggota` 1–8;
`sekunderPercent` 0–100.

### Transaksi (`/transactions`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/transactions` | Semua | Query: `month`, `kategori`, `memberEmail`, `limit`, `offset` |
| GET | `/transactions/:id` | Semua | Detail transaksi dalam ruang keluarga |
| POST | `/transactions` | Semua | `{name, amount, kategori?, date?, note?}` → `201`; Anak otomatis transaksi pribadi |
| PATCH | `/transactions/:id` | Semua* | Ubah transaksi keluarga (Kepala/Pasangan) atau pribadi (pencatatnya) |
| DELETE | `/transactions/:id` | Semua* | Hapus transaksi keluarga (Kepala/Pasangan) atau pribadi (pencatatnya) |

- Tanpa `memberEmail`: hanya transaksi keluarga (transaksi pribadi Anak tidak
  ikut). `memberEmail=<email Anak>`: transaksi pribadi anggota tersebut.
  `memberEmail` anggota non-Anak → daftar kosong; bukan anggota → `404
  Anggota keluarga tidak ditemukan`. Anak selalu hanya melihat transaksi
  pribadinya.
- Kategori kosong diklasifikasi otomatis dari nama barang.

### Pemasukan Tambahan (`/incomes`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/incomes` | Kepala/Pasangan | Query `month` (opsional); daftar + total |
| GET | `/incomes/:id` | Kepala/Pasangan | Detail pemasukan |
| POST | `/incomes` | Kepala/Pasangan | `{amount, source, date?, note?, spendingAllocation?}` → `201` |
| PATCH | `/incomes/:id` | Kepala/Pasangan | Ubah sebagian/seluruh field |
| DELETE | `/incomes/:id` | Kepala/Pasangan | Hapus pemasukan |

`source`: `gaji` | `freelance` | `bonus` | `beasiswa` | `lainnya`;
`spendingAllocation` = porsi pemasukan yang menambah batas belanja bulan itu;
jika tidak dikirim saat `POST /incomes`, nilainya = `amount` (seluruh
pemasukan menambah saldo). Kirim `0` bila seluruhnya dianggap surplus.

### Plan Masa Depan (`/plans`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/plans` | Kepala/Pasangan | Query `month`; `{month,budget,usage,savingAdvice,items}` |
| GET | `/plans/saving-advice` | Kepala/Pasangan | `{month,budget,usage,savingAdvice}` tanpa daftar Plan |
| GET | `/plans/:id` | Kepala/Pasangan | Detail satu Plan (query `month`) |
| POST | `/plans` | Kepala/Pasangan | `{goal, name, targetAmount, years, startDate?}` → `201` |
| PATCH | `/plans/:id` | Kepala/Pasangan | Ubah field Plan |
| DELETE | `/plans/:id` | Kepala/Pasangan | Hapus Plan beserta setorannya |
| POST | `/plans/:id/deposits` | Kepala/Pasangan | Setor `{amount, date?, note?}` → `201`; tanggal ≤ hari ini |
| DELETE | `/plans/:id/deposits/:depositId` | Kepala/Pasangan | Hapus setoran → Plan terbaru |

`goal`: `pendidikan` | `rumah` | `pensiun` | `darurat` | `liburan` | `lainnya`;
`years` 1–50. Plan diurutkan tenggat terdekat; setoran diurutkan tanggal naik.

### Analisis (`/analysis`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/analysis/summary` | Kepala/Pasangan | Query `month`; total per kategori, porsi, status batas, per pencatat |
| GET | `/analysis/child` | Anak | Analisis jatah pribadi Anak yang login (query `month`) |
| GET | `/analysis/child/:email` | Kepala/Pasangan | Laporan analisis jatah seorang Anak |
| GET | `/analysis/children/:email/monitor` | Kepala | Pemantauan jatah & riwayat Anak (query `month`) |

### Beranda (`/dashboard`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/dashboard` | Kepala/Pasangan | Ringkasan bulan berjalan untuk keluarga |
| GET | `/dashboard/child` | Anak | Beranda Anak: jatah, pemakaian, peringatan, tip, transaksi terbaru |

### Notifikasi (`/notifications`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/notifications` | Kepala/Pasangan | Query `month`; `{month, items, unreadCount, total}` |
| POST | `/notifications/:id/read` | Kepala/Pasangan | Tandai satu dibaca (idempoten) |
| POST | `/notifications/read-all` | Kepala/Pasangan | Body `{month?, ids?}`; tanpa `ids` = semua bulan itu |

Format `id` notifikasi: `fixed-YYYY-MM`, `budget-YYYY-MM-<persen>`,
`safe-YYYY-MM`, `empty-YYYY-MM`, `plan-<uuid rencana>`. Status baca berlaku
per keluarga; id `plan-<uuid>` tidak memuat bulan sehingga berlaku lintas bulan.

### Scan Struk (`/receipts`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| POST | `/receipts/scan` | Semua | `200`; lihat pilihan input di bawah |
| POST | `/receipts/save` | Semua | `201`; `{idempotencyKey, items, date?}` → transaksi |

Pilihan input `POST /receipts/scan` (pilih salah satu; bila kosong → `400
Kirim foto struk (field receipt), mode demo, atau daftar item`):

1. **Foto struk**: `multipart/form-data` dengan file pada field `receipt`
   (maks. 10MB) → diteruskan ke layanan OCR (`OCR_SERVICE_URL`).
   Bila `OCR_SERVICE_URL` kosong → `503
   Layanan OCR struk belum dikonfigurasi. Gunakan mode demo atau isi OCR_SERVICE_URL.`
2. **Mode demo**: JSON `{ "demo": true }` atau form field `demo=true` →
   contoh struk 4 barang, total Rp 125.000.
3. **Daftar manual**: JSON `{ "items": [{ "name", "price", "kategori"? }] }`
   (1–100 barang).

Hasil scan selalu berbentuk
`{source: 'demo'|'manual'|'ocr', items: [{name, price, kategori, kategoriLabel}], total, itemCount}`.

Aturan `save`:

- Satu barang menjadi satu transaksi dengan catatan `Dari scan struk`.
- Kepala/Pasangan → transaksi keluarga; Anak → transaksi pribadi (mengurangi
  jatah).
- Idempoten per `(keluarga, pengguna, idempotencyKey)`: permintaan ulang
  mengembalikan `duplicate: true` dengan transaksi yang sama.
- `date` tidak boleh melebihi hari ini.

### Kontrak layanan OCR struk (opsional, service Python terpisah)

Service siap pakai ada di `../OCR/ocr_service.py` (Flask, default port `5001`,
endpoint `POST /ocr` dan `GET /health`); panduan menjalankannya ada di
`../OCR/README.md`. Kontrak yang diharapkan backend:

- Method: `POST` ke `OCR_SERVICE_URL`, body `multipart/form-data` dengan field
  `receipt` berisi file gambar.
- Respons sukses: JSON berupa array barang, atau objek dengan daftar pada
  `items`, `data`, `data.items`, atau `result.items`.
- Field tiap barang yang dikenali: nama (`name` | `nama_barang` | `nama` |
  `item` | `title`), harga (`price` | `harga_total` | `total` | `amount` |
  `harga`) atau `harga_satuan`/`unit_price` × `qty`/`quantity`, serta
  `kategori` opsional (`primer`/`sekunder`/`tersier`; jika kosong
  diklasifikasi otomatis). Harga boleh angka atau teks seperti `"Rp 15.500"`.
- Item tidak valid dilewati; hasil dibatasi maksimal 100 barang.
- Pemetaan error: bukan 2xx / tidak ada barang valid → `422
  Struk tidak terbaca. Coba foto ulang dengan pencahayaan lebih baik.`;
  gagal koneksi/timeout → `502 Layanan OCR struk tidak dapat dihubungi. Coba
  lagi atau gunakan mode demo.`; respons bukan JSON → `502 Respons layanan OCR
  struk tidak valid (bukan JSON).`

### Umpan Balik (`/feedback`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| POST | `/feedback` | Semua | `{text, rating?}` → `201`; sentimen dianalisis otomatis |
| GET | `/feedback/me` | Semua | Riwayat umpan balik milik pengguna (terbaru dulu) |

`rating` opsional 1–5; `text` wajib 1–500 karakter.

### Admin - Umpan Balik (`/admin/feedback`)

Memakai header `x-admin-key: <ADMIN_API_KEY>` (bukan JWT). Tanpa/salah key →
`401 Admin key tidak valid`.

| Method | Path | Keterangan |
| --- | --- | --- |
| GET | `/admin/feedback/summary` | `{total, positif, netral, negatif, unlabeled, averageRating}` |
| GET | `/admin/feedback` | Query `limit` (1–200, default 50) & `offset` (≥ 0); terbaru dulu |
| GET | `/admin/feedback/export.csv` | Unduhan `feedback.csv`; kolom `id,rating,label,score,teks` |

CSV memakai label sentimen berbahasa Indonesia (`Positif`/`Netral`/`Negatif`),
skor 2 desimal, rating kosong bila tidak diisi, serta escape kutip ganda dan
baris baru.

### Helper AI berbasis aturan (`/ai`)

| Method | Path | Akses | Keterangan |
| --- | --- | --- | --- |
| POST | `/ai/category` | Semua | `{name}` → `{name, kategori, kategoriLabel}` |
| POST | `/ai/category/batch` | Semua | `{names}` (1–100) → `{total, items}` |
| POST | `/ai/recommendation` | Semua | Field Pengaturan Keuangan → `{condition, sekunderPercent, tersierPercent, source, insight}` |
| POST | `/ai/sentiment` | Semua | `{text}` → `{label, labelText, score}` |

## 9. Struktur project

```text
finfamily-api/
├─ docker-compose.yml        # PostgreSQL 16 (port host 5434)
├─ Dockerfile                # image API produksi (multi-stage, node:24-alpine)
├─ .env.example              # contoh environment
├─ src/
│  ├─ main.ts / app.setup.ts / app.module.ts / seed.ts
│  ├─ domain/                # logika bisnis murni (budget, plan, notifikasi, klasifikasi, dll.)
│  ├─ common/                # filter error, interceptor envelope, pipe, validators, utils
│  ├─ middleware/            # log setiap request HTTP
│  ├─ auth/                  # JWT, register/login, profil, password, guard peran/admin
│  ├─ families/              # keluarga, anggota, jatah, peran, undangan
│  ├─ finance/               # Pengaturan Keuangan + FinanceStateService (sumber angka bulanan)
│  ├─ transactions/          # transaksi keluarga & pribadi Anak
│  ├─ incomes/               # pemasukan tambahan
│  ├─ plans/                 # Plan Masa Depan + setoran + saran menabung
│  ├─ analysis/              # analisis keluarga, anak, pemantauan anak
│  ├─ dashboard/             # beranda keluarga & anak
│  ├─ notifications/         # notifikasi dinamis + status baca
│  ├─ receipts/              # scan struk (OCR/demo/manual) + simpan idempoten
│  ├─ feedback/              # umpan balik + panel admin + CSV
│  ├─ ai/                    # helper klasifikasi, rekomendasi, sentimen
│  └─ seed/                  # data contoh
└─ test/                     # e2e test (Vitest + supertest) + helper
```

## 10. Testing

### Unit test

```bash
npm test
```

Menjalankan 10 file unit test domain (`src/domain/*.spec.ts`), **52 test**, tanpa
database.

### E2E test

```bash
npm run test:e2e
```

- Membutuhkan PostgreSQL dari `docker compose up -d` (atau DB test sehat di
  `DB_HOST:DB_PORT`).
- Menggunakan database terpisah **`finfamily_test`** (dibuat otomatis bila belum
  ada; nama DB wajib mengandung kata `test`). Database development
  `finfamily_db` tidak disentuh.
- Env test diatur di `test/test-app.ts` (`DB_SYNCHRONIZE=true`,
  `SEED_ON_START=false`, `ADMIN_API_KEY=finfamily-test-admin-key`,
  `SWAGGER_ENABLED=false`, dll.).
- Setiap test mengosongkan seluruh tabel lalu menjalankan seed ulang sehingga
  deterministik. File test dijalankan berurutan (`fileParallelism: false`)
  karena memakai database yang sama.
- Cakupan (7 file, **154 test**):
  - `app.e2e-spec.ts` — status/health, envelope & validasi, auth, beranda, Pengaturan Keuangan
  - `analysis.e2e-spec.ts` — analisis keluarga/anak/pemantauan
  - `transactions-incomes.e2e-spec.ts` — transaksi, transaksi pribadi Anak, pemasukan tambahan
  - `plans-notifications-ai.e2e-spec.ts` — Plan & setoran, notifikasi, helper AI
  - `family-invites.e2e-spec.ts` — anggota, peran, jatah, keluarkan/keluar, undangan & join
  - `receipts-feedback.e2e-spec.ts` — scan demo/manual, simpan struk idempoten, umpan balik, admin & CSV
  - `receipts-ocr.e2e-spec.ts` — integrasi OCR memakai server HTTP tiruan lokal (variasi respons, error, timeout, batas 10MB)

Helper test ada di `test/api-client.ts`, `test/suite.ts`, dan `test/test-app.ts`.



