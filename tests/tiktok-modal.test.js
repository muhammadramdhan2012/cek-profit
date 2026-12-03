/* Uji perbaikan TikTok (disetujui pemilik 4 Des 2026, dari laporan Toro Books November):
 *  1. Kotak unggah Pesanan/Retur TikTok menerima .xlsx (ekspor TikTok sekarang .xlsx), bukan hanya .csv.
 *  2. Modal rata-rata (persen dari harga jual) pada pesanan berisi beberapa barang dibagi menurut NILAI tiap baris
 *     (SKU Subtotal After Discount), sama seperti Shopee — bukan menurut jumlah barang. Pesanan campuran (sebagian
 *     bermodal per produk) tidak lagi membebani barang modal rata-rata dengan harga barang lain.
 *  3. Produk rugi tanpa penjualan bersih (semua pesanannya direfund/batal, tersisa biaya) mendapat saran
 *     "biaya pesanan yang direfund", bukan "tinjau harga".
 * Data SINTETIS. Jalankan: node tests/tiktok-modal.test.js
 */
const fs = require('fs');
const E = require('../assets/engine.js');
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('GAGAL', name, '\n     ', e.message); } };
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const near = (a, b, tol = 0.5, msg = '') => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${msg} ${a} ≉ ${b}`); };
const truthy = (v, msg) => { if (!v) throw new Error(msg || 'harus benar'); };

// Laporan Penghasilan TikTok (Detail pesanan + Laporan). sub = Subtotal setelah diskon penjual.
const income = (rows) => {
  const head = ['ID Pesanan/Penyesuaian', 'Jenis transaksi', 'Waktu pemesanan', 'Waktu pembayaran pesanan', 'Jumlah penyelesaian pembayaran', 'Total Pendapatan',
    'Subtotal setelah diskon penjual', 'Total pengembalian dana setelah diskon', 'Subtotal sebelum diskon', 'Total pengembalian dana sebelum diskon', 'Total Biaya'];
  const R = rows.map((x) => ({ ...x, sales: x.sub + (x.refund || 0), settle: x.sub + (x.refund || 0) + x.biaya }));
  const aoa = [head, ...R.map((x) => [x.id, 'Pesanan', '2026/11/10', '2026/11/15', x.settle, x.sales, x.sub, x.refund || 0, x.sub, x.refund || 0, x.biaya])];
  const s = (f) => R.reduce((a, x) => a + f(x), 0);
  const Laporan = [['', 'Periode', '', '', '', '2026/11/15-2026/11/15'], ['', 'Zona waktu', '', '', '', 'UTC+7'],
    ['', 'Jumlah penyelesaian pembayaran', '', '', '', s((x) => x.settle)], ['', 'Total Pendapatan', '', '', '', s((x) => x.sales)],
    ['', 'Total pengembalian dana setelah diskon', '', '', '', s((x) => x.refund || 0)], ['', 'Total Biaya', '', '', '', s((x) => x.biaya)]];
  return E.parseWorkbook({ name: 'penghasilan_tiktok.xlsx', sheets: { 'Detail pesanan': aoa, Laporan } });
};
// Ekspor pesanan TikTok seperti file asli: judul kolom bahasa Inggris + baris penjelasan di baris kedua.
const orders = (lines) => {
  const head = ['Order ID', 'Order Status', 'SKU ID', 'Seller SKU', 'Product Name', 'Variation', 'Quantity', 'Sku Quantity of return', 'SKU Subtotal Before Discount', 'SKU Subtotal After Discount'];
  const desc = ['Platform unique order ID.', 'Current order status.', 'Platform SKU ID.', 'Seller sku', 'Platform product name.', 'Platform SKU variation', 'SKU sold quantity in the order.', 'SKU return quantity', '', ''];
  return E.parseWorkbook({ name: 'pesanan_tiktok.xlsx', sheets: { OrderSKUList: [head, desc, ...lines.map((l) => [l.id, 'Selesai', l.sku, '', l.nama, '', l.qty, 0, l.nilai, l.nilai])] } });
};
const ST = (extra = {}) => ({ modalMode: 'produk', catalog: [], periods: [{ start: '', markup: 0, disc: 0 }], fallbackPct: 70, ...extra });
const produk = (r, nama) => r.products.find((p) => p.name === nama);

// Pesanan buku Rp85.800 + bubble wrap Rp2.500 (kasus asli, angka dibulatkan).
const P1 = [{ id: '5870000000001', sub: 88300, biaya: -17300 }];
const L1 = [{ id: '5870000000001', sku: 'B1', nama: 'Buku A', qty: 1, nilai: 85800 }, { id: '5870000000001', sku: 'W1', nama: 'Extra bubblewrap', qty: 1, nilai: 2500 }];

test('M1 modal rata-rata dibagi menurut nilai baris: bubble wrap ≈ 70% × Rp2.500, bukan setengah pesanan', () => {
  const r = E.compute([income(P1), orders(L1)], ST(), {});
  const w = produk(r, 'Extra bubblewrap'), b = produk(r, 'Buku A');
  near(w.modal, 0.7 * 2500, 0.5, 'bubble wrap'); near(b.modal, 0.7 * 85800, 0.5, 'buku');
  truthy(w.margin > 0, `bubble wrap tidak lagi rugi (${w.margin})`);
  near(r.totalModal, 0.7 * 88300, 0.5, 'total modal pesanan tetap 70% × penjualan');
});
test('M2 pesanan campuran: buku bermodal per produk, bubble wrap modal rata-rata dari harganya sendiri', () => {
  const r = E.compute([income(P1), orders(L1)], ST({ catalog: [{ kode: 'B1', nama: 'Buku A', variasi: '', cost: 60000 }] }), {});
  const w = produk(r, 'Extra bubblewrap');
  truthy(isFinite(w.modal), 'modal bubble wrap diketahui');
  near(w.modal, 0.7 * 88300 * (2500 / 88300), 0.5, 'bubble wrap = 70% × nilainya sendiri');
  near(r.totalModal, 60000 + 0.7 * 2500, 1, 'total modal tidak memuat harga buku dua kali');
});
test('M3 tanpa nilai baris: kembali ke pembagian menurut jumlah barang', () => {
  const L = [{ id: '5870000000001', sku: 'B1', nama: 'Buku A', qty: 1, nilai: 0 }, { id: '5870000000001', sku: 'W1', nama: 'Extra bubblewrap', qty: 1, nilai: 0 }];
  const r = E.compute([income(P1), orders(L)], ST(), {});
  near(produk(r, 'Extra bubblewrap').modal, 0.7 * 88300 / 2, 0.5);
});
test('M4 satu barang per pesanan & refund sebagian: perilaku lama tetap', () => {
  const r1 = E.compute([income([{ id: '5870000000002', sub: 50000, biaya: -5000 }]), orders([{ id: '5870000000002', sku: 'C1', nama: 'Buku C', qty: 2, nilai: 50000 }])], ST(), {});
  near(r1.totalModal, 35000, 0.5, 'satu baris');
  const r2 = E.compute([income([{ id: '5870000000003', sub: 100000, refund: -40000, biaya: -9000 }]), orders([{ id: '5870000000003', sku: 'C1', nama: 'Buku C', qty: 2, nilai: 100000 }])], ST(), {});
  eq(r2.kepastian.cakupan.dikeluarkan.jumlahPesanan, 1, 'refund sebagian tanpa bukti unit tetap tidak dihitung');
});
test('K1 rugi dari biaya pesanan yang direfund penuh: saran khusus, bukan "tinjau harga"', () => {
  const r = E.compute([income([{ id: '5870000000004', sub: 40000, refund: -40000, biaya: -1010 }, { id: '5870000000005', sub: 50000, biaya: -5000 }]),
    orders([{ id: '5870000000004', sku: 'K1', nama: 'Komik K', qty: 1, nilai: 40000 }, { id: '5870000000005', sku: 'C1', nama: 'Buku C', qty: 1, nilai: 50000 }])], ST(), {});
  const t = r.kebocoran.tindakan.find((x) => x.name === 'Komik K');
  truthy(t, 'ada tindakan untuk Komik K'); eq(t.jenis, 'biaya_pesanan_refund'); eq(t.asumsi, 'biaya_refund');
  const app = fs.readFileSync(require.resolve('../assets/app.js'), 'utf8');
  truthy(/biaya_pesanan_refund' \? 'Rugi dari biaya pesanan yang direfund; cek alasan retur di Retur & refund'/.test(app), 'teks saran');
});
test('X1 kotak unggah Pesanan/Retur TikTok menerima .xlsx', () => {
  const app = fs.readFileSync(require.resolve('../assets/app.js'), 'utf8');
  truthy(!/fmt: '\.csv'/.test(app), 'tidak ada lagi format khusus .csv');
  truthy(/type="file" multiple accept="\.xlsx,\.xls,\.csv"/.test(app), 'accept semua kotak laporan');
  // Teks tersembunyi (pembaca layar) di nama produk panjang tidak boleh membuat halaman bergeser ke samping.
  truthy(/\.pp-name \{ position: relative; overflow: hidden;/.test(fs.readFileSync(require.resolve('../assets/app.css'), 'utf8')), 'pp-name relative');
});
if (failed) { console.log(`\n${failed} uji GAGAL`); process.exit(1); }
console.log('\nSemua uji perbaikan TikTok lulus.');
