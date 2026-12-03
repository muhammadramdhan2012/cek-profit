/* Laporan PDF (dicetak lewat browser → "Simpan sebagai PDF").
 * CekReport.html(r, ctx) menghasilkan HTML halaman A4; gaya ada di report.css (@media print).
 * Warna grafik ditulis langsung (bukan variabel tema) agar hasil cetak selalu terang dan konsisten.
 */
const CekReport = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ok = (v) => typeof v === 'number' && isFinite(v);
  const rp = (v) => (ok(v) ? `${Math.round(v) < 0 ? '−' : ''}Rp${Math.abs(Math.round(v)).toLocaleString('id-ID')}` : '—');
  const short = (v) => { if (!ok(v)) return '—'; const a = Math.abs(v), s = v < 0 ? '−' : ''; if (a >= 1e9) return `${s}${(a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`; if (a >= 1e6) return `${s}${(a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`; if (a >= 1e3) return `${s}${Math.round(a / 1e3)} rb`; return `${s}${Math.round(a)}`; };
  const pc = (v, d = 1) => (ok(v) ? `${(v * 100).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })}%` : '—');
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const BULAN_P = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  // Teks alasan pesanan yang dikeluarkan dari laba: satu sumber di engine (browser: global Engine; Node: require).
  const ALASAN = (typeof Engine !== 'undefined' && Engine.ALASAN_KELUAR) || (typeof require === 'function' ? require('./engine.js').ALASAN_KELUAR : {}) || {};
  const tgl = (d) => { if (!d) return '—'; const [y, m, dd] = d.split('-'); return `${+dd} ${BULAN_P[+m - 1]} ${y}`; };
  const mlabel = (k) => { const [y, m] = k.split('-'); return `${BULAN[+m - 1]} ${y.slice(2)}`; };
  const PN = { shopee: 'Shopee', tiktok: 'TikTok Shop' };
  const COL = { shopee: '#eb6834', tiktok: '#2a78d6', accent: '#0e7a5a', cost: '#c2412d', ink: '#13211b', ink2: '#4b5a52', ink3: '#7a867f', line: '#dfe3d9', soft: '#eef0ea', mark: '#f4c542' };

  function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x || 1)); const n = x / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }

  // Status laba bulanan dari metadata engine (bulan tanpa penjualan bermodal: laba BELUM DIKETAHUI, bukan Rp0).
  const mStat = (t) => (!t || !t.orders ? 'kosong' : t.statusHpp || 'lengkap');
  const mKnown = (t) => { const x = mStat(t); return x === 'sebagian' || x === 'lengkap'; };
  /** Grafik batang bulanan: penjualan (abu) dan margin (hijau). */
  function monthChart(r) {
    const ms = r.months;
    if (!ms.length) return '';
    const W = 700, H = 230, L = 52, R = 6, T = 10, B = 26;
    const vals = ms.flatMap((m) => [m.total.sales, r.ready && mKnown(m.total) ? m.total.margin : 0]);
    let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const step = niceStep((hi - lo) / 4 || 1);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step || step;
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const band = (W - L - R) / ms.length, bw = Math.min(22, band * 0.34);
    let g = '';
    for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="${COL.line}" ${Math.abs(v) < 1e-9 ? '' : 'stroke-dasharray="2 3"'}/><text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end">${short(v)}</text>`;
    ms.forEach((m, i) => {
      const cx = L + band * i + band / 2;
      const bar = (v, x, c) => `<rect x="${x}" y="${Math.min(y(0), y(v))}" width="${bw}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" rx="2" fill="${c}"/>`;
      g += bar(m.total.sales, cx - bw - 1, '#b9c2bc');
      if (r.ready && mKnown(m.total)) g += bar(m.total.margin, cx + 1, m.total.margin < 0 ? COL.cost : COL.accent);
      else if (r.ready) g += `<text x="${cx + 1 + bw / 2}" y="${y(0) - 4}" text-anchor="middle" font-weight="700">?</text>`;
      g += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${mlabel(m.month)}</text>`;
    });
    return `<svg viewBox="0 0 ${W} ${H}" class="rchart">${g}</svg>
      <div class="rlegend"><span><i style="background:#b9c2bc"></i>Penjualan</span>${r.ready ? `<span><i style="background:${COL.accent}"></i>Laba setelah modal</span>` : ''}${r.ready && ms.some((m) => mStat(m.total) === 'tidak_diketahui') ? '<span>? = laba belum diketahui (modal belum ada)</span>' : ''}</div>`;
  }
  /** Sel laba bulanan: Belum diketahui / nilai (+ tanda * bila modal hanya sebagian) / — . */
  const mLaba = (r, t, v) => {
    const x = mStat(t);
    if (!r.ready || x === 'kosong') return '—';
    if (x === 'tidak_diketahui') return '<span class="f">Belum diketahui</span>';
    return `${rp(v)}${x === 'sebagian' ? '*' : ''}`;
  };
  /** Batang horizontal sederhana. Nilai yang tidak diketahui (NaN) tidak diberi batang dan tidak dianggap 0. */
  const hbars = (rows, total, color = COL.cost) => {
    const max = Math.max(...rows.filter((x) => ok(x.v)).map((x) => Math.abs(x.v)), 1);
    return `<table class="rbars">${rows.map((x) => `<tr><td>${esc(x.label)}</td><td class="trk">${ok(x.v) ? `<i style="width:${(Math.abs(x.v) / max) * 100}%;background:${x.color || color}"></i>` : ''}</td><td class="n">${ok(x.v) ? rp(x.v) : 'Nilai belum diketahui'}</td><td class="n f">${total && ok(x.v) ? pc(Math.abs(x.v) / total) : ''}</td></tr>`).join('')}</table>`;
  };
  const ICON = { bad: '!', warn: '!', good: '✓', info: 'i' };
  /** Label kategori retur untuk pembaca. "Tidak dikirim" berasal dari alasan di marketplace: indikasi, bukan fakta. */
  const catLabel = (c) => (c.cat === 'tidak_dikirim' ? 'Terindikasi tidak dikirim (menurut alasan di marketplace)' : c.label);

  function html(r, ctx) {
    const s = ctx.settings || {}, p = ctx.profile || {};
    const plats = ['shopee', 'tiktok'].filter((k) => r.has[k]);
    const store = p.store || 'Toko Anda';
    const hasOpex = r.fixedMonthly > 0, OT = opexTampil(r);
    const marginPct = r.ready && r.knownSales ? r.totalMargin / r.knownSales : NaN;
    const created = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const f = ctx.filter || {};
    const periodNote = f.from || f.to ? `Bulan pesanan ${f.from ? mlabel(f.from) : 'awal'} – ${f.to ? mlabel(f.to) : 'akhir'}` : 'Seluruh data yang diunggah';
    // Filter memakai bulan pesanan dibuat: judul menyebut bulan pesanan; tanggal dana cair hanya keterangan (A.13).
    const db = r.dasarBulan || {};
    const perBulan = db.jenis === 'bulan_pesanan';
    const blnP = (k) => { const [y, m] = k.split('-'); return `${BULAN_P[+m - 1]} ${y}`; };
    const judulBulan = perBulan ? `Pesanan ${db.dari === db.sampai ? blnP(db.dari) : `${blnP(db.dari)} – ${blnP(db.sampai)}`}` : '';
    const danaCair = `dana cair ${tgl(r.first)} – ${tgl(r.last)}`;
    const best = plats.length === 2 && r.ready && ok(r.shopee.margin) && ok(r.tiktok.margin) && r.shopee.knownSales && r.tiktok.knownSales
      ? (r.shopee.margin / r.shopee.knownSales > r.tiktok.margin / r.tiktok.knownSales ? 'shopee' : 'tiktok') : null;
    const header = (title, no) => `<header class="rhead"><span>${esc(store)} · Laporan Profit</span><span>${esc(title)}</span><span>${no}</span></header>`;
    const foot = `<footer class="rfoot">Dibuat dengan ${esc(ctx.brand)} · ${esc(created)} · Angka adalah estimasi dari laporan marketplace dan data modal penjual.</footer>`;
    const products = r.products.filter((x) => ok(x.margin));
    const top = [...products].sort((a, b) => b.margin - a.margin).slice(0, 10);
    const weak = r.products.filter((x) => x.health === 'rugi' || x.health === 'tipis');
    const weakNoUnit = weak.filter((x) => !ok(x.targetPrice)).length;
    const attention = weak.filter((x) => ok(x.targetPrice)).sort((a, b) => (a.health === b.health ? (a.pct || 0) - (b.pct || 0) : a.health === 'rugi' ? -1 : 1)).slice(0, 12);
    const refunds = r.cases.filter((c) => c.cat !== 'batal');
    // Nominal refund yang tidak diketahui tidak dijumlahkan sebagai 0; jumlah kasusnya disebut terpisah.
    const refundAmt = refunds.reduce((a, c) => a + (ok(c.amount) ? c.amount : 0), 0);
    const refundNoValue = refunds.filter((c) => !ok(c.amount)).length;
    const rb = (r.kepastian && r.kepastian.risikoBarang) || {};
    const lostNoValue = rb.kerugianTanpaNilai || 0, riskNoValue = rb.risikoTanpaNilai || 0;
    // Dana dari pesanan yang dikeluarkan dari laba (modal tidak diketahui), langsung dari engine.
    const cak = r.kepastian && r.kepastian.cakupan;
    const excludedOf = (k) => (cak ? cak.perMarketplace[k].dikeluarkan.danaDiterima : r[k].received - r[k].knownReceived);
    const excludedAll = cak ? cak.dikeluarkan.danaDiterima : r.totalReceived - r.knownReceived;
    // Ada dana yang tidak masuk laba (berapa pun porsinya) → baris dan catatannya selalu tampil, agar tabel bisa dijumlahkan.
    const adaDikeluarkan = r.ready && Math.abs(excludedAll) >= 1;
    const nDikeluarkan = cak ? cak.dikeluarkan.jumlahPesanan : 0;
    const karenaRefundParsial = cak && cak.dikeluarkan.refundParsial && cak.dikeluarkan.refundParsial.jumlahPesanan === nDikeluarkan && nDikeluarkan > 0;
    // Persen cakupan dibulatkan ke bawah: 99,8% tidak boleh tampil sebagai 100%.
    const pcCakupan = (v) => (v >= 1 ? '100%' : `${(Math.floor(v * 1000) / 10).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
    // Porsi penjualan bermodal yang modalnya perkiraan (modal rata-rata, riwayat modal, dianggap 1 unit), dari engine.
    const cp = cak && cak.penjualan;
    const porsiPerkiraan = cp && cp.total > 0 ? (cp.estimasi + cp.estimasiMinimum) / cp.total : 0;
    const porsiTerverifikasi = cp && cp.total > 0 ? cp.terverifikasi / cp.total : 0;
    const semuaPerkiraan = porsiPerkiraan > 0 && porsiTerverifikasi === 0;

    // ringkasan naratif
    const held = peringatanTotal(r);
    const narr = [
      held.ada ? `<b>${esc(held.teks)}</b>` : '',
      `${perBulan ? `Untuk pesanan ${esc(judulBulan.slice(8))} (${esc(danaCair)})` : `Selama periode ${tgl(r.first)} sampai ${tgl(r.last)}`}, ${esc(store)} mencatat <b>${r.orders.toLocaleString('id-ID')} pesanan</b> dengan penjualan <b>${rp(r.totalSales)}</b> di ${plats.map((k) => PN[k]).join(' dan ')}.`,
      `Marketplace memotong <b>${rp(-r.totalFees)}</b> (${pc(-r.totalFees / r.totalSales)} dari penjualan), sehingga dana yang diterima ${rp(r.totalReceived)}.`,
      r.ready ? `Setelah modal barang${r.totalPacking ? ', packing' : ''}${r.lostCertain ? ' dan barang retur yang hilang' : ''}, laba setelah modal <b>${rp(r.totalMargin)}</b> (${pc(marginPct)} dari penjualan yang modalnya diketahui)${hasOpex ? `; setelah biaya operasional ${OT.asal} ${rp(r.opex)}, ${OT.label.toLowerCase()} <b>${rp(r.netProfit)}</b>` : ''}.${OT.catatan ? ` ${esc(OT.catatan)}` : ''}` : 'Modal barang belum diisi, sehingga laba belum dapat dihitung.',
      adaDikeluarkan ? `Catatan: ${nDikeluarkan ? `${nDikeluarkan.toLocaleString('id-ID')} pesanan dengan dana ${rp(excludedAll)}` : `dana ${rp(excludedAll)}`} belum dihitung dalam laba karena modalnya belum diketahui${karenaRefundParsial ? ' (refund sebagian: jumlah barang yang dikembalikan tidak diketahui)' : ''}. Modal diketahui untuk ${pcCakupan(r.coverage)} penjualan.` : '',
      r.ready && porsiPerkiraan > 0 ? `Laba ini <b>perkiraan</b>: modal untuk ${pcCakupan(porsiPerkiraan)} penjualan berasal dari perkiraan${ok(s.fallbackPct) ? ` (termasuk modal rata-rata ${String(s.fallbackPct).replace('.', ',')}% dari harga jual)` : ''}, bukan modal per produk yang tercatat.` : '',
      // B1: rentang laba (angka dari engine) bila ada barang refund/retur yang nasibnya belum diketahui.
      r.ready && r.kepastian && r.kepastian.rentangLaba && r.kepastian.rentangLaba.eksposur > 0 ? (() => { const R = r.kepastian.rentangLaba, v = hasOpex && R.setelahOperasional ? R.setelahOperasional : R;
        return `Rentang laba: ${rp(v.bawah)} bila barang refund yang nasibnya belum jelas tidak kembali, sampai ${rp(v.atas)} bila kembali${R.kelompokTanpaNilai ? `; ${R.kelompokTanpaNilai} pesanan refund nilainya belum diketahui, jadi bisa lebih rendah` : ''}.`; })() : '',
      // B2: kompensasi barang hilang (keputusan pemilik 1 Nov 2026).
      r.penyesuaian && r.penyesuaian.kompensasi.masukLaba.length ? `Laba sudah termasuk kompensasi barang hilang bersih ${rp(r.penyesuaian.kompensasi.bersih)} (ganti rugi marketplace dikurangi modal barang yang hilang).` : '',
      r.penyesuaian && (r.penyesuaian.kompensasi.tanpaModal.length || r.penyesuaian.perluDicek.length) ? `Sebagian penyesuaian dari marketplace belum masuk laba karena modal barang yang hilang belum diketahui atau jenisnya perlu dicek.` : '',
      // B3: kasus retur dari pesanan di luar laporan tidak dikurangkan dari laba periode ini.
      r.kepastian && r.kepastian.risikoBarang && r.kepastian.risikoBarang.periodeLain && r.kepastian.risikoBarang.periodeLain.kasus ? `${r.kepastian.risikoBarang.periodeLain.kasus} kasus retur berasal dari pesanan di luar laporan ini dan tidak dikurangkan dari laba periode ini.` : '',
      best ? `${PN[best]} memberi margin per rupiah penjualan yang lebih tinggi pada periode ini.` : '',
    ].filter(Boolean).join(' ');

    // "Laba per bulan" (engine: laba ÷ bulan data) hanya sah bila data mencakup minimal satu bulan. Di bawah itu angkanya
    // ekstrapolasi (data 1 hari → ±30× laba periode), jadi yang tampil laba periode data yang sebenarnya.
    const perMonthOk = !hasOpex && labaBulanan(r).jenis === 'rata';
    const kpi = (label, value, sub, cls = '') => `<div class="rkpi ${cls}"><span>${label}</span><b>${value}</b><small>${sub}</small></div>`;

    // HPP yang belum diketahui tidak ditulis Rp0 (status dari engine). Rp0 hanya bila HPP memang 0 menurut data.
    const UNK = '<span class="f">Belum diketahui</span>';
    const st = r.statusHpp || { total: r.ready ? 'lengkap' : 'tidak_diketahui' };
    const hk = (k) => st[k] !== 'tidak_diketahui';
    const rh = (k, v) => (hk(k) && ok(v) ? rp(v) : UNK);
    const plRows = [
      ['Pesanan terjual', (k) => r[k].orders.toLocaleString('id-ID'), r.orders.toLocaleString('id-ID'), ''],
      ['Penjualan', (k) => rp(r[k].sales), rp(r.totalSales), '100%', 'b'],
      ['Potongan platform', (k) => rp(r[k].feeTotal), rp(r.totalFees), pc(-r.totalFees / r.totalSales), 'neg'],
      ['Dana diterima', (k) => rp(r[k].received), rp(r.totalReceived), pc(r.totalReceived / r.totalSales), 'b'],
      ['Modal barang', (k) => rh(k, -r[k].modal), rh('total', -r.totalModal), r.ready ? pc(r.totalModal / r.totalSales) : '—', 'neg'],
      ...(r.totalPacking ? [['Packing', (k) => rh(k, -r[k].knownPacking), rh('total', -r.knownPacking), r.ready ? pc(r.knownPacking / r.totalSales) : '—', 'neg']] : []),
      ...(adaDikeluarkan ? [['Dana dari pesanan tanpa modal (tidak dihitung)', (k) => rp(-excludedOf(k)), rp(-excludedAll), '', 'neg f']] : []),
      ...(r.lostCertain || lostNoValue ? [[`Barang retur hilang${lostNoValue ? ` (${lostNoValue} kasus tanpa nilai belum dikurangkan)` : ''}`, () => '', r.lostCertain ? rp(-r.lostCertain) : '—', r.lostCertain ? pc(r.lostCertain / r.totalSales) : '', 'neg']] : []),
      ['Laba setelah modal', (k) => rh(k, r[k].margin), rh('total', r.totalMargin), pc(marginPct), 'total'],
      ...(hasOpex ? [['Biaya operasional', () => '', rp(-r.opex), pc(r.opex / r.totalSales), 'neg'], [OT.bersama ? OT.label : 'Laba dari data tersedia (setelah biaya operasional)', () => '', rp(r.netProfit), pc(r.netProfit / r.totalSales), 'total']] : []),
      // A.25: isian seller, terpisah dari laba utama.
      ...(r.ready && r.pemasukanLain && r.pemasukanLain.total > 0 ? [['Pemasukan di luar marketplace (isian Anda)', () => '', rp(r.pemasukanLain.total), '', 'f'], ['Laba setelah isian Anda', () => '', rp(r.labaSetelahIsian), pc(r.labaSetelahIsian / r.totalSales), 'b']] : []),
    ];

    return `
${ctx.demo ? '<div class="rwatermark">CONTOH</div>' : ''}
<section class="rpage rcover">
  <div class="rbrand">${p.logo ? `<img src="${esc(p.logo)}" alt="">` : `<svg width="34" height="34" viewBox="0 0 16 16" aria-hidden="true"><rect width="16" height="16" rx="4.5" fill="#0f6e56"/><rect x="3" y="9" width="2" height="4" rx="1" fill="#fff" opacity=".62"/><rect x="7" y="7" width="2" height="6" rx="1" fill="#fff" opacity=".85"/><rect x="11" y="5" width="2" height="8" rx="1" fill="#fff"/><circle cx="12.6" cy="2.9" r="1.5" fill="${COL.mark}"/></svg>`}
    <span>${p.logo ? esc(store) : esc(ctx.brand)}</span></div>
  <div class="rtitle">
    <span class="reyebrow">Laporan profit toko online</span>
    <h1>${esc(store)}</h1>
    <p class="rperiod">${perBulan ? esc(judulBulan) : `${tgl(r.first)} – ${tgl(r.last)}`}</p>
    <p class="rmeta">${plats.map((k) => PN[k]).join(' · ')} · ${esc(perBulan ? danaCair : periodNote)}${p.owner ? `<br>${esc(p.owner)}` : ''}<br>Dibuat ${esc(created)}</p>
  </div>
  <div class="rkpis">
    ${kpi('Penjualan', rp(r.totalSales), `${r.orders.toLocaleString('id-ID')} pesanan${held.ada ? ` · ${held.singkat}` : ''}`)}
    ${kpi('Potongan platform', pc(-r.totalFees / r.totalSales), rp(-r.totalFees))}
    ${kpi('Laba setelah modal', rp(r.totalMargin), r.ready ? `${porsiPerkiraan > 0 ? 'perkiraan · ' : ''}margin ${pc(marginPct)} dari penjualan bermodal` : 'modal belum diisi')}
    ${hasOpex ? kpi(OT.label, rp(r.netProfit), `setelah biaya operasional ${OT.asal} ${short(r.opex)}`, 'hero')
    : perMonthOk ? kpi('Laba per bulan', rp(r.perMonth), `rata-rata ${(Math.round(r.monthsSpan * 10) / 10).toLocaleString('id-ID')} ${perBulan ? 'bulan pesanan' : 'bulan data'}`, 'hero')
      : kpi('Laba periode data', rp(r.totalMargin), r.ready ? `dari ${r.days.toLocaleString('id-ID')} hari data, belum sebulan penuh` : 'modal belum diisi', 'hero')}
  </div>
  <div class="rsummary"><h2>Ringkasan</h2><p>${narr}</p></div>
  ${r.insights.length ? `<div class="rtop"><h2>Hal terpenting</h2><ol>${r.insights.slice(0, 4).map((i) => `<li><b>${esc(i.title)}.</b> ${esc(i.detail)}${i.action ? ` <em>${esc(i.action)}</em>` : ''}</li>`).join('')}</ol></div>` : ''}
  ${foot}
</section>

<section class="rpage">
  ${header('Laba rugi', '2')}
  <h2>Laporan laba rugi</h2>
  <p class="rlead">Dari penjualan sampai ${hasOpex ? OT.label.toLowerCase() : 'laba setelah modal'}, per platform. Persentase terhadap total penjualan, kecuali baris laba setelah modal: terhadap penjualan yang modalnya diketahui.</p>
  <table class="rtable">
    <thead><tr><th></th>${plats.map((k) => `<th>${PN[k]}</th>`).join('')}${plats.length > 1 ? '<th>Total</th>' : ''}<th>%</th></tr></thead>
    <tbody>${plRows.map(([label, fn, tot, share, cls = '']) => `<tr class="${cls}"><td>${esc(label)}</td>${plats.map((k) => `<td>${fn(k)}</td>`).join('')}${plats.length > 1 ? `<td>${tot}</td>` : ''}<td class="f">${share}</td></tr>`).join('')}</tbody>
  </table>${held.ada ? `<p class="rnote"><b>${esc(held.teks)}</b></p>` : ''}${adaDikeluarkan && cak && cak.dikeluarkanDaftar && cak.dikeluarkanDaftar.length ? `
  <p class="rnote"><b>Pesanan yang tidak dihitung dalam laba:</b> ${[...cak.dikeluarkanDaftar].sort((a, b) => Math.abs(b.dana) - Math.abs(a.dana)).slice(0, 10).map((d) => `${esc((d.produk[0] || 'pesanan tanpa rincian produk').slice(0, 60))} (${esc(PN[d.platform] || d.platform)} ${esc(d.orderId)}, dana ${rp(d.dana)}: ${esc(d.alasan.map((x) => ALASAN[x] || 'data belum cukup').join('; '))})`).join('; ')}${cak.dikeluarkan.jumlahPesanan > 10 ? `; dan ${(cak.dikeluarkan.jumlahPesanan - 10).toLocaleString('id-ID')} pesanan lain` : ''}.</p>` : ''}
  <div class="rgrid2">
    ${plats.map((k) => { const F = r[k].fees; const rows = k === 'shopee'
      ? [['Biaya administrasi', F.admin], ['Gratis Ongkir XTRA', F.xtra], ['Biaya proses pesanan', F.proses], ['Komisi AMS', F.ams], ['Ongkir ditanggung penjual', F.ship], ['Biaya lain', F.lain]]
      : [['Komisi platform', F.platform], ['Komisi dinamis', F.dinamis], ['Biaya pemrosesan', F.proses], ['Ongkir', F.ongkir], ['Komisi afiliasi', F.afiliasi], ['Biaya lain', F.lain]];
      return `<div><h3><i class="rsw" style="background:${COL[k]}"></i>Rincian potongan ${PN[k]}</h3>${hbars(rows.filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => a[1] - b[1]).map(([label, v]) => ({ label, v })), r[k].sales)}</div>`; }).join('')}
  </div>
  ${r.buckets.length > 1 ? `<h3 class="rmt">Potongan menurut nilai pesanan</h3>${hbars(r.buckets.map((b) => ({ label: `${b.label} (${b.orders.toLocaleString('id-ID')} pesanan)`, v: b.fees })), 0)}
    <p class="rnote">Persentase potongan: ${r.buckets.map((b) => `${esc(b.label)} ${pc(-b.fees / b.value)}`).join(' · ')}.</p>` : ''}
  ${foot}
</section>

<section class="rpage">
  ${header('Tren bulanan', '3')}
  <h2>Tren bulanan</h2>
  <p class="rlead">Menurut bulan pesanan dibuat.</p>
  ${monthChart(r)}
  <table class="rtable rsmall">
    <thead><tr><th>Bulan</th><th>Pesanan</th><th>Penjualan</th><th>Potongan</th><th>% potongan</th><th>Laba setelah modal</th><th>Margin %</th>${hasOpex ? `<th>${OT.label}</th>` : ''}</tr></thead>
    <tbody>${r.months.map((m) => `<tr><td>${BULAN_P[+m.month.slice(5) - 1]} ${m.month.slice(0, 4)}</td><td>${m.total.orders.toLocaleString('id-ID')}</td><td>${rp(m.total.sales)}</td><td>${rp(m.total.fees)}</td>
      <td class="f">${pc(-m.total.fees / (m.total.sales || 1))}</td><td class="${m.total.margin < 0 && mKnown(m.total) ? 'neg' : ''}">${mLaba(r, m.total, m.total.margin)}</td><td class="f">${r.ready && mKnown(m.total) && m.total.knownSales ? pc(m.total.margin / m.total.knownSales) : '—'}</td>
      ${hasOpex ? `<td class="${m.total.net < 0 && mKnown(m.total) ? 'neg' : ''}">${mLaba(r, m.total, m.total.net)}</td>` : ''}</tr>`).join('')}
      <tr class="total"><td>Total</td><td>${r.orders.toLocaleString('id-ID')}</td><td>${rp(r.totalSales)}</td><td>${rp(r.totalFees)}</td><td class="f">${pc(-r.totalFees / r.totalSales)}</td><td>${rp(r.totalMargin)}</td><td class="f">${pc(marginPct)}</td>${hasOpex ? `<td>${rp(r.netProfit)}</td>` : ''}</tr></tbody>
  </table>
  ${r.ready && r.months.some((m) => mStat(m.total) === 'sebagian') ? '<p class="rnote">* Laba bulan itu hanya dari penjualan yang modalnya diketahui.</p>' : ''}${r.ready && r.months.some((m) => mStat(m.total) === 'tidak_diketahui') ? '<p class="rnote">Belum diketahui: bulan itu belum punya penjualan yang modalnya diketahui, jadi labanya tidak ditulis Rp0.</p>' : ''}
  ${foot}
</section>

${r.products.length ? `<section class="rpage">
  ${header('Produk', '4')}
  <h2>Analisis produk</h2>
  <p class="rlead">${r.products.length.toLocaleString('id-ID')} produk terjual. Harga impas = harga jual minimum agar tidak rugi; harga target = harga agar margin ${pc(r.target, 0)}.</p>
  ${kebocoran(r)}
  ${top.length ? `<h3>${top.every((x) => x.margin < 0) ? `${top.length} produk dengan rugi terkecil` : `${top.length} produk dengan laba terbesar`}</h3>
  <table class="rtable rsmall"><thead><tr><th>Produk</th><th>Terjual</th><th>Penjualan</th><th>Laba</th><th>Margin</th></tr></thead>
    <tbody>${top.map((x) => `<tr><td><i class="rsw" style="background:${COL[x.platform]}"></i>${esc(x.name.slice(0, 70))}${x.modalRiwayat ? ' <span class="rtag">modal per tanggal · perkiraan</span>' : ''}</td><td>${x.qtyKnown ? Math.round(x.qty).toLocaleString('id-ID') : `${x.rows}×`}</td><td>${rp(x.sales)}</td><td>${rp(x.margin)}</td><td class="f">${pc(x.pct)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${attention.length ? `<h3 class="rmt">Perlu perhatian: rugi atau di bawah target</h3>
  <table class="rtable rsmall"><thead><tr><th>Produk</th><th>Harga rata-rata</th><th>Modal/unit</th><th>Margin %</th><th>Harga impas</th><th>Harga target</th></tr></thead>
    <tbody>${attention.map((x) => `<tr><td><i class="rsw" style="background:${COL[x.platform]}"></i>${esc(x.name.slice(0, 60))}${x.modalRiwayat ? ' <span class="rtag">modal per tanggal</span>' : ''} <span class="rtag ${x.health}">${x.health === 'rugi' ? 'Rugi' : 'Tipis'}</span></td>
      <td>${rp(x.avgPrice)}</td><td>${rp(x.unitCost)}</td><td class="f ${x.pct < 0 ? 'neg' : ''}">${pc(x.pct)}</td><td>${rp(x.breakEven)}</td><td><b>${rp(x.targetPrice)}</b></td></tr>`).join('')}</tbody></table>${weakNoUnit ? `<p class="rnote">${weakNoUnit} produk lain di bawah target belum punya modal per unit, sehingga saran harganya belum bisa dihitung.</p>` : ''}` : weakNoUnit ? `<p class="rnote">${weakNoUnit} produk di bawah target margin, tetapi modal per unitnya belum diisi sehingga saran harga belum bisa dihitung. Isi modal per produk untuk melihat harga impas dan harga target.</p>` : '<p class="rnote">Tidak ada produk yang rugi atau di bawah target margin.</p>'}
  ${foot}
</section>` : ''}

<section class="rpage">
  ${header('Temuan & catatan', r.products.length ? '5' : '4')}
  <h2>Temuan dan saran</h2>
  <ul class="rins">${r.insights.map((i) => `<li class="${i.level}"><span>${ICON[i.level]}</span><div><b>${esc(i.title)}</b><p>${esc(i.detail)}</p>${i.action ? `<em>Saran: ${esc(i.action)}</em>` : ''}</div></li>`).join('')}</ul>
  ${foot}
</section>

<section class="rpage">
  ${header('Retur & metode', r.products.length ? '6' : '5')}
  ${refunds.length ? `<h2>Retur dan refund</h2>
    <p class="rnote">${refunds.length} kasus${refundNoValue === refunds.length ? ', nilainya belum diketahui' : ` senilai ${rp(refundAmt)} (${pc(refundAmt / r.totalSales)} dari penjualan)${refundNoValue ? `, ditambah ${refundNoValue} kasus yang nilainya belum diketahui` : ''}`}. ${r.cases.filter((c) => c.state === 'hilang').length} ditandai tidak kembali (${r.lostCertain || !lostNoValue ? `modal ${rp(r.lostCertain)} sudah dikurangkan` : 'belum ada nilai yang dikurangkan'}${lostNoValue ? `; ${lostNoValue} kasus tanpa nilai belum dikurangkan` : ''}); ${r.cases.filter((c) => c.state === 'belum').length} belum dicek (${!riskNoValue ? `risiko ${rp(r.unknownRisk)}` : r.unknownRisk ? `risiko ${rp(r.unknownRisk)} dari kasus yang bernilai, ditambah ${riskNoValue} kasus tanpa nilai` : `risiko belum bisa dihitung: ${riskNoValue} kasus tanpa nilai`}). Kasus yang terindikasi tidak dikirim berasal dari alasan di marketplace; kondisi barangnya belum dipastikan.</p>
    ${hbars(r.catSummary.filter((c) => c.cat !== 'batal').sort((a, b) => b.amountKnown - a.amountKnown).map((c) => ({ label: `${catLabel(c)} · ${PN[c.platform]} (${c.count}${c.amountUnknown ? `, ${c.amountUnknown} tanpa nilai` : ''})`, v: c.amountKnown ? -c.amountKnown : (c.amountUnknown ? NaN : 0) })), 0)}` : ''}
  <h2 class="rmt">Metode dan batasan</h2>
  <p class="rlead">Cara angka di laporan ini dihitung, agar pembaca bisa menilai tingkat keyakinannya.</p>
  <ul class="rmethod">
    <li>Periode: ${tgl(r.first)} – ${tgl(r.last)} (tanggal dana diterima). ${esc(periodNote)}.${perBulan ? ' Angka dikelompokkan menurut bulan pesanan dibuat; dana pesanan di akhir bulan bisa cair di bulan berikutnya.' : ''} Modal diketahui untuk ${pcCakupan(r.coverage)} penjualan${cp && porsiPerkiraan > 0 ? ` (${semuaPerkiraan ? 'semuanya perkiraan' : `${pcCakupan(porsiTerverifikasi)} dari modal tercatat, ${pcCakupan(porsiPerkiraan)} perkiraan`})` : ''}.</li>
    <li>Sumber: laporan penghasilan resmi ${plats.map((k) => PN[k]).join(' dan ')}${r.hasOrderExport.shopee || r.hasOrderExport.tiktok ? ', export pesanan' : ''}${r.cases.length ? ', dan file retur' : ''}. Total tiap file dicocokkan dengan ringkasan resmi platform.</li>
    <li>${r.mode === 'acuan' ? 'Modal dihitung dari harga acuan pemasok dikurangi diskon pemasok, mengikuti pola harga jual yang diisi penjual.' : `Modal = modal per unit yang diisi penjual${ok(s.extraCostPct) && s.extraCostPct > 0 ? ` ditambah biaya kulakan ${String(s.extraCostPct).replace('.', ',')}%` : ''} × jumlah terjual${ok(s.fallbackPct) ? `; produk tanpa data modal memakai estimasi ${s.fallbackPct}% dari harga jual` : ''}.`} Pesanan tanpa modal tidak dihitung dalam margin.</li>
    ${r.qtyAssumed ? `<li>${r.qtyAssumed.toLocaleString('id-ID')} item Shopee memakai jumlah = 1 karena export pesanan tidak disertakan.</li>` : ''}
    <li>Laba setelah modal = dana diterima − modal${r.totalPacking ? ' − packing' : ''} − barang retur yang hilang. Margin = laba setelah modal ÷ penjualan yang modalnya diketahui. ${hasOpex ? `${OT.label} = laba setelah modal − biaya operasional ${OT.asal} ${rp(r.fixedMonthly)}/bulan × ${(Math.round(r.monthsSpan * 10) / 10).toLocaleString('id-ID')} ${perBulan ? 'bulan pesanan yang dipilih' : 'bulan (lama data menurut tanggal dana cair)'}.` : OT.catatan ? '' : 'Biaya operasional (gaji, sewa, iklan di luar platform) belum dimasukkan.'}${OT.catatan ? ` ${esc(OT.catatan)}` : ''}</li>
    <li>${r.penyesuaian && r.penyesuaian.kompensasi.masukLaba.length ? `Kompensasi barang hilang dihitung bersih (ganti rugi dikurangi modal barang yang hilang): ${rp(r.penyesuaian.kompensasi.bersih)}. Penyesuaian lain dari platform tidak ditambahkan ke laba.` : `Kompensasi dari platform${r.adjustments ? ` (${rp(r.adjustments)})` : ''} tidak ditambahkan ke laba.`} Pajak penghasilan belum diperhitungkan.</li>
    ${r.ready && r.pemasukanLain && r.pemasukanLain.total > 0 ? `<li>Pemasukan di luar marketplace ${rp(r.pemasukanLain.total)} diisi sendiri oleh penjual (${esc(r.pemasukanLain.rincian.map((x) => x.label || 'tanpa keterangan').join(', '))}) dan tidak diperiksa dari laporan marketplace; angka ini hanya membentuk "Laba setelah isian Anda", tidak mengubah laba utama.</li>` : ''}
    <li>Laporan ini adalah estimasi untuk pengambilan keputusan usaha, bukan laporan keuangan yang diaudit.</li>
  </ul>
  ${foot}
</section>`;
  }
  /**
   * Metrik laba bulanan untuk kartu dashboard dan sampul PDF (aturan yang sama di keduanya). Rata-rata per bulan hanya
   * bila data mencakup minimal satu bulan (monthsSpan ≥ 1); di bawah itu angka rata-rata adalah ekstrapolasi, jadi yang
   * dipakai laba periode data dari engine. Tidak ada rumus baru: nilai dari engine, atau laba dari data tersedia ÷ bulan
   * data (cara lama dashboard) bila biaya operasional diisi.
   * @returns {{jenis: 'belum'|'rata'|'periode', label: string, nilai: number, dasar: 'laba_dari_data_tersedia'|'laba_setelah_modal'}}
   */
  /**
   * P11: transaksi yang isinya berbeda antar Laporan Penghasilan ditahan oleh engine dari SEMUA total. Hanya penyajian:
   * jumlahnya dari metadata engine; nilainya belum diketahui (bukan Rp0), jadi total yang tampil belum lengkap.
   * @returns {{n: number, teks: string}}
   */
  /** Kebocoran untung (Langkah 3, KAMUS A.22). PDF hanya untuk Pro, jadi semua tindakan ditampilkan. */
  function kebocoran(r) {
    const k = r.kebocoran;
    if (!r.ready || !k || (k.kerugian.total <= 0 && k.potensi.total <= 0)) return '';
    const T = (t) => (t.jenis === 'naikkan_ke_impas' ? `Naikkan harga ke ${rp(t.ke)} (harga impas; sekarang rata-rata ${rp(t.dari)})`
      : t.jenis === 'naikkan_ke_target' ? `Naikkan harga ke ${rp(t.ke)} (harga target; sekarang rata-rata ${rp(t.dari)})` : 'Tinjau harga dan modal, atau hentikan penjualan yang rugi');
    return `<h3>Kebocoran untung</h3>
  <p class="rlead">Hilang dari ${k.kerugian.produk.length.toLocaleString('id-ID')} produk rugi: <b class="neg">${k.kerugian.total > 0 ? rp(-k.kerugian.total) : rp(0)}</b>. Potensi tambahan bila ${k.potensi.produk.length.toLocaleString('id-ID')} produk tipis mencapai target margin ${pc(k.target, 0)}: <b>${rp(k.potensi.total)}</b> (perkiraan).${k.voucher && k.voucher.penjual > 0 ? ` Voucher dari kantong toko di Shopee ${rp(k.voucher.penjual)}, sudah termasuk dalam laba.` : ''}</p>
  ${k.tindakan.length ? `<table class="rtable rsmall"><thead><tr><th>Produk</th><th>Tindakan</th><th>Perkiraan dampak</th></tr></thead>
    <tbody>${k.tindakan.map((t) => `<tr><td><i class="rsw" style="background:${COL[t.platform]}"></i>${esc(t.name.slice(0, 60))}</td><td>${esc(T(t))}</td><td><b>+${rp(t.dampak)}</b></td></tr>`).join('')}</tbody></table>
  <p class="rnote">Perkiraan: jumlah terjual dan persen potongan marketplace dianggap tetap sama. Hanya dari produk yang modalnya diketahui${k.belumDinilai.produk ? `; ${k.belumDinilai.produk.toLocaleString('id-ID')} produk belum dinilai karena modalnya belum diisi` : ''}.</p>` : ''}`;
  }
  function ditahan(r) {
    const K = r.kepastian || {}, why = (K.laba && K.laba.alasanTidakFinal) || [];
    if (!why.includes('konflik_antar_laporan')) return { n: 0, teks: '' };
    const g = K.gabungan || {};
    const n = ['shopee', 'tiktok'].reduce((a, k) => a + ((g[k] || {}).pesananDitahan || 0) + ((g[k] || {}).penyesuaianDitahan || 0), 0);
    return { n, teks: `Total belum lengkap. Sebagian transaksi ditahan karena terdapat perbedaan data antar laporan. (${n.toLocaleString('id-ID')} transaksi; nilainya belum diketahui dan tidak dihitung sebagai Rp0.)` };
  }
  /**
   * P13: transaksi yang identitasnya belum dapat dipastikan TETAP dihitung oleh engine (keputusan pemilik 20 Okt 2026:
   * tidak dihapus, tidak dipilih salah satu versi). Total yang memuatnya perlu diverifikasi. Hanya penyajian.
   * @returns {{n: number, teks: string}}
   */
  function ambigu(r) {
    const K = r.kepastian || {}, why = (K.laba && K.laba.alasanTidakFinal) || [];
    if (!why.includes('identitas_transaksi_belum_pasti')) return { n: 0, teks: '' };
    const g = K.gabungan || {};
    const n = ['shopee', 'tiktok'].reduce((a, k) => a + ((g[k] || {}).identitasBelumPasti || 0), 0);
    return { n, teks: `Total perlu diverifikasi. Ada transaksi dengan identitas yang belum dapat dipastikan dan mungkin tercatat lebih dari sekali. (${n.toLocaleString('id-ID')} transaksi.)` };
  }
  /** Gabungan peringatan total (ditahan dan/atau ambigu) untuk dashboard, PDF, dan Excel. */
  function peringatanTotal(r) {
    const d = ditahan(r), a = ambigu(r);
    return { ditahan: d, ambigu: a, ada: !!(d.n || a.n), teks: [d.teks, a.teks].filter(Boolean).join(' '),
      singkat: [d.n ? 'belum lengkap' : '', a.n ? 'perlu diverifikasi' : ''].filter(Boolean).join(', ') };
  }
  /**
   * A.26: label laba utama dan catatan biaya operasional yang TIDAK dibebankan ke tampilan ini (angka dari engine).
   * Satu marketplace dipilih → biaya bersama toko tidak dikurangkan, jadi angka utama bukan "laba dari data tersedia".
   */
  function opexTampil(r) {
    const b = r.opexBagian || { bersamaTidakDibebankan: 0, khususTidakDibebankan: {}, khusus: {}, semuaMarketplace: true };
    const bersama = b.bersamaTidakDibebankan > 0;
    const khususLain = ['shopee', 'tiktok'].filter((k) => (b.khususTidakDibebankan || {})[k] > 0);
    const khususDipakai = ['shopee', 'tiktok'].filter((k) => r.has && r.has[k] && (b.khusus || {})[k] > 0);
    const label = !bersama ? 'Laba dari data tersedia' : r.fixedMonthly > 0 ? 'Laba sebelum biaya bersama' : 'Laba sebelum biaya operasional';
    const catatan = [
      bersama ? `Biaya operasional bersama ${rp(b.bersamaTidakDibebankan)}/bulan belum dikurangkan karena tidak dibebankan ke satu marketplace. Pilih "Semua" di bagian atas untuk melihat laba setelah seluruh biaya.` : '',
      ...khususLain.map((k) => `Biaya khusus ${PN[k]} ${rp(b.khususTidakDibebankan[k])}/bulan tidak dihitung karena data ${PN[k]} tidak termasuk dalam perhitungan ini.`),
    ].filter(Boolean).join(' ');
    // Keterangan baris biaya operasional: "khusus TikTok Shop" bila hanya biaya khusus yang dibebankan.
    const asal = !b.semuaMarketplace && khususDipakai.length ? `khusus ${khususDipakai.map((k) => PN[k]).join(' dan ')}` : 'yang Anda isi';
    return { label, catatan, bersama, asal };
  }
  function labaBulanan(r) {
    const opex = r.fixedMonthly > 0, dasar = opex ? 'laba_dari_data_tersedia' : 'laba_setelah_modal';
    const periode = opex ? r.netProfit : r.totalMargin;
    if (!r.ready || !ok(periode)) return { jenis: 'belum', label: 'Rata-rata per bulan', nilai: NaN, dasar };
    if (r.monthsSpan >= 1) return { jenis: 'rata', label: 'Rata-rata per bulan', nilai: opex ? r.netProfit / r.monthsSpan : r.perMonth, dasar };
    return { jenis: 'periode', label: 'Laba periode data', nilai: periode, dasar };
  }

  return { html, labaBulanan, opexTampil, ditahan, ambigu, peringatanTotal };
})();
if (typeof module !== 'undefined') module.exports = CekReport;
