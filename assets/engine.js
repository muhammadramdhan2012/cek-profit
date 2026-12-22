/* Cek Profit — mesin hitung.
 *
 * Murni: input = workbook {name, sheets: {namaSheet: array-of-arrays}}, output = angka.
 * Tidak menyentuh DOM, sehingga bisa diuji di Node (lihat tests/).
 *
 * Prinsip:
 *  - Modal yang belum diketahui TIDAK dianggap 0. Pesanan tanpa modal dikeluarkan dari margin
 *    dan dilaporkan lewat `coverage` (porsi penjualan yang modalnya diketahui).
 *  - Semua uang dalam Rupiah (number). Potongan/biaya bertanda negatif seperti di laporan marketplace.
 */
const Engine = (() => {
  /* ---------- utilitas ---------- */
  /** Teks angka → number. Kosong/'-' → 0; tidak terbaca → NaN (lihat `num` dan `angkaIsian`).
   *  - "45.000" / "45.000,50": titik ribuan, koma desimal.
   *  - "45000,00" / "12,5": koma diikuti 1–2 digit di akhir = desimal (ribuan selalu 3 digit, jadi tidak bentrok).
   *  - "1,234" / "1,234,567.89": koma ribuan gaya Inggris. */
  const bacaNum = (v) => {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    let s = String(v).replace(/[\r\n\t]/g, '').trim();
    if (!s || s === '-' || s === '/') return 0;
    s = s.replace(/^(rp|idr)\s*/i, '').replace(/^-\s*(rp|idr)\s*/i, '-').trim();
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
    const n = Number(s);
    return isFinite(n) ? n : NaN;
  };
  const num = (v) => { const n = bacaNum(v); return isFinite(n) ? n : 0; };
  /** Isian seller (template modal): hanya angka. "45rb", "45.000.00", teks lain → NaN, bukan 0,
   *  agar modal yang tidak terbaca tidak dianggap nol (prinsip produk 2). */
  const angkaIsian = (v) => {
    if (typeof v === 'number') return isFinite(v) ? v : NaN;
    const s = str(v).replace(/^(rp|idr)\.?\s*/i, '').trim();
    if (!/^-?\d[\d.,]*$/.test(s)) return NaN;
    return bacaNum(s);
  };
  const str = (v) => (v === null || v === undefined ? '' : String(v)).replace(/[\r\t]/g, '').trim();
  const pad = (n) => String(n).padStart(2, '0');
  const date = (v) => {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const d = new Date(Math.round((v - 25569) * 86400000));
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
    const s = str(v);
    // Tanggal mustahil (bulan 13, tanggal 31 Feb) → kosong, bukan tanggal rusak.
    const jadi = (y, mo, d) => {
      const t = new Date(Date.UTC(+y, +mo - 1, +d));
      return t.getUTCFullYear() === +y && t.getUTCMonth() === +mo - 1 && t.getUTCDate() === +d ? `${y}-${pad(mo)}-${pad(d)}` : '';
    };
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
    if (m) return jadi(m[1], m[2], m[3]);
    // dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy: format Seller Centre Indonesia (urutan bulan/tanggal gaya Amerika belum didukung, lihat P2).
    m = s.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})(?!\d)/);
    if (m) return jadi(m[4], m[3], m[1]);
    return '';
  };
  /** Nama produk dinormalisasi untuk pencocokan: huruf kecil, spasi tunggal, tanpa tanda baca. */
  const norm = (s) => str(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const isOk = (v) => typeof v === 'number' && isFinite(v);
  const clamp01 = (x) => (isOk(x) ? Math.min(1, Math.max(0, x)) : 1);

  const findHeader = (aoa, names) => aoa.findIndex((row) => Array.isArray(row) && names.every((n) => row.some((c) => str(c) === n)));
  const colMap = (row) => { const m = {}; row.forEach((c, i) => { const k = str(c); if (k && !(k in m)) m[k] = i; }); return m; };
  const getter = (row, map) => (name) => (name in map ? row[map[name]] : '');
  /** Ambil nilai kolom pertama yang ada dari beberapa kemungkinan nama (bahasa Indonesia/Inggris). */
  const getterAny = (row, map) => (...names) => { for (const n of names) if (n in map) return row[map[n]]; return ''; };
  /**
   * Seperti getterAny, tetapi mengambil kolom pertama yang ISINYA tidak kosong.
   * Dipakai untuk SKU Shopee: kolom "Nomor Referensi SKU" bisa ada tetapi kosong (SKU itu opsional
   * bagi seller), sehingga getterAny akan berhenti di kolom kosong itu. getterAny sengaja tidak diubah
   * karena dipakai parser lain yang sudah stabil.
   */
  const getterFilled = (row, map) => (...names) => { for (const n of names) if (n in map && str(row[map[n]]) !== '') return row[map[n]]; return ''; };
  const hasAny = (row, names) => names.some((n) => row.some((c) => str(c) === n));
  const firstSheetHeader = (wb, test) => {
    for (const [sheet, aoa] of Object.entries(wb.sheets)) {
      const h = aoa.slice(0, 30).findIndex((row) => Array.isArray(row) && test(row));
      if (h >= 0) return { sheet, aoa, h };
    }
    return null;
  };
  const headerHas = (names) => (row) => names.every((n) => row.some((c) => str(c) === n));
  const lastValue = (row) => row.filter((c) => str(c) !== '').slice(-1)[0];
  /** Nilai baris ringkasan berlabel tepat `label` (sel mana pun di baris itu); null bila label tidak ada. */
  const labelValue = (aoa, label) => {
    const row = (aoa || []).find((r) => r.some((c) => str(c) === label));
    return row ? num(lastValue(row)) : null;
  };

  /* ---------- kolom export pesanan (alias ID/EN) ---------- */
  const COL = {
    shopeeOrderId: ['No. Pesanan'],
    shopeeQty: ['Jumlah'],
    shopeeSku: ['Nomor Referensi SKU', 'SKU Induk'],
    shopeeVar: ['Nama Variasi'],
    shopeeName: ['Nama Produk'],
    shopeePrice: ['Harga Setelah Diskon', 'Harga Awal'],
    shopeeStatus: ['Status Pesanan'],
    // Kolom tambahan export Shopee yang sudah divalidasi (H1/H3). Dipakai pencocok (Fase 2) untuk kuantitas dan
    // tanda status/refund; rumus refund dan laba tidak memakainya secara langsung.
    shopeeSkuVariant: ['Nomor Referensi SKU'],   // SKU per variasi (opsional, sering kosong)
    shopeeSkuParent: ['SKU Induk'],              // SKU tingkat produk (opsional)
    shopeeSubtotal: ['Subtotal Pesanan'],        // per baris; pada export yang divalidasi = Jumlah × Harga Setelah Diskon
    shopeePriceAfterDisc: ['Harga Setelah Diskon'],
    shopeeReturnedQty: ['Returned quantity'],    // unit yang DIREFUND, bukan unit yang kembali ke stok
    shopeeReturnStatus: ['Status Pembatalan/ Pengembalian'],
    ttOrderId: ['Order ID', 'ID Pesanan'],
    ttSkuId: ['SKU ID', 'ID SKU'],
    ttSellerSku: ['Seller SKU', 'SKU Penjual'],
    ttName: ['Product Name', 'Nama Produk'],
    ttVar: ['Variation', 'Variasi'],
    ttQty: ['Quantity', 'Kuantitas', 'Jumlah'],
    ttSubtotal: ['SKU Subtotal After Discount', 'Subtotal SKU Setelah Diskon', 'Subtotal SKU setelah diskon'],
    ttStatus: ['Order Status', 'Status Pesanan'],
    ttSubtotalBefore: ['SKU Subtotal Before Discount', 'Subtotal SKU Sebelum Diskon', 'Subtotal SKU sebelum diskon'],
    ttReturnQty: ['Sku Quantity of return', 'SKU Quantity of return'],
  };
  const isShopeeOrderHeader = (row) => hasAny(row, COL.shopeeOrderId) && hasAny(row, COL.shopeeQty) && hasAny(row, COL.shopeeName)
    && hasAny(row, [...COL.shopeeVar, ...COL.shopeeSku]) && !hasAny(row, ['No. Pengembalian']) && !hasAny(row, ['Lihat berdasarkan']);
  const isTiktokOrderHeader = (row) => hasAny(row, COL.ttOrderId) && hasAny(row, COL.ttSkuId) && hasAny(row, COL.ttQty) && !hasAny(row, ['Return Order ID']);
  const isModalTemplateHeader = headerHas(['Kode', 'Modal per unit (Rp)']);

  /**
   * Laporan Penghasilan Shopee yang sangat besar (terlihat Des 2026, ±15.700 baris) dipecah Shopee menjadi beberapa sheet:
   * "Penghasilan - 1" (berhenti di 10.000 baris), "Penghasilan - 2", dst., masing-masing dengan judul kolom sendiri.
   * Fungsi ini menyatukannya kembali menjadi satu sheet "Penghasilan" agar dibaca persis seperti laporan biasa.
   * Input : wb {name, sheets}. Output: wb baru (wb asli tidak diubah), atau wb yang sama bila tidak terpecah.
   * Judul kolom setiap potongan WAJIB sama persis; bila berbeda, file ditolak (tidak ditebak) agar kolom tidak tertukar.
   */
  function gabungPenghasilanTerpecah(wb) {
    const sheets = wb && wb.sheets;
    if (!sheets || sheets['Penghasilan']) return wb;
    const potongan = Object.keys(sheets).map((n) => { const m = /^Penghasilan\s*-\s*(\d+)$/.exec(n); return m ? { n, no: +m[1] } : null; })
      .filter(Boolean).sort((a, b) => a.no - b.no);
    if (!potongan.length) return wb;
    // Nomor harus lengkap 1, 2, 3, … agar tidak ada potongan yang hilang tanpa ketahuan.
    potongan.forEach((p, i) => {
      if (p.no !== i + 1) throw new Error(`Laporan Penghasilan Shopee terpecah, tetapi sheet "Penghasilan - ${i + 1}" tidak ada. Unduh ulang laporan dari Seller Centre.`);
    });
    const KUNCI = ['No. Pesanan', 'Lihat berdasarkan'];
    const pertama = sheets[potongan[0].n], h0 = findHeader(pertama, KUNCI);
    if (h0 < 0) throw new Error(`Kolom "No. Pesanan" tidak ditemukan di sheet ${potongan[0].n}.`);
    const judul = JSON.stringify(pertama[h0].map(str));
    const gabung = pertama.slice();
    for (const p of potongan.slice(1)) {
      const aoa = sheets[p.n], h = findHeader(aoa, KUNCI);
      if (h < 0 || JSON.stringify(aoa[h].map(str)) !== judul) {
        throw new Error(`Judul kolom sheet "${p.n}" berbeda dengan "${potongan[0].n}", jadi laporan tidak dibaca agar angka tidak tertukar. Unduh ulang laporan atau pilih rentang tanggal lebih pendek.`);
      }
      gabung.push(...aoa.slice(h + 1));   // hanya baris data; baris judul potongan berikutnya dibuang
    }
    const baru = {};
    for (const [n, v] of Object.entries(sheets)) if (!potongan.some((p) => p.n === n)) baru[n] = v;
    baru['Penghasilan'] = gabung;
    return { ...wb, sheets: baru, penghasilanTerpecah: potongan.length };
  }

  /* ---------- deteksi jenis file ---------- */
  function detect(wb) {
    const names = Object.keys(wb.sheets);
    if (names.includes('Penghasilan') && names.includes('Summary')) return 'shopee_income';
    // Format lama Laporan Penghasilan Shopee (terlihat pada laporan Jan–Feb 2025): sheet "Income", satu baris per pesanan.
    if (names.includes('Income') && names.includes('Summary') && findHeader(wb.sheets['Income'], ['No. Pesanan', 'Total Penghasilan']) >= 0) return 'shopee_income';
    if (names.includes('Detail pesanan')) return 'tiktok_income';
    if (names.includes('Transaction Report')) return 'shopee_balance';
    if (firstSheetHeader(wb, isModalTemplateHeader)) return 'modal_template';
    if (firstSheetHeader(wb, headerHas(['No. Pengembalian', 'Solusi Pengembalian Barang/Dana']))) return 'shopee_return';
    if (firstSheetHeader(wb, headerHas(['Return Order ID', 'Order ID']))) return 'tiktok_return';
    if (firstSheetHeader(wb, isShopeeOrderHeader)) return 'shopee_orders';
    if (firstSheetHeader(wb, isTiktokOrderHeader)) return 'tiktok_orders';
    return 'unknown';
  }

  /* ---------- Shopee: laporan penghasilan ---------- */
  // Nama kolom format lama (sheet "Income") ikut didaftarkan; tiap file hanya memuat salah satu nama, jadi tidak dobel.
  const SH_SHIP = ['Ongkir Dibayar Pembeli', 'Ongkos Kirim yang Dibayarkan ke Jasa Kirim', 'Potongan Ongkos Kirim dari Jasa Kirim',
    'Gratis Ongkir dari Shopee', 'Ongkos Kirim Pengembalian Barang', 'Return to Seller Fee', 'Pengembalian Biaya Kirim',
    'Diskon Ongkir Ditanggung Jasa Kirim', 'Ongkir yang Diteruskan oleh Shopee ke Jasa Kirim'];
  const SH_VOUCHER = ['Voucher disponsor oleh Penjual', 'Cashback Koin disponsori Penjual', 'Diskon Produk dari Shopee',
    'Voucher co-fund disponsor oleh Penjual', 'Cashback Koin Co-fund disponsori Penjual',
    'Diskon Voucher Ditanggung Penjual', 'Cashback Koin yang Ditanggung Penjual'];
  const SH_XTRA = ['Biaya Layanan Gratis Ongkir XTRA (Kategori D)', 'Biaya Layanan Gratis Ongkir XTRA (Kategori E)',
    'Biaya Gratis Ongkir XTRA - Ukuran Biasa (Kategori D)', 'Biaya Gratis Ongkir XTRA - Ukuran Biasa (Kategori E)', 'Biaya Layanan Gratis Ongkir XTRA',
    'Biaya Layanan (termasuk PPN 11%)'];
  const SH_AMS = ['Biaya Komisi AMS'];

  function parseShopeeIncome(wb) {
    // Format lama (sheet "Income"): satu baris per pesanan, tanpa kolom "Lihat berdasarkan" dan tanpa baris produk (Sku),
    // "Harga Produk" belum ada (= Harga Asli Produk + Total Diskon Produk).
    const formatLama = !wb.sheets['Penghasilan'] && !!wb.sheets['Income'];
    const aoa = formatLama ? wb.sheets['Income'] : wb.sheets['Penghasilan'];
    const h = findHeader(aoa || [], formatLama ? ['No. Pesanan', 'Total Penghasilan'] : ['No. Pesanan', 'Lihat berdasarkan']);
    if (h < 0) throw new Error(`Kolom "No. Pesanan" tidak ditemukan di sheet ${formatLama ? 'Income' : 'Penghasilan'}.`);
    const map = colMap(aoa[h]);
    if (formatLama && !('Harga Produk' in map) && !('Harga Asli Produk' in map)) throw new Error('Kolom harga produk tidak ditemukan di sheet Income.');
    const orders = [], items = [];
    const kompensasiLama = { baris: 0, nilai: 0 };
    for (const row of aoa.slice(h + 1)) {
      const g = getter(row, map);
      const type = formatLama ? 'Order' : str(g('Lihat berdasarkan'));
      const id = str(g('No. Pesanan'));
      if (!id || (type !== 'Order' && type !== 'Sku')) continue;
      if (formatLama && /^(total|jumlah)\b/i.test(id)) continue;
      const harga = formatLama && !('Harga Produk' in map) ? num(g('Harga Asli Produk')) + num(g('Total Diskon Produk')) : num(g('Harga Produk'));
      // Kolom "Kompensasi" format lama: belum diketahui apakah sudah termasuk Total Penghasilan. Dicatat agar ditandai
      // perlu dicek; nilainya tetap ikut selisih `lain` seperti kolom lain yang belum dikenal.
      if (formatLama && num(g('Kompensasi')) !== 0) { kompensasiLama.baris++; kompensasiLama.nilai += num(g('Kompensasi')); }
      const refund = num(g('Jumlah Pengembalian Dana ke Pembeli')), total = num(g('Total Penghasilan'));
      const orderDate = date(g('Waktu Pesanan Dibuat')), payDate = date(g('Tanggal Dana Dilepaskan'));
      if (type === 'Sku') {
        items.push({ orderId: id, productId: str(g('ID Produk')), name: str(g('Nama Produk')), harga, refund, total, orderDate });
        continue;
      }
      const ship = SH_SHIP.reduce((a, c) => a + num(g(c)), 0);
      const voucher = SH_VOUCHER.reduce((a, c) => a + num(g(c)), 0);
      // Rincian voucher (Langkah 3, hanya informasi; `voucher` dan angka laba tidak berubah). "Diskon Produk dari Shopee"
      // dipisah karena artinya belum pasti (KAMUS C.2): bisa biaya seller, bisa subsidi Shopee.
      const diskonShopee = num(g('Diskon Produk dari Shopee')), voucherPenjual = voucher - diskonShopee;
      const admin = num(g('Biaya Administrasi')), proses = num(g('Biaya Proses Pesanan'));
      const xtra = SH_XTRA.reduce((a, c) => a + num(g(c)), 0);
      const ams = SH_AMS.reduce((a, c) => a + num(g(c)), 0);
      // Kolom biaya lain/baru apa pun tertangkap sebagai selisih terhadap Total Penghasilan.
      const lain = total - (harga + refund + ship + voucher + admin + proses + xtra + ams);
      orders.push({ id, orderDate, payDate, harga, refund, voucher, voucherPenjual, diskonShopee, ship, admin, proses, xtra, ams, lain, total, ...(formatLama ? { tanpaProduk: true } : {}) });
    }
    let summaryTotal = null, from = '', to = '';
    for (const row of wb.sheets['Summary'] || []) {
      const label = str(row[0]);
      if (/Total yang Dilepas/i.test(label)) summaryTotal = num(lastValue(row));
      if (label === 'Dari') from = date(row[1]);
      if (/^ke$/i.test(label)) to = date(row[1]);
    }
    const adjustments = [];
    const adj = wb.sheets['Adjustment'];
    if (adj) {
      const ah = findHeader(adj, ['Tipe Penyesuaian | Deskripsi']);
      if (ah >= 0) {
        const am = colMap(adj[ah]);
        for (const row of adj.slice(ah + 1)) {
          const g = getter(row, am);
          const tipe = str(g('Tipe Penyesuaian | Deskripsi'));
          // L3: baris kosong di tengah tabel dilewati (dulu: berhenti, penyesuaian sesudahnya hilang).
          // Baris total/jumlah di bawah tabel = akhir tabel, agar tidak terhitung dobel.
          if (/^(total|jumlah)\b/i.test(tipe)) break;
          const amtRaw = g('Biaya Penyesuaian');
          if (!tipe || str(amtRaw) === '' || !isFinite(bacaNum(amtRaw))) continue;
          const d = date(g('Tanggal Penyesuaian Dibuat')), amt = num(amtRaw), oid = str(g('No. Pesanan Terhubung'));
          adjustments.push({ key: `${d}|${tipe}|${amt}|${oid}`, date: d, type: tipe, amount: amt, orderId: oid });
        }
      }
    }
    // Money Trace A1: komponen ringkasan resmi (sheet Summary) dan jumlah barisnya, untuk rekonsiliasi per komponen.
    // Hanya metadata; tidak dipakai dalam rumus penjualan, biaya, dana, HPP, atau laba.
    const summary = wb.sheets['Summary'] || [];
    const sumOf = (f) => orders.reduce((a, o) => a + f(o), 0);
    const ringkasan = { penjualan: labelValue(summary, '1. Total Pendapatan'), refund: labelValue(summary, 'Jumlah Pengembalian Dana ke Pembeli'),
      potongan: labelValue(summary, '2. Total Pengeluaran'), dana: summaryTotal, penyesuaian: adj ? labelValue(adj, 'Total Penyesuaian') : null };
    const jumlah = { penjualan: sumOf((o) => o.harga + o.refund + o.voucher), refund: sumOf((o) => o.refund),
      potongan: sumOf((o) => o.admin + o.proses + o.xtra + o.ams + o.ship + o.lain), dana: sumOf((o) => o.total),
      penyesuaian: adjustments.reduce((a, x) => a + x.amount, 0) };
    return { kind: 'shopee_income', orders, items, adjustments,
      check: { summaryTotal, sum: orders.reduce((a, o) => a + o.total, 0), from, to,
        ringkasan, jumlah, kolomRefund: 'Jumlah Pengembalian Dana ke Pembeli' in map, sheetPenyesuaian: !!adj,
        ...(formatLama ? { formatLama: true, tanpaProduk: true, kompensasiLama } : {}) } };
  }

  /* ---------- TikTok: laporan penghasilan ---------- */
  const TT_FEES = { platform: 'Biaya komisi platform', dinamis: 'Komisi dinamis', proses: 'Biaya pemrosesan pesanan', ongkir: 'Ongkir' };
  const TT_AFF = ['Komisi Afiliasi', 'Komisi mitra afiliasi', 'Komisi Iklan Toko afiliasi', 'Deposit komisi afiliasi',
    'Pengembalian dana komisi afiliasi', 'Komisi iklan toko Mitra Afiliasi'];
  /** "1732… * 1;\n1734… * 2;" → [{skuId, qty}] */
  const parseSoldDetail = (v) => {
    const out = [];
    for (const m of str(v).matchAll(/(\d{6,})\s*\*\s*(\d+)/g)) out.push({ skuId: m[1], qty: +m[2] });
    return out;
  };
  /**
   * Periode resmi Laporan Penghasilan TikTok. status: resmi (valid) | tidak_ada (baris "Periode" tidak ada) |
   * rusak (ada tetapi formatnya tidak dikenali, tanggalnya tidak valid, atau awal > akhir). Tidak menebak format lain.
   */
  function parsePeriode(lap) {
    const row = lap.find((r) => r.some((c) => str(c) === 'Periode'));
    const zr = lap.find((r) => r.some((c) => str(c) === 'Zona waktu'));
    const zona = zr ? str(lastValue(zr)) : '';
    if (!row) return { status: 'tidak_ada', from: '', to: '', zona };
    const v = str(lastValue(row)), m = v.match(/^(\d{4})\/(\d{2})\/(\d{2})\s*-\s*(\d{4})\/(\d{2})\/(\d{2})$/);
    const valid = (y, mo, d) => { const t = new Date(Date.UTC(+y, +mo - 1, +d)); return t.getUTCFullYear() === +y && t.getUTCMonth() === +mo - 1 && t.getUTCDate() === +d; };
    if (!m || !valid(m[1], m[2], m[3]) || !valid(m[4], m[5], m[6])) return { status: 'rusak', from: '', to: '', zona };
    const from = `${m[1]}-${m[2]}-${m[3]}`, to = `${m[4]}-${m[5]}-${m[6]}`;
    return from <= to ? { status: 'resmi', from, to, zona } : { status: 'rusak', from: '', to: '', zona };
  }
  function parseTiktokIncome(wb) {
    const aoa = wb.sheets['Detail pesanan'];
    const h = findHeader(aoa, ['ID Pesanan/Penyesuaian', 'Jenis transaksi']);
    if (h < 0) throw new Error('Kolom "ID Pesanan/Penyesuaian" tidak ditemukan.');
    const map = colMap(aoa[h]);
    const rows = [];
    // Money Trace A1: refund setelah diskon sudah termasuk di "Total Pendapatan"
    // (Subtotal setelah diskon penjual + Total pengembalian dana setelah diskon = Total Pendapatan).
    // Kolom yang tidak ada → NaN (belum tersedia), bukan 0.
    const hasRefund = 'Total pengembalian dana setelah diskon' in map, hasSubAfter = 'Subtotal setelah diskon penjual' in map;
    for (const row of aoa.slice(h + 1)) {
      const g = getter(row, map);
      const id = str(g('ID Pesanan/Penyesuaian'));
      if (!id) continue;
      const jenis = str(g('Jenis transaksi'));
      const settle = num(g('Jumlah penyelesaian pembayaran'));
      const totalBiaya = num(g('Total Biaya'));
      const fees = {};
      let known = 0;
      for (const [k, c] of Object.entries(TT_FEES)) { fees[k] = num(g(c)); known += fees[k]; }
      fees.afiliasi = TT_AFF.reduce((a, c) => a + num(g(c)), 0); known += fees.afiliasi;
      fees.lain = totalBiaya - known;   // pre-order, layanan program, dan biaya baru lainnya
      rows.push({
        key: `${id}|${jenis}|${date(g('Waktu pembayaran pesanan'))}|${settle}|${num(g('Total Pendapatan'))}`,
        id, jenis, isOrder: jenis === 'Pesanan', source: str(g('Sumber pesanan')),
        orderDate: date(g('Waktu pemesanan')), payDate: date(g('Waktu pembayaran pesanan')),
        pre: num(g('Subtotal sebelum diskon')) + num(g('Total pengembalian dana sebelum diskon')),
        preGross: num(g('Subtotal sebelum diskon')),
        sales: num(g('Total Pendapatan')), fees, totalBiaya, settle,
        refundAfter: hasRefund ? num(g('Total pengembalian dana setelah diskon')) : NaN,
        subAfter: hasSubAfter ? num(g('Subtotal setelah diskon penjual')) : NaN,
        lines: parseSoldDetail(g('Detail produk terjual')),
      });
    }
    let reportSettle = null;
    for (const row of wb.sheets['Laporan'] || []) {
      if (row.some((c) => str(c) === 'Jumlah penyelesaian pembayaran')) { reportSettle = num(lastValue(row)); break; }
    }
    const dates = rows.map((r) => r.payDate).filter(Boolean).sort();
    // P13: periode resmi file (sheet Laporan, baris "Periode"). Format yang ditemukan di semua file asli:
    // "YYYY/MM/DD-YYYY/MM/DD", zona "UTC+7", batas awal & akhir inklusif, basis tanggal pembayaran.
    const periode = parsePeriode(wb.sheets['Laporan'] || []);
    if (periode.status === 'resmi') periode.diLuar = rows.filter((r) => r.payDate && (r.payDate < periode.from || r.payDate > periode.to)).length;
    // Money Trace A1: komponen sheet Laporan dan jumlah SEMUA baris file (pesanan + non-pesanan), untuk rekonsiliasi.
    const lap = wb.sheets['Laporan'] || [];
    const sumOf = (list, f) => list.reduce((a, r) => a + f(r), 0);
    const nonOrder = rows.filter((r) => !r.isOrder);
    const ringkasan = { penjualan: labelValue(lap, 'Total Pendapatan'), refund: labelValue(lap, 'Total pengembalian dana setelah diskon'),
      potongan: labelValue(lap, 'Total Biaya'), dana: reportSettle };
    const jumlah = { penjualan: sumOf(rows, (r) => r.sales), refund: hasRefund ? sumOf(rows, (r) => r.refundAfter) : NaN,
      potongan: sumOf(rows, (r) => r.totalBiaya), dana: sumOf(rows, (r) => r.settle) };
    const nonPesanan = { penjualan: sumOf(nonOrder, (r) => r.sales), refund: hasRefund ? sumOf(nonOrder, (r) => r.refundAfter) : NaN,
      potongan: sumOf(nonOrder, (r) => r.totalBiaya), dana: sumOf(nonOrder, (r) => r.settle) };
    return { kind: 'tiktok_income', rows,
      check: { reportSettle, sum: rows.reduce((a, r) => a + r.settle, 0), from: dates[0] || '', to: dates[dates.length - 1] || '',
        ringkasan, jumlah, nonPesanan, kolomRefund: hasRefund, kolomSubtotalSetelahDiskon: hasSubAfter, periode } };
  }

  /* ---------- export pesanan (memberi jumlah barang, SKU, varian) ---------- */
  function parseShopeeOrders(wb) {
    const f = firstSheetHeader(wb, isShopeeOrderHeader);
    const map = colMap(f.aoa[f.h]);
    const lines = [];
    const hasReturnStatusCol = COL.shopeeReturnStatus.some((n) => n in map);
    for (const row of f.aoa.slice(f.h + 1)) {
      const g = getterAny(row, map);
      const orderId = str(g(...COL.shopeeOrderId));
      const qty = num(g(...COL.shopeeQty));
      if (!orderId || !(qty > 0)) continue;
      // Kolom angka opsional: kosong, tidak ada, atau berisi teks tanpa angka → NaN,
      // supaya "tidak ada data" tidak tertukar dengan angka 0 (num() mengubah teks seperti "-" menjadi 0).
      const optNum = (names) => {
        const v = g(...names);
        if (typeof v === 'number') return isFinite(v) ? v : NaN;
        return /\d/.test(str(v)) ? num(v) : NaN;
      };
      const filled = getterFilled(row, map);
      lines.push({ orderId, name: str(g(...COL.shopeeName)), sku: str(g(...COL.shopeeSku)), variant: str(g(...COL.shopeeVar)),
        qty, unitPrice: num(g(...COL.shopeePrice)), status: str(g(...COL.shopeeStatus)),
        // Field tambahan (H1/H3). Field lama di atas tidak diubah agar perhitungan yang berjalan tetap sama.
        // SKU variasi dan SKU induk disimpan TERPISAH. SKU induk berlaku untuk satu produk (semua variasinya),
        // jadi tidak boleh dipakai sebagai identitas variasi.
        skuVariant: str(filled(...COL.shopeeSkuVariant)), skuParent: str(filled(...COL.shopeeSkuParent)),
        subtotal: optNum(COL.shopeeSubtotal), priceAfterDisc: optNum(COL.shopeePriceAfterDisc),
        // Fase 2.1: null = kolom status pembatalan/pengembalian TIDAK ADA di file ini (informasi tidak tersedia),
        // berbeda dari '' = kolomnya ada tetapi kosong (tidak ada tanda retur saat export dibuat).
        returnedQty: optNum(COL.shopeeReturnedQty),
        returnStatus: hasReturnStatusCol ? str(g(...COL.shopeeReturnStatus)) : null });
    }
    return { kind: 'shopee_orders', lines };
  }
  function parseTiktokOrders(wb) {
    const f = firstSheetHeader(wb, isTiktokOrderHeader);
    const map = colMap(f.aoa[f.h]);
    const lines = [];
    for (const row of f.aoa.slice(f.h + 1)) {
      const g = getterAny(row, map);
      const orderId = str(g(...COL.ttOrderId)).replace(/^'/, '');
      const qty = num(g(...COL.ttQty));
      if (!/^\d{6,}$/.test(orderId) || !(qty > 0)) continue;   // baris ke-2 CSV TikTok berisi keterangan kolom
      lines.push({ orderId, skuId: str(g(...COL.ttSkuId)).replace(/^'/, ''), sellerSku: str(g(...COL.ttSellerSku)),
        name: str(g(...COL.ttName)), variant: str(g(...COL.ttVar)), qty, subtotal: num(g(...COL.ttSubtotal)), status: str(g(...COL.ttStatus)),
        // Batch 3C (metadata): dipakai hanya sebagai BUKTI kelengkapan baris (subtotal sebelum diskon) dan PENANDA indikasi
        // retur. Tidak pernah dipakai sebagai omzet dan tidak mengurangi HPP. Kolom tidak ada → NaN (bukan 0).
        subtotalBefore: hasAny(f.aoa[f.h], COL.ttSubtotalBefore) ? num(g(...COL.ttSubtotalBefore)) : NaN,
        returnQty: hasAny(f.aoa[f.h], COL.ttReturnQty) ? num(g(...COL.ttReturnQty)) : NaN });
    }
    return { kind: 'tiktok_orders', lines };
  }

  /* ---------- pencocokan Laporan Penghasilan Shopee ↔ export pesanan (H1/H3, Fase 1) ----------
   * Pada data yang sudah divalidasi, Laporan Penghasilan Shopee punya SATU baris per variasi produk, tetapi
   * tidak mencatat nama variasi, jumlah barang, maupun SKU. Export pesanan mencatat semuanya.
   * Fungsi di bawah memasangkan keduanya.
   *
   * Aturan (docs/KAMUS_ANGKA.md A.19.4–A.19.5, disetujui sebagai dasar desain):
   *  - Hanya di dalam NOMOR PESANAN YANG SAMA. Tidak pernah lintas pesanan.
   *  - Pertama dikelompokkan per nama produk, lalu dipasangkan lewat NILAI:
   *    "Harga Produk" di laporan harus sama dengan "Subtotal Pesanan" di export (toleransi 0).
   *  - Urutan baris TIDAK dipakai untuk menebak.
   *  - Satu baris export hanya boleh dipakai sekali → jumlah barang tidak terhitung ganda.
   *  - Kalau tidak bisa dipastikan, status dibiarkan "belum"/"ambigu". Tidak ada tebakan.
   *
   * Arti status:
   *  qtyStatus     terverifikasi = jumlah barang terbukti dari export
   *                belum         = tidak ada bukti yang cukup
   *  variantStatus terverifikasi = variasi yang terjual diketahui pasti
   *                tidak_relevan = produk tanpa variasi (nama variasi kosong di export)
   *                ambigu        = beberapa variasi bernilai sama; mana yang mana tidak bisa dipastikan
   *                belum         = tidak ada pasangan sama sekali
   *
   * Nilai `rule` (alasan hasil): M0 (pesanan tidak ada di export), M1, M2 (pasangan pasti),
   *  M2_ambigu (nilai kembar), nama_tidak_ditemukan, nilai_tidak_cocok, jumlah_kandidat_beda, pesanan_lain.
   *
   * BATAS: status pesanan belum diperiksa. Aturan ini baru divalidasi untuk export "pesanan selesai".
   * Baris dengan status lain (mis. batal) tetap ikut dicocokkan dan hanya DITANDAI di `nonCompletedLines`;
   * keputusan perlakuannya menunggu H2. Pasangan "terverifikasi" berarti jumlah/variasi tercatat di export,
   * BUKAN berarti barang pasti terkirim atau tidak dikembalikan.
   *
   * Fungsi ini MURNI (tidak mengubah input, tidak menyentuh DOM). Sejak Fase 2 dipakai shopeeOrderModal,
   * hanya untuk mode modal per produk.
   */

  /** Nilai rupiah satu baris export: Subtotal Pesanan; bila kolomnya tidak ada, Jumlah × Harga Setelah Diskon. */
  const shopeeLineValue = (l) => {
    if (isOk(l.subtotal)) return l.subtotal;
    if (isOk(l.priceAfterDisc)) return l.qty * l.priceAfterDisc;
    return NaN;   // hanya ada "Harga Awal" atau tidak ada harga → tidak bisa dibandingkan
  };
  const sameValue = (a, b, tol) => isOk(a) && isOk(b) && Math.abs(Math.round(a) - Math.round(b)) <= tol;

  /**
   * @param {string} orderId  nomor pesanan yang dicocokkan
   * @param {{orderId:string,name:string,harga:number}[]} items  baris produk Laporan Penghasilan (pesanan ini)
   * @param {{orderId:string,name:string,variant:string,qty:number}[]} lines  baris export pesanan
   * @returns {{orderId:string, items:object[], groups:object[], unusedLines:number[], nonCompletedLines:number[],
   *            ignored:{items:number,lines:number}}}
   *   items[i] sejajar dengan input items: {rule, qtyStatus, variantStatus, qty, lineIdx, candidateIdx, groupId}
   *   lineIdx / candidateIdx menunjuk indeks di array `lines` yang diberikan.
   */
  function matchShopeeOrder(orderId, items, lines) {
    const tol = 0;   // nilai harus sama persis (keputusan pemilik D2). Toleransi lain butuh izin baru.
    const out = { orderId, items: [], groups: [], unusedLines: [], nonCompletedLines: [], ignored: { items: 0, lines: 0 } };
    const blank = (rule) => ({ rule, qtyStatus: 'belum', variantStatus: 'belum', qty: null, lineIdx: [], candidateIdx: [], groupId: null });

    // Syarat dasar: hanya baris dengan nomor pesanan yang sama yang ikut dicocokkan.
    const myLines = [];
    lines.forEach((l, i) => { if (str(l.orderId) === str(orderId)) myLines.push(i); else out.ignored.lines++; });
    // Tandai (tidak dibuang) baris yang statusnya diketahui dan bukan "Selesai". Lihat BATAS di atas.
    out.nonCompletedLines = myLines.filter((j) => str(lines[j].status) && str(lines[j].status) !== 'Selesai');
    items.forEach((it) => { if (str(it.orderId) !== str(orderId)) out.ignored.items++; });
    out.items = items.map((it) => blank(str(it.orderId) === str(orderId) ? 'M0' : 'pesanan_lain'));

    const used = new Set();   // pencegah hitung ganda: indeks baris export yang sudah dipakai
    const variantOf = (idx) => (str(lines[idx].variant) ? 'terverifikasi' : 'tidak_relevan');

    // Kelompokkan per nama produk (dinormalisasi) di dalam pesanan ini.
    const byName = new Map();
    items.forEach((it, i) => {
      if (out.items[i].rule === 'pesanan_lain') return;
      const k = norm(it.name);
      if (!byName.has(k)) byName.set(k, { itemIdx: [], lineIdx: [] });
      byName.get(k).itemIdx.push(i);
    });
    for (const i of myLines) { const k = norm(lines[i].name); if (byName.has(k)) byName.get(k).lineIdx.push(i); }

    for (const { itemIdx, lineIdx } of byName.values()) {
      if (!myLines.length) continue;                         // M0: pesanan ini tidak ada di export
      if (!lineIdx.length) { itemIdx.forEach((i) => { out.items[i].rule = 'nama_tidak_ditemukan'; }); continue; }

      // M1: tepat satu baris laporan ↔ satu baris export bernama sama, dan nilainya sama.
      if (itemIdx.length === 1 && lineIdx.length === 1) {
        const i = itemIdx[0], j = lineIdx[0];
        if (sameValue(items[i].harga, shopeeLineValue(lines[j]), tol)) {
          used.add(j);
          Object.assign(out.items[i], { rule: 'M1', qtyStatus: 'terverifikasi', variantStatus: variantOf(j), qty: lines[j].qty, lineIdx: [j], candidateIdx: [j] });
        } else out.items[i].rule = 'nilai_tidak_cocok';
        continue;
      }

      // M2: beberapa baris bernama sama. Pasangkan per NILAI yang sama persis.
      const valueKey = (v) => (isOk(v) ? String(Math.round(v)) : 'NaN');
      const linesByVal = new Map();
      for (const j of lineIdx) {
        const k = valueKey(shopeeLineValue(lines[j]));
        if (!linesByVal.has(k)) linesByVal.set(k, []);
        linesByVal.get(k).push(j);
      }
      const itemsByVal = new Map();
      for (const i of itemIdx) {
        const k = valueKey(items[i].harga);
        if (!itemsByVal.has(k)) itemsByVal.set(k, []);
        itemsByVal.get(k).push(i);
      }
      for (const [k, its] of itemsByVal) {
        const cand = k === 'NaN' ? [] : (linesByVal.get(k) || []).filter((j) => !used.has(j));
        if (!cand.length) { its.forEach((i) => { out.items[i].rule = 'nilai_tidak_cocok'; }); continue; }
        if (its.length === 1 && cand.length === 1) {
          // Pasangan unik: pasti.
          const i = its[0], j = cand[0];
          used.add(j);
          Object.assign(out.items[i], { rule: 'M2', qtyStatus: 'terverifikasi', variantStatus: variantOf(j), qty: lines[j].qty, lineIdx: [j], candidateIdx: [j] });
          continue;
        }
        if (its.length === cand.length) {
          // Nilai kembar (mis. dua variasi berharga sama). Kita tahu kelompok baris export ini milik
          // kelompok baris laporan ini, tetapi TIDAK tahu pasangan per baris. Jangan menebak:
          // variasi = ambigu. Jumlah barang hanya pasti bila semua kandidat punya jumlah yang sama.
          const qtys = new Set(cand.map((j) => lines[j].qty));
          const qtyOk = qtys.size === 1;
          const groupId = out.groups.length;
          cand.forEach((j) => used.add(j));
          out.groups.push({ groupId, itemIdx: its.slice(), lineIdx: cand.slice(), qtyTotal: cand.reduce((a, j) => a + lines[j].qty, 0), complete: true });
          its.forEach((i) => Object.assign(out.items[i], {
            rule: 'M2_ambigu', qtyStatus: qtyOk ? 'terverifikasi' : 'belum', variantStatus: 'ambigu',
            qty: qtyOk ? lines[cand[0]].qty : null, lineIdx: [], candidateIdx: cand.slice(), groupId }));
          continue;
        }
        // Jumlah baris laporan ≠ jumlah kandidat bernilai sama → tidak bisa dipasangkan. Baris export
        // tidak dipakai (tetap tersedia) dan statusnya belum.
        its.forEach((i) => Object.assign(out.items[i], { rule: 'jumlah_kandidat_beda', variantStatus: 'ambigu', candidateIdx: cand.slice() }));
      }
    }
    // M4: baris export yang tidak terpakai dicatat, tetapi tidak dipakai untuk pesanan lain.
    out.unusedLines = myLines.filter((j) => !used.has(j));
    return out;
  }

  /* ---------- template modal per produk ---------- */
  const TEMPLATE_HEADER = ['Platform', 'Kode', 'Nama produk', 'Variasi', 'Terjual', 'Harga jual rata-rata (Rp)', 'Modal per unit (Rp)', 'Harga sampul (Rp)'];
  function parseModalTemplate(wb) {
    const f = firstSheetHeader(wb, isModalTemplateHeader);
    const map = colMap(f.aoa[f.h]);
    const entries = [], tidakTerbaca = [];
    for (const row of f.aoa.slice(f.h + 1)) {
      const g = getter(row, map);
      const raw = g('Modal per unit (Rp)'), rawSampul = g('Harga sampul (Rp)');   // kolom sampul opsional (template lama tanpa kolom ini)
      const kode = str(g('Kode')), nama = str(g('Nama produk')), variasi = str(g('Variasi'));
      if (!kode && !nama) continue;
      const tolak = (isi) => tidakTerbaca.push({ kode, nama, variasi, isi: str(isi) });
      // Modal per unit diisi → harga beli (didahulukan). Bila kosong, harga sampul (Langkah 2b) dipakai.
      // Isian yang tidak terbaca TIDAK dianggap 0 dan tidak diganti harga sampul: produk = modal belum diisi.
      if (str(raw) !== '') { const cost = angkaIsian(raw); if (cost >= 0) entries.push({ kode, nama, variasi, cost }); else tolak(raw); continue; }
      if (str(rawSampul) !== '') { const sampul = angkaIsian(rawSampul); if (sampul > 0) entries.push({ kode, nama, variasi, sampul }); else tolak(rawSampul); }
    }
    return { kind: 'modal_template', entries, tidakTerbaca };
  }

  /* ---------- retur ---------- */
  /**
   * Baca jumlah unit dari file retur (H2-A). Membedakan:
   *  'ada'         angka valid (termasuk 0 yang ditulis eksplisit)
   *  'kosong'      kolom ada tetapi sel kosong
   *  'tidak_valid' kolom ada tetapi isinya bukan angka ≥ 0
   *  'tidak_ada'   kolom tidak ada di file
   * Selain 'ada', nilainya NaN (tidak diketahui). Tidak pernah diganti 1 atau 0.
   * Dipakai untuk jumlah unit retur dan nominal refund (keduanya tidak boleh negatif).
   */
  function optField(row, map, names) {
    const name = names.find((n) => n in map);
    if (!name) return { value: NaN, info: 'tidak_ada' };
    const v = row[map[name]];
    if (str(v) === '') return { value: NaN, info: 'kosong' };
    const n = typeof v === 'number' ? v : (/\d/.test(str(v)) ? num(v) : NaN);
    return isOk(n) && n >= 0 ? { value: n, info: 'ada' } : { value: NaN, info: 'tidak_valid' };
  }
  const returnQty = (row, map, names) => { const f = optField(row, map, names); return { qty: f.value, qtyInfo: f.info }; };

  function parseShopeeReturn(wb) {
    const f = firstSheetHeader(wb, headerHas(['No. Pengembalian', 'Solusi Pengembalian Barang/Dana']));
    const map = colMap(f.aoa[f.h]);
    const cases = [];
    for (const row of f.aoa.slice(f.h + 1)) {
      const g = getter(row, map);
      const rid = str(g('No. Pengembalian'));
      if (!rid) continue;
      const status = str(g('Status Pembatalan/ Pengembalian')), solusi = str(g('Solusi Pengembalian Barang/Dana'));
      const alasan = str(g('Alasan Pengembalian'));
      let cat;
      if (/dibatalkan/i.test(status)) cat = 'batal';
      else if (/barang dan dana/i.test(solusi)) cat = 'retur_barang';
      else if (/tidak lengkap/i.test(alasan)) cat = 'tidak_dikirim';
      else if (/tidak menerima/i.test(alasan)) cat = 'paket_bermasalah';
      else cat = 'refund_tanpa_retur';
      cases.push({ key: `S|${rid}|${str(g('Nama Produk'))}|${str(g('Variasi'))}`, platform: 'shopee', orderId: str(g('No. Pesanan')),
        product: str(g('Nama Produk')), variant: str(g('Variasi')), reason: alasan, note: str(g('Catatan Pengembalian Barang')),
        resi: str(g('No. Resi Pengembalian Barang')), returnStatus: str(g('Status Pengembalian Barang')),
        // H2-A/K1: kolom di file asli bernama "Jumlah Produk Dikembalikan" (unit yang direfund). Kolom "Jumlah"
        // tetap didukung untuk format lama. Sebelumnya kolom yang tidak ada terbaca 1.
        ...returnQty(row, map, ['Jumlah Produk Dikembalikan', 'Jumlah']),
        // H2-A/P2: nominal refund kosong/tidak valid = tidak diketahui (dulu terbaca Rp0). Nol eksplisit tetap 0.
        ...(({ value, info }) => ({ amount: value, amountInfo: info, amountSource: info === 'ada' ? 'file_retur' : null }))(optField(row, map, ['Total Pengembalian Dana'])),
        date: date(g('Waktu Pengembalian Diajukan')), cat });
    }
    return { kind: 'shopee_return', cases };
  }
  function parseTiktokReturn(wb) {
    const f = firstSheetHeader(wb, headerHas(['Return Order ID', 'Order ID']));
    const map = colMap(f.aoa[f.h]);
    const cases = [];
    for (const row of f.aoa.slice(f.h + 1)) {
      const g = getter(row, map);
      const rid = str(g('Return Order ID'));
      if (!rid) continue;
      // H2-A: jumlah kosong/tidak valid = tidak diketahui (dulu dianggap 1).
      // P1: file retur TikTok tidak punya kolom nominal refund, jadi nominal = harga satuan × jumlah, HANYA bila
      // harga valid dan jumlah > 0. Jumlah 0 bukan bukti refund Rp0, dan harga kosong/tidak valid bukan Rp0 →
      // nominal tidak diketahui (NaN). Harga 0 yang ditulis eksplisit tetap 0. Jumlah unit tidak pernah diturunkan
      // dari nominal. Kategori "sudah direfund" tetap memakai cara lama (tidak bergantung pada jumlah).
      const { qty, qtyInfo } = returnQty(row, map, ['Return Quantity']);
      const price = optField(row, map, ['Return unit price']);
      const amountOk = isOk(qty) && qty > 0 && price.info === 'ada';
      const amount = amountOk ? price.value * qty : NaN;
      const amountInfo = amountOk ? 'ada' : price.info !== 'ada' ? `harga_${price.info}` : qty === 0 ? 'jumlah_nol' : `jumlah_${qtyInfo}`;
      const refunded = !!date(g('Refund Time')) && num(g('Return unit price')) > 0;
      const type = str(g('Return Type')), reason = str(g('Return Reason')), resi = str(g('Return Logistics Tracking ID'));
      let cat;
      if (!refunded) cat = 'batal';
      else if (resi || /return and refund/i.test(type)) cat = 'retur_barang';
      else if (/arrive on time|did not receive/i.test(reason)) cat = 'paket_bermasalah';
      else if (/missing/i.test(reason)) cat = 'tidak_dikirim';
      else cat = 'refund_tanpa_retur';
      cases.push({ key: `T|${rid}|${str(g('SKU ID'))}`, platform: 'tiktok', orderId: str(g('Order ID')), skuId: str(g('SKU ID')),
        product: str(g('Product Name')), variant: str(g('SKU Name')), reason, note: str(g('Buyer Note')),
        resi, returnStatus: str(g('Return Status')), qty, qtyInfo, amount, amountInfo,
        amountSource: amountOk ? 'harga_satuan_x_jumlah' : null, date: date(g('Time Requested')), cat });
    }
    return { kind: 'tiktok_return', cases };
  }

  function parseWorkbook(wbAsli) {
    const wb = gabungPenghasilanTerpecah(wbAsli);   // Laporan Penghasilan Shopee besar yang dipecah per 10.000 baris
    const kind = detect(wb);
    const fn = { shopee_income: parseShopeeIncome, tiktok_income: parseTiktokIncome, shopee_return: parseShopeeReturn,
      tiktok_return: parseTiktokReturn, shopee_orders: parseShopeeOrders, tiktok_orders: parseTiktokOrders, modal_template: parseModalTemplate }[kind];
    return fn ? fn(wb) : { kind };
  }

  /* ---------- gabung ---------- */
  const CAT_LABEL = {
    tidak_dikirim: 'Barang kurang / stok kosong (tidak dikirim)',
    retur_barang: 'Retur barang ke penjual',
    paket_bermasalah: 'Paket terlambat / tidak sampai',
    refund_tanpa_retur: 'Refund tanpa pengembalian barang',
    batal: 'Pengajuan dibatalkan / ditolak',
  };
  const CHECK_CATS = new Set(['retur_barang', 'paket_bermasalah', 'refund_tanpa_retur']);
  const BUCKETS = [[0, 50000, '< Rp50 rb'], [50000, 100000, 'Rp50–100 rb'], [100000, 200000, 'Rp100–200 rb'],
    [200000, 500000, 'Rp200–500 rb'], [500000, Infinity, '≥ Rp500 rb']];

  /* ---------- P11 (R1–R3): penggabungan Laporan Penghasilan dari beberapa file ----------
   * Identitas baris = ISI finansialnya (bukan ID saja, bukan beberapa kolom saja). Aturan yang dipakai:
   *  1. Di dalam SATU file tidak ada deduplikasi (kecuali pesanan Shopee yang tercatat dua kali dengan isi sama):
   *     ringkasan resmi file hanya cocok bila semua barisnya dihitung.
   *  2. Antarfile, baris dengan isi sama dihitung sekali (jumlah kemunculan maksimum di satu file).
   *  3. Pada rentang tanggal yang dicakup dua file sekaligus, isi kelompok transaksi (ID pesanan/penyesuaian) harus
   *     sama. Berbeda → KONFLIK versi: seluruh kelompok DITAHAN (tidak masuk total maupun laba, tidak dipilih versi
   *     mana pun, tidak dianggap 0). File yang mencakup tanggal itu tetapi tidak memuat ID-nya sama sekali →
   *     "tidak saling lengkap": baris tetap dihitung, gabungan ditandai perlu dicek.
   *  4. Rekaman yang harus unik (pesanan Shopee, baris asal TikTok) dengan isi berbeda antarfile → konflik, di luar
   *     rentang tanggal mana pun.
   * Hanya kasus 1–2 yang diuji dengan file asli (file identik, periode berurutan); 3–4 baru diuji sintetis.
   */
  const inCov = (d, c) => !!(d && c && (!c.from || d >= c.from) && (!c.to || d <= c.to));
  const sameBag = (a, b) => {
    if (a.length !== b.length) return false;
    const n = new Map(); a.forEach((x) => n.set(x, (n.get(x) || 0) + 1));
    return b.every((x) => { const k = n.get(x); if (!k) return false; n.set(x, k - 1); return true; });
  };
  /**
   * @param groups Map gid → Map(indeks file → [{sig, date, seq, rec, strict}])
   * @param covs   cakupan tanggal per indeks file ({from,to} atau null bila tidak diketahui)
   * @returns { kept: rec[] (urutan asli), held: [{gid, versi:[{file, recs}]}], dupes, tidakLengkap }
   */
  function unionGroups(groups, covs, statusCovs = null) {
    const kept = [], held = []; let dupes = 0, tidakLengkap = 0, belumPasti = 0;
    for (const [gid, byFile] of groups) {
      const fs = [...byFile.keys()];
      let conflict = false, incomplete = false;
      const strictSets = fs.map((f) => byFile.get(f).filter((x) => x.strict).map((x) => x.sig)).filter((x) => x.length);
      if (strictSets.some((set) => !sameBag([...new Set(set)], [...new Set(strictSets[0])]))) conflict = true;
      for (const a of fs) for (let b = 0; b < covs.length && !conflict; b++) {
        if (b === a || !covs[a] || !covs[b]) continue;
        const both = (d) => inCov(d, covs[a]) && inCov(d, covs[b]);
        const A = byFile.get(a).filter((x) => both(x.date)).map((x) => x.sig);
        const B = (byFile.get(b) || []).filter((x) => both(x.date)).map((x) => x.sig);
        if (!sameBag(A, B)) { if (byFile.has(b)) conflict = true; else incomplete = true; }
      }
      if (conflict) { held.push({ gid, versi: fs.map((f) => ({ file: f, recs: byFile.get(f).map((x) => x.rec) })) }); continue; }
      // P13: pemeriksaan tambahan dengan PERIODE RESMI (hanya status; angka tidak berubah). Perbedaan yang hanya terlihat
      // dengan periode resmi berarti identitas transaksinya belum dapat dipastikan (bisa versi lain, bisa transaksi lain).
      let unsure = false;
      if (statusCovs) for (const a of fs) for (let b = 0; b < statusCovs.length; b++) {
        if (b === a || !statusCovs[a] || !statusCovs[b]) continue;
        const both = (d) => inCov(d, statusCovs[a]) && inCov(d, statusCovs[b]);
        const A = byFile.get(a).filter((x) => both(x.date)).map((x) => x.sig);
        const B = (byFile.get(b) || []).filter((x) => both(x.date)).map((x) => x.sig);
        if (!sameBag(A, B)) { if (byFile.has(b)) unsure = true; else incomplete = true; }
      }
      if (incomplete) tidakLengkap++;
      if (unsure) belumPasti++;
      const best = new Map();
      for (const f of fs) {
        const bag = new Map();
        for (const x of byFile.get(f)) { if (!bag.has(x.sig)) bag.set(x.sig, []); bag.get(x.sig).push(x); }
        for (const [sg, list] of bag) if (!best.has(sg) || list.length > best.get(sg).length) best.set(sg, list);
      }
      const total = fs.reduce((a, f) => a + byFile.get(f).length, 0);
      let k = 0;
      for (const list of best.values()) { kept.push(...list); k += list.length; }
      dupes += total - k;
    }
    kept.sort((a, b) => a.seq - b.seq);
    return { kept: kept.map((x) => x.rec), held, dupes, tidakLengkap, belumPasti };
  }
  const R2 = (v) => (isOk(v) ? Math.round(v * 100) / 100 : String(v));
  const sigShopeeOrder = (o, items) => JSON.stringify([o.id, o.orderDate, o.payDate, ...['harga', 'refund', 'voucher', 'ship', 'admin', 'proses', 'xtra', 'ams', 'lain', 'total'].map((k) => R2(o[k])),
    items.map((it) => [it.productId, it.name, R2(it.harga), R2(it.refund), R2(it.total)]).sort((a, b) => byText(JSON.stringify(a), JSON.stringify(b)))]);
  const sigTiktokRow = (r) => JSON.stringify([r.id, r.jenis, r.orderDate, r.payDate, r.source, ...['settle', 'sales', 'totalBiaya', 'pre', 'preGross', 'refundAfter', 'subAfter'].map((k) => R2(r[k])),
    Object.keys(r.fees).sort().map((k) => R2(r.fees[k])), r.lines.map((l) => `${l.skuId}*${l.qty}`).sort()]);
  /** Gabungkan Laporan Penghasilan Shopee & TikTok (lihat aturan di atas). */
  function mergeIncome(parsed, out) {
    let seq = 0;
    const push = (groups, gid, f, x) => { if (!groups.has(gid)) groups.set(gid, new Map()); const g = groups.get(gid); if (!g.has(f)) g.set(f, []); g.get(f).push({ ...x, seq: seq++ }); };
    const covOf = (p) => (p.check && (p.check.from || p.check.to) ? { from: p.check.from || '', to: p.check.to || '' } : null);
    // Shopee: pesanan (+ baris SKU) dan penyesuaian
    const sh = parsed.filter((p) => p.kind === 'shopee_income'), shCov = sh.map(covOf);
    const orderGroups = new Map(), adjGroups = new Map();
    sh.forEach((p, f) => {
      const items = new Map();
      for (const it of p.items) { if (!items.has(it.orderId)) items.set(it.orderId, []); items.get(it.orderId).push(it); }
      const seen = new Map();
      for (const o of p.orders) {
        const its = items.get(o.id) || [], sig = sigShopeeOrder(o, its);
        if (seen.get(o.id) === sig) { out.dupes++; continue; }   // pesanan sama tercatat dua kali dalam satu file
        seen.set(o.id, sig);
        push(orderGroups, o.id, f, { sig, date: o.payDate, strict: true, rec: { o, items: its } });
      }
      for (const a of p.adjustments) push(adjGroups, `${a.orderId}|${a.type}`, f, { sig: a.key, date: a.date, strict: false, rec: a });
    });
    const so = unionGroups(orderGroups, shCov), sa = unionGroups(adjGroups, shCov);
    for (const { o, items } of so.kept) { out.shopeeOrders.set(o.id, o); out.shopeeItems.push(...items); }
    sa.kept.forEach((a, i) => out.shopeeAdj.set(`${a.key}#${i}`, a));
    // TikTok: semua baris (pesanan, susulan, penyesuaian) dikelompokkan per ID
    const tt = parsed.filter((p) => p.kind === 'tiktok_income'), ttCov = tt.map(covOf);
    const rowGroups = new Map();
    tt.forEach((p, f) => { for (const r of p.rows) push(rowGroups, r.id, f, { sig: sigTiktokRow(r), date: r.payDate, strict: r.isOrder && r.preGross > 0, rec: r }); });
    // P13: konflik (penahanan) tetap memakai cakupan TERAMATI seperti P11, sehingga tidak ada transaksi yang ditahan
    // hanya karena periode resmi tumpang tindih. Periode resmi dipakai untuk status kelengkapan dan identitas.
    const ttCovResmi = tt.map((p) => (p.check.periode && p.check.periode.status === 'resmi' ? { from: p.check.periode.from, to: p.check.periode.to } : covOf(p)));
    const tr = unionGroups(rowGroups, ttCov, ttCovResmi);
    const used = new Map();
    for (const r of tr.kept) {
      // Baris kembar yang sah dalam satu file tetap dihitung; kuncinya dibuat unik per kemunculan.
      const n = used.get(r.key) || 0; used.set(r.key, n + 1);
      out.tiktok.set(n ? `${r.key}#${n}` : r.key, n ? { ...r, key: `${r.key}#${n}` } : r);
    }
    out.dupes += so.dupes + sa.dupes + tr.dupes;
    out.gabungan = {
      shopee: { pesananDitahan: so.held.map((h) => ({ id: h.gid, versi: h.versi.map((v) => ({ file: v.file, ...v.recs.reduce((a, x) => ({ penjualan: a.penjualan + x.o.harga + x.o.refund + x.o.voucher, dana: a.dana + x.o.total, tanggalPesanan: x.o.orderDate }), { penjualan: 0, dana: 0 }) })) })),
        penyesuaianDitahan: sa.held.map((h) => ({ id: h.gid, versi: h.versi.map((v) => ({ file: v.file, nilai: v.recs.reduce((a, x) => a + x.amount, 0), tanggal: (v.recs[0] || {}).date })) })),
        duplikat: so.dupes + sa.dupes, tidakLengkap: so.tidakLengkap + sa.tidakLengkap, file: sh.length },
      tiktok: { pesananDitahan: tr.held.map((h) => ({ id: h.gid, versi: h.versi.map((v) => ({ file: v.file, penjualan: v.recs.filter((x) => x.isOrder).reduce((a, x) => a + x.sales, 0), dana: v.recs.reduce((a, x) => a + x.settle, 0),
        tanggalPesanan: (v.recs.find((x) => x.orderDate) || {}).orderDate || '', tanggalBayar: (v.recs[0] || {}).payDate || '', pesanan: v.recs.some((x) => x.isOrder) })) })),
        duplikat: tr.dupes, tidakLengkap: tr.tidakLengkap, identitasBelumPasti: tr.belumPasti, file: tt.length },
    };
  }

  function merge(parsed) {
    const out = { shopeeOrders: new Map(), shopeeItems: [], shopeeAdj: new Map(), tiktok: new Map(), cases: new Map(),
      shopeeLines: new Map(), tiktokLines: new Map(), dupes: 0,
      // Pesanan Shopee yang muncul di ≥2 versi export yang isinya berbeda → hasil pembandingan (lihat
      // resolveShopeeVersions). Pesanan yang hanya punya satu versi tidak tercatat di sini.
      shopeeOrderMeta: new Map(),
    };
    const shopeeVersions = new Map();   // nomor pesanan → Map(isi versi → baris) dari semua file export Shopee
    const caseVersions = new Map();     // kunci kasus retur → Map(isi → kasus) dari semua file retur
    const seenLine = new Set();
    for (const p of parsed) {
      if (p.kind === 'shopee_income' || p.kind === 'tiktok_income') {
        continue;   // digabung di mergeIncome (P11)
      } else if (p.kind === 'shopee_return' || p.kind === 'tiktok_return') {
        // H2-A: kasus yang sama bisa muncul di beberapa file retur. Simpan semua versinya; versi final dipilih
        // menurut isinya (bukan urutan unggah) di finalizeCases.
        for (const c of p.cases) {
          if (!caseVersions.has(c.key)) caseVersions.set(c.key, new Map());
          caseVersions.get(c.key).set(caseSer(c), c);
        }
      } else if (p.kind === 'shopee_orders') {
        collectShopeeLines(p.lines, shopeeVersions);
      } else if (p.kind === 'tiktok_orders') {
        const target = out.tiktokLines;   // TikTok: mekanisme dedup lama, tidak diubah
        for (const l of p.lines) {
          const k = `${p.kind}|${l.orderId}|${l.sku || l.skuId}|${l.name}|${l.variant}|${l.qty}`;
          if (seenLine.has(k)) continue;           // export yang sama diunggah dua kali
          seenLine.add(k);
          if (!target.has(l.orderId)) target.set(l.orderId, []);
          target.get(l.orderId).push(l);
        }
      }
    }
    mergeIncome(parsed, out);
    finalizeShopeeLines(shopeeVersions, out);
    produkDariExport(out);
    finalizeCases(caseVersions, out);
    return out;
  }

  /**
   * Tahap 2 format lama (disetujui pemilik 25 Nov 2026): Laporan Penghasilan Shopee format lama tidak punya baris produk,
   * jadi produk setiap pesanan diambil dari Export Pesanan lewat nomor pesanan. Uang pesanan dibagi ke baris produk:
   *  - jumlah nilai baris export (harga setelah diskon × jumlah) = harga produk di laporan → nilai baris apa adanya ('tepat');
   *  - berbeda / nilai tidak ada → dibagi sebanding nilai (atau jumlah barang) dan berlabel 'perkiraan';
   *  - refund penuh → semua baris direfund penuh; refund sebagian → dibagi sebanding (uang saja). Jumlah barang HPP tetap
   *    mengikuti aturan refund parsial yang ada (A.19.1): nominal refund tidak menentukan unit.
   * Baris berstatus "Batal" tidak dipakai. Pesanan tanpa baris export tetap dihitung di total toko (tanpa produk).
   */
  function produkDariExport(out) {
    const st = { pesanan: 0, dariExport: 0, tepat: 0, perkiraan: 0, tanpaExport: 0, bulanTanpaExport: {} };
    const adaItem = new Set(out.shopeeItems.map((it) => it.orderId));
    for (const o of out.shopeeOrders.values()) {
      if (!o.tanpaProduk || adaItem.has(o.id)) continue;
      st.pesanan++;
      const ls = (out.shopeeLines.get(o.id) || []).filter((l) => str(l.status) !== 'Batal');
      if (!ls.length) { st.tanpaExport++; const b = monthOf(o.orderDate) || '—'; st.bulanTanpaExport[b] = (st.bulanTanpaExport[b] || 0) + 1; continue; }
      st.dariExport++;
      const nilai = ls.map(shopeeLineValue), semuaAda = nilai.every(isOk);
      const jumlahNilai = semuaAda ? nilai.reduce((a, v) => a + v, 0) : NaN;
      const tepat = semuaAda && Math.round(jumlahNilai) === Math.round(o.harga);
      if (tepat) st.tepat++; else st.perkiraan++;
      const bobot = semuaAda && jumlahNilai > 0 ? nilai : ls.map((l) => l.qty);
      const totalBobot = bobot.reduce((a, v) => a + v, 0) || ls.length;
      const refundPenuh = o.refund < 0 && Math.abs(o.harga + o.refund) < 1;
      ls.forEach((l, i) => {
        const porsi = totalBobot ? (bobot[i] || 0) / totalBobot : 1 / ls.length;
        const harga = tepat ? nilai[i] : o.harga * porsi;
        const refund = o.refund === 0 ? 0 : refundPenuh ? -harga : o.refund * porsi;
        out.shopeeItems.push({ orderId: o.id, productId: '', name: l.name, harga, refund, total: o.total * porsi, orderDate: o.orderDate,
          dariExport: true, alokasi: tepat ? 'tepat' : 'perkiraan' });
      });
    }
    out.shopeeFormatLama = st.pesanan ? st : null;
  }

  /** Isi kasus retur yang relevan untuk angka/status (dipakai membandingkan versi antar file). */
  const caseSer = (c) => JSON.stringify([c.qty, c.qtyInfo, c.amount, c.cat, c.returnStatus, c.resi, c.reason, c.date].map(shNum));
  /**
   * Satu kasus per kunci. Bila beberapa file memuat kasus yang sama dengan isi BERBEDA (mis. status berubah),
   * dipakai versi pertama menurut urutan isi agar hasil tidak bergantung urutan unggah, dan kasus ditandai
   * `versiBerbeda` → jumlah unitnya tidak dianggap pasti (lihat returnUnits di compute).
   */
  function finalizeCases(caseVersions, out) {
    for (const [key, vm] of caseVersions) {
      const vs = [...vm.entries()].sort((a, b) => byText(a[0], b[0]));
      out.cases.set(key, vs.length === 1 ? vs[0][1] : { ...vs[0][1], versiBerbeda: true });
    }
  }

  /* ---------- export pesanan Shopee dari beberapa file (H1/H3 Fase 2 A3 + Fase 2.1) ----------
   * Satu pesanan bisa muncul di beberapa file export (file diunggah ulang, periode tumpang tindih, export lama
   * dan baru). Export tidak punya nomor baris unik, jadi baris dibandingkan bertingkat (keputusan pemilik):
   *  1. Identitas wajib  : nama, variasi, jumlah. Selalu ada di semua format. Jumlah baris per kombinasi ini
   *                        harus sama di semua versi; bila tidak → konflik FINANSIAL.
   *  2. Field opsional   : SKU variasi (identitas), harga setelah diskon dan subtotal (finansial). Dibandingkan
   *                        HANYA bila tersedia di kedua versi. Tidak tersedia ≠ 0 dan ≠ "sama".
   *  3. Metadata status  : Status Pesanan, status pembatalan/pengembalian, returnedQty. Bukan identitas: bila
   *                        berbeda → konflik STATUS. Tanda retur/belum selesai digabung dari semua versi.
   * Semua keputusan memakai urutan ISI, tidak pernah urutan unggah, sehingga hasilnya sama untuk urutan apa pun.
   * Dalam SATU file, semua baris tetap dipakai (dua baris kembar yang sah tidak dibuang).
   */
  const SH_OPTIONAL = [
    { f: 'skuVariant', kind: 'identitas', ok: (v) => str(v) !== '' },   // SKU kosong = tidak ada informasi
    { f: 'priceAfterDisc', kind: 'finansial', ok: isOk },
    { f: 'subtotal', kind: 'finansial', ok: isOk },
  ];
  const shNum = (v) => (typeof v === 'number' && !isFinite(v) ? 'NaN' : v);
  const shKey1 = (l) => [l.name, l.variant, l.qty].map(String).join('|');
  const shLineSer = (l) => JSON.stringify([l.name, l.variant, l.qty, l.skuVariant, l.sku, l.unitPrice, l.priceAfterDisc,
    l.subtotal, l.status, l.returnStatus, l.returnedQty].map(shNum));
  const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  /** Multiset (kumpulan nilai yang boleh kembar) dalam bentuk teks yang bisa dibandingkan. */
  const multiset = (vals) => vals.map((v) => String(shNum(v))).sort().join('\u0001');
  const isSubMultiset = (part, whole) => {
    const left = whole.map((v) => String(shNum(v)));
    return part.every((v) => { const i = left.indexOf(String(shNum(v))); if (i < 0) return false; left.splice(i, 1); return true; });
  };

  /**
   * Kumpulkan isi pesanan dari SATU file export Shopee sebagai "versi". Versi yang isinya sama persis (file sama
   * diunggah ulang, atau hanya urutan barisnya berbeda) disimpan sekali → baris tidak pernah digandakan.
   */
  function collectShopeeLines(lines, versions) {
    const byOrder = new Map();
    for (const l of lines) { if (!byOrder.has(l.orderId)) byOrder.set(l.orderId, []); byOrder.get(l.orderId).push(l); }
    for (const [orderId, ls] of byOrder) {
      const ser = ls.map(shLineSer).sort().join('\n');     // diurutkan → urutan baris tidak berpengaruh
      const rowSer = ls.map(shLineSer).join('\n');           // urutan baris asli, hanya untuk memilih secara tetap
      if (!versions.has(orderId)) versions.set(orderId, new Map());
      const vm = versions.get(orderId), old = vm.get(ser);
      if (!old || rowSer < old.rowSer) vm.set(ser, { ls, rowSer });
    }
  }

  /** Tetapkan baris final tiap pesanan. Versi diurutkan menurut isinya, bukan urutan unggah. */
  function finalizeShopeeLines(versions, out) {
    for (const [orderId, vm] of versions) {
      const vs = [...vm.entries()].sort((a, b) => byText(a[0], b[0])).map((e) => e[1].ls);
      if (vs.length === 1) { out.shopeeLines.set(orderId, vs[0]); continue; }
      const r = resolveShopeeVersions(vs);
      out.shopeeLines.set(orderId, r.lines);
      out.shopeeOrderMeta.set(orderId, r.meta);
    }
  }

  /**
   * Bandingkan ≥2 versi isi satu pesanan.
   * @param vs  daftar versi (masing-masing daftar baris), sudah diurutkan menurut isi
   * @returns {{lines: object[], meta: {versi, finansial, identitas, sebagian, status, tandaRetur,
   *            statusBelumSelesai, infoRetur}}}
   *   finansial  = jumlah baris, harga, atau subtotal berbeda → kuantitas belum, HPP tidak diketahui
   *   identitas  = SKU variasi berbeda (finansial sama) → kuantitas tetap, HPP tidak diketahui
   *   sebagian   = ada info di versi lain yang tidak bisa digabung dengan aman → HPP belum terverifikasi
   *   status     = Status Pesanan / status retur / returnedQty berbeda → HPP belum terverifikasi
   *   tandaRetur, statusBelumSelesai = gabungan dari SEMUA versi; infoRetur = ada versi yang punya info retur
   *   skuSatuSumber = SKU variasi hanya ada di sebagian versi → HPP yang modalnya dicari lewat SKU itu "belum"
   */
  function resolveShopeeVersions(vs) {
    const meta = { versi: vs.length, finansial: false, identitas: false, sebagian: false, status: false,
      tandaRetur: false, statusBelumSelesai: false, infoRetur: false, skuSatuSumber: false };
    const groups = vs.map((ls) => {
      const g = new Map();
      for (const l of ls) { const k = shKey1(l); if (!g.has(k)) g.set(k, []); g.get(k).push(l); }
      return g;
    });
    const keys = [...new Set(groups.flatMap((g) => [...g.keys()]))].sort(byText);
    // Bandingkan nilai satu field sebagai multiset, HANYA antar versi yang punya info untuk semua baris kelompok.
    const differs = (lists, ok, get) => new Set(lists.filter((ls) => ls.length && ls.every((l) => ok(get(l))))
      .map((ls) => multiset(ls.map(get)))).size > 1;

    // Tingkat 1: identitas wajib.
    for (const k of keys) if (new Set(groups.map((g) => (g.get(k) || []).length)).size > 1) meta.finansial = true;

    // Tingkat 3: metadata status. Gabungan "ada tanda di salah satu versi" tidak bergantung urutan.
    for (const ls of vs) for (const l of ls) {
      if (str(l.returnStatus) !== '' || l.returnedQty > 0) meta.tandaRetur = true;
      if (str(l.status) && str(l.status) !== 'Selesai') meta.statusBelumSelesai = true;
    }
    meta.infoRetur = vs.some((ls) => ls.every((l) => l.returnStatus !== null || isOk(l.returnedQty)));
    for (const k of keys) {
      const lists = groups.map((g) => g.get(k) || []);
      if (differs(lists, (v) => str(v) !== '', (l) => l.status)
        || differs(lists, (v) => v !== null, (l) => l.returnStatus)
        || differs(lists, isOk, (l) => l.returnedQty)) meta.status = true;
    }
    // SKU variasi hanya tercatat di sebagian versi: bukan konflik, tetapi juga belum terbukti sama (lihat shopeeOrderModal).
    for (const k of keys) {
      const hasSku = groups.map((g) => (g.get(k) || []).some((l) => str(l.skuVariant) !== ''));
      if (hasSku.includes(true) && hasSku.includes(false)) meta.skuSatuSumber = true;
    }
    // Konflik finansial: baris versi pertama (menurut isi) hanya untuk tampilan; jumlahnya tidak dipakai.
    if (meta.finansial) return { lines: vs[0], meta };

    // Tingkat 2: field opsional, per kelompok identitas wajib.
    const lines = [];
    for (const k of keys) {
      const lists = groups.map((g) => g.get(k));
      for (const { f, kind, ok } of SH_OPTIONAL) if (differs(lists, ok, (l) => l[f])) meta[kind] = true;
      if (lists[0].length === 1) {
        // Tiap versi punya tepat SATU baris untuk kombinasi ini → pasangan barisnya pasti, field boleh digabung.
        // Nilai yang tidak tersedia diambil dari versi yang punya, tidak pernah diisi 0.
        const merged = { ...lists[0][0] };
        for (const { f, ok } of SH_OPTIONAL) { const src = lists.find((ls) => ok(ls[0][f])); if (src) merged[f] = src[0][f]; }
        lines.push(merged);
        continue;
      }
      // Beberapa baris kembar: pasangan antar versi TIDAK bisa dibuktikan, jadi field tidak digabung lintas baris.
      // Dipakai satu versi utuh dengan info terlengkap. Ini aturan teknis agar hasil tetap sama, BUKAN bukti.
      const info = (ls) => ls.reduce((a, l) => a + SH_OPTIONAL.filter(({ f, ok }) => ok(l[f])).length, 0);
      let best = 0;
      lists.forEach((ls, i) => { if (info(ls) > info(lists[best])) best = i; });
      const chosen = lists[best];
      for (const { f, kind, ok } of SH_OPTIONAL) {
        const chosenVals = chosen.filter((l) => ok(l[f])).map((l) => l[f]);
        const chosenFull = chosenVals.length === chosen.length;
        for (const ls of lists) {
          if (ls === chosen) continue;
          const vals = ls.filter((l) => ok(l[f])).map((l) => l[f]);
          if (!vals.length) continue;
          if (chosenFull) { if (!isSubMultiset(vals, chosenVals)) meta[kind] = true; }   // nilai versi lain bertentangan
          else if (multiset(vals) !== multiset(chosenVals)) meta.sebagian = true;        // info versi lain tidak terpakai
        }
      }
      lines.push(...chosen);
    }
    return { lines, meta };
  }

  /* ---------- modal ---------- */
  const acuanReady = (s) => isOk(s.mitra) && s.mitra >= 0 && s.mitra < 100;
  const modeOf = (s) => (s.modalMode === 'acuan' || (!s.modalMode && isOk(s.mitra)) ? 'acuan' : 'produk');

  /** Modal ÷ harga jual Shopee pada tanggal d (mode harga acuan). NaN jika diskon pemasok belum diisi. */
  function shopeeRatio(settings, d) {
    if (!acuanReady(settings)) return NaN;
    const periods = [...(settings.periods || [])].sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    if (!periods.length) return NaN;
    let p = periods[0];
    for (const q of periods) if (!q.start || q.start <= (d || '')) p = q;
    const sell = (1 + (p.markup || 0) / 100) * (1 - (p.disc || 0) / 100);
    return sell > 0 ? (1 - settings.mitra / 100) / sell : NaN;
  }

  /** Indeks katalog modal: cari berdasarkan kode (SKU/ID) atau nama (+variasi). */
  /**
   * Daftar modal untuk pencarian per baris.
   * - `entries`: modal yang diisi seller (manual/template).
   * - `priceList`: price list seller (Langkah 2a, KAMUS A.21) {jenis:'modal'|'sampul', baris:[[kode,nama,variasi,harga]]}.
   *   Modal per unit = harga modal, atau harga sampul × (1 − diskon pemasok `mitra`%). Tanpa pembulatan.
   *   Harga sampul tanpa diskon pemasok yang sah → price list tidak dipakai (tidak dianggap diskon 0).
   *   Kode atau nama yang muncul dengan modal berbeda = konflik → tidak dipakai lewat kunci itu.
   * find(codes, name, variant, {sumber}): kode → nama + variasi → nama, dari SATU sumber: 'manual' (bawaan, semua jalur
   * lama termasuk TikTok) atau 'pricelist'. Aturan "modal manual selalu menang" ada di shopeeCostOf (KAMUS A.21).
   */
  function buildCatalog(entries = [], extraPct = 0, priceList = null, mitra = null) {
    const byCode = new Map(), byName = new Map();
    const mult = 1 + (isOk(extraPct) && extraPct > 0 ? extraPct / 100 : 0);
    // Langkah 2b (KAMUS A.21): entri boleh berisi harga sampul (`sampul`) alih-alih harga beli (`cost`).
    // Modal = sampul × (100 − diskon pemasok) / 100, tanpa pembulatan. Diskon kosong → entri tidak dipakai (bukan diskon 0).
    const diskonPct = isOk(mitra) && mitra >= 0 && mitra < 100 ? mitra : NaN;
    let sampulTanpaDiskon = 0;
    /** Modal per unit dari satu isian (harga beli `cost` atau harga sampul `sampul`). NaN bila tidak bisa dihitung. */
    const modalIsian = (x) => (isOk(x.cost) && x.cost >= 0 ? x.cost : isOk(x.sampul) && x.sampul > 0 && isOk(diskonPct) ? x.sampul * (100 - diskonPct) / 100 : NaN);
    for (const raw of entries) {
      // Riwayat modal (KAMUS A.23): catatan bertanggal; modal entri yang ada = modal awal (sebelum catatan pertama).
      const riwayat = normRiwayat(raw.riwayat, modalIsian);
      let base = raw.cost, sampul = null;
      if (!isOk(base) && isOk(raw.sampul) && raw.sampul > 0) {
        if (!isOk(diskonPct)) { sampulTanpaDiskon++; if (!riwayat) continue; }
        else { sampul = raw.sampul; base = raw.sampul * (100 - diskonPct) / 100; }
      }
      if (!riwayat && (!isOk(base) || base < 0)) continue;
      const e = { ...raw, baseCost: isOk(base) && base >= 0 ? base : NaN, cost: isOk(base) && base >= 0 ? base * mult : NaN, ...(sampul ? { hargaSampul: sampul } : {}),
        ...(riwayat ? { riwayat, mult } : {}) };   // baseCost = modal per unit menurut isian penjual
      if (e.kode) byCode.set(norm(e.kode), e);
      if (e.nama) {
        if (e.variasi) byName.set(norm(`${e.nama} ${e.variasi}`), e);
        if (!byName.has(norm(e.nama)) || !e.variasi) byName.set(norm(e.nama), e);
      }
    }
    const pl = buildPriceList(priceList, mitra, mult);
    const cariIn = (m, codes, name, variant) => {
      for (const c of codes) if (c && m.code.has(norm(c))) return m.code.get(norm(c));
      return null;
    };
    const cariNama = (m, key) => (key && m.name.has(key) ? m.name.get(key) : null);
    const manual = { code: byCode, name: byName };
    return {
      size: byCode.size + byName.size,
      /** Modal entri pada tanggal pesanan (entri ber-riwayat); entri tanpa riwayat dikembalikan apa adanya. */
      pada: modalPada,
      /** Jumlah entri harga sampul yang tidak dipakai karena diskon pemasok belum diisi. */
      sampulTanpaDiskon,
      priceList: pl ? { dipakai: pl.siap, baris: pl.baris, konflikKode: pl.konflikKode.size, konflikNama: pl.konflikNama.size } : null,
      /** Price list siap dipakai (ada baris, dan harga sampul punya diskon pemasok). */
      priceListSiap: !!(pl && pl.siap),
      /** Baris price list yang benar-benar dipakai sebagai modal (tidak termasuk yang kalah oleh modal manual). */
      tandaiTerpakai: (e) => { if (pl && e && e.sumber === 'pricelist') pl.terpakai.add(e); },
      priceListTerpakai: () => (pl ? pl.terpakai.size : 0),
      /** opt.sumber: 'manual' (bawaan) = hanya modal isian seller; 'pricelist' = hanya price list. */
      find(codes, name, variant, opt = {}) {
        const m = opt.sumber === 'pricelist' ? (pl && pl.siap ? pl : null) : manual;
        if (!m) return null;
        { const e = cariIn(m, codes); if (e) return e; }
        if (name && variant) { const e = cariNama(m, norm(`${name} ${variant}`)); if (e) return e; }
        if (name) { const e = cariNama(m, norm(name)); if (e) return e; }
        return null;
      },
    };
  }

  /**
   * Riwayat modal (Langkah R1, KAMUS A.23). Catatan sah = tanggal YYYY-MM-DD + harga beli atau harga sampul; jumlah
   * opsional (> 0). Diurutkan menurut tanggal. Catatan harga sampul tanpa diskon pemasok tetap disimpan dengan modal NaN
   * (bila catatan itu yang berlaku, modal tidak diketahui; tidak memakai catatan lain). null bila tidak ada catatan.
   */
  function normRiwayat(list, modalIsian) {
    if (!Array.isArray(list)) return null;
    const out = list.filter((x) => x && /^\d{4}-\d{2}-\d{2}$/.test(String(x.mulai)) && ((isOk(x.cost) && x.cost >= 0) || (isOk(x.sampul) && x.sampul > 0)))
      .map((x) => ({ mulai: x.mulai, modal: modalIsian(x), jumlah: isOk(x.jumlah) && x.jumlah > 0 ? x.jumlah : null, ...(isOk(x.sampul) && !isOk(x.cost) ? { sampul: x.sampul } : {}) }))
      .sort((a, b) => a.mulai.localeCompare(b.mulai));
    return out.length ? out : null;
  }
  /**
   * Modal entri pada tanggal pesanan `tgl` (YYYY-MM-DD…).
   *  - Entri tanpa riwayat → entri itu sendiri.
   *  - Tanggal tidak ada → null (tidak diketahui).
   *  - Belum ada catatan sampai tanggal itu → modal awal bila ada, selain itu null.
   *  - Semua catatan sampai tanggal itu punya jumlah → rata-rata tertimbang kumulatif (Tingkat 2).
   *  - Selain itu → catatan terakhir sampai tanggal itu (Tingkat 1).
   * Hasil: salinan entri dengan baseCost/cost tanggal itu + `metodeRiwayat` ('awal' | 'tanggal' | 'rata'), atau null.
   */
  function modalPada(e, tgl) {
    if (!e || !e.riwayat) return e;
    const d = String(tgl || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
    const berlaku = e.riwayat.filter((x) => x.mulai <= d);
    let base, metode;
    if (!berlaku.length) { base = e.baseCost; metode = 'awal'; }
    else if (berlaku.every((x) => x.jumlah)) {
      const n = berlaku.reduce((a, x) => a + x.jumlah, 0);
      base = berlaku.every((x) => isOk(x.modal)) ? berlaku.reduce((a, x) => a + x.modal * x.jumlah, 0) / n : NaN;
      metode = 'rata';
    } else { base = berlaku[berlaku.length - 1].modal; metode = 'tanggal'; }
    if (!isOk(base)) return null;
    return { ...e, baseCost: base, cost: base * (e.mult || 1), metodeRiwayat: metode, ...(metode !== 'awal' ? { hargaSampul: undefined } : {}) };
  }

  /** Price list → peta kode/nama (lihat buildCatalog). Mengembalikan null bila tidak ada price list. */
  function buildPriceList(priceList, mitra, mult) {
    if (!priceList || !Array.isArray(priceList.baris) || !priceList.baris.length) return null;
    const sampul = priceList.jenis === 'sampul';
    const diskonPct = isOk(mitra) && mitra >= 0 && mitra < 100 ? mitra : NaN;
    const out = { siap: priceList.jenis === 'modal' || (sampul && isOk(diskonPct)), baris: priceList.baris.length,
      code: new Map(), name: new Map(), konflikKode: new Set(), konflikNama: new Set(), terpakai: new Set() };
    if (!out.siap) return out;
    const daftar = (map, konflik, key, e) => {
      if (!key || konflik.has(key)) return;
      const ada = map.get(key);
      if (ada && ada.baseCost !== e.baseCost) { map.delete(key); konflik.add(key); return; }
      if (!ada) map.set(key, e);
    };
    for (const row of priceList.baris) {
      const [kode, nama, variasi, harga] = Array.isArray(row) ? row : [];
      if (!isOk(harga) || !(harga > 0)) continue;
      // harga × (100 − diskon) / 100: hasil sama dengan harga × (1 − diskon%), tetapi tanpa sisa pecahan biner (45.000 × 70% = 31.500 tepat).
      const base = sampul ? harga * (100 - diskonPct) / 100 : harga;
      const e = { kode: kode || '', nama: nama || '', variasi: variasi || '', baseCost: base, cost: base * mult, sumber: 'pricelist',
        ...(sampul ? { hargaSampul: harga } : {}) };
      daftar(out.code, out.konflikKode, kode ? norm(kode) : '', e);
      // Baris bervariasi hanya didaftarkan dengan nama + variasi (tidak dianggap berlaku untuk semua variasi).
      daftar(out.name, out.konflikNama, nama ? norm(variasi ? `${nama} ${variasi}` : nama) : '', e);
    }
    return out;
  }

  /*
   * H2-B3b: refund PARSIAL = ada refund, tetapi nilai yang tersisa masih > 0. Nominal refund TIDAK menunjukkan jumlah
   * unit yang direfund (refund 20% bukan berarti 20% barang), jadi HPP tidak boleh dikurangi menurut porsi nominal.
   * Tanpa bukti unit, HPP baris/pesanan itu TIDAK DIKETAHUI (keluar dari laba), bukan pro-rata, bukan 1 unit, bukan 0.
   * Refund PENUH tidak termasuk di sini (perilaku lama tetap: HPP penjualan 0, kondisi fisik dicatat terpisah).
   */
  /** Alasan pesanan dikeluarkan dari laba (kepastian.cakupan.dikeluarkanDaftar) dalam bahasa seller, untuk tampilan. */
  const ALASAN_KELUAR = {
    refund_parsial_unit_tidak_diketahui: 'refund sebagian, jumlah barang yang direfund tidak diketahui',
    unit_retur_bertentangan_dengan_refund_parsial: 'jumlah barang berbeda antara file retur dan Laporan Penghasilan',
    modal_belum_diisi: 'modal produk belum diisi',
    kuantitas_tidak_diketahui: 'jumlah barang tidak diketahui',
    kuantitas_belum_pasti: 'jumlah barang belum pasti',
    identitas_variasi_berbeda: 'variasi produk berbeda dengan daftar modal',
    diskon_pemasok_belum_diisi: 'diskon dari pemasok belum diisi',
    tanpa_rincian_produk: 'laporan tidak mencantumkan produk',
    refund_susulan_tanpa_pesanan_asal: 'refund susulan tanpa pesanan asal di laporan',
  };
  /** Jumlah bulan kalender dari 'YYYY-MM' a sampai b, termasuk keduanya. */
  const jumlahBulan = (a, b) => { const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma) + 1; };
  const REFUND_PARSIAL = 'refund_parsial_unit_tidak_diketahui';
  // H2-B3b: bukti unit menyebut SELURUH unit direfund, padahal laporan penghasilan masih menyisakan nilai (refund
  // parsial). Kedua sumber bertentangan, jadi HPP tidak boleh dianggap terverifikasi; selalu bersama REFUND_PARSIAL.
  const REFUND_KONFLIK = 'unit_retur_bertentangan_dengan_refund_parsial';
  const isPartialRefund = (net, gross, refund) => refund !== 0 && gross > 0 && net > 0 && net < gross;
  const monthOf = (d) => (d ? d.slice(0, 7) : '');
  const daysBetween = (a, b) => (!a || !b ? 0 : Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1);
  /** Marketplace tujuan satu biaya operasional. Data lama tanpa `untuk` = biaya bersama seluruh toko. */
  const untukOpex = (c) => (c && (c.untuk === 'shopee' || c.untuk === 'tiktok') ? c.untuk : 'semua');
  /**
   * A.26 (DITETAPKAN pemilik 4 Des 2026): pembebanan biaya operasional per tampilan marketplace.
   *  - biaya khusus Shopee/TikTok dikurangkan hanya bila marketplace itu ada dalam tampilan;
   *  - biaya bersama dikurangkan hanya bila tampilan mencakup SEMUA marketplace yang ada di data. Saat satu marketplace
   *    dipilih, biaya bersama tidak dibebankan (bukan dibagi dengan tebakan) dan ditampilkan sebagai catatan.
   * @param has        marketplace dalam tampilan (sudah dipotong ketersediaan data)
   * @param available  marketplace yang ada di data
   */
  function bagiOpex(settings, has, available) {
    const semuaMarketplace = ['shopee', 'tiktok'].every((k) => !available[k] || has[k]);
    const out = { semuaMarketplace, dibebankan: 0, bersama: 0, khusus: { shopee: 0, tiktok: 0 }, bersamaTidakDibebankan: 0, khususTidakDibebankan: { shopee: 0, tiktok: 0 } };
    for (const c of settings.fixedCosts || []) {
      if (!isOk(c && c.amount) || !(c.amount > 0)) continue;
      const u = untukOpex(c);
      if (u === 'semua') {
        out.bersama += c.amount;
        if (semuaMarketplace) out.dibebankan += c.amount; else out.bersamaTidakDibebankan += c.amount;
      } else {
        out.khusus[u] += c.amount;
        if (has[u]) out.dibebankan += c.amount; else out.khususTidakDibebankan[u] += c.amount;
      }
    }
    return out;
  }

  /**
   * @param parsed     hasil parseWorkbook untuk semua file
   * @param settings   {modalMode:'produk'|'acuan', catalog:[{kode,nama,variasi,cost}], fallbackPct, mitra, coret, periods,
   *                    packing, fixedCosts:[{label,amount,untuk?:'shopee'|'tiktok'}] (tanpa untuk = biaya bersama, A.26), targetMargin,
   *                    extraCostPct: biaya kulakan (ongkir beli, dll.) dalam % dari harga beli, ditambahkan ke modal per produk}
   * @param caseState  {kunciRetur: 'belum'|'kembali'|'hilang'}
   * @param filter     {platforms: ['shopee','tiktok'], from: 'YYYY-MM', to: 'YYYY-MM'} (bulan pesanan)
   */
  function compute(parsed, settings, caseState = {}, filter = {}) {
    const m = merge(parsed);
    const mode = modeOf(settings);
    const catalog = buildCatalog(settings.catalog, settings.extraCostPct, settings.priceList, settings.mitra);
    const fallback = isOk(settings.fallbackPct) && settings.fallbackPct >= 0 && settings.fallbackPct < 100 ? settings.fallbackPct / 100 : NaN;
    const packing = isOk(settings.packing) ? settings.packing : 0;
    const target = isOk(settings.targetMargin) ? settings.targetMargin / 100 : 0.15;
    const want = new Set(filter.platforms || ['shopee', 'tiktok']);
    const inRange = (d) => { const mo = monthOf(d); return (!filter.from || (mo && mo >= filter.from)) && (!filter.to || (mo && mo <= filter.to)); };

    const allMonths = new Set();
    for (const o of m.shopeeOrders.values()) if (o.orderDate) allMonths.add(monthOf(o.orderDate));
    for (const r of m.tiktok.values()) if (r.isOrder && r.orderDate) allMonths.add(monthOf(r.orderDate));
    const available = { shopee: m.shopeeOrders.size > 0, tiktok: [...m.tiktok.values()].some((r) => r.isOrder) };

    const months = new Map();
    const blank = () => ({ sales: 0, received: 0, fees: 0, margin: 0, orders: 0, knownSales: 0 });
    const mon = (k) => { if (!months.has(k)) months.set(k, { month: k, shopee: blank(), tiktok: blank() }); return months.get(k); };
    const buckets = BUCKETS.map(([lo, hi, label]) => ({ label, lo, hi, orders: 0, value: 0, fees: 0, margin: 0, known: 0 }));
    const addBucket = (v, fee, margin) => {
      const b = buckets.find((x) => v >= x.lo && v < x.hi);
      if (!b) return;
      b.orders++; b.value += v; b.fees += fee;
      if (isOk(margin)) { b.margin += margin; b.known++; }
    };

    /* produk (gabungan item Shopee + baris SKU TikTok) */
    const prod = new Map();
    const touchProduct = (key, init) => { if (!prod.has(key)) prod.set(key, { key, rows: 0, qty: 0, qtyKnown: true, sales: 0, received: 0, modal: 0, modalKnown: true, unitCost: NaN, baseCost: NaN, tglPesanan: {}, ...init }); return prod.get(key); };
    // Jumlah pesanan per tanggal pesanan untuk setiap produk (tampilan riwayat modal; tidak dipakai dalam rumus).
    // Satu pesanan dihitung sekali per produk walau produknya muncul di beberapa baris. Tanpa tanggal → kunci ''.
    const sudahDicatat = new Set();
    const catatPesanan = (p, id, tgl) => { const k = `${p.key}|${id}`; if (sudahDicatat.has(k)) return; sudahDicatat.add(k); const d = tgl || ''; p.tglPesanan[d] = (p.tglPesanan[d] || 0) + 1; };
    let qtyAssumed = 0, linesWithoutCost = 0, ttNoDetail = 0, ttNoDetailSales = 0;
    // Batch 3C: perbedaan rincian produk laporan penghasilan vs export (metadata; lihat pilihBarisTiktok).
    const ttKuantitas = { terbuktiSubtotal: 0, belumPasti: 0, tanpaDampak: 0, indikasiRetur: { jumlahPesanan: 0, penjualan: 0 } };
    // H2-A: ringkasan kepastian HPP (metadata; tidak mengubah angka). Penjualan = nilai produk setelah refund.
    // "terverifikasi" termasuk total kelompok variasi yang pasti. "tidak_diketahui" tidak punya nilai HPP.
    const K = { hpp: { terverifikasi: 0, estimasi: 0, belum: 0 },
      penjualan: { terverifikasi: 0, estimasi: 0, belum: 0, tidak_diketahui: 0 },
      baris: { terverifikasi: 0, estimasi: 0, belum: 0, tidak_diketahui: 0 } };
    const kAdd = (status, sales, cost) => {
      const st = status === 'terverifikasi_kelompok' ? 'terverifikasi' : status;
      K.baris[st]++; K.penjualan[st] += isOk(sales) ? sales : 0;
      if (st !== 'tidak_diketahui') K.hpp[st] += cost;
    };
    /*
     * H2-B3a: cakupan kepastian per PESANAN (metadata; tidak mengubah angka apa pun).
     * Dasar penjualan = penjualan bersih per pesanan, sama persis dengan totalSales (Shopee: harga + refund + voucher;
     * TikTok: Total Pendapatan). Setiap pesanan masuk SATU status saja, yaitu status terlemah di antara barisnya,
     * sehingga jumlah semua status = total dan "tidakDiketahui" = penjualan yang modalnya tidak diketahui (keluar
     * dari laba). Berbeda dari K.penjualan (per baris produk, tanpa voucher) yang tetap dipertahankan.
     * Urutan dari terkuat ke terlemah: terverifikasi < estimasi < estimasi_minimum < belum < tidak_diketahui.
     */
    const CAKUPAN_URUT = ['terverifikasi', 'estimasi', 'estimasi_minimum', 'belum', 'tidak_diketahui'];
    const CAKUPAN_KEY = { terverifikasi: 'terverifikasi', estimasi: 'estimasi', estimasi_minimum: 'estimasiMinimum', belum: 'belum', tidak_diketahui: 'tidakDiketahui' };
    const blankStatus = () => ({ terverifikasi: 0, estimasi: 0, estimasiMinimum: 0, belum: 0, tidakDiketahui: 0 });
    const blankCakupan = () => ({ penjualan: blankStatus(), jumlahPesanan: blankStatus(),
      dikeluarkan: { penjualan: 0, danaDiterima: 0, jumlahPesanan: 0, alasan: {},
        // H2-B3b (C): bagian dari dikeluarkan yang alasannya refund parsial tanpa bukti unit yang sah.
        // konflik = bagian dari C yang bukti unitnya bertentangan dengan laporan penghasilan (perlu dicek).
        refundParsial: { jumlahPesanan: 0, penjualan: 0, danaDiterima: 0, konflik: 0, penjualanKonflik: 0 } },
      // H2-B3b (A): semua pesanan refund parsial yang DITEMUKAN (nilai pesanan berkurang tetapi masih > 0), apa pun
      // perlakuannya: dikeluarkan (C), dihitung dengan unit yang terbukti, atau (B) masih memakai porsi nominal.
      refundParsialDitemukan: { jumlahPesanan: 0, penjualan: 0 },
      // H2-B3b (B): pesanan yang LABANYA MASIH MEMAKAI porsi nominal refund sebagai pengganti jumlah unit. Nama field
      // dipertahankan untuk kompatibilitas. Sejak H2-B3b nominal tidak dipakai lagi, jadi nilainya diharapkan 0;
      // angka > 0 berarti ada jalur yang lolos dari aturan dan harus diperiksa.
      refundParsialTanpaUnit: { jumlahPesanan: 0, penjualan: 0 } });
    const CK = { shopee: blankCakupan(), tiktok: blankCakupan() };
    // Daftar pesanan berstatus "belum" beserta alasannya, untuk ditampilkan ke seller (metadata; tidak mengubah angka).
    // Terpisah dari CK karena sumParts hanya menjumlahkan angka.
    const BELUM_MAKS = 300;
    const keluarDaftar = [];   // pesanan yang dikeluarkan dari laba (modal tidak diketahui), maks. BELUM_MAKS
    const catatKeluar = (platform, orderId, produk, penjualan, dana, alasan) => {
      if (keluarDaftar.length < BELUM_MAKS) keluarDaftar.push({ platform, orderId: String(orderId || ''), produk: [...new Set(produk.filter(Boolean))], penjualan, dana, alasan: [...new Set(alasan)] });
    };
    const belumDaftar = [], belumAlasan = {};   // belumAlasan: hitungan lengkap per alasan (tidak terpotong)
    const catatBelum = (platform, orderId, produk, penjualan, alasan) => {
      const al = [...new Set(alasan)];
      for (const a of al) { const x = belumAlasan[a] || (belumAlasan[a] = { pesanan: 0, penjualan: 0 }); x.pesanan++; x.penjualan += penjualan; }
      if (belumDaftar.length < BELUM_MAKS) belumDaftar.push({ platform, orderId: String(orderId || ''), produk: [...new Set(produk.filter(Boolean))], penjualan, alasan: al });
    };
    const weakest = (list) => list.reduce((a, s) => (CAKUPAN_URUT.indexOf(s) > CAKUPAN_URUT.indexOf(a) ? s : a), 'terverifikasi');
    /**
     * Catat satu pesanan ke cakupan.
     * @param reasons  alasan pesanan dikeluarkan dari laba (hanya untuk status tidak_diketahui)
     * @param partial  (B) true bila laba pesanan ini masih memakai nominal refund parsial sebagai pengganti jumlah unit
     * @param found    (A) true bila pesanan ini refund parsial (apa pun perlakuannya)
     */
    /** lanjutan = baris susulan TikTok (R4): nilainya ikut status pesanan asal, tetapi tidak dihitung sebagai pesanan baru. */
    function ckAdd(pf, status, sales, settle, reasons, partial, found, lanjutan = false) {
      const c = CK[pf], k = CAKUPAN_KEY[status], n = lanjutan ? 0 : 1;
      c.penjualan[k] += sales; c.jumlahPesanan[k] += n;
      if (status === 'tidak_diketahui') {
        // Dana diterima bisa negatif (potongan/ongkir retur); dicatat apa adanya, tidak dibulatkan ke 0.
        c.dikeluarkan.penjualan += sales; c.dikeluarkan.danaDiterima += settle; c.dikeluarkan.jumlahPesanan += n;
        // Satu pesanan bisa punya beberapa alasan, jadi jumlah per alasan bisa lebih besar dari jumlahPesanan.
        if (!lanjutan) for (const a of new Set(reasons)) c.dikeluarkan.alasan[a] = (c.dikeluarkan.alasan[a] || 0) + 1;
        if (reasons.includes(REFUND_PARSIAL)) {
          const x = c.dikeluarkan.refundParsial; x.jumlahPesanan += n; x.penjualan += sales; x.danaDiterima += settle;
          if (reasons.includes(REFUND_KONFLIK)) { x.konflik += n; x.penjualanKonflik += sales; }
        }
      }
      if (found) { c.refundParsialDitemukan.jumlahPesanan += n; c.refundParsialDitemukan.penjualan += sales; }
      if (partial) { c.refundParsialTanpaUnit.jumlahPesanan += n; c.refundParsialTanpaUnit.penjualan += sales; }
    }
    // Kandidat refund penuh (Shopee per item, TikTok per pesanan). Kondisi fisiknya dievaluasi setelah kasus retur dibaca.
    const fullRefunds = [];
    // Ringkasan status Shopee mode modal per produk (H1/H3 Fase 2). Informasi tambahan saja: tidak dipakai
    // menghitung angka lain dan tidak disimpan. Mode harga acuan tidak memakai kuantitas: hanya hpp/metodeHpp terisi.
    //  kuantitas: terverifikasi = jumlah terbukti dari export; belum = tidak ada bukti cukup
    //  hpp: terverifikasi = kuantitas, variasi, dan modal pasti, tanpa refund/status yang belum jelas
    //       terverifikasi_kelompok = total satu kelompok variasi ambigu pasti, rincian per variasi tidak pasti
    //       estimasi = ada angka, tetapi jumlah barang dianggap 1 unit (pesanan tidak ada di export), atau modal
    //                  rata-rata tanpa alasan rekonsiliasi yang lebih serius
    //       belum = ada angka, tetapi ada asumsi lain (lihat hppReasons)
    //       tidak_diketahui = tidak ada angka: modal belum diisi, atau jumlah barang tidak diketahui (A1)
    //  kuantitasTidakDiketahui: pesanan ada di export tetapi barisnya tidak cocok meyakinkan (A1)
    //  exportBerbeda: baris dari pesanan yang isi FINANSIAL export-nya berbeda antar file (A3)
    //  identitasBerbeda / identitasSebagian / statusExportBerbeda: konflik antar file (Fase 2.1)
    //  infoReturTidakTersedia: file export tidak punya kolom retur (bukan bukti tidak ada retur)
    const shopeeQty = { baris: 0, kuantitas: { terverifikasi: 0, belum: 0 }, variasi: { terverifikasi: 0, tidak_relevan: 0, ambigu: 0, belum: 0 },
      hpp: { terverifikasi: 0, terverifikasi_kelompok: 0, estimasi: 0, belum: 0, tidak_diketahui: 0 },
      unitTerverifikasi: 0, estimasiSatuUnit: 0, refundPenuhTanpaKuantitas: 0, kuantitasTidakDiketahui: 0, exportBerbeda: 0,
      identitasBerbeda: 0, identitasSebagian: 0, statusExportBerbeda: 0, infoReturTidakTersedia: 0,
      metodeHpp: { modal_per_unit: 0, modal_rata_rata: 0, harga_acuan: 0 },   // dari mana angka HPP berasal (lihat hppMethod)
      refundBelumJelas: 0, statusBelumDivalidasi: 0 };

    /* ===== Shopee ===== */
    const S = { orders: 0, sales: 0, fees: { admin: 0, proses: 0, xtra: 0, ams: 0, ship: 0, lain: 0 }, received: 0, modal: 0, packing: 0,
      adj: 0, first: '', last: '', knownSales: 0, knownReceived: 0, knownPacking: 0, margin: 0, voucher: 0, knownSalesPriceList: 0, voucherPenjual: 0, diskonShopee: 0 };
    const shopeeIn = new Set();
    // Money Trace A1: agregat refund (metadata). Refund SUDAH termasuk di penjualan kedua marketplace, jadi angka ini
    // hanya rincian dan tidak pernah dikurangkan lagi. nilai NaN = kolom refund tidak ada (belum tersedia, bukan 0).
    const blankRefund = () => ({ nilai: 0, jumlahPesanan: 0, penuh: 0, parsial: 0, tandaTidakWajar: 0, identitasGagal: 0, tanpaKolom: 0, tanpaSubtotal: 0, perPesanan: new Map() });
    const RF = { shopee: blankRefund(), tiktok: blankRefund() };
    /**
     * Refund satu baris. full = pesanan tidak terhitung terjual (refund penuh), sama dengan dasar `counted`.
     * id (TikTok): refund dihitung per PESANAN, jadi baris refund susulan (R4) tidak menambah pesanan refund baru.
     */
    const refundAdd = (A, v, full, subAfter, sales, id) => {
      if (!isOk(v)) { A.tanpaKolom++; return; }
      A.nilai += v;
      if (v > 0) A.tandaTidakWajar++;   // refund di laporan bernilai ≤ 0; positif = tanda belum terbukti
      if (v < 0 && id !== undefined) A.perPesanan.set(id, full);
      else if (v < 0) { A.jumlahPesanan++; if (full) A.penuh++; else A.parsial++; }
      if (sales === undefined || Number.isNaN(sales)) return;   // Shopee: identitas dibuktikan oleh rumus penjualan
      if (!isOk(subAfter)) A.tanpaSubtotal++;
      else if (Math.abs(subAfter + v - sales) > 1) A.identitasGagal++;
    };
    const itemsByOrder = new Map();
    for (const it of m.shopeeItems) { if (!itemsByOrder.has(it.orderId)) itemsByOrder.set(it.orderId, []); itemsByOrder.get(it.orderId).push(it); }

    /** Modal satu pesanan Shopee + catatan per item (untuk tabel produk). */
    function shopeeOrderModal(o) {
      const items = itemsByOrder.get(o.id) || [];
      const gross = o.harga + o.refund;
      if (mode === 'acuan') {
        // Mode reseller: modal = harga jual × rasio (diskon pemasok dan pola harga dari isian seller). Harga acuan
        // ditaksir dari harga jual, jadi HPP selalu ESTIMASI; refund (rumus lama, tidak diubah) → "belum".
        // Status hanya metadata; angka modal tidak berubah.
        const r = shopeeRatio(settings, o.orderDate);
        // H2-B3b: refund parsial → modal tidak diketahui (harga acuan tidak bisa dipotong menurut nominal refund).
        const notes = items.map((it) => {
          const partial = isOk(r) && isPartialRefund(it.harga + it.refund, it.harga, it.refund);
          const cost = partial ? NaN : (it.harga + it.refund) * r;
          const reasons = partial ? ['harga_acuan', 'refund', REFUND_PARSIAL]
            : isOk(cost) ? ['harga_acuan', ...(it.refund !== 0 || !(it.harga + it.refund > 0) ? ['refund'] : [])] : [];
          const hppStatus = !isOk(cost) ? 'tidak_diketahui' : reasons.includes('refund') ? 'belum' : 'estimasi';
          shopeeQty.baris++; shopeeQty.hpp[hppStatus]++;
          if (isOk(cost)) shopeeQty.metodeHpp.harga_acuan++;
          if (reasons.includes('refund')) shopeeQty.refundBelumJelas++;
          return { it, qty: null, cost, unit: NaN, entry: null, hppMethod: isOk(cost) ? 'harga_acuan' : null, hppStatus, hppReasons: reasons };
        });
        const orderPartial = !items.length && isPartialRefund(gross, o.harga, o.refund);
        return { modal: notes.some((n) => n.hppReasons.includes(REFUND_PARSIAL)) || orderPartial ? NaN : gross * r, items: notes, refundParsial: orderPartial };
      }
      const exp = m.shopeeLines.get(o.id) || [];
      // H1/H3 Fase 2: pasangkan baris laporan ↔ baris export dengan aturan M0–M2 (lihat matchShopeeOrder).
      // Cara lama memberi SEMUA baris export bernama sama ke item pertama, sehingga variasi berikutnya dianggap
      // 1 unit lagi (unit terhitung ganda). Pencocok memastikan tiap baris export dipakai paling banyak sekali.
      const match = matchShopeeOrder(o.id, items, exp);
      // Fase 2.1: hasil pembandingan bila pesanan ini muncul di ≥2 versi export yang berbeda (resolveShopeeVersions).
      // null = hanya satu versi; pemeriksaan status dilakukan per baris seperti biasa.
      const meta = m.shopeeOrderMeta.get(o.id) || null;
      // A3 konflik FINANSIAL: tidak bisa dipastikan versi mana yang benar, jadi hasil pencocokan tidak dipakai:
      // semua item dianggap "ada di export tetapi belum cocok" (aturan A1).
      const conflict = !!(meta && meta.finansial);
      if (conflict) {
        match.items = match.items.map(() => ({ rule: 'export_berbeda', qtyStatus: 'belum', variantStatus: 'belum', qty: null, lineIdx: [], candidateIdx: [], groupId: null }));
        match.groups = [];
      }
      // Pemeriksaan status per BARIS hanya untuk pesanan dengan satu versi export. Untuk beberapa versi, status
      // diambil dari gabungan semua versi di `meta` (per pesanan), supaya tidak bergantung pada versi yang terpilih.
      const notYetValidated = new Set(meta ? [] : match.nonCompletedLines);   // status pesanan selain "Selesai"
      // Tanda pembatalan/pengembalian di export. Dampaknya ke HPP belum diketahui (menunggu H2).
      const hasReturnSign = (j) => !meta && (str(exp[j].returnStatus) !== '' || exp[j].returnedQty > 0);
      // Kolom retur tidak ada di file (returnStatus null) dan returnedQty juga tidak ada → info retur tidak tersedia.
      // Ini BUKAN bukti tidak ada retur.
      const noReturnInfo = (j) => !meta && exp[j].returnStatus === null && !isOk(exp[j].returnedQty);

      // Kelompok variasi ambigu (nilai kembar): HPP dihitung SEKALI untuk seluruh kelompok, hanya bila semua
      // baris export kandidat punya modal. Total kelompok pasti; pembagian per variasi tidak bisa dipastikan.
      const groupCost = match.groups.map((g) => {
        const costs = g.lineIdx.map((j) => ({ j, ...shopeeCostOf(items[g.itemIdx[0]], exp[j]) }));
        const known = costs.every((c) => c.entry);
        return {
          costs, known,
          base: known ? costs.reduce((a, c) => a + c.entry.cost * exp[c.j].qty, 0) : NaN,   // Σ modal × jumlah
          sameUnit: known && new Set(costs.map((c) => c.entry.cost)).size === 1,
          variantCost: known && costs.every((c) => c.key !== 'produk_legacy'),
          viaSku: costs.some((c) => c.key === 'sku_variasi'),
        };
      });

      let modal = 0, ok = true;
      const notes = items.map((it, i) => {
        const r = match.items[i];
        const group = r.groupId === null ? null : match.groups[r.groupId];
        const lines = group ? group.lineIdx : r.lineIdx;   // baris export yang terbukti milik item ini (bisa kosong)
        // Rumus refund LAMA (H2) sengaja tidak diubah: modal dikali porsi yang tidak direfund.
        const share = it.harga > 0 ? clamp01((it.harga + it.refund) / it.harga) : 0;
        // H2-B3b: refund parsial di item ini (atau di salah satu item kelompok variasi ambigu).
        const partialOf = (k) => isPartialRefund(items[k].harga + items[k].refund, items[k].harga, items[k].refund);
        const partial = group ? group.itemIdx.some(partialOf) : partialOf(i);
        let entry = null, key = null, cost, qty = r.qty, ledger = null;
        // Dasar jumlah barang untuk HPP: 'export' (terbukti), 'kelompok' (hanya total kelompok yang terbukti),
        // 'estimasi_1' (dianggap 1 unit), 'tidak_diketahui' (A1), atau null bila HPP tidak memakai jumlah barang
        // (modal rata-rata dihitung dari nilai penjualan, bukan dari jumlah).
        let qtyBasis = null;
        if (group) {
          const g = groupCost[r.groupId];
          if (g.known) {
            // Nilai baris laporan dalam kelompok sama persis, jadi total kelompok dibagi rata per baris laporan.
            // Refund parsial dalam kelompok: unit refund per variasi tidak terbukti → HPP tidak diketahui (H2-B3b).
            cost = partial ? NaN : (g.base / group.itemIdx.length) * share;
            entry = g.costs[0].entry; key = g.variantCost ? 'variasi' : 'produk_legacy';
            qtyBasis = r.qtyStatus === 'terverifikasi' ? 'export' : 'kelompok';
          }
        } else if (r.qtyStatus === 'terverifikasi') {
          ({ entry, key } = shopeeCostOf(it, exp[lines[0]]));
          // H2-B1: bila unit refund bisa direkonsiliasi dari field kuantitas, HPP = modal × unit terjual bersih.
          // Nominal refund tidak dipakai. Bila tidak bisa, rumus lama (share) tetap dipakai dan ditandai.
          if (entry && !conflict) ledger = unitLedger(o.id, it, exp[lines[0]], meta);
          if (ledger) {   // ringkasan buku unit (metadata)
            ledgerStats.baris++; ledgerStats.status[ledger.unitStatus] = (ledgerStats.status[ledger.unitStatus] || 0) + 1;
            if (ledger.unitLedgerComplete) {
              ledgerStats.lengkap++; ledgerStats.unitBelumDiketahui += ledger.qtyUnknown;
              ledgerStats.nilaiUnitBelumDiketahui += entry.cost * ledger.qtyUnknown;
              if (ledger.qtyUnknown > 0) eksposurBukuUnit.push({ platform: 'shopee', orderId: o.id, product: it.name, value: entry.cost * ledger.qtyUnknown });
            }
          }
          if (entry && ledger && ledger.unitLedgerComplete) { cost = entry.cost * ledger.qtySold; qtyBasis = 'buku_unit'; }
          // Tanpa buku unit: refund penuh tetap rumus lama (share 0); refund parsial → HPP tidak diketahui (H2-B3b).
          else if (entry) { cost = partial ? NaN : entry.cost * qty * share; qtyBasis = 'export'; }
        } else {
          ({ entry, key } = shopeeCostOf(it, null));
          if (entry && exp.length) {
            // A1 (keputusan pemilik): pesanan ADA di export, tetapi baris ini tidak bisa dipasangkan secara meyakinkan.
            // Export menunjukkan jumlahnya bisa lebih dari 1, sehingga estimasi 1 unit bisa terlalu kecil dan laba
            // terlihat terlalu besar. HPP baris ini TIDAK DIKETAHUI: bukan 0, bukan estimasi, dan tidak diganti modal
            // rata-rata. Pesanannya keluar dari "modal diketahui" (sama seperti pesanan yang modalnya belum diisi).
            cost = NaN; ok = false; qtyBasis = 'tidak_diketahui';
          } else if (entry) {
            // Pesanan TIDAK ada di export sama sekali: estimasi minimal 1 unit (cara lama, A.19.1) tetap dipakai agar
            // kompatibel, dengan pencarian modal tanpa variasi. Statusnya "estimasi", bukan terverifikasi. Bila item
            // direfund penuh, share = 0 sehingga modalnya 0 menurut rumus refund lama; itu juga bukan HPP pasti.
            cost = partial ? NaN : entry.cost * 1 * share; qtyAssumed++; qtyBasis = 'estimasi_1';
          }
        }
        if (!entry) {
          if (isOk(fallback)) cost = partial ? NaN : (it.harga + it.refund) * fallback;   // H2-B3b: bukan persen dari nilai setelah refund parsial
          else { cost = NaN; ok = false; linesWithoutCost++; }
        }
        const unresolvedPartial = partial && !isOk(cost) && (entry || isOk(fallback));
        if (unresolvedPartial) ok = false;
        // Konflik IDENTITAS (SKU variasi berbeda antar export, finansial sama): jumlah barang tetap terbukti, tetapi
        // modal per unit yang benar tidak bisa dipastikan → HPP tidak diketahui. Modal rata-rata (persen dari nilai
        // penjualan) tidak bergantung pada SKU, jadi tetap dipakai dengan status "belum".
        if (meta && meta.identitas && entry && isOk(cost)) { cost = NaN; ok = false; }
        modal += isOk(cost) ? cost : 0;

        // Status HPP. "terverifikasi" hanya bila semua syarat terpenuhi; alasan lain dicatat di hppReasons.
        const reasons = [];
        if (!entry && isOk(cost)) reasons.push('modal_rata_rata');            // dari persen modal, bukan isian per produk
        if (!group && r.qtyStatus !== 'terverifikasi') reasons.push('kuantitas');
        if (qtyBasis === 'estimasi_1') reasons.push('estimasi_satu_unit');
        if (conflict) reasons.push('export_berbeda');
        if (unresolvedPartial) reasons.push(REFUND_PARSIAL);
        if (unresolvedPartial && ledger && ledger.unitReasons.includes(REFUND_KONFLIK)) reasons.push(REFUND_KONFLIK);
        if (entry && key === 'produk_legacy' && lines.length) reasons.push('modal_tingkat_produk'); // belum terbukti berlaku untuk variasi ini
        // Refund di SATU baris kelompok membuat pembagian kelompok tidak pasti, jadi seluruh kelompok ikut "belum" (D1).
        const refunded = (k) => items[k].refund !== 0 || !(items[k].harga + items[k].refund > 0);
        if ((group ? group.itemIdx.some(refunded) : refunded(i)) || lines.some(hasReturnSign) || (meta && meta.tandaRetur)) reasons.push('refund');
        if (lines.some((j) => notYetValidated.has(j)) || (meta && meta.statusBelumSelesai)) reasons.push('status_pesanan');
        if (meta ? !meta.infoRetur : lines.some(noReturnInfo)) reasons.push('info_retur_tidak_tersedia');
        if (meta && meta.identitas) reasons.push('identitas_berbeda');
        // SKU yang hanya tercatat di sebagian export belum terbukti sama dengan baris di export lain.
        const viaSku = group ? groupCost[r.groupId].viaSku : key === 'sku_variasi';
        if (meta && (meta.sebagian || (meta.skuSatuSumber && viaSku))) reasons.push('identitas_sebagian');
        if (meta && meta.status) reasons.push('status_export_berbeda');
        // Metode HPP (metadata, tidak mengubah angka): modal per unit dari daftar modal × jumlah barang, atau modal
        // rata-rata = persen dari nilai penjualan (Laporan Penghasilan). null bila tidak ada HPP sama sekali.
        const hppMethod = entry ? 'modal_per_unit' : isOk(cost) ? 'modal_rata_rata' : null;
        let hppStatus;
        if (!isOk(cost)) hppStatus = 'tidak_diketahui';
        else if (hppMethod === 'modal_rata_rata') {
          // Modal rata-rata selalu ESTIMASI (bukan HPP aktual). Alasan yang tidak memengaruhi persen dari nilai
          // penjualan (jumlah barang, konflik SKU) tidak menurunkannya. Alasan rekonsiliasi yang lebih serius
          // (refund/retur, status pesanan, info retur tidak ada, identitas sebagian, konflik finansial) → "belum",
          // supaya tidak tersembunyi di balik label estimasi.
          const ringan = new Set(['modal_rata_rata', 'kuantitas', 'identitas_berbeda']);
          hppStatus = reasons.every((x) => ringan.has(x)) ? 'estimasi' : 'belum';
        }
        // Estimasi 1 unit (pesanan tidak ada di export). H2-A: bila ada alasan yang lebih serius (refund/retur,
        // status pesanan, info retur tidak ada, konflik), statusnya "belum" agar tidak tampak sekadar estimasi biasa.
        else if (qtyBasis === 'estimasi_1') hppStatus = reasons.every((x) => x === 'kuantitas' || x === 'estimasi_satu_unit') ? 'estimasi' : 'belum';
        else if (reasons.length) hppStatus = 'belum';
        else if (group && !(groupCost[r.groupId].sameUnit && r.qtyStatus === 'terverifikasi')) hppStatus = 'terverifikasi_kelompok';
        else hppStatus = 'terverifikasi';
        // Riwayat modal (A.23): modal per tanggal / rata-rata kulakan selalu PERKIRAAN (stok awal tidak diketahui).
        if (entry && entry.metodeRiwayat && entry.metodeRiwayat !== 'awal' && hppStatus.startsWith('terverifikasi')) hppStatus = 'estimasi';

        countShopeeStatus(r, hppStatus, reasons, group, qtyBasis, it, hppMethod);
        // SKU di bawah hanya untuk tampilan tabel produk (sama seperti cara lama), tidak dipakai mencari modal.
        const shown = exp[lines[0]] || exp.find((l) => norm(l.name) === norm(it.name)) || {};
        return { it, qty, cost, unit: entry ? entry.cost : NaN, base: entry ? entry.baseCost : NaN, entry, sku: shown.sku, variant: shown.variant,
          rule: r.rule, qtyStatus: r.qtyStatus, variantStatus: r.variantStatus, qtyBasis, hppMethod, hppStatus, hppReasons: reasons, ledger };
      });
      // Unit terverifikasi dari kelompok dihitung sekali per kelompok (bukan per baris laporan).
      for (const g of match.groups) shopeeQty.unitTerverifikasi += g.qtyTotal;
      // Pesanan tanpa baris produk: modal rata-rata dari nilai pesanan, kecuali refund parsial (H2-B3b).
      const orderPartial = !items.length && isPartialRefund(gross, o.harga, o.refund);
      if (!items.length) { if (isOk(fallback) && !orderPartial) modal = gross * fallback; else ok = false; }
      return { modal: ok ? modal : NaN, items: notes, refundParsial: orderPartial && isOk(fallback) };
    }

    /* H2-B1: kasus retur Shopee per nomor pesanan, untuk buku unit. */
    const shopeeCasesByOrder = new Map();
    for (const c of m.cases.values()) {
      if (c.platform !== 'shopee') continue;
      if (!shopeeCasesByOrder.has(c.orderId)) shopeeCasesByOrder.set(c.orderId, []);
      shopeeCasesByOrder.get(c.orderId).push(c);
    }
    const ledgerStats = { baris: 0, lengkap: 0, unitBelumDiketahui: 0, nilaiUnitBelumDiketahui: 0, invariantGagal: 0, status: {} };
    // B1: modal unit refund yang kondisi fisiknya belum diketahui, per pesanan + produk (untuk rentang laba).
    const eksposurBukuUnit = [];

    /**
     * H2-B1: buku unit untuk SATU baris pesanan Shopee yang terpasang pasti ke satu baris export.
     * Bukan catatan persediaan; hanya membagi unit baris ini ke satu perlakuan masing-masing:
     *   qtySold + qtyNotShipped + qtyReturnedGood + qtyReturnedDamaged + qtyLost + qtyUnknown = qtyOrdered
     * qtySold = unit yang tetap menjadi penjualan bersih setelah unit yang direfund dikeluarkan.
     * Sumber unit refund HANYA field kuantitas: returnedQty export + "Jumlah Produk Dikembalikan" file retur
     * (pesanan + produk + variasi yang sama). Nominal refund tidak pernah dipakai, termasuk untuk menyimpulkan 0.
     *   terverifikasi = kedua sumber sama · satu_sumber = hanya satu · konflik = berbeda · tidak_diketahui = tidak ada
     * Kondisi fisik tidak ditebak: hanya kasus yang sudah ditandai seller "Tidak kembali" (hilang) atau
     * "Kembali" yang dipakai. Kategori dari teks alasan (mis. "tidak dikirim") belum disetujui sebagai bukti,
     * dan nilai rusak belum bisa diisi → unit itu masuk qtyUnknown.
     * @returns {object} ledger; unitLedgerComplete = false bila jumlah unit tidak bisa direkonsiliasi (rumus lama dipakai)
     */
    function unitLedger(orderId, it, line, meta) {
      const reasons = [], sources = [];
      const qtyOrdered = line.qty;
      // Sumber 1: export. Bila export pesanan ini berbeda antar file (Fase 2.1), returnedQty tidak dapat dipakai.
      let ex;
      if (meta && (meta.finansial || meta.status)) ex = { status: 'konflik' };
      else if (isOk(line.returnedQty)) ex = { status: 'ada', units: line.returnedQty };
      else ex = { status: 'tidak_ada' };
      // Sumber 2: file retur. Pengajuan "batal" (ditolak/dibatalkan) bukan unit yang direfund.
      const cs = (shopeeCasesByOrder.get(orderId) || []).filter((c) => c.cat !== 'batal'
        && norm(c.product) === norm(it.name) && norm(c.variant) === norm(line.variant));
      let rf;
      if (!cs.length) rf = { status: 'tidak_ada' };
      else if (cs.some((c) => c.versiBerbeda)) rf = { status: 'konflik' };
      else if (cs.every((c) => isOk(c.qty))) rf = { status: 'ada', units: cs.reduce((a, c) => a + c.qty, 0) };
      else rf = { status: 'tidak_valid' };
      if (ex.status === 'ada') sources.push('export_returnedQty');
      if (rf.status === 'ada') sources.push('file_retur');
      let unitStatus, qtyRefunded = NaN;
      if (ex.status === 'konflik' || rf.status === 'konflik') unitStatus = 'konflik';
      else if (ex.status === 'ada' && rf.status === 'ada') {
        unitStatus = ex.units === rf.units ? 'terverifikasi' : 'konflik';
        if (unitStatus === 'terverifikasi') qtyRefunded = ex.units;
      } else if (ex.status === 'ada' || rf.status === 'ada') {
        unitStatus = 'satu_sumber'; qtyRefunded = ex.status === 'ada' ? ex.units : rf.units;
      } else unitStatus = 'tidak_diketahui';
      if (unitStatus === 'konflik') reasons.push('sumber_unit_berbeda');
      if (unitStatus === 'tidak_diketahui') reasons.push('unit_refund_tidak_diketahui');
      if (isOk(qtyRefunded) && qtyRefunded > qtyOrdered) { reasons.push('unit_refund_melebihi_pesanan'); qtyRefunded = NaN; }
      // Pemeriksaan konsistensi (BUKAN menurunkan unit dari nominal): ada unit direfund tetapi Laporan Penghasilan
      // belum mencatat refund apa pun untuk baris ini (mis. refund baru muncul di laporan berikutnya). Mengeluarkan
      // unit dari HPP saat pendapatan masih penuh akan membuat laba terlalu besar → rumus lama dipakai, ditandai.
      if (isOk(qtyRefunded) && qtyRefunded > 0 && it.refund === 0) { reasons.push('unit_refund_tanpa_refund_di_laporan_penghasilan'); qtyRefunded = NaN; }
      // H2-B3b: sumber unit menyebut seluruh unit direfund, tetapi laporan penghasilan menunjukkan refund parsial
      // (nilai tersisa > 0). Bertentangan → unit tidak dipakai, HPP tidak diketahui (bukan 0, bukan terverifikasi).
      if (isOk(qtyRefunded) && qtyRefunded >= qtyOrdered && isPartialRefund(it.harga + it.refund, it.harga, it.refund)) {
        reasons.push(REFUND_KONFLIK); qtyRefunded = NaN;
      }

      const L = { qtyOrdered, qtyRefunded, qtySold: NaN, qtyNotShipped: 0, qtyReturnedGood: 0, qtyReturnedDamaged: 0,
        qtyLost: 0, qtyUnknown: NaN, unitLedgerComplete: false, unitStatus, unitReasons: reasons, unitSources: sources };
      if (!isOk(qtyRefunded)) return L;   // tidak bisa direkonsiliasi → rumus lama, ditandai

      // Kondisi fisik unit yang direfund: hanya dari tanda seller yang sudah ada.
      const st = (c) => (CHECK_CATS.has(c.cat) ? (caseState[c.key] || 'belum') : 'na');
      const sum = (f) => cs.filter((c) => isOk(c.qty) && f(st(c))).reduce((a, c) => a + c.qty, 0);
      let lost = sum((x) => x === 'hilang'), good = sum((x) => x === 'kembali');
      if (lost + good > qtyRefunded) { reasons.push('kondisi_fisik_melebihi_unit_refund'); lost = 0; good = 0; }
      L.qtySold = qtyOrdered - qtyRefunded;
      L.qtyLost = lost; L.qtyReturnedGood = good;
      L.qtyUnknown = qtyRefunded - lost - good;
      if (L.qtyUnknown > 0) reasons.push('kondisi_fisik_belum_diketahui');
      // Invariant: setiap unit tepat satu perlakuan. Bila tidak terpenuhi, buku unit tidak dipakai.
      const total = L.qtySold + L.qtyNotShipped + L.qtyReturnedGood + L.qtyReturnedDamaged + L.qtyLost + L.qtyUnknown;
      if (total !== qtyOrdered || L.qtySold < 0 || L.qtyUnknown < 0) { reasons.push('invariant_unit_gagal'); ledgerStats.invariantGagal++; return L; }
      L.unitLedgerComplete = true;
      return L;
    }

    /**
     * Cari modal per unit untuk SATU baris export Shopee (keputusan pemilik E1, hanya jalur Shopee;
     * pencarian modal TikTok tidak berubah). Urutan:
     *  1. SKU variasi ("Nomor Referensi SKU") yang terisi dan ada di daftar modal → modal variasi itu.
     *  2. Nama produk + nama variasi yang persis ada di daftar modal → modal variasi itu.
     *  3. Cara lama (SKU/ID produk/nama). Ini modal TINGKAT PRODUK. Dipakai agar data modal lama tetap jalan,
     *     tetapi bila produk punya variasi, modal ini belum terbukti berlaku untuk variasi tersebut (E2).
     * SKU induk tidak dipakai di langkah 1–2 karena berlaku untuk semua variasi produk.
     * @param it    baris produk Laporan Penghasilan
     * @param line  baris export yang terbukti milik item ini, atau null bila belum diketahui
     * @returns {{entry: object|null, key: 'sku_variasi'|'nama_variasi'|'produk'|'produk_legacy'|null}}
     */
    const MANUAL = { sumber: 'manual' }, HANYA_PL = { sumber: 'pricelist' };
    /**
     * KAMUS A.21 (13 Nov 2026): modal yang diisi manual oleh seller SELALU menang atas price list. Price list hanya
     * dipakai bila pencarian manual (langkah 1–3 di bawah) tidak menemukan modal. Bila keduanya ada dan berbeda, dicatat
     * di `bedaManual` agar seller bisa memilih sendiri. Price list hanya untuk jalur Shopee (TikTok menyusul).
     */
    function shopeeCostOf(it, line) {
      const m0 = shopeeCostDari(it, line, MANUAL);
      // Riwayat modal: modal manual pada tanggal pesanan. Bila entri manual ada tetapi modalnya tidak diketahui pada
      // tanggal itu, hasilnya tidak diketahui (price list TIDAK dipakai sebagai pengganti; modal manual menang, A.21).
      const m = m0.entry && m0.entry.riwayat ? { ...m0, entry: catalog.pada(m0.entry, it.orderDate) } : m0;
      if (m0.entry && !m.entry) return { entry: null, key: null };
      if (!catalog.priceListSiap) return m;
      const p = shopeeCostDari(it, line, HANYA_PL);
      if (m.entry) {
        if (p.entry && Math.abs(p.entry.baseCost - m.entry.baseCost) >= 0.01) catatBedaManual(it, line, m.entry, p.entry);   // beda < 1 sen = sama
        return m;
      }
      if (p.entry) catalog.tandaiTerpakai(p.entry);
      return p;
    }
    const bedaManual = new Map();
    function catatBedaManual(it, line, man, pl) {
      const k = `${norm(man.kode || '')}|${norm(man.nama || '')}|${norm(man.variasi || '')}`;
      if (bedaManual.has(k)) return;
      bedaManual.set(k, { nama: it.name, variasi: line ? str(line.variant) : '', kode: man.kode || '', namaModal: man.nama || '', variasiModal: man.variasi || '',
        manual: man.baseCost, priceList: pl.baseCost, kodePriceList: pl.kode || '', ...(pl.hargaSampul ? { hargaSampul: pl.hargaSampul } : {}) });
    }
    /** Satu sumber modal saja (manual atau price list). Urutan langkah sama dengan aturan E1/E2. */
    function shopeeCostDari(it, line, opt) {
      const variant = line ? str(line.variant) : '';
      if (line && line.skuVariant) {
        const e = catalog.find([line.skuVariant], '', '', opt);
        if (e) return { entry: e, key: 'sku_variasi' };
      }
      if (variant) {
        const e = catalog.find([], it.name, variant, opt);
        if (e && e.variasi && norm(`${e.nama} ${e.variasi}`) === norm(`${it.name} ${variant}`)) return { entry: e, key: 'nama_variasi' };
      }
      const e = catalog.find([line ? line.sku : undefined, it.productId], it.name, variant, opt);   // cara lama
      if (!e) return { entry: null, key: null };
      // Pencarian lama lewat nama saja bisa mengembalikan modal VARIASI LAIN (daftar modal memetakan nama produk ke
      // variasi pertama yang diisi). Untuk baris yang variasinya diketahui, modal milik variasi lain tidak dipakai.
      if (variant && e.variasi && norm(e.variasi) !== norm(variant)) return { entry: null, key: null };
      // Hanya produk yang jelas TANPA variasi (baris export cocok dan variasinya kosong) yang boleh memakai modal
      // tingkat produk sebagai modal pasti. Selain itu nilai lama dipakai, tetapi ditandai.
      return { entry: e, key: line && !variant ? 'produk' : 'produk_legacy' };
    }

    /** Tambah hitungan ringkasan status Shopee (hanya informasi; tidak mengubah angka lain). */
    function countShopeeStatus(r, hppStatus, reasons, group, qtyBasis, it, hppMethod) {
      shopeeQty.baris++;
      if (hppMethod) shopeeQty.metodeHpp[hppMethod]++;
      shopeeQty.kuantitas[r.qtyStatus]++;
      shopeeQty.variasi[r.variantStatus]++;
      shopeeQty.hpp[hppStatus]++;
      if (!group && r.qtyStatus === 'terverifikasi') shopeeQty.unitTerverifikasi += r.qty;
      if (qtyBasis === 'estimasi_1') { if (it.harga + it.refund > 0) shopeeQty.estimasiSatuUnit++; else shopeeQty.refundPenuhTanpaKuantitas++; }
      if (qtyBasis === 'tidak_diketahui') shopeeQty.kuantitasTidakDiketahui++;
      if (reasons.includes('export_berbeda')) shopeeQty.exportBerbeda++;
      if (reasons.includes('identitas_berbeda')) shopeeQty.identitasBerbeda++;
      if (reasons.includes('identitas_sebagian')) shopeeQty.identitasSebagian++;
      if (reasons.includes('status_export_berbeda')) shopeeQty.statusExportBerbeda++;
      if (reasons.includes('info_retur_tidak_tersedia')) shopeeQty.infoReturTidakTersedia++;
      if (reasons.includes('refund')) shopeeQty.refundBelumJelas++;
      if (reasons.includes('status_pesanan')) shopeeQty.statusBelumDivalidasi++;
    }

    /**
     * H2-B3a: status cakupan satu pesanan Shopee + kandidat refund penuh (metadata saja).
     * estimasi_minimum = pesanan tidak ada di export dan dianggap 1 unit tanpa alasan lain: HPP adalah BATAS BAWAH
     * (minimal 1 unit), jadi labanya batas atas. Rumus HPP-nya tidak diubah.
     */
    function shopeeCakupan(o, modal, notes, net, orderPartial) {
      // (A) refund parsial ditemukan: di salah satu item, atau di pesanan tanpa baris produk. Tidak bergantung modal.
      const found = notes.length ? notes.some((n) => isPartialRefund(n.it.harga + n.it.refund, n.it.harga, n.it.refund))
        : isPartialRefund(o.harga + o.refund, o.harga, o.refund);
      if (!isOk(modal)) {
        const reasons = orderPartial ? [REFUND_PARSIAL] : notes.length
          ? notes.filter((n) => !isOk(n.cost)).flatMap((n) => ((n.hppReasons || []).includes(REFUND_PARSIAL)
            ? [REFUND_PARSIAL, ...((n.hppReasons || []).includes(REFUND_KONFLIK) ? [REFUND_KONFLIK] : [])]
            : [mode === 'acuan' ? 'diskon_pemasok_belum_diisi'
              : n.qtyBasis === 'tidak_diketahui' ? 'kuantitas_tidak_diketahui'
                : n.entry && (n.hppReasons || []).includes('identitas_berbeda') ? 'identitas_variasi_berbeda' : 'modal_belum_diisi']))
          : ['tanpa_rincian_produk'];
        ckAdd('shopee', 'tidak_diketahui', net, o.total, reasons, false, found);
        catatKeluar('shopee', o.id, notes.map((n) => n.it.name), net, o.total, reasons);
      } else if (!notes.length) {
        // Tanpa baris produk: modal rata-rata dari nilai pesanan. Refund di sini belum punya dasar unit.
        ckAdd('shopee', o.refund !== 0 ? 'belum' : 'estimasi', net, o.total, [], found, found);
        if (o.refund !== 0) catatBelum('shopee', o.id, [], net, ['refund_tanpa_rincian_produk']);
      } else {
        const st = notes.map((n) => {
          const s = n.hppStatus === 'terverifikasi_kelompok' ? 'terverifikasi' : (n.hppStatus || 'belum');
          return s === 'estimasi' && n.qtyBasis === 'estimasi_1' ? 'estimasi_minimum' : s;
        });
        // (B) Refund parsial yang HPP-nya masih dikurangi menurut nominal refund (share), bukan menurut unit (buku unit).
        // Hanya item refund parsial (definisi yang sama dengan A), jadi B selalu bagian dari A. Refund bernilai positif
        // (anomali) bukan refund parsial dan tidak dihitung di sini.
        const partial = notes.some((n) => isPartialRefund(n.it.harga + n.it.refund, n.it.harga, n.it.refund) && n.qtyBasis !== 'buku_unit');
        ckAdd('shopee', weakest(st), net, o.total, [], partial, found);
        if (weakest(st) === 'belum') {
          const lemah = notes.filter((n, i) => st[i] === 'belum');
          catatBelum('shopee', o.id, lemah.map((n) => n.it.name), net, lemah.flatMap((n) => n.hppReasons || []).filter((x) => x !== 'modal_rata_rata'));
        }
      }
      for (const n of notes) {
        if (!(n.it.refund < 0 && !(n.it.harga + n.it.refund > 0))) continue;   // hanya item yang direfund penuh
        // Unit hanya dianggap diketahui bila jumlahnya terbukti dari export (bukan anggapan 1 unit, bukan nominal).
        const qtyKnown = n.qtyBasis === 'export' || n.qtyBasis === 'buku_unit';
        const units = qtyKnown ? n.qty : NaN;
        const unitCost = n.entry && !(n.hppReasons || []).includes('identitas_berbeda') ? n.unit : NaN;
        fullRefunds.push({ platform: 'shopee', orderId: o.id, product: n.it.name, skus: null, units,
          qtySource: qtyKnown ? 'export' : 'tidak_diketahui', value: isOk(units) && isOk(unitCost) ? unitCost * units : NaN,
          bukuUnit: !!(n.ledger && n.ledger.unitLedgerComplete) });
      }
    }

    /** H2-B3a: status cakupan satu pesanan TikTok + kandidat refund penuh (metadata saja). */
    /** Status cakupan pesanan TikTok. r = pesanan (untuk R4: gabungan baris asal + susulan, lihat ttGabung). */
    function tiktokCakupanStatus(r, modal, lines, refundParsial) {
      const partial = r.preGross > 0 && r.pre > 0 && r.pre < r.preGross;
      if (!isOk(modal)) {
        // H2-B3b: refund parsial tanpa bukti unit punya alasan sendiri (modalnya ada, unit terjualnya yang tidak diketahui).
        // R4: refund susulan yang pesanan asalnya tidak ditemukan punya alasan sendiri.
        const reasons = refundParsial === 'konflik' ? [REFUND_PARSIAL, REFUND_KONFLIK]
          : refundParsial === 'unit_tidak_diketahui' ? [REFUND_PARSIAL]
            : refundParsial === 'susulan_tanpa_pesanan_asal' ? ['refund_susulan_tanpa_pesanan_asal']
              : refundParsial === 'kuantitas_belum_pasti' ? ['kuantitas_belum_pasti']
              : [mode === 'acuan' ? 'diskon_pemasok_belum_diisi' : !lines.length ? 'tanpa_rincian_produk' : 'modal_belum_diisi'];
        return { status: 'tidak_diketahui', reasons, partial };
      }
      // Refund parsial dengan unit dari file retur (satu sumber) → "belum". Nominal refund tidak dipakai lagi,
      // jadi tidak ada lagi pesanan yang lababnya memakai porsi nominal (refundParsialTanpaUnit tetap 0).
      return { status: partial ? 'belum' : mode === 'acuan' ? 'estimasi' : lines.some((l) => l.entry) ? 'belum' : 'estimasi', reasons: [], partial };
    }
    function tiktokCakupan(r, modal, lines, refundParsial, row = r) {
      const { status, reasons, partial } = tiktokCakupanStatus(r, modal, lines, refundParsial);
      ckAdd('tiktok', status, row.sales, row.settle, reasons, false, partial);
      if (status === 'tidak_diketahui') catatKeluar('tiktok', r.id || r.orderId, lines.map((l) => l.name), row.sales, row.settle, reasons);
      if (status === 'belum') catatBelum('tiktok', r.id || r.orderId, lines.map((l) => l.name), row.sales, [partial ? 'refund' : 'tiktok_jumlah_belum_terbukti']);
      if (r.preGross > 0 && !(r.pre > 0)) {
        // Refund penuh. "Detail produk terjual" tetap mencantumkan unit yang direfund (audit H2-B3), jadi untuk refund
        // penuh jumlah unitnya = jumlah di detail. Sumbernya dicatat agar bisa ditinjau.
        const src = r.lines.length ? r.lines : (m.tiktokLines.get(r.id) || []);
        const units = src.length ? src.reduce((a, l) => a + l.qty, 0) : NaN;
        const value = mode !== 'acuan' && lines.length && lines.every((l) => l.entry) ? lines.reduce((a, l) => a + l.entry.cost * l.qty, 0) : NaN;
        fullRefunds.push({ platform: 'tiktok', orderId: r.id, product: null, skus: src.map((l) => String(l.skuId)), units,
          qtySource: r.lines.length ? 'detail_produk' : src.length ? 'export' : 'tidak_diketahui', value: isOk(units) ? value : NaN, bukuUnit: false });
      }
    }

    if (want.has('shopee')) for (const o of m.shopeeOrders.values()) {
      if (!inRange(o.orderDate)) continue;
      shopeeIn.add(o.id);
      const { modal, items, refundParsial: orderPartial } = shopeeOrderModal(o);
      // Kepastian: pesanan yang modalnya tidak diketahui tidak masuk laba, jadi semua barisnya "tidak_diketahui".
      if (!isOk(modal)) { if (items.length) items.forEach((n) => kAdd('tidak_diketahui', n.it.harga + n.it.refund, 0)); else kAdd('tidak_diketahui', o.harga + o.refund, 0); }
      else if (!items.length) kAdd('estimasi', o.harga + o.refund, modal);   // tanpa baris produk: modal rata-rata
      else items.forEach((n) => kAdd(n.hppStatus || 'belum', n.it.harga + n.it.refund, n.cost));
      const net = o.harga + o.refund + o.voucher;
      shopeeCakupan(o, modal, items, net, orderPartial);
      const counted = o.harga + o.refund > 0;
      const pack = counted ? packing : 0;
      const fee = o.admin + o.proses + o.xtra + o.ams + o.ship + o.lain;
      const margin = isOk(modal) ? o.total - modal - pack : NaN;
      S.orders += counted ? 1 : 0; S.sales += net; S.received += o.total; S.packing += pack; S.voucher += o.voucher; S.voucherPenjual += o.voucherPenjual || 0; S.diskonShopee += o.diskonShopee || 0;
      refundAdd(RF.shopee, o.refund, !counted, NaN, NaN);
      if (isOk(modal)) { S.modal += modal; S.margin += margin; S.knownSales += net; S.knownReceived += o.total; S.knownPacking += pack; }
      // Cakupan dari price list: pesanan bermodal yang (seluruh atau sebagian) modalnya dari price list.
      if (isOk(modal) && items.some((n) => n.entry && n.entry.sumber === 'pricelist')) S.knownSalesPriceList += net;
      for (const k of Object.keys(S.fees)) S.fees[k] += o[k];
      if (o.payDate && (!S.first || o.payDate < S.first)) S.first = o.payDate;
      if (o.payDate && o.payDate > S.last) S.last = o.payDate;
      const mm = mon(monthOf(o.orderDate) || '—').shopee;
      mm.sales += net; mm.received += o.total; mm.fees += fee; mm.orders += counted ? 1 : 0;
      if (isOk(margin)) { mm.margin += margin; mm.knownSales += net; }
      if (counted) addBucket(net, fee, margin);
      // alokasi ke produk: proporsional terhadap harga item
      const gross = o.harga + o.refund;
      for (const n of items) {
        const share = gross ? (n.it.harga + n.it.refund) / gross : 0;
        const p = touchProduct(`shopee|${n.it.productId || norm(n.it.name)}`, { platform: 'shopee', code: n.it.productId, sku: n.sku || '', name: n.it.name, variant: '' });
        p.name = n.it.name || p.name; if (n.sku && !p.sku) p.sku = n.sku;
        catatPesanan(p, o.id, o.orderDate);
        p.rows += 1; p.sales += n.it.harga + n.it.refund; p.received += o.total * share;
        // H2-B1: baris dengan buku unit memakai unit terjual bersih (bilangan bulat); baris lain tetap cara lama.
        if (n.ledger && n.ledger.unitLedgerComplete) p.qty += n.ledger.qtySold;
        else if (n.qty === null || (n.hppReasons || []).includes(REFUND_PARSIAL)) p.qtyKnown = false;   // H2-B3b: unit terjual tidak diketahui
        else p.qty += n.qty * clamp01(n.it.harga > 0 ? (n.it.harga + n.it.refund) / n.it.harga : 0);
        if (isOk(n.cost)) p.modal += n.cost; else p.modalKnown = false;
        if (isOk(n.unit)) { p.unitCost = n.unit; p.baseCost = n.base; p.hargaSampul = n.entry && n.entry.hargaSampul ? n.entry.hargaSampul : NaN; }
        if (n.entry) { const sb = n.entry.sumber === 'pricelist' ? 'pricelist' : 'manual'; p.modalSumber = !p.modalSumber || p.modalSumber === sb ? sb : 'campuran'; }   // asal modal (penelusuran)
        if (n.entry && n.entry.metodeRiwayat && n.entry.metodeRiwayat !== 'awal') p.modalRiwayat = n.entry.metodeRiwayat === 'rata' || p.modalRiwayat === 'rata' ? 'rata' : 'tanggal';
        p.packing = (p.packing || 0) + pack * share;
        if (n.qtyStatus) {   // ringkasan status per produk (mode modal per produk saja); informasi tambahan
          const st = p.statusShopee || (p.statusShopee = { baris: 0, kuantitasBelum: 0, variasiAmbigu: 0, hppTerverifikasi: 0, hppBelum: 0 });
          st.baris++;
          if (n.qtyStatus !== 'terverifikasi') st.kuantitasBelum++;
          if (n.variantStatus === 'ambigu') st.variasiAmbigu++;
          if (n.hppStatus === 'terverifikasi' || n.hppStatus === 'terverifikasi_kelompok') st.hppTerverifikasi++; else st.hppBelum++;
        }
      }
    }
    if (want.has('shopee')) S.adj = [...m.shopeeAdj.values()].filter((a) => inRange(a.date)).reduce((a, x) => a + x.amount, 0);
    S.feeTotal = Object.values(S.fees).reduce((a, b) => a + b, 0);

    /* ===== TikTok ===== */
    const ttRatio = mode === 'acuan' && acuanReady(settings) ? (1 - settings.mitra / 100) / ((settings.coret || 100) / 100) : NaN;
    const T = { orders: 0, sales: 0, fees: { platform: 0, dinamis: 0, proses: 0, ongkir: 0, afiliasi: 0, lain: 0 }, received: 0, modal: 0, packing: 0,
      adj: 0, pre: 0, first: '', last: '', bySource: {}, knownSales: 0, knownReceived: 0, knownPacking: 0, margin: 0 };
    const ttOrderPrice = new Map();
    const ttUnitCost = new Map();   // skuId → modal per unit (untuk estimasi retur)
    /**
     * H2-B3b: unit yang direfund untuk pesanan TikTok refund parsial, HANYA dari field jumlah di file retur
     * (Return Quantity, SKU yang sama). Nominal refund tidak pernah dipakai. Bukti dianggap ada hanya bila:
     * setiap SKU di rincian punya kasus retur (bukan "batal") dengan jumlah valid, semua kasus menunjuk SKU yang ada
     * di rincian, tidak ada versi kasus yang berbeda, unit per SKU ≤ jumlah terjual, dan total unit refund > 0 serta
     * < total unit (konsisten dengan refund parsial). Selain itu → units null (unit tidak diketahui).
     * Bukti yang sah tetapi menyebut SELURUH unit direfund bertentangan dengan refund parsial → konflik: true
     * (unit tetap tidak diketahui; tidak pernah menghasilkan HPP terverifikasi).
     * @returns {{units: Map<string, number>|null, konflik: boolean}} skuId → unit direfund
     */
    function tiktokRefundUnits(orderId, lines) {
      const none = { units: null, konflik: false };
      const oid = (x) => String(x).replace(/^'/, '');
      const cs = [...m.cases.values()].filter((c) => c.platform === 'tiktok' && oid(c.orderId) === oid(orderId) && c.cat !== 'batal');
      if (!cs.length || cs.some((c) => c.versiBerbeda || !isOk(c.qty))) return none;
      const skus = new Set(lines.map((l) => String(l.skuId)));
      if (cs.some((c) => !skus.has(oid(c.skuId)))) return none;
      const units = new Map();
      for (const l of lines) {
        const u = cs.filter((c) => oid(c.skuId) === String(l.skuId)).reduce((a, c) => a + c.qty, 0);
        if (!cs.some((c) => oid(c.skuId) === String(l.skuId)) || u > l.qty) return none;
        units.set(String(l.skuId), u);
      }
      const total = [...units.values()].reduce((a, v) => a + v, 0), qtyAll = lines.reduce((a, l) => a + l.qty, 0);
      if (total > 0 && total >= qtyAll) return { units: null, konflik: true };
      return total > 0 ? { units, konflik: false } : none;
    }
    /*
     * Batch 3C (keputusan PO 27 Okt 2026): sumber baris produk TikTok/Tokopedia bila "Detail produk terjual" (laporan
     * penghasilan) dan export pesanan berbeda. Tidak menebak:
     *  - kuantitas per SKU sama → rincian laporan penghasilan (perilaku lama);
     *  - rincian laporan ⊂ export DAN "Subtotal sebelum diskon" laporan = Σ "SKU Subtotal Before Discount" semua baris
     *    export (sama persis) → export lengkap secara nilai, rincian laporan terpotong → baris export dipakai;
     *  - selain itu → kuantitas belum dapat dipastikan; HPP pesanan dikeluarkan dari laba (bukan ditebak).
     * Indikasi retur di export (Sku Quantity of return > 0) hanya DITANDAI; tidak mengubah HPP.
     */
    const qtyMap = (ls) => ls.reduce((mm, l) => mm.set(String(l.skuId), (mm.get(String(l.skuId)) || 0) + l.qty), new Map());
    function pilihBarisTiktok(r, exp) {
      if (!r.lines.length) return { lines: exp, beda: false, belumPasti: false };
      const merged = r.lines.map((l) => ({ ...l, ...(exp.find((e) => e.skuId === l.skuId) || {}), qty: l.qty }));
      if (!exp.length) return { lines: merged, beda: false, belumPasti: false };
      const a = qtyMap(r.lines), b = qtyMap(exp);
      const sama = a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
      if (sama) return { lines: merged, beda: false, belumPasti: false };
      const subset = [...a].every(([k, v]) => b.has(k) && v <= b.get(k));
      const sub = exp.reduce((t, l) => t + l.subtotalBefore, 0);
      if (subset && isOk(sub) && r.preGross > 0 && sub === r.preGross) return { lines: exp, beda: true, belumPasti: false, terbukti: true };
      return { lines: merged, beda: true, belumPasti: true };
    }
    function tiktokRowModal(r) {
      // H2-B3b: refund parsial (sebagian nilai pesanan direfund, sisa > 0).
      const partial = isPartialRefund(r.pre, r.preGross, r.pre - r.preGross);
      const exp = m.tiktokLines.get(r.id) || [];
      const pilih = pilihBarisTiktok(r, exp);
      const dampak = r.pre > 0;   // pesanan batal / refund penuh: HPP 0, perbedaan baris tidak berdampak
      if (pilih.beda) ttKuantitas[!dampak ? 'tanpaDampak' : pilih.terbukti ? 'terbuktiSubtotal' : 'belumPasti']++;
      if (dampak && exp.some((l) => l.returnQty > 0)) { ttKuantitas.indikasiRetur.jumlahPesanan++; ttKuantitas.indikasiRetur.penjualan += r.sales; }
      if (mode === 'acuan') return partial && isOk(ttRatio) ? { modal: NaN, lines: [], refundParsial: 'unit_tidak_diketahui' } : { modal: r.pre * ttRatio, lines: [], refundParsial: null };
      const lines = pilih.lines;
      if (dampak && pilih.belumPasti) return { modal: NaN, lines: lines.map((l) => ({ ...l, cost: NaN, unit: NaN, base: NaN, entry: null, share: NaN, qtyNet: NaN })), refundParsial: 'kuantitas_belum_pasti' };
      // Rumus lama hanya untuk refund PENUH (share 0) dan tanpa refund (share 1). Refund parsial tidak memakai share.
      const share = r.preGross > 0 ? clamp01(r.pre / r.preGross) : (r.sales > 0 ? 1 : 0);
      if (!lines.length) {
        if (r.pre > 0) { ttNoDetail++; ttNoDetailSales += r.sales; }
        if (partial && isOk(fallback)) return { modal: NaN, lines: [], refundParsial: 'unit_tidak_diketahui' };
        return { modal: isOk(fallback) ? Math.max(r.sales, 0) * fallback : NaN, lines: [], refundParsial: null };
      }
      const bukti = partial ? tiktokRefundUnits(r.id, lines) : { units: null, konflik: false };
      const refunded = bukti.units;
      let modal = 0, ok = true, unresolved = false;
      const totalQty = lines.reduce((a, l) => a + l.qty, 0) || 1;
      // Modal rata-rata (persen dari harga jual) dibagi menurut NILAI tiap baris, sama seperti Shopee (harga barangnya
      // sendiri). Dulu dibagi menurut jumlah barang: barang murah dalam pesanan campuran ikut "bermodal" harga barang lain
      // (perbaikan disetujui pemilik 4 Des 2026). Tanpa nilai baris → kembali ke jumlah barang.
      const totalNilai = lines.reduce((a, l) => a + (l.subtotal > 0 ? l.subtotal : 0), 0);
      const bobotNilai = (l) => (totalNilai > 0 ? (l.subtotal > 0 ? l.subtotal : 0) / totalNilai : l.qty / totalQty);
      const notes = lines.map((l) => {
        const entry = catalog.pada(catalog.find([l.skuId, l.sellerSku], l.name, l.variant), r.orderDate);   // riwayat modal (A.23)
        // Unit terjual bersih: tanpa refund = qty; refund penuh = 0 (perilaku lama); refund parsial = qty − unit
        // refund yang terbukti, atau tidak diketahui (NaN).
        const qtyNet = !partial ? l.qty * share : refunded ? l.qty - refunded.get(String(l.skuId)) : NaN;
        let cost;
        if (entry) { cost = entry.cost * qtyNet; ttUnitCost.set(l.skuId, entry.cost); }
        else if (isOk(fallback)) cost = partial ? NaN : Math.max(r.sales, 0) * fallback * bobotNilai(l);
        else { cost = NaN; ok = false; linesWithoutCost++; }
        if (partial && !isOk(cost) && (entry || isOk(fallback))) { ok = false; unresolved = true; }
        modal += isOk(cost) ? cost : 0;
        return { ...l, cost, unit: entry ? entry.cost : NaN, base: entry ? entry.baseCost : NaN, entry, share, qtyNet };
      });
      // Konflik bukti unit hanya dinilai bila SEMUA baris memakai modal per unit (bukti unit memang dipakai untuk HPP),
      // sama seperti Shopee (buku unit hanya untuk baris bermodal per unit). Di mode harga acuan dan modal rata-rata
      // unit tidak pernah dipakai, jadi pesanan dicatat sebagai refund parsial biasa di ketiga mode secara konsisten.
      const perUnit = notes.every((n) => n.entry);
      return { modal: ok ? modal : NaN, lines: notes, refundParsial: !partial ? null : unresolved ? (bukti.konflik && perUnit ? 'konflik' : 'unit_tidak_diketahui') : refunded ? 'unit_diketahui' : null };
    }
    /*
     * R4 (disetujui pemilik 20 Okt 2026): TikTok bisa mencatat refund atau biaya susulan sebagai baris "Pesanan" KEDUA
     * dengan ID pesanan yang sama (Subtotal sebelum diskon = 0, Total Pendapatan ≤ 0). Baris itu sah dan tetap masuk
     * penjualan, refund, potongan, dan dana apa adanya. Untuk HPP, baris susulan dicocokkan ke pesanan asalnya (ID sama,
     * tepat satu baris asal) dan dinilai sebagai SATU pesanan: Subtotal sebelum diskon (setelah refund) digabung, lalu
     * aturan H2-B3b berlaku (unit refund parsial hanya dari file retur; tanpa bukti → HPP tidak diketahui; nominal
     * refund tidak pernah dipakai menghitung unit). Baris susulan tidak dihitung sebagai pesanan baru.
     * Refund susulan tanpa pesanan asal → HPP tidak diketahui (bukan 0 dan bukan pengurang HPP).
     */
    const isLanjutan = (r) => r.isOrder && !(r.preGross > 0) && !(r.sales > 0);
    const isRefundRow = (r) => r.pre < 0 || r.sales < 0 || (isOk(r.refundAfter) && r.refundAfter < 0);
    const ttAsal = new Map(), ttSusulan = new Map();
    for (const r of m.tiktok.values()) {
      if (!r.isOrder) continue;
      const map = isLanjutan(r) ? ttSusulan : ttAsal;
      if (!map.has(r.id)) map.set(r.id, []);
      map.get(r.id).push(r);
    }
    /** Pesanan asal unik untuk baris susulan, atau null (tidak ada / lebih dari satu → tidak bisa dicocokkan). */
    const asalOf = (r) => { const a = ttAsal.get(r.id); return a && a.length === 1 ? a[0] : null; };
    /** Pesanan asal + semua susulannya yang cocok, dinilai sebagai satu pesanan (hanya untuk HPP/status). */
    const ttGabung = (r) => {
      const fu = asalOf(r) === r ? ttSusulan.get(r.id) || [] : [];
      return fu.length ? { ...r, pre: r.pre + fu.reduce((a, x) => a + x.pre, 0), sales: r.sales + fu.reduce((a, x) => a + x.sales, 0) } : r;
    };
    const ttHasil = new Map();   // kunci baris asal → { gab, modal, lines, refundParsial } (dihitung sekali)
    const ttModalAsal = (r) => {
      if (!ttHasil.has(r.key)) { const gab = ttGabung(r); ttHasil.set(r.key, { gab, ...tiktokRowModal(gab) }); }
      return ttHasil.get(r.key);
    };
    // Metadata R4 (E): sumber refund dan status pencocokan. Hanya informasi; tidak dipakai menghitung angka lain.
    const R4 = { refundBarisAsal: 0, refundSusulanCocok: { baris: 0, nilai: 0 }, refundSusulanTidakCocok: { baris: 0, nilai: 0 },
      biayaSusulan: { baris: 0, nilai: 0, tanpaPesananAsal: 0 }, refundParsialUnitTerverifikasi: 0, refundParsialUnitBelumDiketahui: 0 };
    if (want.has('tiktok')) for (const r of m.tiktok.values()) {
      if (!r.isOrder) { if (inRange(r.payDate)) T.adj += r.settle; continue; }
      if (!inRange(r.orderDate)) continue;
      if (r.payDate && (!T.first || r.payDate < T.first)) T.first = r.payDate;
      if (r.payDate && r.payDate > T.last) T.last = r.payDate;
      const lanjut = isLanjutan(r), asal = lanjut ? asalOf(r) : null;
      const cocok = !!(asal && inRange(asal.orderDate));
      let gab = r, modal, lines, refundParsial;
      if (!lanjut) ({ gab, modal, lines, refundParsial } = ttModalAsal(r));
      else if (cocok) {
        // Baris susulan: HPP-nya sudah termasuk penilaian pesanan asal → 0 bila pesanan asal bermodal, NaN bila tidak.
        const a = ttModalAsal(asal);
        gab = a.gab; refundParsial = a.refundParsial; modal = isOk(a.modal) ? 0 : NaN;
        lines = r.lines.map((l) => ({ ...l, cost: modal, qtyNet: 0, unit: NaN, base: NaN, entry: null }));
      } else if (isRefundRow(r)) {
        // Refund susulan tanpa pesanan asal: unit dan HPP pesanan aslinya tidak diketahui → keluar dari laba.
        refundParsial = 'susulan_tanpa_pesanan_asal'; modal = NaN;
        lines = r.lines.map((l) => ({ ...l, cost: NaN, qtyNet: NaN, unit: NaN, base: NaN, entry: null }));
      } else ({ modal, lines, refundParsial } = tiktokRowModal(r));   // biaya susulan tanpa pesanan asal: perilaku lama
      if (lanjut && isRefundRow(r)) { const x = cocok ? R4.refundSusulanCocok : R4.refundSusulanTidakCocok; x.baris++; x.nilai += r.sales; }
      else if (lanjut) { R4.biayaSusulan.baris++; R4.biayaSusulan.nilai += r.settle; if (!cocok) R4.biayaSusulan.tanpaPesananAsal++; }
      else if (isOk(r.refundAfter) && r.refundAfter < 0) R4.refundBarisAsal++;
      if (!lanjut && refundParsial === 'unit_diketahui') R4.refundParsialUnitTerverifikasi++;
      if (!lanjut && (refundParsial === 'unit_tidak_diketahui' || refundParsial === 'konflik')) R4.refundParsialUnitBelumDiketahui++;
      // Kepastian TikTok: status HPP per baris belum dievaluasi (belum ada pencocokan seperti Shopee), jadi modal
      // per unit = "belum"; modal rata-rata / harga acuan = "estimasi"; tanpa modal = "tidak_diketahui".
      kAdd(!isOk(modal) ? 'tidak_diketahui' : mode === 'acuan' ? 'estimasi' : lanjut && cocok ? (ttHasil.get(asal.key).lines.some((l) => l.entry) ? 'belum' : 'estimasi') : lines.some((l) => l.entry) ? 'belum' : 'estimasi', r.sales, modal);
      if (lanjut && cocok) {
        const st = tiktokCakupanStatus(gab, ttHasil.get(asal.key).modal, ttHasil.get(asal.key).lines, refundParsial);
        ckAdd('tiktok', st.status, r.sales, r.settle, st.reasons, false, st.partial, true);
      } else tiktokCakupan(gab, modal, lines, refundParsial, r);
      // terjual = tidak dibatalkan/direfund penuh. R4: dinilai per pesanan (asal + susulan); baris susulan tidak dihitung.
      const counted = !lanjut && gab.pre > 0;
      const pack = counted ? packing : 0;
      const margin = isOk(modal) ? r.settle - modal - pack : NaN;
      T.orders += counted ? 1 : 0; T.sales += r.sales; T.received += r.settle; T.pre += r.pre; T.packing += pack;
      refundAdd(RF.tiktok, r.refundAfter, gab.preGross > 0 && !(gab.pre > 0), r.subAfter, r.sales, cocok ? asal.id : lanjut ? `${r.key}` : r.id);
      if (isOk(modal)) { T.modal += modal; T.margin += margin; T.knownSales += r.sales; T.knownReceived += r.settle; T.knownPacking += pack; }
      for (const k of Object.keys(T.fees)) T.fees[k] += r.fees[k];
      const src = r.source || 'Lainnya';
      T.bySource[src] = T.bySource[src] || { sales: 0, margin: 0, orders: 0 };
      T.bySource[src].sales += r.sales; T.bySource[src].orders += counted ? 1 : 0;
      if (isOk(margin)) T.bySource[src].margin += margin;
      if (counted) ttOrderPrice.set(r.id, { pre: r.preGross, paid: r.sales > 0 ? r.sales : 0 });
      const mm = mon(monthOf(r.orderDate) || '—').tiktok;
      mm.sales += r.sales; mm.received += r.settle; mm.fees += r.totalBiaya; mm.orders += counted ? 1 : 0;
      if (isOk(margin)) { mm.margin += margin; mm.knownSales += r.sales; }
      if (counted) addBucket(r.sales, r.totalBiaya, margin);
      // alokasi ke produk: memakai subtotal SKU bila ada, jika tidak dibagi rata per unit
      const subTotal = lines.reduce((a, l) => a + (l.subtotal || 0), 0);
      const qtyTotal = lines.reduce((a, l) => a + l.qty, 0);
      for (const l of lines) {
        const w = subTotal > 0 ? (l.subtotal || 0) / subTotal : l.qty / (qtyTotal || 1);
        const p = touchProduct(`tiktok|${l.skuId || norm(l.name)}`, { platform: 'tiktok', code: l.skuId || '', sku: l.sellerSku || '', name: '', variant: l.variant || '' });
        if (l.name) p.name = l.name; else if (!p.name && l.entry && l.entry.nama) p.name = l.entry.nama;
        catatPesanan(p, r.id, r.orderDate);
        p.rows += 1; p.sales += r.sales * w; p.received += r.settle * w;
        if (isOk(l.qtyNet)) p.qty += l.qtyNet; else if (l.qtyNet === undefined) p.qty += l.qty * (l.share ?? 1); else p.qtyKnown = false;   // H2-B3b
        if (isOk(l.cost)) p.modal += l.cost; else p.modalKnown = false;
        if (isOk(l.unit)) { p.unitCost = l.unit; p.baseCost = l.base; p.hargaSampul = l.entry && l.entry.hargaSampul ? l.entry.hargaSampul : NaN; }
        if (l.entry) { const sb = l.entry.sumber === 'pricelist' ? 'pricelist' : 'manual'; p.modalSumber = !p.modalSumber || p.modalSumber === sb ? sb : 'campuran'; }   // asal modal (penelusuran)
        if (l.entry && l.entry.metodeRiwayat && l.entry.metodeRiwayat !== 'awal') p.modalRiwayat = l.entry.metodeRiwayat === 'rata' || p.modalRiwayat === 'rata' ? 'rata' : 'tanggal';
        p.packing = (p.packing || 0) + pack * w;
      }
    }
    // Refund TikTok dihitung per pesanan (asal + susulan = satu pesanan); Shopee sudah per pesanan.
    for (const A of Object.values(RF)) for (const full of A.perPesanan.values()) { A.jumlahPesanan++; if (full) A.penuh++; else A.parsial++; }
    T.feeTotal = Object.values(T.fees).reduce((a, b) => a + b, 0);
    T.discount = T.pre > 0 ? 1 - T.sales / T.pre : 0;
    const ttPaidRatio = T.sales > 0 ? T.pre / T.sales : 1;
    S.coverage = S.sales > 0 ? S.knownSales / S.sales : 0;
    T.coverage = T.sales > 0 ? T.knownSales / T.sales : 0;
    if (S.knownSales <= 0) S.margin = NaN;
    if (T.knownSales <= 0) T.margin = NaN;

    /* ===== Produk + saran harga ===== */
    const platformFeePct = { shopee: S.sales > 0 ? -S.feeTotal / S.sales : 0, tiktok: T.sales > 0 ? -T.feeTotal / T.sales : 0 };
    // Tarif efektif toko: biaya pemrosesan dihitung tetap per pesanan, sisanya persen dari penjualan.
    // Inilah "tarif terbaru" yang paling akurat, karena diambil dari potongan yang benar-benar terjadi.
    const feeModel = (X) => (X.orders > 0 && X.sales > 0 ? { pct: -(X.feeTotal - X.fees.proses) / X.sales, fixed: -X.fees.proses / X.orders, orders: X.orders } : null);
    const feeModels = { shopee: feeModel(S), tiktok: feeModel(T) };
    const products = [...prod.values()].map((p) => {
      const fees = p.received - p.sales;
      const margin = p.modalKnown ? p.received - p.modal - (p.packing || 0) : NaN;
      const avgPrice = p.qtyKnown && p.qty > 0 ? p.sales / p.qty : NaN;
      const feePct = p.sales > 200000 ? -fees / p.sales : platformFeePct[p.platform];
      const packUnit = p.qty > 0 ? (p.packing || 0) / p.qty : packing;
      const unit = p.unitCost;
      const breakEven = isOk(unit) && feePct < 1 ? (unit + packUnit) / (1 - feePct) : NaN;
      const targetPrice = isOk(unit) && feePct + target < 1 ? (unit + packUnit) / (1 - feePct - target) : NaN;
      let health = 'unknown';
      if (isOk(margin)) health = margin < 0 ? 'rugi' : (p.sales > 0 && margin / p.sales < target ? 'tipis' : 'sehat');
      if (isOk(avgPrice) && isOk(breakEven) && avgPrice < breakEven) health = 'rugi';
      return { ...p, name: p.name || (p.code ? `SKU ${p.code}` : 'Tanpa nama'), fees, margin, pct: isOk(margin) && p.sales ? margin / p.sales : NaN,
        avgPrice, feePct, breakEven, targetPrice, health };
    });

    /* ===== Retur ===== */
    const shopeeOrderDate = new Map([...m.shopeeOrders.values()].map((o) => [o.id, o.orderDate]));
    const shopeeOrderCostRatio = (orderId, d) => {
      if (mode === 'acuan') return shopeeRatio(settings, d);
      return isOk(fallback) ? fallback : NaN;
    };
    /* H2-A: jumlah unit yang direfund per kasus retur, beserta tingkat keyakinannya.
     * Sumber: file retur (c.qty) dan, khusus Shopee, kolom returnedQty export pesanan pada baris yang SAMA
     * (nomor pesanan + nama produk + variasi). Jumlah unit TIDAK PERNAH diturunkan dari nominal refund.
     *  terverifikasi   file retur dan export menyebut jumlah yang sama
     *  satu_sumber     hanya satu sumber punya angka → dipakai, tetapi tidak dianggap terverifikasi
     *  konflik         sumber berbeda, atau kasus berbeda antar file retur → TIDAK dipakai (bukan min/maks)
     *  tidak_cocok     pesanan ada di export tetapi baris produknya tidak ditemukan → TIDAK dipakai
     *  tidak_diketahui tidak ada sumber yang punya angka
     * Kasus dengan pesanan + produk + variasi yang sama dibandingkan bersama (beberapa pengajuan retur). */
    const caseGroupKey = (c) => (c.platform === 'shopee' ? `S|${c.orderId}|${norm(c.product)}|${norm(c.variant)}` : `T|${c.orderId}|${c.skuId}`);
    const caseGroups = new Map();
    for (const c of m.cases.values()) { const k = caseGroupKey(c); if (!caseGroups.has(k)) caseGroups.set(k, []); caseGroups.get(k).push(c); }
    /** Unit direfund menurut export Shopee untuk baris produk yang sama. */
    function exportRefundUnits(c) {
      const ls = c.platform === 'shopee' ? m.shopeeLines.get(c.orderId) : null;
      if (!ls) return { status: 'tanpa_export' };
      const meta = m.shopeeOrderMeta.get(c.orderId);
      if (meta && (meta.finansial || meta.status)) return { status: 'konflik' };   // export pesanan ini sendiri berbeda antar file
      const hit = ls.filter((l) => norm(l.name) === norm(c.product) && norm(l.variant) === norm(c.variant));
      if (!hit.length) return { status: 'tidak_cocok' };
      if (!hit.every((l) => isOk(l.returnedQty))) return { status: 'tanpa_kolom' };
      return { status: 'ada', units: hit.reduce((a, l) => a + l.returnedQty, 0) };
    }
    const unitCache = new Map();
    function returnUnits(c) {
      const k = caseGroupKey(c);
      if (!unitCache.has(k)) {
        const g = caseGroups.get(k), ex = exportRefundUnits(g[0]);
        const caseKnown = g.every((x) => isOk(x.qty)), caseSum = g.reduce((a, x) => a + x.qty, 0);
        let status;
        if (g.some((x) => x.versiBerbeda) || ex.status === 'konflik') status = 'konflik';
        else if (ex.status === 'tidak_cocok') status = 'tidak_cocok';
        else if (ex.status === 'ada') status = caseKnown ? (caseSum === ex.units ? 'terverifikasi' : 'konflik') : (g.length === 1 ? 'satu_sumber' : 'tidak_diketahui');
        else status = caseKnown ? 'satu_sumber' : 'tidak_diketahui';
        const fromExport = ex.status === 'ada' && !caseKnown && g.length === 1;
        unitCache.set(k, { status, source: fromExport ? 'export' : (caseKnown ? 'file_retur' : null), exportUnits: ex.units });
      }
      const u = unitCache.get(k);
      const units = u.status === 'terverifikasi' || (u.status === 'satu_sumber' && u.source === 'file_retur') ? c.qty
        : u.status === 'satu_sumber' && u.source === 'export' ? u.exportUnits : NaN;
      return { units, unitStatus: u.status, unitSource: u.source };
    }

    // B3 (keputusan pemilik 31 Okt 2026): kasus retur untuk pesanan yang TIDAK ada di Laporan Penghasilan yang diunggah
    // (pesanan periode lain) tidak mengurangi laba periode ini. Kerugian dan risikonya dicatat terpisah (periodeLain).
    const oidN = (x) => String(x).replace(/^'/, '');
    const ttOrderIds = new Set([...m.tiktok.values()].filter((x) => x.isOrder).map((x) => oidN(x.id)));
    const ttOrderDate = new Map([...m.tiktok.values()].filter((x) => x.isOrder && x.orderDate).map((x) => [oidN(x.id), x.orderDate]));
    const diLuarLaporan = (c) => (c.platform === 'shopee' ? !shopeeOrderDate.has(c.orderId) : !ttOrderIds.has(oidN(c.orderId)));
    const cases = [...m.cases.values()].filter((c) => want.has(c.platform) && inRange(c.platform === 'shopee' ? (shopeeOrderDate.get(c.orderId) || c.date) : c.date)).map((c) => {
      const { units, unitStatus, unitSource } = returnUnits(c);
      let estModal, usesUnits = false, modalSource = null, modalKeyOk = false;
      if (c.platform === 'shopee') {
        // Modal per unit memakai aturan pencarian Shopee yang sama dengan penjualan (E1/E2): modal milik variasi
        // lain tidak dipakai. Mode lain memakai nilai refund × rasio seperti sebelumnya (tidak memakai jumlah unit).
        const found = mode === 'produk' ? shopeeCostOf({ name: c.product, productId: '', orderDate: shopeeOrderDate.get(c.orderId) || c.date }, { variant: c.variant, skuVariant: '', sku: '' }) : { entry: null };
        usesUnits = !!found.entry;
        if (found.entry) { modalSource = `modal_per_unit:${found.key}`; modalKeyOk = found.key !== 'produk_legacy'; }
        else modalSource = mode === 'acuan' ? 'harga_acuan' : 'modal_rata_rata';
        estModal = found.entry ? found.entry.cost * units : c.amount * shopeeOrderCostRatio(c.orderId, shopeeOrderDate.get(c.orderId) || c.date);
      } else if (mode === 'produk') {
        const unit = ttUnitCost.get(c.skuId) ?? (catalog.pada(catalog.find([c.skuId], c.product, c.variant), ttOrderDate.get(oidN(c.orderId)) || c.date) || {}).cost;
        usesUnits = isOk(unit);
        modalSource = usesUnits ? 'modal_per_unit:sku_tiktok' : 'modal_rata_rata';
        modalKeyOk = usesUnits;
        estModal = isOk(unit) ? unit * units : c.amount * fallback;
      } else {
        const op = ttOrderPrice.get(c.orderId);
        modalSource = 'harga_acuan';
        estModal = c.amount * (op && op.paid > 0 ? op.pre / op.paid : ttPaidRatio) * ttRatio;
      }
      // Alasan bila perkiraan modal retur tidak bisa dihitung (A3: tidak pernah diganti 0).
      const estReason = isOk(estModal) ? null : usesUnits ? `jumlah_${unitStatus}` : !isOk(c.amount) ? 'nilai_refund_tidak_diketahui' : 'modal_tidak_ditemukan';
      // P4: dasar dan kepastian nilai kerugian/risiko retur (metadata; tidak mengubah angka).
      //  terverifikasi  = modal per unit dengan kunci variasi/produk yang tepat + jumlah unit terverifikasi 2 sumber
      //  sementara      = ada angka, tetapi dasarnya satu sumber, modal tingkat produk, atau nilai refund × rasio
      //                   (modal rata-rata / harga acuan = estimasi)
      //  tidak_diketahui = tidak ada angka
      const lossBasis = !isOk(estModal) ? null : usesUnits ? 'modal_per_unit' : 'nilai_refund_x_rasio';
      const lossCertainty = !isOk(estModal) ? 'tidak_diketahui'
        : usesUnits && modalKeyOk && unitStatus === 'terverifikasi' ? 'terverifikasi' : 'sementara';
      const lossReason = lossCertainty === 'terverifikasi' ? null : lossCertainty === 'tidak_diketahui' ? estReason
        : !usesUnits ? 'nilai_refund_x_rasio' : !modalKeyOk ? 'modal_tingkat_produk' : `jumlah_${unitStatus}`;
      const needsCheck = CHECK_CATS.has(c.cat);
      return { ...c, estModal, estReason, units, unitStatus, unitSource, modalSource, lossBasis, lossCertainty, lossReason,
        needsCheck, state: needsCheck ? (caseState[c.key] || 'belum') : 'na', diLuarLaporan: diLuarLaporan(c) };
    });
    // Angka risiko/kerugian hanya menjumlahkan kasus yang nilainya diketahui. Kasus tanpa nilai dihitung terpisah
    // (kerugianTanpaNilai / risikoTanpaNilai) agar "Rp0" tidak disalahartikan sebagai "tidak ada risiko".
    const sumOk = (arr) => arr.reduce((a, c) => a + (isOk(c.estModal) ? c.estModal : 0), 0);
    /* B2 (DITETAPKAN pemilik 1 Nov 2026): klasifikasi penyesuaian Shopee.
     *  - "Kompensasi atas pesanan hilang" (uang masuk, tertaut pesanan yang TIDAK ada di Laporan Penghasilan):
     *    masuk laba sebagai kompensasi − modal barang yang hilang, satu nilai per pesanan. Modal dari export pesanan
     *    (jumlah × modal per produk), atau bila tidak ada, dari kasus retur pesanan itu yang nilainya diketahui.
     *    Kasus retur yang dipakai sebagai sumber modal tidak lagi dihitung di "periode lain" (barang dihitung sekali, A.9).
     *    Modal tidak diketahui → tidak masuk laba (tanpaModal), bukan dianggap 0.
     *  - Kompensasi untuk pesanan yang ADA di laporan: belum pernah terlihat di data asli → perlu dicek (tidak ditebak).
     *  - Jenis lain (mis. "Logistik"), nilai ≤ 0, atau tanpa nomor pesanan → perlu dicek; tidak masuk laba.
     * Jejak uang (penyesuaian) tidak berubah. */
    const JENIS_KOMPENSASI = /^kompensasi atas pesanan hilang$/i;
    const penyesuaian = { kompensasi: { masukLaba: [], tanpaModal: [], dalamLaporan: [], bersih: 0 }, perluDicek: [] };
    {
      const shOrderIds = new Set([...shopeeOrderDate.keys()].map(oidN));
      const cek = new Map();
      const perluDicek = (type, amount) => { const k = str(type) || '(tanpa jenis)'; const x = cek.get(k) || { jenis: k, jumlah: 0, nilai: 0 }; x.jumlah++; x.nilai += isOk(amount) ? amount : 0; cek.set(k, x); };
      const komp = new Map();   // nomor pesanan → total kompensasi (beberapa baris untuk pesanan sama digabung)
      if (want.has('shopee')) {
        for (const a of [...m.shopeeAdj.values()].filter((x) => inRange(x.date))) {
          const o = oidN(a.orderId || '');
          if (!JENIS_KOMPENSASI.test(str(a.type)) || !o || !(a.amount > 0)) { perluDicek(a.type, a.amount); continue; }
          komp.set(o, (komp.get(o) || 0) + a.amount);
        }
      }
      for (const [o, nilai] of komp) {
        if (shOrderIds.has(o)) { penyesuaian.kompensasi.dalamLaporan.push({ orderId: o, nilai }); perluDicek('Kompensasi atas pesanan hilang (pesanan ada di laporan)', nilai); continue; }
        const lines = m.shopeeLines.get(o) || [];
        let modal = NaN, sumberModal = null;
        if (lines.length) {
          const parts = lines.map((l) => { const { entry } = shopeeCostOf({ name: l.name, productId: '', orderDate: l.orderDate }, l); return entry && isOk(l.qty) && l.qty > 0 ? entry.cost * l.qty : NaN; });
          if (parts.every(isOk)) { modal = parts.reduce((x, y) => x + y, 0); sumberModal = 'export_pesanan'; }
        }
        const kasus = cases.filter((c) => c.platform === 'shopee' && oidN(c.orderId) === o && c.cat !== 'batal');
        if (!isOk(modal) && kasus.length && kasus.every((c) => isOk(c.estModal))) { modal = kasus.reduce((x, c) => x + c.estModal, 0); sumberModal = 'file_retur'; }
        if (isOk(modal)) {
          for (const c of kasus) c.dipasangkanKompensasi = true;   // barang sudah dihitung di kompensasi bersih
          penyesuaian.kompensasi.masukLaba.push({ orderId: o, nilai, modal, bersih: nilai - modal, sumberModal });
          penyesuaian.kompensasi.bersih += nilai - modal;
        } else penyesuaian.kompensasi.tanpaModal.push({ orderId: o, nilai });
      }
      // TikTok: penyesuaian belum diklasifikasikan per jenis (tidak ada contoh jenisnya di data asli).
      if (want.has('tiktok') && T.adj) perluDicek('Penyesuaian TikTok/Tokopedia', T.adj);
      penyesuaian.perluDicek = [...cek.values()];
    }
    const dalam = cases.filter((c) => !c.diLuarLaporan), luar = cases.filter((c) => c.diLuarLaporan && !c.dipasangkanKompensasi);
    const lostCertain = sumOk(dalam.filter((c) => c.state === 'hilang'));
    const unknownRisk = sumOk(dalam.filter((c) => c.state === 'belum'));
    const lostNoValue = dalam.filter((c) => c.state === 'hilang' && !isOk(c.estModal)).length;
    const riskNoValue = dalam.filter((c) => c.state === 'belum' && !isOk(c.estModal)).length;
    // P5: kerugian yang masuk laba (lostCertain) dipecah menurut kepastiannya; jumlah keduanya = lostCertain.
    const lostVerified = sumOk(dalam.filter((c) => c.state === 'hilang' && c.lossCertainty === 'terverifikasi'));
    const lostProvisional = sumOk(dalam.filter((c) => c.state === 'hilang' && c.lossCertainty === 'sementara'));
    // B3: kasus dari pesanan periode lain (tidak masuk laba periode ini). Kasus tanpa nilai dihitung terpisah, bukan Rp0.
    const periodeLain = { kasus: luar.length, kerugian: sumOk(luar.filter((c) => c.state === 'hilang')), risiko: sumOk(luar.filter((c) => c.state === 'belum')),
      kerugianTanpaNilai: luar.filter((c) => c.state === 'hilang' && !isOk(c.estModal)).length, risikoTanpaNilai: luar.filter((c) => c.state === 'belum' && !isOk(c.estModal)).length };
    const catSummary = {};
    for (const c of cases) {
      const k = `${c.platform}|${c.cat}`;
      catSummary[k] = catSummary[k] || { platform: c.platform, cat: c.cat, label: CAT_LABEL[c.cat], count: 0, amount: 0, amountKnown: 0, amountUnknown: 0 };
      catSummary[k].count += 1;
      if (isOk(c.amount)) catSummary[k].amountKnown += c.amount; else catSummary[k].amountUnknown += 1;   // nilai refund tidak diketahui
    }
    // P3: total kategori hanya bila SEMUA nilainya diketahui; selain itu NaN (tampil "—"), bukan jumlah sebagian
    // yang terlihat lengkap. Jumlah yang diketahui tetap tersedia di amountKnown.
    for (const x of Object.values(catSummary)) x.amount = x.amountUnknown ? NaN : x.amountKnown;

    /* ===== Total ===== */
    // Status HPP (metadata tampilan): tidak_diketahui bila belum ada penjualan bermodal, sebagian, atau lengkap.
    const statusOf = (sales, known) => (!(known > 0) ? 'tidak_diketahui' : known < sales - 0.5 ? 'sebagian' : 'lengkap');
    const has = { shopee: want.has('shopee') && available.shopee, tiktok: want.has('tiktok') && available.tiktok };
    const pick = (f) => (has.shopee ? f(S) : 0) + (has.tiktok ? f(T) : 0);
    const totalSales = pick((p) => p.sales);
    const knownSales = pick((p) => p.knownSales);
    const coverage = totalSales > 0 ? knownSales / totalSales : 0;
    const ready = knownSales > 0;
    const marginRaw = pick((p) => (isOk(p.margin) ? p.margin : 0));
    const totalMargin = ready ? marginRaw - lostCertain + penyesuaian.kompensasi.bersih : NaN;   // B2: kompensasi bersih (modal diketahui)
    const first = [has.shopee && S.first, has.tiktok && T.first].filter(Boolean).sort()[0] || '';
    const last = [has.shopee && S.last, has.tiktok && T.last].filter(Boolean).sort().slice(-1)[0] || '';
    const days = daysBetween(first, last);
    /* Jumlah bulan untuk biaya operasional dan rata-rata per bulan (DITETAPKAN pemilik 26 Nov 2026, A.13):
     * - ada filter bulan pesanan → jumlah bulan kalender yang dipilih (filter memakai bulan pesanan, bukan tanggal dana);
     * - tanpa filter → lama data menurut tanggal dana dilepas ÷ 30,4 hari (cara lama). */
    const bulanPesanan = [...months.keys()].filter((k) => k !== '—').sort();
    const bulanDari = filter.from || bulanPesanan[0], bulanSampai = filter.to || bulanPesanan[bulanPesanan.length - 1];
    const pakaiBulanFilter = !!(filter.from || filter.to) && !!bulanDari && !!bulanSampai && bulanDari <= bulanSampai;
    const monthsSpan = pakaiBulanFilter ? jumlahBulan(bulanDari, bulanSampai) : days / 30.4;
    const dasarBulan = pakaiBulanFilter ? { jenis: 'bulan_pesanan', dari: bulanDari, sampai: bulanSampai } : { jenis: 'tanggal_dana' };
    /* A.25 (DITETAPKAN pemilik 27 Nov 2026): pemasukan di luar marketplace yang diisi seller per bulan (mis. penggantian
     * komisi AMS dari perusahaan). TIDAK mengubah laba utama; hanya membentuk "laba setelah isian Anda" terpisah.
     * Masuk bila bulannya di antara bulan pesanan yang dipilih (tanpa filter: bulan pesanan pertama–terakhir di data).
     * Nominal harus > 0; isian tanpa bulan/nominal tidak dihitung (bukan dianggap 0). */
    const pemasukanLain = (() => {
      const dari = bulanDari, sampai = bulanSampai;
      const rincian = (settings.pemasukanLain || []).filter((x) => x && /^\d{4}-\d{2}$/.test(String(x.bulan || '')) && isOk(x.amount) && x.amount > 0
        && dari && sampai && x.bulan >= dari && x.bulan <= sampai).map((x) => ({ bulan: x.bulan, label: String(x.label || ''), amount: x.amount }));
      return { total: rincian.reduce((a, x) => a + x.amount, 0), rincian };
    })();
    const orders = pick((p) => p.orders);
    const opexBagian = bagiOpex(settings, has, available);
    const fixedMonthly = opexBagian.dibebankan;   // per bulan, hanya yang dibebankan ke tampilan ini (A.26)
    const opex = fixedMonthly * monthsSpan;
    const monthList = [...months.values()].filter((x) => x.month !== '—').sort((a, b) => a.month.localeCompare(b.month));
    /* B4 / A.17 (DITETAPKAN pemilik 31 Okt 2026): bulan pesanan M dianggap LENGKAP untuk satu marketplace bila periode
     * resmi Laporan Penghasilan (tanggal dana dilepas) mencakup tanggal 1 bulan M sampai paling sedikit 14 hari setelah
     * akhir bulan M. Periode resmi tidak ada/rusak → tidak_diketahui (bukan lengkap). Beberapa file digabung bila
     * periodenya bersambung. Angka bulan tidak diubah; status ini dipakai untuk label dan perbandingan. */
    const HARI_SETELAH_BULAN = 14;
    const tambahHari = (iso, n) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
    const akhirBulan = (ym) => { const [y, mo] = ym.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
    const cakupanResmi = (pf) => {
      const per = parsed.filter((p) => p.kind === `${pf}_income`).map((p) => (pf === 'shopee'
        ? (p.check.from && p.check.to ? { from: p.check.from, to: p.check.to } : null)
        : (p.check.periode && p.check.periode.status === 'resmi' ? { from: p.check.periode.from, to: p.check.periode.to } : null)));
      if (!per.length || per.some((x) => !x)) return null;
      const merged = [];
      for (const x of per.sort((a, b) => a.from.localeCompare(b.from))) {
        const last = merged[merged.length - 1];
        if (last && x.from <= tambahHari(last.to, 1)) { if (x.to > last.to) last.to = x.to; } else merged.push({ ...x });
      }
      return merged;
    };
    const cak = { shopee: cakupanResmi('shopee'), tiktok: cakupanResmi('tiktok') };
    const statusBulan = (pf, ym) => {
      if (!cak[pf]) return 'tidak_diketahui';
      const need = { from: `${ym}-01`, to: tambahHari(akhirBulan(ym), HARI_SETELAH_BULAN) };
      return cak[pf].some((x) => x.from <= need.from && x.to >= need.to) ? 'lengkap' : 'belum_lengkap';
    };
    for (const x of monthList) {
      const per = {};
      for (const pf of ['shopee', 'tiktok']) if (has[pf] && x[pf].orders > 0) per[pf] = statusBulan(pf, x.month);
      const v = Object.values(per);
      x.lengkap = { status: !v.length ? 'tidak_diketahui' : v.includes('tidak_diketahui') ? 'tidak_diketahui' : v.includes('belum_lengkap') ? 'belum_lengkap' : 'lengkap',
        perMarketplace: per, hariSetelahBulan: HARI_SETELAH_BULAN };
    }
    for (const x of monthList) {
      const sel = [has.shopee && x.shopee, has.tiktok && x.tiktok].filter(Boolean);
      x.total = { sales: sel.reduce((a, v) => a + v.sales, 0), fees: sel.reduce((a, v) => a + v.fees, 0), received: sel.reduce((a, v) => a + v.received, 0),
        margin: sel.reduce((a, v) => a + v.margin, 0), knownSales: sel.reduce((a, v) => a + v.knownSales, 0), orders: sel.reduce((a, v) => a + v.orders, 0) };
      x.total.net = x.total.margin - fixedMonthly;
      // Metadata per bulan (angka tidak berubah): bulan tanpa penjualan bermodal punya margin 0 di objek ini, tetapi
      // labanya BELUM DIKETAHUI, bukan Rp0. Tampilan wajib memakai status ini.
      x.total.statusHpp = statusOf(x.total.sales, x.total.knownSales);
      for (const v of sel) v.statusHpp = statusOf(v.sales, v.knownSales);
    }

    /**
     * H2-A: kepastian laba (metadata, tidak mengubah angka).
     *  laba.dariDataTersedia = totalMargin (angka yang sama dengan sebelumnya).
     *  laba.final hanya true bila SEMUA syarat terpenuhi; alasan yang belum terpenuhi ada di alasanTidakFinal.
     *  "Modal diketahui" (coverage) ≠ modal terverifikasi: estimasi dan "belum" tetap dipisah di hpp/penjualan.
     */
    /**
     * H2-B3a: refund penuh yang kondisi fisik barangnya BELUM diketahui (EXPOSURE/risiko, bukan kerugian; tidak
     * masuk laba). Kondisi fisik dianggap diketahui HANYA bila seller sudah menandai kasus retur yang cocok sebagai
     * "kembali" atau "hilang" (sumberKondisi = tanda_seller). Kategori yang dibaca dari teks/alasan marketplace
     * (mis. "tidak dikirim") hanya INDIKASI, bukan bukti unit tertentu tidak pernah dikirim. Kasus "batal"
     * (pengajuan dibatalkan/ditolak) tidak menjelaskan nasib barang.
     *  tanpa_kasus_retur        tidak ada kasus retur yang cocok sama sekali
     *  retur_item_ambigu        (Shopee) kasus hanya menyebut nama produk, tetapi pesanan punya lebih dari satu
     *                           kandidat baris/variasi bernama sama → tidak dipakai, tidak memilih salah satu
     *  kasus_belum_dicek        ada kasus yang belum ditandai seller (tumpang tindih dengan risiko kasus lama)
     *  kasus_tidak_menjelaskan  ada kasus, tetapi tidak ada tanda seller untuk semua barang (termasuk indikasi saja)
     */
    const eksposurRefund = [];   // B1: diisi refundTanpaCatatanFisik (refund penuh yang kondisi fisiknya belum diketahui)
    function refundTanpaCatatanFisik() {
      eksposurRefund.length = 0;
      const st = (c) => (CHECK_CATS.has(c.cat) ? (caseState[c.key] || 'belum') : 'na');
      const sellerMark = (c) => CHECK_CATS.has(c.cat) && (st(c) === 'kembali' || st(c) === 'hilang');
      const oid = (x) => String(x).replace(/^'/, '');
      const keyOf = (pf, orderId, product) => (pf === 'shopee' ? `S|${oid(orderId)}|${norm(product)}` : `T|${oid(orderId)}`);
      const idx = new Map();
      for (const c of m.cases.values()) {
        const k = keyOf(c.platform, c.orderId, c.product);
        if (!idx.has(k)) idx.set(k, []);
        idx.get(k).push(c);
      }
      /** Shopee: kasus retur bisa dipakai untuk item ini hanya bila kandidatnya tunggal (satu baris laporan bernama
       *  sama dan paling banyak satu variasi di export). Tidak memilih variasi pertama atau menebak dari urutan. */
      const shopeeAmbiguous = (orderId, product) => {
        const nm = norm(product);
        const rows = (itemsByOrder.get(orderId) || []).filter((it) => norm(it.name) === nm).length;
        const variants = new Set((m.shopeeLines.get(orderId) || []).filter((l) => norm(l.name) === nm).map((l) => norm(l.variant)));
        return rows > 1 || variants.size > 1;
      };
      const blank = () => ({ jumlahPesanan: 0, jumlahTransaksi: 0, jumlahUnitDiketahui: 0, transaksiUnitTidakDiketahui: 0,
        nilaiModalDiketahui: 0, kasusModalTidakDiketahui: 0, sumberQty: {}, kondisi: {}, indikasi: {},
        tumpangTindih: { risikoKasusBelumDicek: 0, bukuUnit: 0 },
        // Refund penuh yang kondisi fisiknya diketahui (tidak masuk exposure), beserta sumber buktinya.
        kondisiDiketahui: { jumlahTransaksi: 0, sumberKondisi: {} } });
      const out = { shopee: blank(), tiktok: blank() };
      const orders = { shopee: new Set(), tiktok: new Set() };
      for (const f of fullRefunds) {
        const o = out[f.platform];
        const ambiguous = f.platform === 'shopee' && shopeeAmbiguous(f.orderId, f.product);
        const cs = ambiguous ? [] : (idx.get(keyOf(f.platform, f.orderId, f.product)) || []);
        const hasCase = !!(idx.get(keyOf(f.platform, f.orderId, f.product)) || []).length;
        // TikTok: setiap SKU di rincian produk harus punya kasus bertanda seller. Tanpa rincian, satu tanda cukup
        // hanya bila tidak ada kasus lain yang belum dicek (dicek di bawah).
        const marked = cs.some(sellerMark) && (!f.skus || !f.skus.length || f.skus.every((s) => cs.some((c) => oid(c.skuId) === s && sellerMark(c))));
        let kondisi;
        if (ambiguous && hasCase) kondisi = 'retur_item_ambigu';
        else if (!cs.length) kondisi = 'tanpa_kasus_retur';
        else if (cs.some((c) => CHECK_CATS.has(c.cat) && st(c) === 'belum')) kondisi = 'kasus_belum_dicek';
        else if (marked) {   // kondisi fisik diketahui dari tanda seller → bukan exposure
          o.kondisiDiketahui.jumlahTransaksi++;
          o.kondisiDiketahui.sumberKondisi.tanda_seller = (o.kondisiDiketahui.sumberKondisi.tanda_seller || 0) + 1;
          continue;
        } else kondisi = 'kasus_tidak_menjelaskan';
        orders[f.platform].add(f.orderId);
        eksposurRefund.push({ key: keyOf(f.platform, f.orderId, f.product), value: f.value });
        o.jumlahTransaksi++;
        if (isOk(f.units)) o.jumlahUnitDiketahui += f.units; else o.transaksiUnitTidakDiketahui++;
        if (isOk(f.value)) o.nilaiModalDiketahui += f.value; else o.kasusModalTidakDiketahui++;
        o.sumberQty[f.qtySource] = (o.sumberQty[f.qtySource] || 0) + 1;
        o.kondisi[kondisi] = (o.kondisi[kondisi] || 0) + 1;
        // Indikasi dari teks marketplace dicatat terpisah (tidak mengubah status kondisi fisik).
        if (cs.some((c) => c.cat === 'tidak_dikirim')) o.indikasi.tidak_dikirim = (o.indikasi.tidak_dikirim || 0) + 1;
        if (kondisi === 'kasus_belum_dicek') o.tumpangTindih.risikoKasusBelumDicek++;
        if (f.bukuUnit) o.tumpangTindih.bukuUnit++;
      }
      for (const pf of ['shopee', 'tiktok']) out[pf].jumlahPesanan = orders[pf].size;
      return { kondisiFisikStatus: 'belum_diketahui', ...sumParts(out.shopee, out.tiktok), perMarketplace: out };
    }

    /** Jumlahkan dua objek bertingkat berisi angka (untuk total Shopee + TikTok). */
    function sumParts(a, b) {
      const res = {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const x = a[k], y = b[k];
        if (typeof x === 'object' || typeof y === 'object') res[k] = sumParts(x || {}, y || {});
        else res[k] = (x || 0) + (y || 0);
      }
      return res;
    }

    /** H2-B3a: kepastian.cakupan (lihat ckAdd). Hanya metadata; tidak dipakai menghitung angka lain. */
    function buildCakupan(r) {
      const per = {};
      for (const pf of ['shopee', 'tiktok']) {
        const c = CK[pf];
        per[pf] = { ...c, penjualan: { total: Object.values(c.penjualan).reduce((a, v) => a + v, 0), ...c.penjualan } };
      }
      const total = sumParts(per.shopee, per.tiktok);
      // total dihitung ulang dari status (bukan dari r.totalSales) supaya rekonsiliasi di tes bermakna.
      return {
        dasar: 'penjualan_bersih_per_pesanan',
        ...total,
        labaTerhitung: { nilai: r.totalMargin, dasarPenjualan: r.knownSales },
        refundTanpaCatatanFisik: refundTanpaCatatanFisik(),
        perMarketplace: per,
        // Pesanan berstatus "belum" (maks. BELUM_MAKS) dan alasannya; belumDaftarPenuh = daftar terpotong.
        belumDaftar, belumDaftarPenuh: belumDaftar.length >= BELUM_MAKS, belumAlasan,
        // Pesanan yang tidak dihitung dalam laba (status tidak_diketahui), untuk ditampilkan; maks. BELUM_MAKS.
        dikeluarkanDaftar: keluarDaftar, dikeluarkanDaftarPenuh: keluarDaftar.length >= BELUM_MAKS,
      };
    }

    /**
     * B1 (DITETAPKAN pemilik 31 Okt 2026): laba dalam rentang bila ada barang refund/retur yang nasibnya belum diketahui.
     *  atas  = laba dari data tersedia (angka yang sudah ada; anggapan barang kembali)
     *  bawah = atas − modal barang yang nasibnya belum diketahui (anggapan barang tidak kembali)
     * Sumber: kasus retur "belum dicek" (pesanan dalam laporan), refund penuh tanpa catatan fisik, dan unit refund buku
     * unit yang kondisinya belum diketahui. Satu barang bisa muncul di beberapa sumber, jadi nilai dikelompokkan per
     * pesanan + produk dan yang dipakai NILAI TERBESAR, bukan dijumlahkan (aturan anti hitung ganda, A.9).
     * Kelompok tanpa nilai yang diketahui dihitung terpisah (kelompokTanpaNilai), bukan Rp0.
     * Harus dipanggil setelah refundTanpaCatatanFisik() (pengisi eksposurRefund).
     */
    function rentangLaba(r) {
      const oid = (x) => String(x).replace(/^'/, '');
      const keyOf = (pf, orderId, product) => (pf === 'shopee' ? `S|${oid(orderId)}|${norm(product)}` : `T|${oid(orderId)}`);
      const grup = new Map();
      const tambah = (key, value) => { if (!grup.has(key)) grup.set(key, []); grup.get(key).push(value); };
      for (const c of r.cases) if (!c.diLuarLaporan && c.state === 'belum') tambah(keyOf(c.platform, c.orderId, c.product), c.estModal);
      for (const x of eksposurRefund) tambah(x.key, x.value);
      for (const x of eksposurBukuUnit) tambah(keyOf(x.platform, x.orderId, x.product), x.value);
      let eksposur = 0, tanpaNilai = 0;
      for (const vals of grup.values()) {
        const known = vals.filter(isOk);
        if (known.length) eksposur += Math.max(...known); else tanpaNilai++;
      }
      if (!r.ready || (!grup.size)) return null;
      const op = r.fixedMonthly > 0;
      return { atas: r.totalMargin, bawah: r.totalMargin - eksposur, eksposur, kelompok: grup.size, kelompokTanpaNilai: tanpaNilai,
        setelahOperasional: op ? { atas: r.netProfit, bawah: r.netProfit - eksposur } : null };
    }
    function buildKepastian(r) {
      const why = [];
      if (!r.ready) why.push('laba_belum_dapat_dihitung');
      if (r.knownSales < r.totalSales) why.push('modal_tidak_diketahui');
      if (K.baris.estimasi) why.push('hpp_estimasi');
      if (K.baris.belum) why.push('hpp_belum_terverifikasi');
      if (K.baris.tidak_diketahui) why.push('hpp_tidak_diketahui');
      const check = r.cases.filter((c) => c.needsCheck);
      if (check.some((c) => c.state === 'belum')) why.push('retur_belum_dicek');
      if (check.some((c) => c.state === 'hilang' && c.unitStatus !== 'terverifikasi')) why.push('jumlah_retur_belum_terverifikasi');
      if (lostNoValue) why.push('kerugian_retur_tanpa_nilai');
      if (lostProvisional) why.push('kerugian_retur_sementara');
      if (ledgerStats.unitBelumDiketahui) why.push('kondisi_fisik_unit_refund_belum_diketahui');
      if (CK.shopee.dikeluarkan.refundParsial.jumlahPesanan + CK.tiktok.dikeluarkan.refundParsial.jumlahPesanan) why.push(REFUND_PARSIAL);
      // B2: hanya penyesuaian yang belum masuk laba secara sah (perlu dicek / kompensasi tanpa modal) yang membuat tidak final.
      if (r.penyesuaian.perluDicek.length || r.penyesuaian.kompensasi.tanpaModal.length) why.push('penyesuaian_belum_diklasifikasikan');
      // P11: konflik versi antarlaporan ditahan dari total dan laba; laporan yang tidak saling lengkap perlu dicek.
      const G = m.gabungan, pfs = ['shopee', 'tiktok'].filter((k) => want.has(k));
      if (pfs.some((k) => G[k].pesananDitahan.length || (G[k].penyesuaianDitahan || []).length)) why.push('konflik_antar_laporan');
      if (pfs.some((k) => G[k].tidakLengkap)) why.push('laporan_tidak_saling_lengkap');
      if (pfs.some((k) => G[k].identitasBelumPasti)) why.push('identitas_transaksi_belum_pasti');
      const ttPer = want.has('tiktok') ? parsed.filter((p) => p.kind === 'tiktok_income').map((p) => p.check.periode || { status: 'tidak_ada' }) : [];
      if (ttPer.some((x) => x.status === 'rusak' || x.diLuar)) why.push('periode_laporan_perlu_dicek');
      // Total tiap Laporan Penghasilan harus cocok dengan ringkasan resmi (toleransi Rp1, sama seperti dashboard).
      for (const p of parsed) {
        if (p.kind !== 'shopee_income' && p.kind !== 'tiktok_income') continue;
        if (!want.has(p.kind === 'shopee_income' ? 'shopee' : 'tiktok')) continue;
        const ref = p.kind === 'shopee_income' ? p.check.summaryTotal : p.check.reportSettle;
        if (ref === null || ref === undefined) { if (!why.includes('ringkasan_resmi_tidak_ada')) why.push('ringkasan_resmi_tidak_ada'); }
        else if (Math.abs(ref - p.check.sum) > 1 && !why.includes('total_file_tidak_cocok')) why.push('total_file_tidak_cocok');
      }
      // B4 / A.17: laba tidak final bila ada bulan dalam tampilan yang belum lengkap atau periodenya tidak bisa dipastikan.
      const st = r.months.filter((x) => x.total.orders > 0).map((x) => x.lengkap.status);
      if (!st.length || st.includes('tidak_diketahui')) why.push('periode_belum_divalidasi');
      if (st.includes('belum_lengkap')) why.push('bulan_belum_lengkap');
      // Pengaman: syarat "laba final" belum ditetapkan pemilik. Biaya di luar laporan marketplace (iklan di luar laporan,
      // packing, biaya operasional) tidak bisa dibuktikan lengkap oleh engine, jadi laba tidak pernah final dulu.
      why.push('syarat_final_belum_ditetapkan');
      const unitRetur = {};
      for (const c of check) unitRetur[c.unitStatus] = (unitRetur[c.unitStatus] || 0) + 1;
      const files = (kind) => parsed.filter((p) => p.kind === kind).length;
      return {
        laba: { dariDataTersedia: r.totalMargin, final: why.length === 0, alasanTidakFinal: why },
        // B4 / A.17: bulan (basis pesanan) per status kelengkapan, untuk label di tampilan.
        bulan: { belumLengkap: r.months.filter((x) => x.total.orders > 0 && x.lengkap.status === 'belum_lengkap').map((x) => x.month),
          tidakDiketahui: r.months.filter((x) => x.total.orders > 0 && x.lengkap.status === 'tidak_diketahui').map((x) => x.month), hariSetelahBulan: 14 },
        hpp: { ...K.hpp }, penjualan: { ...K.penjualan }, baris: { ...K.baris },
        // H2-B3a: cakupan per pesanan (lihat buildCakupan). Penjualan di sini = totalSales, berbeda dari penjualan di atas.
        cakupan: buildCakupan(r),
        // B1: setelah buildCakupan (yang mengisi eksposurRefund lewat refundTanpaCatatanFisik).
        rentangLaba: rentangLaba(r),
        // P11: hasil penggabungan Laporan Penghasilan (metadata). Transaksi yang ditahan TIDAK masuk angka mana pun.
        gabungan: Object.fromEntries(['shopee', 'tiktok'].map((k) => [k, { ...m.gabungan[k], pesananDitahan: m.gabungan[k].pesananDitahan.length,
          penyesuaianDitahan: (m.gabungan[k].penyesuaianDitahan || []).length,
          nilaiDitahan: { penjualan: m.gabungan[k].pesananDitahan.map((h) => h.versi.map((v) => v.penjualan)), dana: m.gabungan[k].pesananDitahan.map((h) => h.versi.map((v) => v.dana)) } }])),
        // R4: sumber refund TikTok dan status pencocokan baris susulan (metadata; lihat KAMUS B.1c).
        refundTiktok: { ...R4, refundSusulanCocok: { ...R4.refundSusulanCocok }, refundSusulanTidakCocok: { ...R4.refundSusulanTidakCocok }, biayaSusulan: { ...R4.biayaSusulan } },
        // H2-B1: buku unit Shopee. nilaiUnitBelumDiketahui = modal unit yang direfund tetapi kondisi fisiknya belum
        // diketahui (risiko, BUKAN kerugian; tidak masuk laba). Bisa tumpang tindih dengan risiko kasus "belum dicek".
        bukuUnit: { ...ledgerStats, status: { ...ledgerStats.status } },
        // kerugianTerverifikasi + kerugianSementara = kerugian yang saat ini masuk laba (lostCertain).
        risikoBarang: { kerugianTerverifikasi: lostVerified, kerugianSementara: lostProvisional, risikoTerhitung: unknownRisk,
          kerugianTanpaNilai: lostNoValue, risikoTanpaNilai: riskNoValue, unitRetur, periodeLain: { ...periodeLain } },
        sumberData: {
          laporanPenghasilan: { shopee: files('shopee_income'), tiktok: files('tiktok_income') },
          exportPesanan: { shopee: files('shopee_orders'), tiktok: files('tiktok_orders') },
          fileRetur: { shopee: files('shopee_return'), tiktok: files('tiktok_return') },
          saldo: files('shopee_balance') ? 'diunggah, belum dipakai' : 'tidak ada',
          metodeModal: mode === 'acuan' ? 'harga_acuan' : 'modal_per_unit / modal_rata_rata',
        },
      };
    }

    /**
     * Money Trace A1 (metadata; tidak mengubah angka apa pun). Nilai penjualan, potongan, dana, dan penyesuaian adalah
     * angka yang SAMA dengan objek marketplace (S/T); yang baru hanya agregat refund (rincian penjualan) dan status
     * rekonsiliasinya terhadap ringkasan resmi tiap file. Status (dari terlemah):
     *  perlu_dicek          = ringkasan resmi ada tetapi tidak cocok, atau tanda/identitas refund tidak wajar;
     *  belum_tersedia       = kolom/sumber tidak ada → nilai NaN, bukan 0;
     *  berdasarkan_laporan  = dari laporan, tetapi belum bisa dicocokkan penuh (ringkasan tidak ada, filter tanggal,
     *                         file tumpang tindih, atau baris non-pesanan ikut dalam ringkasan);
     *  terekonsiliasi       = setiap file cocok dengan ringkasannya DAN jumlah gabungan = angka yang ditampilkan.
     * Pencairan dana belum diproses di A1 → selalu belum_tersedia.
     */
    function buildJejakUang(r) {
      const RANK = ['perlu_rekonsiliasi', 'perlu_dicek', 'belum_tersedia', 'berdasarkan_laporan', 'terekonsiliasi'];
      const weakest = (list) => list.reduce((a, b) => (RANK.indexOf(b) < RANK.indexOf(a) ? b : a), 'terekonsiliasi');
      const filterTanggal = !!(filter.from || filter.to);
      const TOL = 1;   // toleransi Rp1 per file, sama dengan pemeriksaan total file yang sudah ada
      const forPlatform = (pf) => {
        const kind = pf === 'shopee' ? 'shopee_income' : 'tiktok_income';
        // File yang ISINYA identik dengan file sebelumnya (unggah ulang) diabaikan. Identik = semua baris finansial sama,
        // bukan hanya himpunan nomor pesanan (P11). File lain yang tumpang tindih ditangani mergeIncome.
        const sigs = new Set(), files = [];
        let identik = 0, barisIdentik = 0;
        for (const p of parsed) {
          if (p.kind !== kind) continue;
          const rows = pf === 'shopee'
            ? [...p.orders.map((o) => sigShopeeOrder(o, p.items.filter((it) => it.orderId === o.id))), ...p.adjustments.map((a) => 'adj|' + a.key)]
            : p.rows.map(sigTiktokRow);
          const sig = rows.sort().join('\n');
          if (rows.length && sigs.has(sig)) { identik++; barisIdentik += rows.length; continue; }
          sigs.add(sig);
          files.push(p);
        }
        // Rekonsiliasi gabungan (lintas file): konflik versi yang ditahan, file yang tidak saling lengkap, duplikat.
        const G = m.gabungan[pf];
        const heldIn = [...G.pesananDitahan.filter((h) => h.versi.some((v) => inRange(v.tanggalPesanan || v.tanggalBayar))),
          ...(G.penyesuaianDitahan || []).filter((h) => h.versi.some((v) => inRange(v.tanggal)))];
        const overlap = G.duplikat - barisIdentik > 0;   // ada baris sama dari file yang tidak identik → sudah dihitung sekali
        // P13: periode resmi per file (TikTok). Shopee memakai Dari/ke di Summary (sudah resmi).
        const per = files.map((p) => (pf === 'tiktok' ? p.check.periode || { status: 'tidak_ada' } : { status: p.check.from && p.check.to ? 'resmi' : 'tidak_ada' }));
        const periode = { resmi: per.filter((x) => x.status === 'resmi').length, teramati: per.filter((x) => x.status === 'tidak_ada').length,
          rusak: per.filter((x) => x.status === 'rusak').length, barisDiLuar: per.reduce((a, x) => a + (x.diLuar || 0), 0),
          zona: [...new Set(per.map((x) => x.zona).filter(Boolean))] };
        const periodeBermasalah = periode.rusak > 0 || periode.barisDiLuar > 0 || periode.zona.length > 1;
        const belumPasti = G.identitasBelumPasti || 0;
        const gabungan = { status: heldIn.length ? 'konflik' : belumPasti ? 'identitas_belum_pasti' : periodeBermasalah ? 'periode_perlu_dicek'
          : G.tidakLengkap ? 'tidak_lengkap' : files.length > 1 && periode.teramati ? 'cakupan_teramati' : 'bebas_konflik',
          ditahan: heldIn.length, duplikatDiabaikan: G.duplikat, tidakLengkap: G.tidakLengkap, identitasBelumPasti: belumPasti, periode };
        const P = pf === 'shopee' ? S : T, A = RF[pf];
        // Kolom refund tidak ada di salah satu file → rincian refund belum tersedia (bukan 0).
        const noCol = A.tanpaKolom > 0 || files.some((p) => p.check.kolomRefund === false);
        const tampil = { penjualan: P.sales, refund: noCol ? NaN : A.nilai, potongan: P.feeTotal, penyesuaian: P.adj,
          dana: pf === 'shopee' ? P.received : P.received + P.adj };   // TikTok: penyelesaian file = dana pesanan + penyesuaian
        const status = (comp, extra = []) => {
          const why = [...extra];
          if (!isOk(tampil[comp])) return { status: 'belum_tersedia', alasan: ['kolom_tidak_ada'] };
          const ref = files.map((p) => p.check.ringkasan && p.check.ringkasan[comp]);
          if (files.some((p, i) => isOk(ref[i]) && !(Math.abs(ref[i] - p.check.jumlah[comp]) <= TOL))) why.unshift('tidak_cocok_ringkasan');
          if (ref.some((v) => !isOk(v))) why.push('ringkasan_resmi_tidak_ada');
          if (filterTanggal) why.push('filter_tanggal');
          if (heldIn.length) why.unshift('konflik_antar_laporan');
          if (G.tidakLengkap) why.push('laporan_tidak_saling_lengkap');
          if (belumPasti) why.push('identitas_transaksi_belum_pasti');
          if (periode.rusak) why.push('periode_resmi_rusak');
          if (periode.barisDiLuar) why.push('baris_di_luar_periode_resmi');
          if (periode.zona.length > 1) why.push('zona_waktu_berbeda');
          if (files.length > 1 && periode.teramati) why.push('cakupan_teramati');
          if (!why.length && !overlap) {
            // Bukti akhir: jumlah gabungan file = angka yang ditampilkan (bukan hanya tiap file cocok sendiri-sendiri).
            const gab = files.reduce((a, p) => a + p.check.jumlah[comp] - (pf === 'tiktok' && comp !== 'dana' ? p.check.nonPesanan[comp] : 0), 0);
            if (!(Math.abs(gab - tampil[comp]) <= TOL * files.length)) why.push('gabungan_tidak_cocok');
          }
          const hard = why.some((w) => ['tidak_cocok_ringkasan', 'gabungan_tidak_cocok', 'tanda_refund_tidak_wajar', 'identitas_refund_tidak_cocok', 'laporan_tidak_saling_lengkap',
            'identitas_transaksi_belum_pasti', 'periode_resmi_rusak', 'baris_di_luar_periode_resmi', 'zona_waktu_berbeda'].includes(w));
          // Intrafile (tiap file vs ringkasannya) dan gabungan (lintas file) dicatat terpisah; status akhir butuh keduanya.
          const rekonsiliasiFile = why.includes('tidak_cocok_ringkasan') ? 'tidak_cocok' : why.includes('ringkasan_resmi_tidak_ada') ? 'tanpa_ringkasan' : 'cocok';
          return { status: why.includes('konflik_antar_laporan') ? 'perlu_rekonsiliasi' : hard ? 'perlu_dicek' : why.length ? 'berdasarkan_laporan' : 'terekonsiliasi',
            alasan: why, rekonsiliasiFile, rekonsiliasiGabungan: gabungan.status };
        };
        // TikTok: ringkasan "Total Pendapatan"/"Total Biaya" mencakup baris non-pesanan; bila baris itu berisi nilai,
        // angka pesanan saja tidak bisa disebut cocok penuh dengan ringkasan.
        const nonPes = (comp) => pf === 'tiktok' && files.some((p) => Math.abs(p.check.nonPesanan[comp] || 0) > TOL) ? ['baris_non_pesanan'] : [];
        const refundExtra = [...(A.tandaTidakWajar ? ['tanda_refund_tidak_wajar'] : []), ...(A.identitasGagal ? ['identitas_refund_tidak_cocok'] : []),
          ...(A.tanpaSubtotal ? ['hubungan_refund_belum_terbukti'] : []), ...nonPes('refund')];
        const dana = status('dana');
        const adjCount = pf === 'shopee' ? [...m.shopeeAdj.values()].filter((a) => inRange(a.date)).length
          : [...m.tiktok.values()].filter((x) => !x.isOrder && inRange(x.payDate)).length;
        return {
          file: { jumlah: files.length, identik },
          gabungan: { ...gabungan, nilaiDitahan: heldIn.map((h) => h.versi.map((v) => ({ penjualan: v.penjualan, dana: v.dana, nilai: v.nilai }))) },
          penjualan: { nilai: P.sales, ...status('penjualan', nonPes('penjualan')) },
          refund: { nilai: tampil.refund, termasukPenjualan: true,
            jumlahPesanan: noCol ? NaN : A.jumlahPesanan, penuh: noCol ? NaN : A.penuh, parsial: noCol ? NaN : A.parsial,
            ...status('refund', refundExtra),
            // R4/G: kecocokan TOTAL dengan laporan (status di atas) dibedakan dari kelengkapan pencocokan TRANSAKSI.
            pencocokanTransaksi: pf === 'tiktok' ? { refundSusulanCocok: R4.refundSusulanCocok.baris, refundSusulanTidakCocok: R4.refundSusulanTidakCocok.baris,
              status: R4.refundSusulanTidakCocok.baris ? 'belum_lengkap' : 'lengkap' } : { status: 'lengkap' } },
          potongan: { nilai: P.feeTotal, ...status('potongan', nonPes('potongan')) },
          dana: { nilai: P.received, ...dana },
          // Shopee: dicocokkan dengan "Total Penyesuaian" di sheet Adjustment (file tanpa sheet itu → belum bisa dicocokkan;
          // basis tanggalnya tanggal penyesuaian). TikTok: tidak ada total resmi tersendiri; penyesuaian ikut dicocokkan
          // bersama dana (dana pesanan + penyesuaian = "Jumlah penyelesaian pembayaran" di sheet Laporan).
          penyesuaian: { nilai: P.adj, jumlah: adjCount, termasukLaba: false,
            ...(pf === 'shopee' ? status('penyesuaian', files.some((p) => !p.check.sheetPenyesuaian) ? ['sheet_penyesuaian_tidak_ada'] : []) : dana) },
        };
      };
      const mp = { shopee: r.has.shopee ? forPlatform('shopee') : null, tiktok: r.has.tiktok ? forPlatform('tiktok') : null };
      const list = Object.values(mp).filter(Boolean);
      const total = {};
      for (const comp of ['penjualan', 'refund', 'potongan', 'dana', 'penyesuaian']) {
        const vals = list.map((x) => x[comp].nilai);
        total[comp] = { nilai: list.length && vals.every(isOk) ? vals.reduce((a, b) => a + b, 0) : NaN,
          status: list.length ? weakest(list.map((x) => x[comp].status)) : 'belum_tersedia' };
      }
      total.refund.jumlahPesanan = isOk(total.refund.nilai) ? list.reduce((a, x) => a + x.refund.jumlahPesanan, 0) : NaN;
      total.refund.susulanTidakCocok = list.reduce((a, x) => a + (x.refund.pencocokanTransaksi.refundSusulanTidakCocok || 0), 0);
      total.penyesuaian.jumlah = list.reduce((a, x) => a + x.penyesuaian.jumlah, 0);
      return { versi: 'A1', filterTanggal, marketplace: mp, total,
        pencairan: { status: 'belum_tersedia', nilai: NaN, alasan: ['belum_diproses_A1'] } };
    }

    /**
     * Status HPP untuk tampilan (metadata, tidak menghitung angka baru). Dasarnya sama dengan `ready` dan margin per
     * platform: HPP diketahui bila ada penjualan yang modalnya diketahui (knownSales > 0).
     *  tidak_diketahui = belum ada penjualan bermodal → modal 0 di objek platform BUKAN HPP Rp0, jangan ditampilkan;
     *  sebagian = hanya sebagian penjualan bermodal; lengkap = semua penjualan bermodal (modal Rp0 di sini memang 0).
     */
    const statusHpp = { total: statusOf(totalSales, knownSales), shopee: statusOf(S.sales, S.knownSales), tiktok: statusOf(T.sales, T.knownSales) };

    const result = {
      mode, ready, coverage, knownSales, statusHpp, has, available, shopee: S, tiktok: T, lostCertain, unknownRisk, totalMargin, penyesuaian,
      totalSales, totalFees: pick((p) => p.feeTotal), totalReceived: pick((p) => p.received),
      totalModal: pick((p) => p.modal), totalPacking: pick((p) => p.packing), knownReceived: pick((p) => p.knownReceived), knownPacking: pick((p) => p.knownPacking), adjustments: pick((p) => p.adj),
      orders, first, last, days, monthsSpan, dasarBulan, feeModel: feeModels,
      perMonth: ready && monthsSpan > 0 ? totalMargin / monthsSpan : NaN, perOrder: ready && orders ? totalMargin / orders : NaN,
      fixedMonthly, opexBagian, opex, netProfit: ready ? totalMargin - opex : NaN,
      pemasukanLain, labaSetelahIsian: ready && pemasukanLain.total > 0 ? totalMargin - opex + pemasukanLain.total : NaN,
      months: monthList, allMonths: [...allMonths].sort(), buckets: buckets.filter((b) => b.orders > 0),
      products, cases, catSummary: Object.values(catSummary), dupes: m.dupes, target, shopeeFormatLama: m.shopeeFormatLama || null,
      sampulTanpaDiskon: catalog.sampulTanpaDiskon,
      priceList: catalog.priceList ? { ...catalog.priceList, terpakai: catalog.priceListTerpakai(), knownSalesShopee: S.knownSalesPriceList, bedaManual: [...bedaManual.values()] } : null,
      qtyAssumed, shopeeQty, linesWithoutCost, ttNoDetail, ttNoDetailSales, ttKuantitas: { ...ttKuantitas, indikasiRetur: { ...ttKuantitas.indikasiRetur } }, hasOrderExport: { shopee: m.shopeeLines.size > 0, tiktok: m.tiktokLines.size > 0 },
      productsWithoutCost: products.filter((p) => !p.modalKnown).length,
    };
    result.kepastian = buildKepastian(result);
    result.jejakUang = buildJejakUang(result);
    result.insights = insights(result);
    result.kebocoran = kebocoran(result);
    return result;
  }

  /* ---------- kebocoran untung (Langkah 3, KAMUS A.22) ----------
   * Murni dari hasil compute; tidak mengubah angka laba. Hanya produk yang labanya diketahui (modal diketahui).
   *  - kerugian: produk dengan laba < 0; nilai = −laba (uang yang benar-benar hilang).
   *  - potensi:  produk dengan laba ≥ 0 tetapi margin < target; nilai = target × penjualan − laba (peluang, BUKAN kebocoran).
   *  - voucher:  voucher/cashback dari kantong seller Shopee, sebagai informasi. Sudah termasuk di laba, jadi TIDAK
   *              ditambahkan ke total (anti hitung ganda). "Diskon Produk dari Shopee" dipisah: menunggu kepastian (C.2).
   *  - tindakan: maks. 5; tindakan untuk produk rugi lebih dulu, lalu produk tipis; masing-masing dari dampak terbesar. Dampak = perkiraan dengan asumsi jumlah terjual dan persen
   *              potongan marketplace sama. Naik ke harga impas → laba 0 → dampak = kerugian; ke harga target → dampak = potensi.
   */
  function kebocoran(r) {
    const target = isOk(r.target) ? r.target : 0.15;
    const dinilai = r.products.filter((p) => isOk(p.margin));
    const belum = r.products.filter((p) => !isOk(p.margin));
    const rugi = dinilai.filter((p) => p.margin < 0).map((p) => ({ key: p.key, name: p.name, platform: p.platform, sales: p.sales, margin: p.margin, pct: p.pct,
      nilai: -p.margin, avgPrice: p.avgPrice, breakEven: p.breakEven, targetPrice: p.targetPrice, qty: p.qtyKnown ? p.qty : NaN }))
      .sort((a, b) => b.nilai - a.nilai);
    const tipis = dinilai.filter((p) => p.margin >= 0 && p.sales > 0 && p.margin / p.sales < target).map((p) => ({ key: p.key, name: p.name, platform: p.platform,
      sales: p.sales, margin: p.margin, pct: p.pct, nilai: target * p.sales - p.margin, avgPrice: p.avgPrice, targetPrice: p.targetPrice, qty: p.qtyKnown ? p.qty : NaN }))
      .filter((p) => p.nilai > 0).sort((a, b) => b.nilai - a.nilai);
    const jumlah = (arr) => arr.reduce((a, x) => a + x.nilai, 0);
    const harga = (p, ke) => isOk(p.avgPrice) && isOk(ke) && ke > p.avgPrice;
    // Menghentikan kerugian nyata didahulukan atas mengejar target (peluang), lalu dampak terbesar.
    const urut = (t) => (t.jenis === 'naikkan_ke_target' ? 1 : 0);
    const tindakan = [
      // Rugi tanpa penjualan bersih (semua pesanannya direfund/batal, tersisa biaya marketplace): penyebabnya refund,
      // bukan harga → saran sendiri.
      ...rugi.map((p) => (!(p.sales > 0)
        ? { jenis: 'biaya_pesanan_refund', key: p.key, name: p.name, platform: p.platform, dampak: p.nilai, asumsi: 'biaya_refund' }
        : harga(p, p.breakEven)
        ? { jenis: 'naikkan_ke_impas', key: p.key, name: p.name, platform: p.platform, dari: p.avgPrice, ke: p.breakEven, dampak: p.nilai, asumsi: 'jumlah_dan_potongan_sama' }
        : { jenis: 'tinjau_produk_rugi', key: p.key, name: p.name, platform: p.platform, dampak: p.nilai, asumsi: 'berhenti_menjual_rugi' })),
      ...tipis.map((p) => (harga(p, p.targetPrice)
        ? { jenis: 'naikkan_ke_target', key: p.key, name: p.name, platform: p.platform, dari: p.avgPrice, ke: p.targetPrice, dampak: p.nilai, asumsi: 'jumlah_dan_potongan_sama' }
        : null)),
    ].filter(Boolean).sort((a, b) => urut(a) - urut(b) || b.dampak - a.dampak).slice(0, 5);
    const S = r.shopee || {};
    const adaShopee = !!(r.has && r.has.shopee);
    return {
      target,
      kerugian: { total: jumlah(rugi), produk: rugi },
      potensi: { total: jumlah(tipis), produk: tipis },
      voucher: adaShopee ? { penjual: -(S.voucherPenjual || 0), pctPenjualan: S.sales > 0 ? -(S.voucherPenjual || 0) / S.sales : NaN,
        diskonShopee: S.diskonShopee || 0, diskonShopeeStatus: 'menunggu_kepastian' } : null,
      tindakan,
      belumDinilai: { produk: belum.length, sales: belum.reduce((a, p) => a + p.sales, 0) },
      dinilai: dinilai.length,
    };
  }

  /* ---------- temuan otomatis ---------- */
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const monthName = (k) => { const [y, mm] = String(k).split('-'); return BULAN[+mm - 1] ? `${BULAN[+mm - 1]} ${y}` : k; };
  const rp = (v) => `${v < 0 ? '−' : ''}Rp${Math.abs(Math.round(v)).toLocaleString('id-ID')}`;
  const pc = (v, d = 1) => `${(v * 100).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })}%`;
  /** Daftar temuan berbasis aturan, diurutkan dari yang paling penting. level: bad | warn | good | info */
  function insights(r) {
    const out = [];
    const add = (level, score, title, detail, action = '') => out.push({ level, score, title, detail, action });
    if (!r.totalSales) return out;

    if (!r.ready) add('warn', 100, 'Margin belum bisa dihitung', 'Modal produk belum diisi, jadi yang terlihat baru penjualan dan potongan platform.', 'Isi modal per produk atau modal rata-rata di langkah 2.');
    else if (r.coverage < 0.98) {
      const why = [];
      if (r.productsWithoutCost) why.push(`${r.productsWithoutCost} produk belum punya modal`);
      if (r.ttNoDetail && !(r.mode === 'acuan')) why.push(`${r.ttNoDetail.toLocaleString('id-ID')} pesanan TikTok tidak mencantumkan produk di laporan penghasilan`);
      add('warn', 90, `Modal baru diketahui untuk ${pc(r.coverage, 0)} penjualan`,
        `${why.join('; ') || 'Sebagian pesanan belum punya modal'}. Margin hanya menghitung penjualan yang modalnya diketahui.`,
        r.ttNoDetail ? 'Unggah export pesanan TikTok, atau isi modal rata-rata (%) sebagai cadangan.' : 'Lengkapi template modal per produk.');
    }
    const tk = r.ttKuantitas;
    if (tk && tk.belumPasti) add('warn', 85, `${tk.belumPasti.toLocaleString('id-ID')} pesanan TikTok/Tokopedia: jumlah barang belum dapat dipastikan`,
      'Rincian produk di laporan penghasilan berbeda dengan export pesanan dan tidak bisa dibuktikan dari nilainya. Modal pesanan itu tidak dihitung dalam laba.', 'Periksa pesanan tersebut di Seller Center.');
    if (tk && tk.terbuktiSubtotal) add('info', 45, `${tk.terbuktiSubtotal.toLocaleString('id-ID')} pesanan TikTok/Tokopedia memakai rincian produk dari export pesanan`,
      'Rincian produk di laporan penghasilan tidak lengkap; nilai export pesanan cocok persis dengan subtotal di laporan penghasilan, jadi jumlah barang dari export yang dipakai.');
    if (tk && tk.indikasiRetur.jumlahPesanan) add('warn', 60, `${tk.indikasiRetur.jumlahPesanan.toLocaleString('id-ID')} pesanan TikTok/Tokopedia ada indikasi retur barang`,
      'Export pesanan mencatat jumlah barang dikembalikan. Modal tidak dikurangi otomatis karena kondisi barang belum diketahui.', 'Unggah file retur TikTok/Tokopedia untuk periode yang sama, lalu periksa pesanan tersebut.');
    if (r.qtyAssumed > 0) add('info', 40, `${r.qtyAssumed.toLocaleString('id-ID')} item Shopee memakai jumlah = 1`,
      'Laporan penghasilan Shopee tidak mencatat jumlah barang per produk.', 'Unggah export pesanan Shopee agar jumlah barang tepat.');

    const feePct = -r.totalFees / r.totalSales;
    add(feePct > 0.2 ? 'bad' : feePct > 0.15 ? 'warn' : 'info', 70, `Potongan platform ${pc(feePct)} dari penjualan`,
      `Total ${rp(-r.totalFees)} dipotong marketplace. Rata-rata ${rp(-r.totalFees / Math.max(r.orders, 1))} per pesanan.`);

    // tren potongan: 2 bulan terakhir vs 3 bulan pertama
    // B4 / A.17: perbandingan antarbulan hanya memakai bulan yang lengkap.
    const ms = r.months.filter((x) => x.total.sales > 0 && x.lengkap && x.lengkap.status === 'lengkap');
    if (ms.length >= 4) {
      const avg = (arr) => arr.reduce((a, x) => a - x.total.fees, 0) / Math.max(arr.reduce((a, x) => a + x.total.sales, 0), 1);
      const early = avg(ms.slice(0, 3)), late = avg(ms.slice(-2));
      if (late - early > 0.01) add('bad', 85, `Potongan platform naik ${pc(late - early)} poin`,
        `Dari ${pc(early)} di awal periode menjadi ${pc(late)} di 2 bulan terakhir. Harga jual yang sama kini menyisakan margin lebih kecil.`, 'Tinjau ulang harga jual atau ikut/keluar program ongkir & komisi.');
      else if (early - late > 0.01) add('good', 50, `Potongan platform turun ${pc(early - late)} poin`, `Dari ${pc(early)} menjadi ${pc(late)} di 2 bulan terakhir.`);
      // Bulan yang labanya belum diketahui (tanpa penjualan bermodal) tidak ikut dibandingkan (bukan laba Rp0).
      const msLaba = ms.filter((x) => x.total.statusHpp !== 'tidak_diketahui');
      if (r.ready && msLaba.length >= 2) {
        const best = msLaba.reduce((a, x) => (x.total.margin > a.total.margin ? x : a));
        const worst = msLaba.reduce((a, x) => (x.total.margin < a.total.margin ? x : a));
        add('info', 30, `Laba tertinggi di ${monthName(best.month)}, terendah di ${monthName(worst.month)}`, `Laba setelah modal ${rp(best.total.margin)} vs ${rp(worst.total.margin)}.`);
      }
    }

    if (r.ready && r.has.shopee && r.has.tiktok && isOk(r.shopee.margin) && isOk(r.tiktok.margin) && r.shopee.knownSales && r.tiktok.knownSales) {
      const a = r.shopee.margin / r.shopee.knownSales, b = r.tiktok.margin / r.tiktok.knownSales;
      if (Math.abs(a - b) > 0.03) {
        const [hi, lo, hv, lv] = a > b ? ['Shopee', 'TikTok Shop', a, b] : ['TikTok Shop', 'Shopee', b, a];
        add('info', 60, `${hi} lebih menguntungkan per rupiah penjualan`, `Margin ${pc(hv)} di ${hi} vs ${pc(lv)} di ${lo}.`, `Arahkan promosi ke ${hi}, atau naikkan harga di ${lo}.`);
      }
    }

    const losers = r.products.filter((p) => p.health === 'rugi' && isOk(p.margin)).sort((a, b) => a.margin - b.margin);
    if (losers.length) add('bad', 95, `${losers.length} produk merugi`,
      `Terbesar: ${losers.slice(0, 3).map((p) => `${p.name.slice(0, 40)} (${rp(p.margin)})`).join('; ')}.`, 'Naikkan harga ke batas aman di tabel saran harga, atau hentikan diskonnya.');
    const thin = r.products.filter((p) => p.health === 'tipis');
    if (thin.length) add('warn', 65, `${thin.length} produk di bawah target margin ${pc(r.target, 0)}`, 'Produk ini tetap untung, tetapi tipis. Sedikit kenaikan potongan platform bisa membuatnya rugi.');

    const known = r.products.filter((p) => isOk(p.margin) && p.margin > 0).sort((a, b) => b.margin - a.margin);
    if (r.ready && known.length >= 10) {
      const tot = known.reduce((a, p) => a + p.margin, 0);
      const top = known.slice(0, 5).reduce((a, p) => a + p.margin, 0);
      if (tot > 0) add(top / tot > 0.6 ? 'warn' : 'info', 45, `5 produk teratas menyumbang ${pc(top / tot, 0)} laba dari produk yang untung`,
        `Teratas: ${known[0].name.slice(0, 50)}.`, top / tot > 0.6 ? 'Jaga stok produk ini; ketergantungan tinggi pada sedikit produk.' : '');
    }

    const small = r.buckets.find((b) => b.hi <= 50000);
    if (small && small.orders >= 10) {
      const sp = -small.fees / Math.max(small.value, 1);
      if (r.ready && small.known && small.margin / small.known < 0) add('bad', 80, 'Pesanan di bawah Rp50 ribu rata-rata rugi', `${small.orders.toLocaleString('id-ID')} pesanan, potongan ${pc(sp)}.`, 'Buat paket bundling atau minimal pembelian.');
      else if (sp > feePct + 0.02) add('warn', 55, `Pesanan kecil kena potongan ${pc(sp)}`, `Lebih tinggi dari rata-rata ${pc(feePct)} karena biaya tetap per pesanan.`, 'Dorong pembeli menambah barang (bundling, gratis ongkir minimal belanja).');
    }

    const refunds = r.cases.filter((c) => c.cat !== 'batal');
    if (refunds.length) {
      // Nominal refund yang tidak diketahui (NaN) tidak dianggap 0 dan tidak ikut dijumlahkan; jumlah kasusnya
      // disebut terpisah. Persentase terhadap penjualan hanya ditampilkan bila SEMUA nominal diketahui, karena
      // persentase dari total yang tidak lengkap akan menyesatkan.
      const known = refunds.filter((c) => isOk(c.amount));
      const noValue = refunds.length - known.length;
      const amt = known.reduce((a, c) => a + c.amount, 0);
      const unchecked = r.cases.filter((c) => c.state === 'belum').length;
      const share = !noValue && r.totalSales > 0 ? amt / r.totalSales : NaN;
      const title = !known.length ? `Retur & refund: ${refunds.length} kasus, nilainya belum diketahui`
        : isOk(share) ? `Retur & refund ${pc(share)} dari penjualan`
          : `Retur & refund senilai ${rp(amt)} dari kasus yang memiliki nilai`;
      const detail = !known.length ? `${refunds.length} kasus tanpa nominal refund di file retur.`
        : noValue ? `${known.length} kasus senilai ${rp(amt)}, ditambah ${noValue} kasus yang nilainya belum diketahui.`
          : `${refunds.length} kasus senilai ${rp(amt)}.`;
      add(isOk(share) && share > 0.03 ? 'warn' : 'info', 58, title,
        `${detail}${unchecked ? ` ${unchecked} kasus belum dicek apakah barangnya kembali.` : ''}`, unchecked ? 'Tandai status barang di bagian Retur.' : '');
    }
    if (r.ready && r.fixedMonthly > 0 && !(r.opexBagian.bersamaTidakDibebankan > 0)) {
      const net = r.netProfit;
      add(net < 0 ? 'bad' : 'good', 92, net < 0 ? 'Laba belum menutup biaya operasional' : 'Laba menutup biaya operasional',
        `Biaya tetap ${rp(r.fixedMonthly)}/bulan. Laba dari data tersedia periode ini ${rp(net)}.`, net < 0 ? `Butuh tambahan laba ${rp(-net / Math.max(r.monthsSpan, 1))} per bulan.` : '');
    }
    return out.sort((a, b) => b.score - a.score);
  }

  /**
   * Pemeriksaan kewajaran isian modal rata-rata (% dari harga jual). Hanya peringatan; tidak mengubah angka laba.
   * - 'pasti_rugi': modal% + potongan marketplace% ≥ 100% → setiap penjualan yang memakai angka ini pasti tercatat rugi.
   * - 'terlalu_rendah': modal < 20% dari harga jual (ambang usulan, belum ditetapkan pemilik) → mungkin salah isi.
   * @param fallbackPct isian seller (0–99) atau null
   * @param feeShare    potongan marketplace sebagai pecahan penjualan (mis. 0.119), dari laporan; NaN bila tidak ada
   * @returns {{jenis, modalPct, potonganPct}|null}
   */
  function periksaModalRata(fallbackPct, feeShare) {
    if (!isOk(fallbackPct) || fallbackPct <= 0) return null;
    const potongan = isOk(feeShare) && feeShare > 0 ? feeShare * 100 : NaN;
    if (isOk(potongan) && fallbackPct + potongan >= 100) return { jenis: 'pasti_rugi', modalPct: fallbackPct, potonganPct: potongan };
    if (fallbackPct < 20) return { jenis: 'terlalu_rendah', modalPct: fallbackPct, potonganPct: potongan };
    return null;
  }
  /** Simulasi satu produk. Semua persen dalam angka 0–100. */
  function simulate({ listPrice, disc = 0, cost, feePct, feeFixed = 0, packing = 0, target = 15 }) {
    const price = listPrice * (1 - disc / 100);
    const fees = price * feePct / 100 + feeFixed;
    const margin = price - fees - cost - packing;
    const base = cost + packing + feeFixed;
    const breakEvenPrice = base / (1 - feePct / 100);
    const targetPrice = base / (1 - feePct / 100 - target / 100);
    const maxDisc = listPrice > 0 ? (1 - breakEvenPrice / listPrice) * 100 : NaN;
    return { listPrice, price, fees, cost, packing, margin, marginPct: price ? margin / price : NaN, maxDisc, breakEvenPrice, targetPrice };
  }

  /**
   * HPP per unit untuk produsen: biaya satu kali produksi (batch) dibagi jumlah jadi, ditambah kemasan per unit.
   * @param {{bahan:number, tenaga:number, overhead:number, hasil:number, kemasan:number}} x  Rupiah; hasil = unit jadi per batch
   */
  function hpp({ bahan = 0, tenaga = 0, overhead = 0, hasil = 0, kemasan = 0 } = {}) {
    const n = Number(hasil);
    if (!(n > 0)) return NaN;
    const v = (x) => (isOk(+x) && +x > 0 ? +x : 0);
    return (v(bahan) + v(tenaga) + v(overhead)) / n + v(kemasan);
  }

  /** Baris template modal: semua produk yang ditemukan, terisi modal yang sudah diketahui. */
  function templateRows(result) {
    const rows = result.products
      .sort((a, b) => a.platform.localeCompare(b.platform) || b.sales - a.sales)
      .map((p) => [p.platform === 'shopee' ? 'Shopee' : 'TikTok Shop', p.platform === 'tiktok' ? (p.code || p.sku) : (p.sku || p.code), p.name, p.variant || '',
        p.qtyKnown ? Math.round(p.qty) : p.rows, isOk(p.avgPrice) ? Math.round(p.avgPrice) : '',
        // Modal dari harga sampul (isian seller) ditulis sebagai harga sampul agar unggah ulang tetap mengikuti diskon.
        isOk(p.hargaSampul) && p.modalSumber === 'manual' ? '' : isOk(p.baseCost) ? p.baseCost : '', isOk(p.hargaSampul) && p.modalSumber === 'manual' ? p.hargaSampul : '']);
    return [TEMPLATE_HEADER, ...rows];
  }

  /**
   * Ubah workbook SheetJS menjadi {namaSheet: array-of-arrays}.
   * Penting: sebagian file TikTok menulis tag <dimension> yang salah (mis. A1:X19 padahal data sampai baris 544).
   * SheetJS mempercayai tag itu dan diam-diam memotong data, jadi rentang dihitung ulang dari sel yang benar-benar ada.
   */
  function sheetsFromSheetJS(XLSX, wbx) {
    const sheets = {};
    for (const n of wbx.SheetNames) {
      const ws = wbx.Sheets[n];
      let maxR = -1, maxC = -1;
      for (const k of Object.keys(ws)) {
        if (k[0] === '!') continue;
        const a = XLSX.utils.decode_cell(k);
        if (a.r > maxR) maxR = a.r;
        if (a.c > maxC) maxC = a.c;
      }
      if (maxR >= 0) ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
      sheets[n] = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    }
    return sheets;
  }

  /**
   * Jumlah pesanan per periode harga riwayat modal (tampilan saja; aturan tanggal sama dengan A.23: pesanan memakai
   * catatan terakhir yang mulai pada atau sebelum tanggal pesanannya).
   * @param {Object<string, number>} tglPesanan  {'YYYY-MM-DD': jumlah}; kunci '' = pesanan tanpa tanggal
   * @param {string[]} mulai  tanggal mulai catatan (urutan bebas)
   * @returns {{sebelum:number, periode:number[], tanpaTanggal:number}} periode mengikuti urutan `mulai` yang diurutkan naik
   */
  function pesananPerPeriode(tglPesanan, mulai) {
    const m = [...(mulai || [])].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const out = { sebelum: 0, periode: m.map(() => 0), tanpaTanggal: 0 };
    for (const [d, n] of Object.entries(tglPesanan || {})) {
      const jml = Number(n) || 0;
      if (!d) { out.tanpaTanggal += jml; continue; }
      let i = -1;
      for (let j = 0; j < m.length && m[j] <= d; j++) i = j;
      if (i < 0) out.sebelum += jml; else out.periode[i] += jml;
    }
    return out;
  }
  /** Jumlah pesanan bertanggal pada rentang [dari, sampai) ('' = tanpa batas). Pesanan tanpa tanggal tidak dihitung. */
  function pesananAntara(tglPesanan, dari, sampai = '') {
    let n = 0;
    for (const [d, jml] of Object.entries(tglPesanan || {})) if (d && (!dari || d >= dari) && (!sampai || d < sampai)) n += Number(jml) || 0;
    return n;
  }

  return { ALASAN_KELUAR, periksaModalRata, pesananPerPeriode, pesananAntara, kebocoran, num, angkaIsian, date, norm, detect, gabungPenghasilanTerpecah, sheetsFromSheetJS, monthName, parseWorkbook, compute, simulate, hpp, shopeeRatio, insights, templateRows, buildCatalog, modeOf,
    matchShopeeOrder, shopeeLineValue,
    CAT_LABEL, TEMPLATE_HEADER };
})();
if (typeof module !== 'undefined') module.exports = Engine;
