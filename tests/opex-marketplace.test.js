/* Uji pembebanan biaya operasional per marketplace (A.26, DITETAPKAN pemilik 4 Des 2026, opsi A + C).
 * Definisi:
 *  - Biaya operasional bersama ("Semua marketplace", termasuk data lama tanpa `untuk`) dikurangkan hanya bila tampilan
 *    mencakup semua marketplace yang ada di data. Saat satu marketplace dipilih, biaya bersama TIDAK dibebankan (bukan
 *    dibagi dengan tebakan) dan dilaporkan sebagai catatan; angka utama berlabel "Laba sebelum biaya operasional".
 *  - Biaya khusus Shopee/TikTok dikurangkan hanya bila marketplace itu ada dalam tampilan (bukan dari marketplace lain).
 *  - Laba setelah modal (margin) tidak berubah oleh aturan ini.
 * Data SINTETIS (Shopee format lama + TikTok). Jalankan: node tests/opex-marketplace.test.js
 */
const E = require('../assets/engine.js');
const C = require('../assets/report.js');
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('GAGAL', name, '\n     ', e.message); } };
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const near = (a, b, tol = 0.5, msg = '') => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg} ${a} ≉ ${b}`); };
const truthy = (v, msg) => { if (!v) throw new Error(msg || 'harus benar'); };

const HEAD = ['No.', 'No. Pesanan', 'No. Pengajuan', 'Username (Pembeli)', 'Waktu Pesanan Dibuat', 'Metode pembayaran pembeli', 'Tanggal Dana Dilepaskan',
  'Harga Asli Produk', 'Total Diskon Produk', 'Jumlah Pengembalian Dana ke Pembeli', 'Diskon Produk dari Shopee', 'Diskon Voucher Ditanggung Penjual',
  'Cashback Koin yang Ditanggung Penjual', 'Ongkir Dibayar Pembeli', 'Diskon Ongkir Ditanggung Jasa Kirim', 'Gratis Ongkir dari Shopee',
  'Ongkir yang Diteruskan oleh Shopee ke Jasa Kirim', 'Ongkos Kirim Pengembalian Barang', 'Pengembalian Biaya Kirim', 'Biaya Komisi AMS',
  'Biaya Administrasi', 'Biaya Layanan (termasuk PPN 11%)', 'Premi', 'Biaya Program', 'Biaya Kartu Kredit', 'Biaya Kampanye', 'Bea Masuk, PPN & PPh',
  'Total Penghasilan', 'Kode Voucher', 'Kompensasi', 'Promo Gratis Ongkir dari Penjual', 'Jasa Kirim', 'Nama Kurir'];
/** Satu pesanan. Total Penghasilan dihitung dari komponennya (seperti laporan asli), kecuali diberikan. */
const P = (id, o = {}) => {
  const x = { asli: 100000, diskon: 0, refund: 0, dShopee: 0, voucher: 0, koin: 0, ongkirPembeli: 10000, gratisOngkir: 5000, diteruskan: -15000,
    ams: 0, admin: -8000, layanan: -4000, premi: 0, program: 0, kompensasi: 0, tgl: '2025-01-05', cair: '2025-01-12', ...o };
  const total = x.total ?? x.asli + x.diskon + x.refund + x.dShopee + x.voucher + x.koin + x.ongkirPembeli + x.gratisOngkir + x.diteruskan + x.ams + x.admin + x.layanan + x.premi + x.program;
  return { id, ...x, total };
};
const baris = (p, i) => [i + 1, p.id, '', 'pembeli' + i, p.tgl, 'ShopeePay', p.cair, p.asli, p.diskon, p.refund, p.dShopee, p.voucher, p.koin, p.ongkirPembeli, 0,
  p.gratisOngkir, p.diteruskan, 0, 0, p.ams, p.admin, p.layanan, p.premi, p.program, 0, 0, 0, p.total, '', p.kompensasi, 0, 'Reguler', 'SPX Standard'];
const sum = (ps, f) => ps.reduce((a, p) => a + f(p), 0);
/** Workbook format lama. `ringkasan` menimpa angka Summary (untuk uji selisih). */
function lama(ps, { ringkasan = {}, tambahan = [] } = {}) {
  const pend = sum(ps, (p) => p.asli + p.diskon + p.refund + p.dShopee + p.voucher + p.koin);
  const kel = sum(ps, (p) => p.ams + p.admin + p.layanan + p.premi + p.program);
  const R = { pendapatan: pend, pengeluaran: kel, dilepas: sum(ps, (p) => p.total), ...ringkasan };
  const Summary = [['Laporan Penghasilan'], [], [], [], ['Rincian Laporan'], ['Username (Penjual)', 'toko-sintetis'], ['Dari', '2025-01-01'], ['ke', '2025-02-10'], [],
    ['Ringkasan Penghasilan', null, null, 'Rp'], ['1. Total Pendapatan', null, null, R.pendapatan], ['Subtotal Pesanan', null, null, 0],
    ['Harga Asli Produk', null, null, sum(ps, (p) => p.asli)], ['Total Diskon Produk', null, null, sum(ps, (p) => p.diskon)],
    ['Jumlah Pengembalian Dana ke Pembeli', null, null, sum(ps, (p) => p.refund)], [], ['2. Total Pengeluaran', null, null, R.pengeluaran],
    ['Biaya Administrasi', null, null, sum(ps, (p) => p.admin)], [], ['3. Total yang Dilepas', null, null, R.dilepas]];
  const Income = [['Username (Penjual)', 'Dari', 'ke'], ['toko-sintetis', '2025-01-01', '2025-02-10'], [], [], ['total(Rp)'], [...HEAD], ...ps.map(baris), ...tambahan];
  return { name: 'Income.sudah dilepas.id.20250101_20250210.xlsx',
    sheets: { Summary, Income, 'Service Fee Details': [['Biaya Layanan'], ['No.', 'No. Pesanan', 'Biaya Layanan Gratis Ongkir XTRA']] } };
}

// Laporan Penghasilan TikTok (Detail pesanan + Laporan). sub = Subtotal setelah diskon penjual.
const income = (rows) => {
  const head = ['ID Pesanan/Penyesuaian', 'Jenis transaksi', 'Waktu pemesanan', 'Waktu pembayaran pesanan', 'Jumlah penyelesaian pembayaran', 'Total Pendapatan',
    'Subtotal setelah diskon penjual', 'Total pengembalian dana setelah diskon', 'Subtotal sebelum diskon', 'Total pengembalian dana sebelum diskon', 'Total Biaya'];
  const R = rows.map((x) => ({ ...x, sales: x.sub + (x.refund || 0), settle: x.sub + (x.refund || 0) + x.biaya }));
  const aoa = [head, ...R.map((x) => [x.id, 'Pesanan', '2025/01/10', '2025/01/15', x.settle, x.sales, x.sub, x.refund || 0, x.sub, x.refund || 0, x.biaya])];
  const s = (f) => R.reduce((a, x) => a + f(x), 0);
  const Laporan = [['', 'Periode', '', '', '', '2025/01/15-2025/01/15'], ['', 'Zona waktu', '', '', '', 'UTC+7'],
    ['', 'Jumlah penyelesaian pembayaran', '', '', '', s((x) => x.settle)], ['', 'Total Pendapatan', '', '', '', s((x) => x.sales)],
    ['', 'Total pengembalian dana setelah diskon', '', '', '', s((x) => x.refund || 0)], ['', 'Total Biaya', '', '', '', s((x) => x.biaya)]];
  return E.parseWorkbook({ name: 'penghasilan_tiktok.xlsx', sheets: { 'Detail pesanan': aoa, Laporan } });
};

const SHOPEE = () => E.parseWorkbook(lama([P('250105A', { tgl: '2025-01-05', cair: '2025-01-06' }), P('250110B', { tgl: '2025-01-10', cair: '2025-01-14' })]));
const TIKTOK = () => income([{ id: '5870000000001', sub: 100000, biaya: -20000 }, { id: '5870000000002', sub: 50000, biaya: -10000 }]);
const BERSAMA = { label: 'gaji admin', amount: 1000000 };
const KHUSUS_TT = { label: 'iklan TikTok', amount: 200000, untuk: 'tiktok' };
const KHUSUS_SH = { label: 'iklan Shopee', amount: 300000, untuk: 'shopee' };
const ST = (fixedCosts) => ({ modalMode: 'produk', catalog: [], periods: [{ start: '', markup: 0, disc: 0 }], fallbackPct: 60, fixedCosts });
const F = (platforms) => ({ platforms, from: '2025-01', to: '2025-01' });   // satu bulan agar biaya = 1 × per bulan
const hitung = (fc, platforms, files = [SHOPEE(), TIKTOK()]) => E.compute(files, ST(fc), {}, F(platforms));

test('O1 Semua marketplace: biaya bersama + khusus dikurangkan sekali (sama seperti sebelum A.26)', () => {
  const r = hitung([BERSAMA, KHUSUS_TT, KHUSUS_SH], ['shopee', 'tiktok']);
  eq(r.opexBagian.semuaMarketplace, true); eq(r.fixedMonthly, 1500000); eq(r.opex, 1500000);
  near(r.netProfit, r.totalMargin - 1500000); eq(r.opexBagian.bersamaTidakDibebankan, 0);
});
test('O2 hanya TikTok: biaya bersama TIDAK dibebankan, biaya khusus TikTok dikurangkan, khusus Shopee tidak', () => {
  const r = hitung([BERSAMA, KHUSUS_TT, KHUSUS_SH], ['tiktok']);
  eq(r.opexBagian.semuaMarketplace, false); eq(r.fixedMonthly, 200000); eq(r.opex, 200000);
  eq(r.opexBagian.bersamaTidakDibebankan, 1000000); near(r.netProfit, r.totalMargin - 200000);
  eq(r.opexBagian.khususTidakDibebankan.shopee, 300000);
});
test('O3 hanya TikTok tanpa biaya khusus: tidak ada biaya yang dikurangkan, label "Laba sebelum biaya operasional"', () => {
  const r = hitung([BERSAMA], ['tiktok']);
  eq(r.fixedMonthly, 0); eq(r.opex, 0); near(r.netProfit, r.totalMargin);
  const ot = C.opexTampil(r);
  eq(ot.label, 'Laba sebelum biaya operasional'); truthy(/Rp1\.000\.000\/bulan belum dikurangkan/.test(ot.catatan), ot.catatan);
  truthy(!r.insights.some((i) => /biaya operasional/.test(i.title)), 'tidak boleh ada temuan "laba belum menutup biaya operasional" di tampilan satu marketplace');
});
test('O4 hanya TikTok dengan biaya khusus: label "Laba sebelum biaya bersama", asal "khusus TikTok Shop"', () => {
  const ot = C.opexTampil(hitung([BERSAMA, KHUSUS_TT], ['tiktok']));
  eq(ot.label, 'Laba sebelum biaya bersama'); eq(ot.asal, 'khusus TikTok Shop');
});
test('O5 Semua − biaya = jumlah laba per marketplace − biaya bersama (tidak ada biaya hilang atau terhitung dua kali)', () => {
  const fc = [BERSAMA, KHUSUS_TT, KHUSUS_SH];
  const all = hitung(fc, ['shopee', 'tiktok']), sh = hitung(fc, ['shopee']), tt = hitung(fc, ['tiktok']);
  near(sh.netProfit + tt.netProfit - BERSAMA.amount, all.netProfit);
  near(sh.totalMargin + tt.totalMargin, all.totalMargin, 0.5, 'margin per marketplace tidak berubah');
});
test('O6 data hanya Shopee, tanpa filter marketplace: biaya bersama tetap dikurangkan; biaya khusus TikTok tidak', () => {
  const r = hitung([BERSAMA, KHUSUS_TT], ['shopee', 'tiktok'], [SHOPEE()]);
  eq(r.opexBagian.semuaMarketplace, true); eq(r.fixedMonthly, 1000000); eq(r.opexBagian.khususTidakDibebankan.tiktok, 200000);
  const ot = C.opexTampil(r);
  eq(ot.label, 'Laba dari data tersedia'); truthy(/Biaya khusus TikTok Shop Rp200\.000\/bulan tidak dihitung/.test(ot.catatan), ot.catatan);
});
test('O7 kompatibilitas: biaya lama tanpa `untuk` dan `untuk` tak dikenal = biaya bersama', () => {
  const r1 = hitung([{ label: 'lama', amount: 500000 }], ['shopee', 'tiktok']);
  const r2 = hitung([{ label: 'aneh', amount: 500000, untuk: 'lazada' }], ['shopee', 'tiktok']);
  eq(r1.opex, 500000); eq(r2.opex, 500000); eq(r1.opexBagian.bersama, 500000); eq(r2.opexBagian.bersama, 500000);
  eq(hitung([{ label: 'lama', amount: 500000 }], ['tiktok']).opex, 0);
});
test('O8 nilai kosong, nol, dan negatif diabaikan (bukan dianggap biaya)', () => {
  const r = hitung([{ label: 'a', amount: null }, { label: 'b', amount: 0 }, { label: 'c', amount: -5000, untuk: 'tiktok' }, { label: 'd', amount: NaN }], ['shopee', 'tiktok']);
  eq(r.fixedMonthly, 0); eq(r.opexBagian.bersama, 0); eq(r.opexBagian.khusus, { shopee: 0, tiktok: 0 });
});
test('O9 tabel per bulan memakai biaya yang sama dengan tampilan', () => {
  const r = hitung([BERSAMA, KHUSUS_TT], ['tiktok']);
  const m = r.months.find((x) => x.month === '2025-01') || r.months[0];
  near(m.total.net, m.total.margin - 200000);
});
test('O10 PDF satu marketplace: label & catatan biaya bersama tampil, tidak menyebut "laba dari data tersedia" untuk angka utama', () => {
  const r = hitung([BERSAMA, KHUSUS_TT], ['tiktok']);
  const t = C.html(r, { settings: ST([BERSAMA, KHUSUS_TT]), profile: {}, filter: F(['tiktok']), brand: 'Cek Untung' }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  truthy(t.includes('Laba sebelum biaya bersama'), 'label PDF');
  truthy(t.includes('Biaya operasional bersama Rp1.000.000/bulan belum dikurangkan'), 'catatan PDF');
});

if (failed) { console.log(`\n${failed} uji GAGAL`); process.exit(1); }
console.log('\nSemua uji biaya operasional per marketplace lulus.');
