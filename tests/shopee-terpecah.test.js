/* Uji Laporan Penghasilan Shopee yang dipecah Shopee menjadi beberapa sheet ("Penghasilan - 1", "Penghasilan - 2", …).
 * Definisi: potongan disatukan sesuai nomor urut, baris judul potongan berikutnya dibuang, lalu dibaca PERSIS seperti
 * laporan satu sheet "Penghasilan". Judul kolom yang berbeda atau nomor potongan yang hilang → file ditolak (tidak ditebak).
 * Data SINTETIS. Jalankan: node tests/shopee-terpecah.test.js
 */
const E = require('../assets/engine.js');
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed++; console.log('GAGAL', name, '\n     ', e.message); } };
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const throws = (fn, re) => { try { fn(); } catch (e) { if (re.test(e.message)) return; throw new Error(`pesan salah: ${e.message}`); } throw new Error('harus ditolak'); };

const HEADER = ['No.', 'Lihat berdasarkan', 'No. Pesanan', 'ID Produk', 'Nama Produk', 'Waktu Pesanan Dibuat', 'Tanggal Dana Dilepaskan', 'Total Penghasilan',
  'Harga Produk', 'Jumlah Pengembalian Dana ke Pembeli', 'Biaya Administrasi'];
/** Baris data (Order + Sku) untuk pesanan sintetis; refund boleh negatif, admin negatif. */
function baris(orders) {
  const rows = []; let no = 1;
  for (const o of orders) {
    const harga = o.items.reduce((a, it) => a + it.harga, 0), tot = harga + (o.refund || 0) + (o.admin || 0);
    rows.push([no++, 'Order', o.id, '', '', '2026-11-10 10:00', '2026-11-15', tot, harga, o.refund || 0, o.admin || 0]);
    for (const it of o.items) rows.push([no++, 'Sku', o.id, '', it.name, '2026-11-10 10:00', '2026-11-15', it.harga, it.harga, 0, '']);
  }
  return rows;
}
const ORDERS = [
  { id: 'A1', admin: -10000, items: [{ name: 'Buku A', harga: 100000 }] },
  { id: 'A2', admin: -5000, refund: -20000, items: [{ name: 'Buku B', harga: 50000 }, { name: 'Buku C', harga: 30000 }] },
  { id: 'A3', admin: 0, items: [{ name: 'Buku D', harga: 0 }] },                 // nilai nol
  { id: 'A4', admin: -2500, items: [{ name: 'Buku E', harga: 25000 }] },
];
const total = (orders) => orders.reduce((a, o) => a + o.items.reduce((b, it) => b + it.harga, 0) + (o.refund || 0) + (o.admin || 0), 0);
const SUMMARY = [['Dari', '2026-11-01'], ['ke', '2026-11-30'], ['Total yang Dilepas', total(ORDERS)]];
const judul = (h = HEADER) => [['Laporan Penghasilan (sintetis)'], [], h];
const satu = () => ({ name: 'p.xlsx', sheets: { Summary: SUMMARY, Adjustment: [['x']], Penghasilan: [...judul(), ...baris(ORDERS)] } });
/** Pecah baris data di indeks `potong` (boleh di tengah satu pesanan) menjadi dua sheet berjudul sendiri. */
function pecah(potong, { header2 = HEADER, nama = ['Penghasilan - 1', 'Penghasilan - 2'] } = {}) {
  const rows = baris(ORDERS);
  return { name: 'p.xlsx', sheets: { Summary: SUMMARY, Adjustment: [['x']], [nama[0]]: [...judul(), ...rows.slice(0, potong)], [nama[1]]: [...judul(header2), ...rows.slice(potong)] } };
}
// Bagian hasil parser yang harus identik (tanpa metadata nama file).
const inti = (p) => ({ kind: p.kind, orders: p.orders, items: p.items, adjustments: p.adjustments, check: p.check });

test('T1 file terpecah (batas antarpesanan) = file satu sheet, total cocok dengan ringkasan', () => {
  const a = E.parseWorkbook(satu()), b = E.parseWorkbook(pecah(5));   // baris 0–4 = A1, A2 (Order + 2 Sku); sisanya A3, A4
  eq(b.kind, 'shopee_income'); eq(inti(b), inti(a));
  eq(b.orders.length, 4); eq(b.check.sum, b.check.summaryTotal, 'total cocok ringkasan');
});
test('T2 satu pesanan terpecah di dua sheet → tetap satu pesanan, tidak dihitung dua kali', () => {
  const b = E.parseWorkbook(pecah(3));   // A2: baris Order + Sku pertama di sheet 1, Sku kedua di sheet 2
  eq(inti(b), inti(E.parseWorkbook(satu())));
  eq(b.orders.filter((o) => o.orderId === 'A2' || o.id === 'A2').length, 1);
});
test('T3 urutan sheet di file terbalik → tetap disatukan menurut nomor', () => {
  const wb = pecah(5); const s = wb.sheets;
  const terbalik = { Summary: s.Summary, Adjustment: s.Adjustment, 'Penghasilan - 2': s['Penghasilan - 2'], 'Penghasilan - 1': s['Penghasilan - 1'] };
  eq(inti(E.parseWorkbook({ name: 'p.xlsx', sheets: terbalik })), inti(E.parseWorkbook(satu())));
});
test('T4 judul kolom potongan berbeda → ditolak dengan pesan jelas', () => {
  const h2 = HEADER.slice(); h2[8] = 'Harga Asli Produk';
  throws(() => E.parseWorkbook(pecah(5, { header2: h2 })), /Judul kolom sheet "Penghasilan - 2" berbeda/);
});
test('T5 nomor potongan hilang ("Penghasilan - 1" dan "- 3") → ditolak', () => {
  throws(() => E.parseWorkbook(pecah(5, { nama: ['Penghasilan - 1', 'Penghasilan - 3'] })), /"Penghasilan - 2" tidak ada/);
});
test('T6 regresi: laporan satu sheet tidak diubah (objek yang sama)', () => {
  const wb = satu(); eq(E.gabungPenghasilanTerpecah(wb) === wb, true);
  const lain = { name: 'x.xlsx', sheets: { Sheet1: [['a']] } }; eq(E.gabungPenghasilanTerpecah(lain) === lain, true);
});
test('T7 input asli tidak diubah (sheet potongan tetap ada di objek asal)', () => {
  const wb = pecah(5); E.parseWorkbook(wb);
  eq(Object.keys(wb.sheets), ['Summary', 'Adjustment', 'Penghasilan - 1', 'Penghasilan - 2']);
});
test('T8 potongan kedua kosong (hanya judul) → sama dengan satu sheet', () => {
  eq(inti(E.parseWorkbook(pecah(baris(ORDERS).length))), inti(E.parseWorkbook(satu())));
});

if (failed) { console.log(`\n${failed} uji GAGAL`); process.exit(1); }
console.log('\nSemua uji Laporan Penghasilan Shopee terpecah lulus.');
