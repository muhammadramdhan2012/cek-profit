/* Cek Profit — aplikasi.
 * Bergantung pada: CEK_CONFIG, XLSX (vendor), Engine, CekDemo, CekLicense, CekCloud, CekReport.
 *
 * Susunan file:
 *   1. utilitas & penyimpanan      5. tampilan per halaman (ringkasan, produk, biaya, retur, simulator, riwayat, data)
 *   2. status & akun                6. dialog (upgrade, simpan riwayat)
 *   3. hitung                       7. ekspor & laporan PDF
 *   4. kerangka (menu, judul)       8. event & mulai
 */
(() => {
  /* ================= 1. utilitas & penyimpanan ================= */
  const C = window.CEK_CONFIG || {};
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ok = (v) => typeof v === 'number' && isFinite(v);
  const fmt = (v) => (ok(v) ? (Math.round(v) < 0 ? '−Rp' : 'Rp') + Math.abs(Math.round(v)).toLocaleString('id-ID') : '—');
  const fmtShort = (v) => { if (!ok(v)) return '—'; const a = Math.abs(v), s = v < 0 ? '−' : ''; if (a >= 1e9) return `${s}${(a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`; if (a >= 1e6) return `${s}${(a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`; if (a >= 1e3) return `${s}${Math.round(a / 1e3)} rb`; return `${s}${Math.round(a)}`; };
  const pct = (v, d = 1) => (ok(v) ? `${(Math.abs(v) < 0.0005 ? 0 : v * 100).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d })}%` : '—');
  const num = (n) => (ok(n) ? Math.round(n).toLocaleString('id-ID') : '—');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MONTHS_L = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const monthLabel = (k) => { const [y, mm] = k.split('-'); return `${MONTHS[+mm - 1]} ${y.slice(2)}`; };
  // Status laba per bulan dari metadata engine: kosong (tanpa transaksi), tidak_diketahui (tanpa penjualan bermodal:
  // margin 0 di objek BUKAN laba Rp0), sebagian, lengkap. UI tidak menghitung angka baru.
  const mStat = (t) => (!t || !t.orders ? 'kosong' : t.statusHpp || 'lengkap');
  const mKnown = (t) => { const x = mStat(t); return x === 'sebagian' || x === 'lengkap'; };
  /** Sel laba bulanan (HTML). ready = r.ready. */
  const mLaba = (ready, t, v) => {
    const x = mStat(t);
    if (!ready || x === 'kosong') return '<span class="faint">—</span>';
    if (x === 'tidak_diketahui') return '<span class="unk">Belum diketahui</span>';
    return `<span class="${v < 0 ? 'neg' : ''}">${fmt(v)}</span>${x === 'sebagian' ? '<span class="faint tiny"> (modal sebagian)</span>' : ''}`;
  };
  const monthLong = (k) => { const [y, mm] = k.split('-'); return `${MONTHS_L[+mm - 1]} ${y}`; };
  const tgl = (d) => { if (!d) return '—'; const [y, m, dd] = d.slice(0, 10).split('-'); return `${+dd} ${MONTHS[+m - 1]} ${y}`; };
  const PNAME = { shopee: 'Shopee', tiktok: 'TikTok Shop' };
  const KIND = {
    shopee_income: ['shopee', 'Shopee, laporan penghasilan'], shopee_return: ['shopee', 'Shopee, retur'], shopee_orders: ['shopee', 'Shopee, export pesanan'],
    tiktok_income: ['tiktok', 'TikTok, laporan penghasilan'], tiktok_return: ['tiktok', 'TikTok, retur'], tiktok_orders: ['tiktok', 'TikTok, export pesanan'],
    modal_template: ['modal', 'Template modal'], shopee_balance: ['', 'Shopee, saldo penjual'], unknown: ['bad', 'Belum dikenali'],
  };
  // Export pesanan Shopee/TikTok: parser belum diuji dengan semua format file asli (CLAUDE.md §2.5).
  // Pembayaran Pro manual hanya bisa diselesaikan bila kontak WhatsApp sudah diisi (config.js).
  const PAY_READY = !!C.whatsapp;
  const BETA_NOTE = 'Format export marketplace dapat berubah. Hasil pencocokan ditandai bila belum dapat diverifikasi.';
  const track = (e) => { try { window.cekTrack && window.cekTrack(e); } catch (err) { /* abaikan */ } };
  /* Pengumuman: #toast selalu ada di halaman sebagai area status (role=status). Isi dikosongkan dulu lalu diisi,
   * agar pesan yang sama tetap dibacakan pembaca layar; tampilannya hanya dimunculkan/disembunyikan lewat kelas. */
  const toast = (msg) => {
    const t = $('#toast');
    clearTimeout(toast.t); clearTimeout(toast.c);
    t.textContent = '';
    toast.c = setTimeout(() => { t.textContent = msg; t.classList.add('show'); }, 40);
    toast.t = setTimeout(() => { t.classList.remove('show'); toast.c = setTimeout(() => { t.textContent = ''; }, 300); }, 3640);
  };
  const ICON = {
    riwayat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    ringkasan: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>',
    produk: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
    biaya: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
    retur: '<path d="M9 14l-5-5 5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-4"/>',
    pajak: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 14l6-6"/><circle cx="9.5" cy="8.5" r="1"/><circle cx="14.5" cy="13.5" r="1"/>',
    simulator: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    riwayat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    data: '<path d="M12 15V3M7 8l5-5 5 5"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
    laba: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    laporan: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    modal: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    pengaturan: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    lainnya: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    unduh: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  };
  /** Ikon kecil kartu angka (hiasan). */
  const KPI_IC = {
    sales: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    modal: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/>',
    fees: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  };
  const kpiIc = (k) => (KPI_IC[k] ? `<span class="m-ic m-ic-${k}" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${KPI_IC[k]}</svg></span>` : '');
  const svg = (k, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } },
  };
  const KEYS = { settings: 'cekprofit.v3', profile: 'cekprofit.profile', license: 'cekprofit.license', cases: 'cekprofit.cases', done: 'cekprofit.done', pricelist: 'cekprofit.pricelist' };
  const DEFAULTS = { modalMode: 'produk', catalog: [], fallbackPct: null, mitra: null, coret: 100, periods: [{ start: '', markup: 0, disc: 0 }],
    packing: null, targetMargin: 15, targetProfit: null, fixedCosts: [], pemasukanLain: [],
    sellerType: null, extraCostPct: null, hppList: [], acuanContoh: 100000 };
  function loadSettings() {
    const s = store.get(KEYS.settings, null);
    if (s && Array.isArray(s.periods)) return { ...structuredClone(DEFAULTS), ...s };
    const old = store.get('cekprofit.v2', null);
    if (old && Array.isArray(old.periods)) return { ...structuredClone(DEFAULTS), ...old, modalMode: ok(old.mitra) ? 'acuan' : 'produk' };
    return structuredClone(DEFAULTS);
  }

  /* ================= 2. status & akun ================= */
  let settings = loadSettings();
  let profile = { store: '', owner: '', logo: '', ...store.get(KEYS.profile, {}) };
  // Salinan saat terakhir disimpan/digabung: dasar untuk menandai apa yang berubah (CekSinkron.tandai, perbaikan M2).
  const salin = (x) => JSON.parse(JSON.stringify(x));
  const catKeyOf = CekSinkron.kunciModal(Engine.norm);
  let dasarSettings = salin(settings), dasarProfil = salin(profile);
  /* Price list (Langkah 2a): disimpan di kunci sendiri (bisa besar), bukan di settings. Bentuknya lihat CekPriceList.buatSimpanan;
   * {dihapus:true, diubah} = penanda price list dihapus (agar perangkat lain ikut menghapus). Ringkasannya di settings.priceListInfo. */
  let priceList = store.get(KEYS.pricelist, null);
  let plDraft = null;                                    // file price list yang sedang dipetakan (belum disimpan)
  const plSync = { status: '', sedang: false, timer: null };
  const plAktif = () => (priceList && !priceList.dihapus && Array.isArray(priceList.baris) ? priceList : null);
  let caseState = store.get(KEYS.cases, {});
  let done = store.get(KEYS.done, {});              // {pdf: true, saved: true}
  let files = [];
  /* Data laporan tersimpan di perangkat ini (CekSimpanLokal; keputusan pemilik 27 Nov 2026). Hanya untuk akun;
   * tamu tidak disimpan. versiMesin = hash engine.js: mesin berubah → data lama tidak dipakai (unggah ulang). */
  let dataLokal = null;   // { waktu, n } bila file yang tampil berasal dari / tersimpan di perangkat ini
  const versiMesin = (() => { const el = document.querySelector('script[src*="assets/engine.js"]'); const m = el && /[?&]v=(\w+)/.exec(el.getAttribute('src') || ''); return m ? m[1] : 'dev'; })();
  let gagalSimpanLokal = false, timerLokal = null;
  let demo = false;
  let license = { ok: false };
  let viewName = 'ringkasan';
  const view = { openSec: {}, section: 'unggah', platform: 'all', from: '', to: '', metric: 'margin', q: '', sort: 'margin', showAll: false, onlyCheck: true, costQ: '', costAll: false, compare: null, typeOpen: false, prodFilter: 'all', prodKey: null, platCol: 'total', mp: '', costFilter: 'all' };
  const sim = { listPrice: null, disc: null, cost: null, feePct: null, feeFixed: null, src: null, plat: null, status: 'nonmall', kat: null, opsi: [], afiliasi: 0 };
  let last = null;
  const cloud = CekCloud.init({ url: C.supabaseUrl, key: C.supabaseAnonKey });
  const account = { user: cloud.auth.user(), profile: null, sync: '', reports: null, loading: false, menu: false };

  /** Status resmi dari server (tahap 2, RPC status_akun/status_situs): tanggal server, masa beta, Pro, batas riwayat.
   *  null = belum/tidak tersedia (offline, akun belum aktif, atau SQL tahap 2 belum dijalankan) → aturan lokal di bawah
   *  (tanggal perangkat + config) tetap dipakai, agar website tetap jalan offline. */
  let serverStatus = null;
  // Aturan status Pro, masa beta, kunci tamu, batas paket gratis, dan fitur Pro ada di assets/akses.js (satu tempat untuk
  // semua halaman). Fungsi di bawah hanya membungkusnya dengan keadaan dashboard, agar pemanggil lama tidak perlu diubah.
  /** Hari ini: tanggal server bila ada, selain itu tanggal perangkat (offline/belum dimigrasi). */
  const hariIni = () => CekAkses.hariIni(serverStatus);
  /** Masa beta gratis (keputusan pemilik 1 Nov 2026): tanggal akhir ('' = tidak beta). Server yang memutuskan; config
   *  hanya cadangan bila jawaban server tidak ada atau rusak (D2, 13 Nov 2026). Aturannya: CekAkses.betaSampai. */
  const betaGratis = () => CekAkses.betaSampai({ serverStatus, betaGratisSampai: C.betaGratisSampai, hari: hariIni() });
  async function loadStatus() {
    if (!cloud.enabled) return;
    let st = null;
    try { st = account.user ? await cloud.db.statusAkun() : await cloud.db.statusSitus(); } catch (e) { /* offline / belum dimigrasi */ }
    serverStatus = CekAkses.statusServerSah(st);
    render();
  }
  const proAkun = (p = account.profile) => CekAkses.proAkun(p, hariIni());
  /** Pro yang benar-benar dimiliki (akun/kode), bukan karena masa beta. */
  const proSendiri = () => license.ok || proAkun();
  const isPro = () => demo || proSendiri() || !!betaGratis();
  /** Kunci tamu: lihat CekAkses.KUNCI_TAMU. */
  const perluAkun = (v = viewName) => CekAkses.perluAkun({ demo, cloudEnabled: cloud.enabled, login: !!account.user, halaman: v });
  /** Fitur Pro (PDF, Excel): daftar fiturnya di CekAkses.FITUR. */
  const boleh = (fitur) => CekAkses.boleh({ pro: isPro() }, fitur);
  const BATAS_GRATIS = CekAkses.BATAS_GRATIS;
  const st = () => (demo ? CekDemo.settings() : settings);
  const prof = () => (demo ? CekDemo.profile() : profile);
  const cases = () => (demo ? {} : caseState);
  /* jenis usaha: menentukan cara modal dihitung dan fitur yang tampil */
  const TYPES = {
    reseller: { label: 'Reseller', desc: 'Beli dari pemasok dengan diskon dari harga acuan, misalnya harga sampul buku atau harga katalog.', cost: 'Harga beli', icon: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>' },
    stok: { label: 'Penjual stok sendiri', desc: 'Kulakan atau beli grosir, simpan stok, lalu jual lagi. Harga beli per produk diketahui.', cost: 'Harga beli', icon: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>' },
    produsen: { label: 'Produsen / brand sendiri', desc: 'Membuat produk sendiri: makanan, skincare, konveksi, kerajinan. Modal dihitung dari HPP.', cost: 'HPP', icon: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>' },
    dropship: { label: 'Dropshipper', desc: 'Tidak menyimpan stok. Supplier mengirim langsung ke pembeli atas nama toko Anda.', cost: 'Harga supplier', icon: '<path d="M1 4h13v12H1zM14 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="17.5" cy="18.5" r="2"/>' },
  };
  const typeOf = (s) => (TYPES[s.sellerType] ? s.sellerType : s.modalMode === 'acuan' ? 'reseller' : null);
  /** Pengaturan yang dipakai menghitung: biaya kulakan hanya berlaku untuk penjual stok sendiri. */
  const effective = (s) => ({ ...s, extraCostPct: typeOf(s) === 'stok' ? s.extraCostPct : null, priceList: demo ? null : plAktif() });
  /** Label kategori retur. "Tidak dikirim" berasal dari alasan di marketplace: indikasi, bukan fakta. */
  const catLabel = (cat) => (cat === 'tidak_dikirim' ? 'Terindikasi tidak dikirim (menurut alasan di marketplace)' : Engine.CAT_LABEL[cat]);
  const qi = (key, label = '') => `<button type="button" class="qi" data-info="${key}" aria-label="Penjelasan${label ? ` ${esc(label)}` : ''}" aria-haspopup="dialog">?</button>`;

  const parsedAll = () => (demo ? CekDemo.make().map((wb) => Engine.parseWorkbook(wb)) : files.filter((f) => f.parsed && f.parsed.kind !== 'modal_template').map((f) => f.parsed));

  const save = () => {
    settings = CekSinkron.tandai(dasarSettings, settings, Date.now(), catKeyOf); dasarSettings = salin(settings);
    store.set(KEYS.settings, settings); queueSync();
  };
  const saveProfile = () => {
    profile = CekSinkron.tandaiProfil(dasarProfil, profile, Date.now()); dasarProfil = salin(profile);
    if (!store.set(KEYS.profile, profile)) toast('Logo terlalu besar untuk disimpan di browser ini.');
    queueSync();
  };
  const markDone = (k) => { done[k] = true; store.set(KEYS.done, done); };

  /* sinkron ke akun (debounce). Setiap putaran MEMBACA akun dulu, menggabungkan per modal/kunci ("yang terbaru menang",
   * assets/sinkron.js), lalu mengirim hasil gabungan. Bila membaca gagal, tidak ada yang dikirim dan dicoba lagi nanti,
   * agar isian lebih baru dari perangkat lain tidak tertimpa (perbaikan M2, 13 Nov 2026). */
  const ULANG_MS = 30000;
  let syncTimer = null, sedangSinkron = false, sinkronLagi = false;
  function queueSync(tunda = 1200) {
    if (!account.user || demo) return;
    clearTimeout(syncTimer);
    account.sync = 'Menyimpan…'; renderAccount();
    syncTimer = setTimeout(sinkronAkun, tunda);
  }
  /** Terapkan hasil gabungan ke perangkat. Isian yang dibuat selama menunggu server ikut dipertahankan (waktunya lebih baru). */
  function terapkanGabungan(r) {
    const kini = Date.now();
    settings = { ...structuredClone(DEFAULTS), ...CekSinkron.gabung(settings, r.settings, kini, catKeyOf).settings };
    profile = { store: '', owner: '', logo: '', ...CekSinkron.gabungProfil(profile, r.profile) };
    dasarSettings = salin(settings); dasarProfil = salin(profile);
    store.set(KEYS.settings, settings); store.set(KEYS.profile, profile);
    if (r.kalah) toast(`Modal ${num(r.kalah)} produk diperbarui dengan isian terbaru dari perangkat lain.`);
  }
  function ulangiNanti(pesan) { account.sync = pesan; clearTimeout(syncTimer); syncTimer = setTimeout(sinkronAkun, ULANG_MS); }
  async function sinkronAkun(dataAwal) {
    if (!account.user || demo) return;
    if (sedangSinkron) { sinkronLagi = true; return; }
    sedangSinkron = true;
    try {
      const r = await CekSinkron.sinkronkan({
        baca: dataAwal !== undefined ? async () => dataAwal : () => cloud.db.loadData(),
        kirim: (d) => cloud.db.saveData(d),
        settings, profile, kini: Date.now(), kunci: catKeyOf });
      if (r.settings) {
        const sebelum = JSON.stringify([settings, profile]);
        terapkanGabungan(r);
        if (JSON.stringify([settings, profile]) !== sebelum) render();
      }
      if (r.status === 'terkirim' || r.status === 'sama') {
        account.sync = 'Tersimpan di akun';
        sinkronPriceList();
        try {
          if (account.profile && profile.store && account.profile.store_name !== profile.store) account.profile = await cloud.db.updateProfile({ store_name: profile.store }) || account.profile;
        } catch (e) { /* nama toko di profil akun menyusul pada penyimpanan berikutnya */ }
      } else ulangiNanti(r.status === 'tunda' ? 'Belum tersimpan ke akun, dicoba lagi otomatis' : 'Gagal menyimpan ke akun, dicoba lagi otomatis');
    } catch (e) {
      console.error('Sinkron akun gagal', e);
      ulangiNanti('Gagal menyimpan ke akun, dicoba lagi otomatis');
    } finally { sedangSinkron = false; }
    renderAccount();
    if (sinkronLagi) { sinkronLagi = false; queueSync(); }
  }
  window.addEventListener('online', () => { if (account.user && /dicoba lagi/.test(account.sync)) queueSync(0); });
  /* ---------- keluar akun (M3) ---------- */
  const lokal = () => { try { return localStorage; } catch (e) { return { getItem: () => null, setItem() {}, removeItem() {} }; } };
  const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Semua data toko sudah tersimpan di akun: pengaturan/modal/profil, dan price list bila dipakai. */
  const tersimpanSemua = () => account.sync === 'Tersimpan di akun' && !(plAktif() && plSync.status !== 'akun');
  /** Kirim perubahan yang masih menunggu sebelum bertanya, agar pilihan "hapus data" tidak menghilangkan isian terbaru. */
  async function simpanSebelumKeluar() {
    if (!account.user || demo) return;
    clearTimeout(syncTimer);
    await Promise.race([sinkronAkun(), tunggu(8000)]);
    for (let i = 0; i < 40 && (sedangSinkron || plSync.sedang); i++) await tunggu(200);
  }
  async function tanyaKeluar() {
    await simpanSebelumKeluar();
    const pil = CekSinkron.pilihanKeluar(lokal(), demo ? true : tersimpanSemua());
    if (demo || !pil.tanya) return keluar(false);
    const tx = CekSinkron.teksKeluar(pil), d = dlg();
    d.innerHTML = `${dHead('Keluar dari akun?', esc(tx.saran))}
      <div class="d-body keluar-box"><label class="cek-baris"><input type="checkbox" id="hapus-data" ${pil.centang ? 'checked' : ''}><span>${esc(tx.label)}</span></label>
        ${tx.catatan.map((c) => `<p class="small ${c.jenis === 'warn' ? 'warn' : 'muted'}">${esc(c.teks)}</p>`).join('')}
        <div class="row-gap"><button class="btn primary" type="button" id="keluar-ya">Keluar</button><button class="btn quiet" type="button" data-close>Batal</button></div></div>`;
    if (!d.open) d.showModal();
  }
  async function keluar(hapus) {
    if (dlg().open) dlg().close();
    account.user = null;   // lebih dulu: render yang terpicu saat keluar tidak menulis catatan status sinkron lagi
    await hapusLokal();    // data laporan di perangkat ini selalu dihapus saat keluar (apa pun pilihan "hapus data toko")
    await cloud.auth.signOut();
    if (hapus) {
      CekSinkron.hapusDataToko(lokal());
      try { sessionStorage.setItem('cekprofit.keluar', 'hapus'); } catch (e) { /* abaikan */ }
      location.replace(location.pathname);   // muat ulang: file laporan di memori halaman ikut hilang
      return;
    }
    account.profile = null; account.reports = null;
    toast('Anda sudah keluar.'); render(); loadStatus();
  }
  /** Simpan file laporan yang sedang dipakai ke perangkat ini (hanya akun). Gagal → diberi tahu sekali, tidak diam-diam. */
  async function simpanLokal() {
    if (typeof CekSimpanLokal === 'undefined' || demo || !account.user) return;
    const rec = CekSimpanLokal.bungkus(files, { userId: account.user.id, versiMesin });
    if (!rec) { await CekSimpanLokal.hapus(); dataLokal = null; return; }
    if (await CekSimpanLokal.simpan(rec)) { dataLokal = { waktu: rec.waktu, n: rec.files.length }; gagalSimpanLokal = false; }
    else { dataLokal = null; if (!gagalSimpanLokal) toast('Data laporan tidak bisa disimpan di perangkat ini (penyimpanan penuh atau diblokir browser). Data tetap dipakai sampai halaman ditutup.'); gagalSimpanLokal = true; }
    renderInfoLokal();
  }
  const simpanLokalNanti = () => { clearTimeout(timerLokal); timerLokal = setTimeout(simpanLokal, 400); };
  /** Saat dashboard dibuka / setelah masuk: muat data tersimpan milik akun ini; tanpa akun → hapus. */
  async function muatLokal() {
    if (typeof CekSimpanLokal === 'undefined' || demo) return;
    if (!account.user) { await CekSimpanLokal.hapus(); dataLokal = null; return; }
    if (files.length) { simpanLokalNanti(); return; }   // file baru saja diunggah (mis. sebelum masuk): itu yang disimpan
    const rec = await CekSimpanLokal.muat();
    const b = CekSimpanLokal.buka(rec, { userId: account.user.id, versiMesin });
    if (b.files) {
      files = b.files; dataLokal = { waktu: b.waktu, n: b.files.length };
      render();
      toast('Data laporan terakhir dimuat dari perangkat ini.');
      return;
    }
    if (rec) await CekSimpanLokal.hapus();
    if (b.tolak === 'versi_mesin' || b.tolak === 'format') toast('Website sudah diperbarui. Silakan unggah ulang laporan Anda agar dihitung dengan cara terbaru.');
  }
  async function hapusLokal() {
    if (typeof CekSimpanLokal !== 'undefined') await CekSimpanLokal.hapus();
    dataLokal = null;
  }
  /** Keterangan "tersimpan di perangkat ini" + tombol hapus di halaman Unggah data. */
  function teksInfoLokal() {
    if (!dataLokal || demo) return '';
    const w = new Date(dataLokal.waktu);
    const tgl = isNaN(w) ? '' : `${w.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} pukul ${w.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
    return `<div class="lokal-info" role="status"><p class="small">Data laporan (${num(dataLokal.n)} file) tersimpan di perangkat ini${tgl ? ` sejak ${esc(tgl)}` : ''}, tidak di server. Data terhapus saat Anda keluar.</p>
      <button class="btn sm quiet" type="button" id="hapus-lokal">Hapus dari perangkat ini</button></div>`;
  }
  function renderInfoLokal() { const el = $('#lokal-box'); if (el) el.innerHTML = teksInfoLokal(); }
  /** Simpan price list di browser ini. Gagal (kuota penuh) diberitahukan, bukan diam-diam. */
  function simpanPLLokal() {
    if (priceList === null) { store.del(KEYS.pricelist); return true; }
    if (store.set(KEYS.pricelist, priceList)) return true;
    toast('Price list terlalu besar untuk disimpan di browser ini. Price list tetap dipakai sampai halaman ditutup.');
    return false;
  }
  /** Sinkron price list dengan akun (kolom terpisah). Dipanggil setelah sinkron pengaturan berhasil. */
  async function sinkronPriceList() {
    if (!account.user || demo || plSync.sedang) return;
    plSync.sedang = true; clearTimeout(plSync.timer);
    const r = await CekPriceList.sinkronkan({ lokal: priceList, info: settings.priceListInfo,
      bacaWaktu: () => cloud.db.priceListWaktu(), unduh: () => cloud.db.loadPriceList(), unggah: (x) => cloud.db.savePriceList(x) });
    plSync.sedang = false;
    if (r.status === 'gagal') {
      plSync.status = CekCloud.kolomBelumAda(r.galat) ? 'belum-kolom' : 'belum';
      if (plSync.status === 'belum') plSync.timer = setTimeout(sinkronPriceList, ULANG_MS);
      renderPL(); return;
    }
    plSync.status = plAktif() || r.priceList ? 'akun' : '';
    if (r.status === 'diunduh') {
      priceList = r.priceList; simpanPLLokal();
      toast(r.priceList.dihapus ? 'Price list dihapus dari perangkat lain.' : 'Price list diperbarui dari perangkat lain.');
    }
    if (r.info && JSON.stringify(r.info) !== JSON.stringify(settings.priceListInfo || null)) { settings.priceListInfo = r.info; save(); }
    if (r.status === 'diunduh') render(); else renderPL();
  }
  async function loadAccount() {
    account.user = cloud.auth.user();
    muatLokal();
    if (!account.user) { account.profile = null; renderAccount(); return; }
    account.loading = true; renderAccount();
    try {
      const [p, data] = await Promise.all([cloud.db.profile(), cloud.db.loadData()]);
      account.profile = p;
      if (p && !profile.store && p.store_name) { profile.store = p.store_name; dasarProfil = salin(profile); store.set(KEYS.profile, profile); }
      // Gabungkan isi akun dengan isi perangkat (data yang baru saja dibaca dipakai, tanpa membaca ulang).
      await sinkronAkun(data || null);
    } catch (e) { account.sync = e.message; }
    account.loading = false;
    render();
    loadStatus();
  }

  async function checkLicense(code, quiet) {
    const res = await CekLicense.verify(code, C.publicKey);
    if (res.ok) { license = { ok: true, name: res.name, exp: res.exp, code }; store.set(KEYS.license, code); }
    else license = quiet ? { ok: false } : { ok: false, error: res.reason };
    return res;
  }

  /* ================= 3. hitung ================= */
  function compute() {
    const parsed = parsedAll();
    const hasIncome = parsed.some((p) => p.kind === 'shopee_income' || p.kind === 'tiktok_income');
    if (!hasIncome) { last = null; return null; }
    const s = effective(st());
    const filter = { platforms: view.platform === 'all' ? ['shopee', 'tiktok'] : [view.platform], from: view.from, to: view.to };
    const r = Engine.compute(parsed, s, cases(), filter);
    const all = filter.platforms.length === 2 && !filter.from && !filter.to ? r : Engine.compute(parsed, s, cases());
    last = { r, all, st: s, parsed };
    return last;
  }
  const catKey = (p) => (p.platform === 'tiktok' ? (p.code || p.sku) : (p.sku || p.code)) || '';

  /** Ringkasan kecil untuk riwayat (tanpa data pesanan/pembeli). */
  function snapshot(r) {
    const R = (v) => (ok(v) ? Math.round(v) : null);
    const prods = r.products.filter((p) => ok(p.margin));
    const pick = (arr) => arr.map((p) => ({ name: p.name.slice(0, 80), platform: p.platform, sales: R(p.sales), margin: R(p.margin) }));
    return { v: 1, store: prof().store || '', first: r.first, last: r.last, platforms: ['shopee', 'tiktok'].filter((k) => r.has[k]),
      orders: r.orders, sales: R(r.totalSales), fees: R(r.totalFees), received: R(r.totalReceived), modal: R(r.totalModal), margin: R(r.totalMargin),
      opex: R(r.opex), net: R(r.netProfit), coverage: +r.coverage.toFixed(4), feePct: r.totalSales ? +(-r.totalFees / r.totalSales).toFixed(4) : null,
      months: r.months.map((m) => ({ month: m.month, sales: R(m.total.sales), fees: R(m.total.fees), margin: mKnown(m.total) ? R(m.total.margin) : null, net: mKnown(m.total) ? R(m.total.net) : null, orders: m.total.orders })),
      top: pick([...prods].sort((a, b) => b.margin - a.margin).slice(0, 10)), worst: pick([...prods].sort((a, b) => a.margin - b.margin).slice(0, 5)),
      insights: r.insights.slice(0, 6).map((i) => ({ level: i.level, title: i.title })) };
  }

  /* ================= 4. kerangka ================= */
  const VIEWS = [
    ['ringkasan', 'Ringkasan', 'Laba toko Anda dalam satu nota'],
    ['produk', 'Produk', 'Lihat produk mana yang menghasilkan laba dan mana yang perlu diperbaiki'],
    ['biaya', 'Laba', 'Lihat bagaimana penjualan berubah menjadi laba setelah biaya dan modal yang tercatat'],
    ['retur', 'Retur & refund', 'Barang yang kembali dan yang belum jelas'],
    ['simulator', 'Simulator harga', 'Uji harga dan diskon sebelum dipasang'],
    ['riwayat', 'Laporan & riwayat', 'Unduh laporan, simpan, dan bandingkan periode'],
    ['pajak', 'Pajak Seller', 'Simulasi PPh marketplace dan surat pernyataan PMK 37/2025'],
    ['data', 'Data & pengaturan', 'Unggah laporan, isi modal, dan atur biaya'],
  ];
  /* Menu: label untuk seller → tampilan yang sudah ada. "Unggah data", "Modal & HPP", dan "Pengaturan" adalah
   * bagian dari tampilan Data yang sama (tidak ada halaman baru); menu membawa ke bagiannya. */
  const NAV = [
    ['Utama', [['ringkasan', 'Ringkasan', 'ringkasan'], ['laba', 'Laba', 'biaya'], ['produk', 'Produk', 'produk'], ['retur', 'Retur & refund', 'retur'], ['simulator', 'Simulator harga', 'simulator']]],
    ['Data & laporan', [['laporan', 'Laporan & riwayat', 'riwayat'], ['data', 'Unggah data', 'data', 'unggah'], ['modal', 'Modal & HPP', 'data', 'modal']]],
    ['Lainnya', [['pajak', 'Pajak Seller', 'pajak'], ['pengaturan', 'Pengaturan', 'data', 'pengaturan']]],
  ];
  /* Pajak Seller (Batch 4): aktif hanya bila CEK_CONFIG.pajakSeller === true (atau localhost untuk pengembangan). false: menu & rute tertutup. */
  const pajakAktif = () => (window.CEK_CONFIG || {}).pajakSeller === true || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const navTampil = (i) => i[0] !== 'pajak' || pajakAktif();
  const BOTTOM = ['ringkasan', 'laba', 'produk', 'retur'];
  const SHORT = { retur: 'Retur' };
  const navItems = () => NAV.flatMap(([, items]) => items).filter(navTampil);
  const isActive = ([, , v, section]) => viewName === v && (v !== 'data' || (view.section || 'unggah') === section);
  function navButton(item, cls = '') {
    const [k, label, v, section] = item;
    const r = last && last.r;
    const open = r ? r.cases.filter((c) => c.state === 'belum').length : 0;
    const count = k === 'produk' && r ? `<span class="count">${num(r.products.length)}</span>`
      : k === 'retur' && open ? `<span class="count attn" title="${open} kasus belum dicek">${num(open)}</span>`
        : k === 'data' && !demo && !files.length ? '<span class="count attn">mulai</span>' : '';
    // Bilah bawah HP memakai label pendek; nama lengkap tetap tersedia untuk pembaca layar.
    const shortLbl = cls === 'bn' && SHORT[k] ? SHORT[k] : label;
    return `<button type="button" class="${cls}" data-go="${v}" ${section ? `data-section="${section}"` : ''} ${isActive(item) ? 'aria-current="page"' : ''} ${shortLbl !== label ? `aria-label="${label}"` : ''}>${svg(k)}<span class="lbl">${shortLbl}</span>${count}${perluAkun(v) ? KUNCI_IC : ''}</button>`;
  }
  const KUNCI_IC = '<svg class="nav-lock" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
  function renderNav() {
    // Menu hanya ditulis ulang bila isinya berubah, agar animasi penanda aktif tidak berulang di setiap ketikan.
    const side = NAV.map(([group, items]) => `<div class="nav-group" role="group" aria-label="${group}"><span class="nav-label" aria-hidden="true">${group}</span>${items.filter(navTampil).map((i) => navButton(i)).join('')}</div>`).join('');
    if (renderNav.side !== side) { $('#nav').innerHTML = side; renderNav.side = side; }
    // Bilah bawah (HP): 4 menu utama + "Lainnya" untuk sisanya, sehingga tidak ada menu tersembunyi tanpa penanda.
    const more = navItems().filter((i) => !BOTTOM.includes(i[0]));
    const moreActive = more.some(isActive);
    const bottom = BOTTOM.map((k) => navButton(navItems().find((i) => i[0] === k), 'bn')).join('')
      + `<button type="button" class="bn" data-sheet="more" aria-haspopup="dialog" ${moreActive ? 'aria-current="page"' : ''}>${svg('lainnya')}<span class="lbl">Lainnya</span></button>`;
    if (renderNav.bottom !== bottom) { $('#bnav').innerHTML = bottom; renderNav.bottom = bottom; }
  }
  const initials = (s) => (s || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  function renderAccount() {
    const p = account.profile, u = account.user;
    // Catatan untuk halaman Akun (pertanyaan saat keluar): '1' = semua data toko sudah tersimpan di akun.
    if (u && !demo) { try { localStorage.setItem(CekSinkron.STATUS_KEY, tersimpanSemua() ? '1' : '0'); } catch (e) { /* abaikan */ } }
    const pro = isPro();
    const planText = demo ? 'Mode contoh' : proAkun(p) ? `Pro sampai ${tgl(p.pro_until)}` : license.ok ? `Pro (kode)${license.exp ? ` sampai ${tgl(license.exp)}` : ''}` : betaGratis() ? `Beta gratis sampai ${tgl(betaGratis())}` : 'Paket gratis';
    const beta = !demo && !proSendiri() && betaGratis();
    $('#plan-box').innerHTML = beta ? `<button class="plan-pro plan-beta" type="button" data-upgrade aria-label="Masa beta gratis sampai ${tgl(beta)}. Lihat keterangan"><span class="badge pro">BETA</span><span>${cloud.enabled && !account.user ? 'Dengan akun gratis: semua fitur' : 'Gratis semua fitur'} sampai ${tgl(beta)}</span></button>`
      : pro ? `<div class="plan-pro"><span class="badge pro">PRO</span><span>${demo ? 'Mode contoh: semua fitur terbuka' : 'Semua fitur Pro aktif'}</span></div>` : `<button class="upsell-sm" type="button" data-upgrade aria-label="Lihat paket Cek Untung Pro" title="Laporan PDF, analisis semua produk, dan saran harga"><span class="badge pro">PRO</span><span class="us-t">Cek Untung Pro</span><span class="us-go" aria-hidden="true">Lihat →</span></button>`;
    if (!cloud.enabled) {
      $('#account-box').innerHTML = `<div class="acct-box"><div class="avatar" style="background:var(--surface-3);color:var(--ink-2)">${svg('data', 16)}</div><div class="who"><b>${planText}</b><span>Tersimpan di browser ini</span></div></div>`;
      $('#account-sm').innerHTML = pro ? '<span class="badge pro">PRO</span>' : '<button class="btn sm" type="button" data-upgrade>Pro</button>';
      return;
    }
    if (!u) {
      $('#account-box').innerHTML = `<div class="acct-cta" title="Simpan modal produk dan riwayat di akun agar bisa dibuka dari perangkat lain."><div class="row-actions"><a class="btn sm primary" href="akun.html?mode=daftar&next=dashboard.html">Daftar gratis</a><a class="btn sm" href="akun.html?next=dashboard.html">Masuk</a></div></div>`;
      $('#account-sm').innerHTML = '<a class="btn sm" href="akun.html?next=dashboard.html">Masuk</a>';
      return;
    }
    const name = (p && p.full_name) || u.email;
    $('#account-box').innerHTML = `<div class="menu">${account.menu ? `<div class="menu-pop" role="menu"><a href="akun.html" role="menuitem">Akun dan profil</a>${!pro ? '<button type="button" data-upgrade role="menuitem">Upgrade ke Pro</button>' : ''}${p && p.is_admin ? '<a href="admin.html" role="menuitem">Halaman admin</a>' : ''}<button type="button" id="logout" role="menuitem">Keluar</button></div>` : ''}
      <button class="acct-box btn quiet" type="button" id="acct-toggle" aria-expanded="${account.menu}" style="width:100%;justify-content:flex-start;padding:8px"><span class="avatar">${esc(initials(name))}</span>
      <span class="who"><b>${esc(name)}</b><span>${account.loading ? 'Memuat akun…' : esc(account.sync && account.sync !== 'Tersimpan di akun' ? account.sync : planText)}</span></span></button></div>`;
    $('#account-sm').innerHTML = `<a href="akun.html" class="avatar" style="width:30px;height:30px;font-size:12px;text-decoration:none" aria-label="Akun">${esc(initials(name))}</a>`;
  }
  const LOGO = '<svg class="logo" width="26" height="26" viewBox="0 0 16 16" aria-hidden="true"><rect class="lg-bg" width="16" height="16" rx="4.5" fill="var(--accent)"/><rect class="lg-b" x="3" y="9" width="2" height="4" rx="1" fill="var(--accent-ink)" opacity=".62"/><rect class="lg-b" x="7" y="7" width="2" height="6" rx="1" fill="var(--accent-ink)" opacity=".85"/><rect class="lg-b" x="11" y="5" width="2" height="8" rx="1" fill="var(--accent-ink)"/><circle class="lg-d" cx="12.6" cy="2.9" r="1.5" fill="var(--mark)"/></svg>';
  /** Kontrol filter & unduhan. Dipakai di bilah atas (desktop) dan di lembar Filter (HP); di lembar memakai
   *  data-filter/data-act agar id tidak ganda. */
  function topControls(r, inSheet) {
    const pro = isPro();
    const filters = !['data', 'riwayat', 'simulator', 'pajak'].includes(viewName) && r;
    const canExport = r && !['data', 'simulator', 'pajak'].includes(viewName);
    const monthOpts = (sel, label) => `<option value="">${label}</option>` + r.allMonths.map((m) => `<option value="${m}" ${m === sel ? 'selected' : ''}>${monthLabel(m)}</option>`).join('');
    const sel = (k, label, cur) => `<select class="compact" ${inSheet ? `data-filter="${k}"` : `id="${k}"`} aria-label="${label}">${monthOpts(cur, k === 'from' ? 'Dari awal' : 'Sampai akhir')}</select>`;
    const seg = r && r.available.shopee && r.available.tiktok ? `<div class="seg" role="group" aria-label="Marketplace">${[['all', 'Semua'], ['shopee', 'Shopee'], ['tiktok', 'TikTok']].map(([k, l]) => `<button type="button" data-platform="${k}" aria-pressed="${view.platform === k}">${l}</button>`).join('')}</div>` : '';
    const badge = pro ? '' : ' <span class="badge pro">PRO</span>';
    const act = (id, label, extra = '') => (inSheet ? `<button class="btn ${extra}" type="button" data-act="${id}">${label}</button>` : `<button type="button" role="menuitem" id="${id}">${label}</button>`);
    const actions = [act('pdf', `Laporan PDF${badge}`, 'primary'), act('export', `Excel${badge}`), act('save-hist', 'Simpan ke riwayat')];
    if (inSheet) {
      return `${filters ? `<div class="sheet-sec"><span class="sheet-k">Marketplace</span>${seg || '<span class="small faint">Hanya satu marketplace di data ini</span>'}</div>
        <div class="sheet-sec"><span class="sheet-k">Periode (bulan pesanan)</span><div class="sheet-row">${sel('from', 'Dari bulan', view.from)}${sel('to', 'Sampai bulan', view.to)}</div></div>` : ''}
        ${canExport ? `<div class="sheet-sec"><span class="sheet-k">Unduh dan simpan</span><div class="sheet-actions">${actions.join('')}</div></div>` : ''}`;
    }
    return { filters: filters ? `${seg}<div class="period-pick">${sel('from', 'Dari bulan', view.from)}<span class="faint" aria-hidden="true">–</span>${sel('to', 'Sampai bulan', view.to)}</div>` : '',
      download: canExport ? `<details class="dd"><summary class="btn sm">${svg('unduh', 16)}<span>Unduh</span></summary><div class="dd-menu" role="menu">${actions.join('')}</div></details>` : '',
      any: !!(filters || canExport) };
  }
  // Tampilan Data berisi tiga bagian; judul bilah atas mengikuti bagian yang dipilih dari menu.
  const DATA_SEC = { unggah: ['Unggah data', 'Unggah laporan marketplace dan periksa file yang terbaca'], modal: ['Modal & HPP', 'Isi harga beli atau HPP agar laba bisa dihitung'], pengaturan: ['Pengaturan opsional', 'Biaya tambahan, target bisnis, dan identitas laporan PDF'] };
  function renderTop() {
    const base = VIEWS.find((v) => v[0] === viewName);
    const meta = viewName === 'data' ? [base[0], ...(DATA_SEC[view.section] || DATA_SEC.unggah)] : base;
    const r = last && last.r;
    let sub = r ? `${demo ? 'Data contoh, ' : ''}${prof().store ? `${esc(prof().store)}, ` : ''}${tgl(r.first)} sampai ${tgl(r.last)}` : meta[2];
    let short = r ? `${tgl(r.first)} – ${tgl(r.last)}${view.platform !== 'all' ? `, ${PNAME[view.platform]}` : ''}${view.from || view.to ? ', difilter' : ''}` : meta[2];
    // Pajak Seller memakai tahun pajak yang dipilih, bukan rentang tanggal laporan (filter dashboard tidak berubah).
    if (viewName === 'pajak') { sub = `Tahun Pajak ${pajak.tahun}`; short = sub; }
    const c = topControls(r, false);
    const extra = viewName === 'data' && !demo && !files.length ? '<button class="btn sm" type="button" data-demo>Lihat dengan data contoh</button>'
      : viewName === 'data' && demo ? '<button class="btn sm" type="button" id="exit-demo">Keluar dari mode contoh</button>' : '';
    $('#main-top').innerHTML = `<div class="top-title"><a class="m-brand" href="./" aria-label="Cek Untung, halaman depan">${LOGO}</a>
        <div class="top-text"><h1>${meta[1]}</h1><p class="sub"><span class="sub-long">${sub}</span><span class="sub-short">${short}</span></p></div></div>
      <div class="top-tools">${c.filters}${c.filters && c.download ? '<span class="divider" aria-hidden="true"></span>' : ''}${c.download}</div>
      ${extra ? `<div class="top-extra">${extra}</div>` : ''}
      ${c.any ? `<button class="btn sm top-sheet-btn" type="button" data-sheet="filter" aria-haspopup="dialog">${svg('filter', 16)}<span>Filter & unduh</span></button>` : ''}`;
  }

  /* ---------- lembar bawah (HP): "Lainnya" dan "Filter & unduh" ---------- */
  let sheetKind = null;
  function renderSheet() {
    const d = $('#sheet');
    if (!d || !sheetKind) return;
    const r = last && last.r;
    const head = (t) => `<div class="d-head"><h2 id="sheet-t">${t}</h2><button class="x" type="button" data-sheet-close aria-label="Tutup">×</button></div>`;
    if (sheetKind === 'kepastian') {
      if (!r) { d.innerHTML = `${head('Kepastian Profit')}<div class="d-body"><p class="small muted">Belum ada data.</p></div>`; return; }
      const items = certaintyItems(r), why = r.kepastian.laba.alasanTidakFinal;
      d.innerHTML = `${head('Kepastian Profit')}<div class="d-body">
        <div class="kd-state">${r.kepastian.laba.final ? '<span class="status verified">Final</span>' : '<span class="status pending">Belum final</span>'}
          <p class="small muted">${r.kepastian.laba.final ? 'Semua syarat kepastian terpenuhi.' : 'Laba ditampilkan dari data yang tersedia. Hal di bawah ini membuatnya belum final.'}</p></div>
        <dl class="kd-def">
          <div><dt>Cakupan</dt><dd>${r.ready ? `${pct(r.coverage, 0)} penjualan masuk dalam perhitungan laba.` : 'Belum ada penjualan yang bisa dihitung labanya.'} Ini bukan tingkat akurasi.</dd></div>
          <div><dt>Kualitas dasar perhitungan</dt><dd>${covParts(r).filter((p) => p.v > 0).map((p) => `${p.label} ${pct(p.share)}`).join(', ') || '—'}.${covCaveat(r.kepastian.cakupan)}</dd></div>
        </dl>
        <ul class="attn-list kd-list">${items.map(attnItem).join('')}
          ${why.includes('periode_belum_divalidasi') ? `<li class="attn-item info"><span class="status estimate" aria-hidden="true"></span><div class="attn-body"><b>Periode laporan tidak terbaca</b><p>Rentang tanggal resmi di laporan tidak ditemukan, jadi kelengkapan bulan belum bisa dipastikan. Unduh ulang laporan dari Seller Centre tanpa diubah.</p></div><div class="attn-cta">${ctaBtn({ label: 'Lihat file', go: 'data', section: 'unggah' })}</div></li>` : ''}</ul>
          ${why.includes('bulan_belum_lengkap') ? `<li class="attn-item info"><span class="status estimate" aria-hidden="true"></span><div class="attn-body"><b>Bulan belum lengkap: ${r.kepastian.bulan.belumLengkap.map(monthLong).join(', ')}</b><p>Dana sebagian pesanan di akhir bulan baru cair setelah periode laporan. Unggah laporan yang mencakup sampai 14 hari setelah akhir bulan tersebut. Bulan ini tidak dipakai untuk perbandingan.</p></div></li>` : ''}
          ${why.includes('syarat_final_belum_ditetapkan') ? `<li class="attn-item info"><span class="status estimate" aria-hidden="true"></span><div class="attn-body"><b>Biaya di luar laporan belum bisa dipastikan</b><p>Biaya seperti iklan di luar laporan, packing, dan biaya operasional tidak tercatat di laporan marketplace, jadi laba belum disebut final.</p></div></li>` : ''}
        <p class="tiny faint">Profit Confidence menunjukkan seberapa kuat dan lengkap data di balik laba, bukan peluang angka laba benar. Cakupan dan kualitas ditampilkan terpisah; tidak digabung menjadi satu skor.</p></div>`;
      return;
    }
    if (sheetKind === 'produk') { d.innerHTML = productSheet(r); return; }
    if (sheetKind === 'catat') { d.innerHTML = catatSheet(); return; }
    if (sheetKind === 'filter') {
      d.innerHTML = `${head('Filter & unduh')}<div class="d-body">${topControls(r, true) || '<p class="small muted">Belum ada data untuk difilter.</p>'}</div>`;
    } else {
      const items = navItems().filter((i) => !BOTTOM.includes(i[0]));
      d.innerHTML = `${head('Menu lainnya')}<div class="d-body">
        <div class="sheet-nav">${items.map((i) => navButton(i, 'sheet-item')).join('')}</div>
        <div class="sheet-sec"><span class="sheet-k">Akun</span>${accountSheet()}</div>
        <div class="sheet-sec sheet-inline"><span class="sheet-k">Bantuan</span><button class="btn sm" type="button" data-masukan>Kirim masukan</button></div>
        <div class="sheet-sec sheet-inline"><span class="sheet-k">Tampilan</span><span data-theme-toggle></span></div></div>`;
      if (window.CekTheme) window.CekTheme.mount();
    }
  }
  function openSheet(kind) {
    sheetKind = kind;
    const d = $('#sheet');
    d.classList.toggle('drawer', kind === 'kepastian' || kind === 'produk' || kind === 'catat');   // desktop: laci kanan; HP: lembar bawah
    renderSheet();
    if (!d.open) d.showModal();
  }
  /** Tombol sedang memproses: nonaktif + spinner (teks tetap terbaca pembaca layar). */
  const busy = (b, on) => { b.disabled = on; b.classList.toggle('is-loading', on); if (on) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); };
  function openProduct(key) {
    view.prodKey = key;
    document.querySelectorAll('tr[data-prod]').forEach((tr) => tr.classList.toggle('is-selected', tr.dataset.prod === key));
    openSheet('produk');
  }
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Tutup lembar dengan animasi singkat (langsung bila pengguna memilih kurangi gerakan). */
  function closeSheet() {
    const d = $('#sheet');
    if (!d || !d.open) return;
    if (reducedMotion()) { d.close(); return; }
    d.classList.add('closing');
    setTimeout(() => { d.classList.remove('closing'); d.close(); }, 160);
  }
  /** Ringkasan akun untuk lembar "Lainnya" (di HP menu samping tidak tampil). */
  function accountSheet() {
    const p = account.profile, u = account.user, pro = isPro();
    const plan = demo ? 'Mode contoh' : proAkun(p) ? `Pro sampai ${tgl(p.pro_until)}` : license.ok ? 'Pro (kode akses)' : betaGratis() ? `Beta gratis sampai ${tgl(betaGratis())}` : 'Paket gratis';
    const up = pro ? '' : '<button class="btn sm" type="button" data-upgrade>Lihat paket Pro</button>';
    if (!cloud.enabled) return `<div class="sheet-acct"><span class="small">${plan}. Tersimpan di browser ini.</span>${up}</div>`;
    if (!u) return `<div class="sheet-acct"><a class="btn sm primary" href="akun.html?mode=daftar&next=dashboard.html">Daftar gratis</a><a class="btn sm" href="akun.html?next=dashboard.html">Masuk</a>${up}</div>`;
    const name = (p && p.full_name) || u.email;
    return `<div class="sheet-acct"><span class="avatar">${esc(initials(name))}</span><span class="who"><b>${esc(name)}</b><span class="tiny faint">${esc(plan)}</span></span>
      <a class="btn sm" href="akun.html">Akun</a>${up}<button class="btn sm quiet" type="button" id="logout">Keluar</button></div>`;
  }

  function render() {
    // Satu gerbang untuk semua jalur (hash awal, popstate, go): Pajak Seller tidak pernah tampil bila belum diaktifkan.
    if (viewName === 'pajak' && !pajakAktif()) viewName = demo ? 'ringkasan' : 'data';
    hideInfo();
    compute();
    renderNav(); renderAccount(); renderTop(); renderSheet();
    const v = $('#view');
    const needData = ['ringkasan', 'produk', 'biaya', 'retur'].includes(viewName) && !last;
    v.innerHTML = perluAkun() ? viewTamu() : needData ? emptyView() : ({ ringkasan: viewRingkasan, produk: viewProduk, biaya: viewBiaya, retur: viewRetur, simulator: viewSimulator, riwayat: viewRiwayat, data: viewData, pajak: viewPajak }[viewName])();
    afterRender();
  }
  function afterRender() {
    if (window.CekMotion) { window.CekMotion.reveal($('#view')); window.CekMotion.spotlight($('#view')); }
    if (viewName === 'ringkasan' || viewName === 'biaya') bindTrend($('#monthly'));
    if (viewName === 'produk') renderProducts();
    if (viewName === 'simulator') renderSimOut();
    if (viewName === 'pajak') renderPajakOut();
    if (viewName === 'data') { renderFiles(); renderCostTable(); }
    if (viewName === 'riwayat') maybeLoadReports();
  }
  function go(name, push = true, section = '') {
    if (!VIEWS.some((v) => v[0] === name) || (name === 'pajak' && !pajakAktif())) name = 'ringkasan';
    viewName = name;
    if (name === 'data') view.section = section || 'unggah';
    // Menu "Pengaturan" / tombol "Atur biaya" langsung membuka bagian biaya tambahan.
    if (name === 'data' && section === 'pengaturan') view.openSec.biaya = true;
    if (push && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
    render();
    // Animasi masuk halaman hanya saat berpindah halaman (bukan setiap render ulang).
    const v = $('#view'); v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter');
    clearTimeout(go.t); go.t = setTimeout(() => v.classList.remove('enter'), 400);   // render berikutnya tanpa animasi
    // Unggah, Modal & HPP, dan Pengaturan kini tampil sebagai bagian terpisah, jadi selalu mulai dari atas.
    window.scrollTo({ top: 0 });
  }

  /* ================= 5. tampilan ================= */
  /** Halaman yang belum punya data: apa yang nanti tampil di sini, tiga langkah yang sama dengan halaman Unggah, dan satu
   *  tombol utama. Tidak ada angka, tabel, atau kartu kosong. */
  const KOSONG = {
    ringkasan: ['ringkasan', 'Ringkasan laba toko Anda tampil di sini', 'Penjualan, potongan marketplace, modal, dan laba dari data yang tersedia, dalam satu nota.'],
    biaya: ['laba', 'Rincian laba tampil di sini', 'Ke mana uang penjualan pergi: potongan marketplace, modal barang, dan biaya lain.'],
    produk: ['produk', 'Laba per produk tampil di sini', 'Produk yang paling menguntungkan dan produk yang perlu diperhatikan, setelah modal barang diisi.'],
    retur: ['retur', 'Retur dan refund tampil di sini', 'Uang yang dikembalikan ke pembeli dan barang yang belum jelas kembali. Unggah Laporan Penghasilan dulu, lalu file retur bila ada.'],
  };
  /** Halaman yang perlu akun gratis (tamu). Tidak memuat angka dari laporan; file yang sudah dipilih tetap di browser ini
   *  sampai halaman ditutup, tetapi tidak ikut ke halaman daftar, jadi perlu dipilih lagi setelah masuk. */
  const TAMU = {
    produk: ['produk', 'Lihat laba setiap produk', 'Produk mana yang paling menguntungkan, mana yang rugi atau tipis, dan harga yang disarankan.'],
    biaya: ['laba', 'Lihat rincian laba & Money Trace', 'Ke mana uang penjualan pergi: potongan marketplace, modal, biaya lain, sampai uang yang dicairkan.'],
    retur: ['retur', 'Lihat retur & refund', 'Uang yang dikembalikan ke pembeli dan barang yang belum jelas kembali.'],
    riwayat: ['laporan', 'Unduh laporan & simpan riwayat', 'Laporan PDF dan Excel yang siap dikirim, serta riwayat untuk membandingkan periode.'],
  };
  const nextKe = (v) => encodeURIComponent(`dashboard.html#${v}`);
  const betaTamu = () => (betaGratis() ? `<p class="small"><b>Selama beta (sampai ${tgl(betaGratis())})</b> semua fitur gratis, dan akun yang dibuat sekarang mendapat harga khusus Pro ${esc(C.hargaPenggunaAwal || 'Rp99.000')} untuk tahun pertama.</p>` : '');
  const viewTamu = () => {
    const [ic, judul, isi] = TAMU[viewName];
    return `<div class="panel empty empty-arah tamu"><span class="ic">${svg(ic, 24)}</span><h2>${judul}</h2><p>${isi}</p>
    <p class="small muted">Buat akun gratis untuk membukanya. Cukup email, tanpa kartu kredit.</p>${betaTamu()}
    <div class="row-actions" style="justify-content:center"><a class="btn primary" href="akun.html?mode=daftar&next=${nextKe(viewName)}" data-track="tamu-daftar-${viewName}">Daftar gratis</a><a class="btn" href="akun.html?next=${nextKe(viewName)}">Masuk</a></div>
    <p class="tiny faint">File laporan tidak disimpan di mana pun, jadi setelah masuk pilih file laporan Anda lagi. Modal yang sudah diisi tetap tersimpan.
    ${files.length ? '' : '<button class="btn link" type="button" data-demo>Lihat dulu dengan data contoh</button>'}</p></div>`;
  };
  /** Ajakan daftar di Ringkasan untuk tamu yang sudah melihat labanya sendiri. */
  const ajakDaftar = (r) => {
    if (demo || !cloud.enabled || account.user) return '';
    const n = r && r.products ? r.products.length : 0;
    const cek = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const buka = ['Laba setiap produk', 'Laba & Money Trace', 'Retur & refund', 'Laporan PDF & Excel'];
    return `<section class="ajak" aria-labelledby="ajak-h" data-reveal>
      <div class="ajak-isi">
        ${n ? `<span class="ajak-tag">${svg('produk', 14)}${num(n)} produk Anda siap dianalisis</span>` : ''}
        <h2 id="ajak-h">Ingin tahu produk mana yang rugi?</h2>
        <p>Buat akun gratis untuk membuka hasil lengkapnya. Cukup email, tanpa kartu kredit.</p>
        <ul class="ajak-list">${buka.map((b) => `<li>${cek}${b}</li>`).join('')}</ul>
      </div>
      <div class="ajak-aksi">
        <a class="btn ajak-daftar" href="akun.html?mode=daftar&next=${nextKe('produk')}">Daftar gratis <span aria-hidden="true">→</span></a>
        <a class="ajak-masuk" href="akun.html?next=${nextKe('produk')}">Sudah punya akun? <b>Masuk</b></a>
        ${betaGratis() ? `<p class="ajak-beta"><span class="badge pro">BETA</span>Akun yang dibuat sekarang mendapat harga khusus Pro ${esc(C.hargaPenggunaAwal || 'Rp99.000')} untuk tahun pertama.</p>` : ''}
      </div>
    </section>`;
  };
  const emptyView = () => {
    const [ic, judul, isi] = KOSONG[viewName] || KOSONG.ringkasan;
    return `<div class="panel empty empty-arah"><span class="ic">${svg(ic, 24)}</span><h2>${judul}</h2><p>${isi}</p>
    <ol class="empty-steps" aria-label="Langkah"><li><b>1</b>Unggah laporan</li><li><b>2</b>Isi modal barang</li><li><b>3</b>Lihat laba</li></ol>
    <button class="btn primary" type="button" data-go="data">Unggah laporan</button>
    <p class="tiny faint">File diolah di browser Anda, tidak dikirim ke server. <button class="btn link" type="button" data-demo>Lihat dengan data contoh</button></p></div>`;
  };

  /* ---------- ringkasan ---------- */
  /* ---------- ringkasan (UI-2): semua angka diambil apa adanya dari engine ---------- */
  // Status cakupan kepastian (kepastian.cakupan): kunci engine → kelas, simbol (lewat CSS), label, penjelasan.
  const COV = [
    ['terverifikasi', 'verified', 'Terverifikasi', 'Jumlah barang dan modal cocok dari export pesanan dan daftar modal Anda.'],
    ['estimasi', 'estimate', 'Perkiraan', 'Modal dari persen atau harga acuan yang Anda isi, bukan modal per produk.'],
    ['estimasiMinimum', 'minimum', 'Perkiraan minimum', 'Export pesanan belum ada, jadi dihitung minimal 1 barang. Laba sebenarnya bisa lebih kecil.'],
    ['belum', 'pending', 'Perlu dicek', 'Angkanya dipakai, tetapi ada refund atau data yang belum cocok.'],
    ['tidakDiketahui', 'unknown', 'Belum diketahui', 'Modal belum diketahui, jadi penjualan ini tidak dihitung dalam laba (bukan dianggap nol).'],
  ];
  /** Porsi tiap status terhadap total cakupan dari engine (pembagian hanya untuk tampilan, tidak menghasilkan angka finansial baru). */
  function covParts(r) {
    const c = r.kepastian.cakupan, tot = c.penjualan.total;
    return COV.map(([k, cls, label, tip]) => ({ k, cls, label, tip, v: c.penjualan[k], n: c.jumlahPesanan[k], share: tot > 0 ? c.penjualan[k] / tot : NaN }));
  }
  /** Kalimat pengingat bahwa persen di atas adalah cakupan, bukan tingkat akurasi (berdasarkan status dari engine). */
  /** P11/P13: catatan singkat di kartu angka bila total belum lengkap (ditahan) atau perlu diverifikasi (ambigu). */
  const heldShort = (r) => { const w = CekReport.peringatanTotal(r);
    return `${w.ditahan.n ? ` · Belum lengkap: ${num(w.ditahan.n)} transaksi ditahan` : ''}${w.ambigu.n ? ` · Perlu verifikasi: ${num(w.ambigu.n)} transaksi belum pasti` : ''}`; };
  const warnTotal = (r) => { const w = CekReport.peringatanTotal(r); return w.ada ? `<p class="small warn-text">${esc(w.teks)}</p>` : ''; };
  const covCaveat = (c) => (c.penjualan.belum > 0 ? ' Namun sebagian angka masih perlu diperiksa.'
    : c.penjualan.estimasiMinimum > 0 || c.penjualan.estimasi > 0 ? ' Namun sebagian HPP masih perkiraan.' : '');
  const ctaBtn = (c, cls = 'btn sm') => (!c ? '' : c.sheet ? `<button class="${cls}" type="button" data-sheet="${c.sheet}">${c.label}</button>`
    : `<button class="${cls}" type="button" data-go="${c.go}" ${c.section ? `data-section="${c.section}"` : ''}>${c.label}</button>`);
  /**
   * Hal yang membuat laba belum final / perlu ditindaklanjuti, dari metadata engine (alasanTidakFinal, cakupan,
   * risikoBarang, bukuUnit). Setiap item punya satu tindakan. prio hanya untuk urutan tampilan.
   */
  function certaintyItems(r) {
    const K = r.kepastian, why = K.laba.alasanTidakFinal, c = K.cakupan, rb = K.risikoBarang, ftp = c.refundTanpaCatatanFisik;
    const sh = (k) => covParts(r).find((p) => p.k === k);
    const out = [];
    const add = (cls, title, desc, cta, prio, impact = '') => out.push({ cls, title, desc, cta, prio, impact });
    const MODAL = { label: 'Lengkapi modal', go: 'data', section: 'modal' }, UNGGAH = { label: 'Unggah data', go: 'data', section: 'unggah' }, RETUR = { label: 'Periksa retur', go: 'retur' };
    // H2-B3b: pesanan refund parsial tanpa jumlah unit dikeluarkan dengan alasannya sendiri (bukan "modal belum diketahui").
    const rpx = c.dikeluarkan.refundParsial || { jumlahPesanan: 0, penjualan: 0 };
    if (!r.ready) add('unknown', 'Laba belum bisa dihitung', rpx.jumlahPesanan && rpx.jumlahPesanan === c.dikeluarkan.jumlahPesanan
      ? 'Pesanan yang ada direfund sebagian tanpa jumlah barang yang tercatat, jadi modalnya belum dapat dihitung.' : 'Modal produk belum diisi, jadi baru penjualan dan potongan yang terlihat.',
      rpx.jumlahPesanan && rpx.jumlahPesanan === c.dikeluarkan.jumlahPesanan ? UNGGAH : MODAL, 100);
    else if (c.penjualan.tidakDiketahui - rpx.penjualan > 0.5 && c.dikeluarkan.jumlahPesanan > rpx.jumlahPesanan && why.includes('modal_tidak_diketahui')) {
      const al = c.dikeluarkan.alasan, n = c.dikeluarkan.jumlahPesanan - rpx.jumlahPesanan, sales = c.dikeluarkan.penjualan - rpx.penjualan;
      const noDetail = al.tanpa_rincian_produk || 0;
      add('unknown', 'Modal belum diketahui', `${pct(c.penjualan.total > 0 ? sales / c.penjualan.total : NaN)} penjualan (${num(n)} pesanan) belum punya modal yang cukup, jadi tidak dihitung dalam laba.${noDetail ? ` ${num(noDetail)} pesanan tidak mencantumkan produk di laporan.` : ''}`,
        noDetail > (n / 2) ? { label: 'Unggah export pesanan', go: 'data', section: 'unggah' } : MODAL, 90, `${fmt(sales)} penjualan tidak dihitung`);
    }
    // H2-B3b: refund parsial tanpa bukti unit (C). Bagian yang bukti unitnya bertentangan ditampilkan terpisah.
    const rpKonflik = rpx.konflik || 0, rpBiasa = rpx.jumlahPesanan - rpKonflik;
    if (rpBiasa > 0) {
      add('pending', 'Refund parsial: jumlah unit belum diketahui', `Sebagian penjualan tidak masuk dalam perhitungan laba karena jumlah unit pada refund parsial belum dapat diverifikasi. ${num(rpBiasa)} pesanan direfund sebagian tanpa jumlah barang yang tercatat. Nilai refund tidak dipakai untuk menebak jumlah barang.`,
        { label: 'Unggah file retur', go: 'data', section: 'unggah' }, 85, `${fmt(rpx.penjualan - (rpx.penjualanKonflik || 0))} penjualan tidak dihitung`);
    }
    // Batch 3C: TikTok/Tokopedia — rincian produk laporan penghasilan vs export pesanan, dan indikasi retur (tidak mengubah HPP).
    const tk = r.ttKuantitas || { belumPasti: 0, indikasiRetur: { jumlahPesanan: 0 } };
    if (tk.belumPasti > 0) add('pending', 'Jumlah barang belum dapat dipastikan', `${num(tk.belumPasti)} pesanan TikTok/Tokopedia punya rincian produk yang berbeda antara Laporan Penghasilan dan export pesanan, dan tidak bisa dibuktikan dari nilainya. Modal pesanan itu tidak dihitung dalam laba.`,
      { label: 'Lihat file', go: 'data', section: 'unggah' }, 88);
    if (tk.indikasiRetur.jumlahPesanan > 0) add('pending', 'Indikasi retur di export pesanan', `${num(tk.indikasiRetur.jumlahPesanan)} pesanan TikTok/Tokopedia tercatat ada barang dikembalikan di export pesanan. Modal tidak dikurangi otomatis karena kondisi barang belum diketahui.`,
      RETUR, 60);
    // P11: transaksi dengan versi berbeda antarlaporan ditahan (tidak masuk total maupun laba).
    const gb = K.gabungan || {}, ditahan = ['shopee', 'tiktok'].reduce((a, k) => a + ((gb[k] || {}).pesananDitahan || 0) + ((gb[k] || {}).penyesuaianDitahan || 0), 0);
    if (ditahan > 0) {
      add('pending', 'Perlu rekonsiliasi: laporan berbeda', `${num(ditahan)} transaksi muncul di beberapa Laporan Penghasilan dengan isi berbeda. Transaksi ini ditahan: tidak dihitung dalam penjualan, dana, maupun laba, dan tidak dipilih salah satu versinya. Cek di Seller Centre, lalu unggah hanya versi laporan yang benar.`,
        { label: 'Lihat file', go: 'data', section: 'unggah' }, 95, 'total belum final');
    }
    const tl = ['shopee', 'tiktok'].reduce((a, k) => a + ((gb[k] || {}).tidakLengkap || 0), 0);
    if (tl > 0) {
      add('pending', 'Laporan tidak saling lengkap', `${num(tl)} transaksi tercatat di satu Laporan Penghasilan, tetapi tidak ada di laporan lain yang mencakup tanggal yang sama. Transaksi tetap dihitung; pastikan rentang tanggal unduhan benar.`,
        { label: 'Lihat file', go: 'data', section: 'unggah' }, 58);
    }
    // P13: perbedaan yang hanya terlihat dengan periode resmi → identitas transaksi belum pasti (angka tidak diubah).
    const bp = ['shopee', 'tiktok'].reduce((a, k) => a + ((gb[k] || {}).identitasBelumPasti || 0), 0);
    if (bp > 0) {
      add('pending', 'Rekonsiliasi antarlaporan belum pasti', `${num(bp)} transaksi punya nomor yang sama di beberapa Laporan Penghasilan dengan periode yang tumpang tindih, tetapi isinya berbeda. Belum bisa dipastikan apakah itu versi berbeda dari transaksi yang sama atau transaksi yang memang berbeda, jadi semuanya tetap dihitung apa adanya. Cek di Seller Centre.`,
        { label: 'Lihat file', go: 'data', section: 'unggah' }, 59);
    }
    if (why.includes('periode_laporan_perlu_dicek')) {
      add('pending', 'Periode laporan TikTok perlu dicek', 'Periode resmi di sheet Laporan tidak terbaca, atau ada transaksi yang tanggal pembayarannya di luar periode itu. Semua transaksi tetap dihitung.',
        { label: 'Lihat file', go: 'data', section: 'unggah' }, 57);
    }
    // R4: refund susulan TikTok yang pesanan asalnya tidak ada di laporan yang diunggah.
    const rsx = (K.refundTiktok || {}).refundSusulanTidakCocok || { baris: 0 };
    if (rsx.baris > 0) {
      add('pending', 'Refund susulan belum dapat dicocokkan', `${num(rsx.baris)} refund TikTok tercatat sebagai baris terpisah, tetapi pesanan asalnya tidak ada di laporan yang diunggah. HPP-nya belum diketahui, jadi baris ini tidak dihitung dalam laba. Nilai refund tidak dipakai untuk menebak jumlah barang.`,
        UNGGAH, 84, `${fmt(rsx.nilai)} refund`);
    }
    if (rpKonflik > 0) {
      add('pending', 'Data refund berbeda antar laporan', `${num(rpKonflik)} pesanan: file retur menyebut semua barang direfund, tetapi Laporan Penghasilan menunjukkan refund sebagian. Karena jumlah barangnya tidak pasti, pesanan ini tidak dihitung dalam laba (bukan dianggap nol). Saat ini belum bisa diselesaikan dari website; laba pesanan lain tidak terpengaruh. Bila ingin memastikan, lihat jumlah barang yang direfund di Seller Centre.`,
        null, 86, `${fmt(rpx.penjualanKonflik || 0)} penjualan tidak dihitung`);
    }
    if (c.penjualan.estimasiMinimum > 0) {
      const m = sh('estimasiMinimum');
      add('minimum', 'Export pesanan Shopee belum lengkap', `HPP ${pct(m.share)} penjualan masih perkiraan minimum (dihitung minimal 1 barang per produk). Laba sebenarnya bisa lebih kecil.`,
        { label: 'Unggah export Shopee', go: 'data', section: 'unggah' }, 70, `${num(m.n)} pesanan`);
    }
    if (c.penjualan.belum > 0) {
      const b = sh('belum'), rp = c.refundParsialTanpaUnit.jumlahPesanan;
      const dB = c.belumDaftar || [], utama = alasanUtama(c.belumAlasan);
      out.push({ cls: 'pending', title: 'Sebagian HPP perlu dicek', prio: 60, impact: `${num(b.n)} pesanan`,
        desc: `${pct(b.share)} penjualan tetap dihitung dalam laba, tetapi modalnya belum pasti.${utama ? ` Penyebab terbanyak: ${utama.teks}.` : ''}${rp ? ` ${num(rp)} pesanan direfund sebagian tanpa jumlah barang yang jelas.` : ''}`,
        cta: utama ? utama.cta : rp ? RETUR : UNGGAH, detail: dB.length ? daftarBelum(dB, b.n) : '' });
    }
    // Ditampilkan setiap kali isian tidak wajar, juga bila penjualannya berstatus "belum" (mis. refund), bukan hanya "estimasi".
    const wModal = cekModalRata(settings, r);
    if (wModal) add('danger', wModal.judul, wModal.teks, { label: 'Periksa modal', go: 'data', section: 'modal' }, 92);
    if (c.penjualan.estimasi > 0) {
      const e = sh('estimasi');
      // Bila sebagian besar modal masih perkiraan, ajakan isi modal per produk dinaikkan ke atas daftar.
      const besar = e.share >= 0.5;
      add('estimate', besar ? 'Laba ini masih perkiraan' : 'Sebagian modal masih perkiraan',
        `${pct(e.share)} penjualan memakai modal rata-rata atau harga acuan, bukan modal per produk.${besar ? ' Isi modal per produk lewat template agar laba dihitung dari harga beli yang sebenarnya.' : ''}`,
        { label: 'Isi modal per produk', go: 'data', section: 'modal' }, besar ? 80 : 40, `${num(e.n)} pesanan`);
    }
    if (ftp.jumlahPesanan > 0) {
      const ind = ftp.indikasi && ftp.indikasi.tidak_dikirim;
      add('pending', 'Refund perlu diperiksa', `${num(ftp.jumlahPesanan)} pesanan direfund penuh, tetapi kondisi barangnya belum dicatat.${ftp.nilaiModalDiketahui > 0 ? ` Modal yang mungkin terdampak ${fmt(ftp.nilaiModalDiketahui)}.` : ''}${ftp.kasusModalTidakDiketahui ? ` ${num(ftp.kasusModalTidakDiketahui)} di antaranya belum diketahui nilainya.` : ''}${ind ? ` ${num(ind)} terindikasi tidak dikirim menurut alasan di marketplace (belum dipastikan).` : ''}`,
        RETUR, 55, 'bukan kerugian, tetapi risiko');
    }
    if (why.includes('retur_belum_dicek')) {
      const n = r.cases.filter((x) => x.needsCheck && x.state === 'belum').length;
      add('pending', 'Retur belum dicek', `${num(n)} kasus retur belum ditandai sudah kembali atau tidak kembali.${r.unknownRisk > 0 ? ` Laba bisa turun hingga ${fmt(r.unknownRisk)}.` : ''}${rb.risikoTanpaNilai ? ` ${num(rb.risikoTanpaNilai)} kasus belum punya nilai.` : ''}`, RETUR, 50);
    }
    if (why.includes('kondisi_fisik_unit_refund_belum_diketahui') && K.bukuUnit.unitBelumDiketahui) {
      add('pending', 'Barang refund belum diketahui kondisinya', `${num(K.bukuUnit.unitBelumDiketahui)} barang dari export pesanan sudah direfund, tetapi belum diketahui kembali atau tidak.`, RETUR, 45);
    }
    if (why.includes('kerugian_retur_sementara') || why.includes('kerugian_retur_tanpa_nilai') || why.includes('jumlah_retur_belum_terverifikasi')) {
      add('estimate', 'Kerugian retur masih perkiraan', `Nilai barang yang tidak kembali dihitung dari perkiraan${rb.kerugianTanpaNilai ? `, dan ${num(rb.kerugianTanpaNilai)} kasus belum punya nilai` : ''}.`, RETUR, 30);
    }
    if (why.includes('total_file_tidak_cocok')) add('danger', 'Total file tidak cocok dengan ringkasan resmi', 'Ada laporan penghasilan yang totalnya berbeda dari ringkasan di file. Periksa apakah file terunduh lengkap.', UNGGAH, 95);
    if (why.includes('ringkasan_resmi_tidak_ada')) add('pending', 'Ringkasan resmi tidak ditemukan', 'Total file tidak bisa dicocokkan dengan ringkasan marketplace.', UNGGAH, 35);
    if (why.includes('penyesuaian_belum_diklasifikasikan')) add('estimate', 'Penyesuaian belum masuk laba', `Kompensasi atau penyesuaian ${fmt(r.adjustments)} ditampilkan terpisah dan belum dihitung dalam laba.`, { label: 'Lihat Laba', go: 'biaya' }, 20);
    return out.sort((a, b) => b.prio - a.prio);
  }
  /** Temuan engine yang menuntut tindakan (bad/warn), dengan tujuan tindakan. Tidak menggandakan item kepastian. */
  function insightItems(r, list) {
    const dest = (t) => (/produk/i.test(t) ? { label: 'Lihat produk', go: 'produk' } : /retur|refund/i.test(t) ? { label: 'Periksa retur', go: 'retur' }
      : /biaya operasional/i.test(t) ? { label: 'Atur biaya', go: 'data', section: 'pengaturan' } : { label: 'Lihat Laba', go: 'biaya' });
    return list.filter((i) => (i.level === 'bad' || i.level === 'warn') && !/^Modal baru diketahui|belum bisa dihitung|^Retur & refund/.test(i.title))
      .map((i) => ({ cls: i.level === 'bad' ? 'danger' : 'pending', title: i.title, desc: i.detail, cta: dest(i.title), prio: Math.round(i.score * 0.6), insight: true }));
  }
  /** "× 1 bulan pesanan yang dipilih" atau "× 1,1 bulan data" (engine: r.dasarBulan, A.13). */
  const teksBulan = (r) => {
    const n = (Math.round(r.monthsSpan * 10) / 10).toLocaleString('id-ID');
    return r.dasarBulan && r.dasarBulan.jenis === 'bulan_pesanan' ? `${n} bulan pesanan yang dipilih` : `${n} bulan data`;
  };
  const ALASAN_KELUAR = Engine.ALASAN_KELUAR;
  /** Daftar pesanan yang tidak dihitung dalam laba, bisa dibuka; semua teks dari file di-escape. */
  function daftarKeluar(daftar, total) {
    if (!daftar || !daftar.length) return '';
    const urut = [...daftar].sort((a, b) => Math.abs(b.dana) - Math.abs(a.dana)).slice(0, 30);
    return `<details class="attn-more ln-more"><summary>Lihat pesanannya</summary><ul>${urut.map((d) =>
      `<li><span>${esc(d.produk[0] || 'Pesanan tanpa rincian produk')}${d.produk.length > 1 ? ` <span class="faint">+${num(d.produk.length - 1)} produk</span>` : ''} <span class="faint">· ${esc(PNAME[d.platform] || d.platform)} ${esc(d.orderId)}</span></span><span class="num">${fmt(d.dana)}</span><span class="faint">${esc(d.alasan.map((a) => ALASAN_KELUAR[a] || 'data belum cukup').join('; '))}</span></li>`).join('')}</ul>${total > urut.length ? `<p class="tiny faint">Menampilkan ${num(urut.length)} dari ${num(total)} pesanan, dana terbesar dulu.</p>` : ''}</details>`;
  }
  /* Alasan HPP "belum pasti" (engine: kepastian.cakupan.belumDaftar) dalam bahasa seller + tempat memperbaikinya. */
  const ALASAN_BELUM = {
    refund: ['ada refund atau retur pada pesanan', { label: 'Periksa retur', go: 'retur' }],
    refund_tanpa_rincian_produk: ['ada refund pada pesanan tanpa rincian produk', { label: 'Unggah export pesanan', go: 'data', section: 'unggah' }],
    modal_tingkat_produk: ['modal diisi per produk, belum per variasi', { label: 'Isi modal per variasi', go: 'data', section: 'modal' }],
    kuantitas: ['jumlah barang belum terbukti dari export pesanan', { label: 'Unggah export pesanan', go: 'data', section: 'unggah' }],
    status_pesanan: ['status pesanan di export belum selesai', { label: 'Unggah export terbaru', go: 'data', section: 'unggah' }],
    info_retur_tidak_tersedia: ['export pesanan tidak memuat info retur', { label: 'Unggah file retur', go: 'data', section: 'unggah' }],
    export_berbeda: ['export pesanan berbeda dengan Laporan Penghasilan', { label: 'Unggah export periode sama', go: 'data', section: 'unggah' }],
    status_export_berbeda: ['status pesanan berbeda antar file export', { label: 'Unggah export terbaru', go: 'data', section: 'unggah' }],
    identitas_berbeda: ['nama atau variasi produk berbeda antar file', { label: 'Periksa modal', go: 'data', section: 'modal' }],
    identitas_sebagian: ['kode produk hanya ada di sebagian file', { label: 'Periksa modal', go: 'data', section: 'modal' }],
    // Status ini hanya muncul bila export TikTok SUDAH diunggah (jumlah barang diambil dari export, tidak ada di Laporan
    // Penghasilan untuk dicocokkan). Karena itu tanpa tombol: seller tidak perlu mengunggah apa pun lagi.
    tiktok_jumlah_belum_terbukti: ['jumlah barang dari export TikTok, belum bisa dicocokkan dengan Laporan Penghasilan'],
  };
  const teksAlasan = (k) => (ALASAN_BELUM[k] ? ALASAN_BELUM[k][0] : 'data pesanan belum cocok');
  /** Alasan dengan penjualan terbesar (hitungan lengkap engine) → teks + tombol tindakannya. null bila kosong. */
  function alasanUtama(hitung) {
    const top = Object.entries(hitung || {}).sort((a, b) => b[1].penjualan - a[1].penjualan)[0];
    return top ? { teks: teksAlasan(top[0]), cta: (ALASAN_BELUM[top[0]] || [])[1] || null } : null;
  }
  /** Daftar pesanan "belum pasti" yang bisa dibuka; semua teks dari file di-escape. */
  function daftarBelum(daftar, total) {
    const urut = [...daftar].sort((a, b) => b.penjualan - a.penjualan).slice(0, 30);
    return `<details class="attn-more"><summary>Lihat pesanan dan penyebabnya</summary><ul>${urut.map((d) =>
      `<li><span>${esc(d.produk[0] || `Pesanan ${d.orderId}`)}${d.produk.length > 1 ? ` <span class="faint">+${num(d.produk.length - 1)} produk</span>` : ''}</span><span class="num">${fmt(d.penjualan)}</span><span class="faint">${esc(d.alasan.map(teksAlasan).join('; ') || teksAlasan(''))}</span></li>`).join('')}</ul>${total > urut.length ? `<p class="tiny faint">Menampilkan ${num(urut.length)} dari ${num(total)} pesanan, penjualan terbesar dulu.</p>` : ''}</details>`;
  }
  const attnItem = (i) => `<li class="attn-item ${i.cls}"><span class="status ${i.cls}" aria-hidden="true"></span>
    <div class="attn-body"><b>${esc(i.title)}</b><p>${esc(i.desc)}</p>${i.impact ? `<span class="attn-impact">${esc(i.impact)}</span>` : ''}${i.detail || ''}</div>
    <div class="attn-cta">${ctaBtn(i.cta)}</div></li>`;

  function viewRingkasan() {
    const { r } = last;
    const pro = isPro();
    const FREE = BATAS_GRATIS.temuan;
    const ins = pro ? r.insights : r.insights.slice(0, FREE);   // akun gratis: 2 temuan pertama (aturan lama tetap)
    const K = r.kepastian, c = K.cakupan;
    const opex = r.fixedMonthly > 0, OT = CekReport.opexTampil(r);
    const laba = opex ? r.netProfit : r.totalMargin;
    const parts = covParts(r);
    const barOk = c.penjualan.total > 0 && parts.every((p) => p.v >= 0);
    const cert = certaintyItems(r);
    const attn = [...cert, ...insightItems(r, ins)].sort((a, b) => b.prio - a.prio);
    const others = ins.filter((i) => !attn.some((a) => a.insight && a.title === i.title));
    const finalBadge = K.laba.final ? '<span class="status verified">Final</span>'
      : `<button type="button" class="status pending final-badge" data-sheet="kepastian" aria-haspopup="dialog" aria-label="Status laba: belum final. Lihat alasannya">Belum final</button>`;
    const hppMixed = r.ready && (c.penjualan.estimasi || c.penjualan.estimasiMinimum || c.penjualan.belum);
    const kpi = (label, value, note, cls = '', extra = '', kind = '') => `<div class="metric-card ${cls}" ${kind ? `data-kpi="${kind}"` : ''}><span class="m-label">${kpiIc(kind)}${label}</span><span class="m-value ${typeof value === 'number' && value < 0 ? 'neg' : ''}">${typeof value === 'number' ? fmt(value) : value}</span>${extra}<span class="m-note">${note}</span></div>`;
    // Garis tren kecil di kartu laba: bentuk dari nilai bulanan engine (r.months), hanya untuk gambar, tanpa angka baru.
    const sk = opex ? 'net' : 'margin';
    const sv = r.ready ? r.months.filter((m) => mKnown(m.total)).map((m) => m.total[sk]).filter(ok) : [];
    const spark = (() => {
      if (sv.length < 2) return '';
      const lo = Math.min(...sv), hi = Math.max(...sv), span = hi - lo || 1, W = 220, H = 56;
      const pts = sv.map((v, i) => `${(i * W / (sv.length - 1)).toFixed(1)},${(H - 4 - (v - lo) * (H - 8) / span).toFixed(1)}`);
      return `<figure class="ph-spark" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path class="area" d="M0,${H} L${pts.join(' L')} L${W},${H} Z"/><path class="line" d="M${pts.join(' L')}"/></svg>
        <figcaption>${opex ? OT.label : 'Laba setelah modal'} per bulan, ${num(sv.length)} bulan</figcaption></figure>`;
    })();
    const kpiTiles = `<section class="d3-tiles" aria-label="Angka pendukung">
        ${kpi(`Penjualan${qi('penjualan', 'Penjualan')}`, r.totalSales, `${num(r.orders)} pesanan terjual${heldShort(r)}`, '', '', 'sales')}
        ${kpi(`Modal / HPP${qi('modal', 'Modal')}`, r.ready ? r.totalModal : '<span class="faint">—</span>', r.ready ? 'dari penjualan yang modalnya diketahui' : 'modal belum diisi', '',
          hppMixed ? '<div class="m-status"><span class="status estimate">Sebagian perkiraan</span></div>' : r.ready && c.penjualan.terverifikasi > 0 ? '<div class="m-status"><span class="status verified">Terverifikasi</span></div>' : '', 'modal')}
        ${kpi(`Potongan marketplace${qi('potongan', 'Potongan marketplace')}`, -r.totalFees, 'dipotong dari penjualan oleh marketplace', '', '', 'fees')}
      </section>`;
    return `${ajakDaftar(r)}<div class="dash d3">
      <div class="d3-top">
        <section class="dash-hero d3-profit" aria-label="Laba">
          ${kpi(`${OT.label}${qi('laba_bersih', OT.label)}`, r.ready ? laba : '<span class="faint">Belum dihitung</span>',
            `${r.ready ? `${opex ? `setelah biaya operasional ${OT.asal}. ` : ''}${OT.catatan ? `${esc(OT.catatan)} ` : ''}${pct(r.coverage, 0)} penjualan masuk dalam perhitungan` : 'isi modal produk agar laba bisa dihitung'}${heldShort(r)}${r.ready && rentangTeks(r) ? `. ${rentangTeks(r)}` : ''}`,
            'is-hero', `<div class="m-status">${finalBadge}</div>${spark}<div class="ph-cta">${r.ready ? '<button type="button" class="btn sm ph-btn" data-go="biaya">Lihat rincian laba<svg class="arr" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' : '<button type="button" class="btn sm ph-btn" data-go="data" data-section="modal">Isi modal</button>'}</div>`)}
        </section>

        <section class="section-card kep d3-conf" aria-labelledby="kep-t" data-spotlight>
          <div class="kep-head">
            <div><h2 id="kep-t" class="kep-title">Kepastian Profit</h2><p class="kep-sub">Seberapa kuat data yang mendasari perhitungan laba Anda</p></div>
            <div class="kep-state">${finalBadge}</div>
          </div>
          <div class="kep-body">
            <div class="kep-main">
              ${barOk ? `<div class="cov-bar" role="group" aria-label="Kualitas dasar perhitungan, porsi penjualan per status: ${parts.filter((p) => p.v > 0).map((p) => `${p.label} ${pct(p.share)}`).join(', ')}">
                ${parts.filter((p) => p.v > 0).map((p) => `<button type="button" class="cov-seg ${p.cls}" style="--w:${(p.share * 100).toFixed(3)}%" data-sheet="kepastian" aria-haspopup="dialog" data-tip="${p.label} · ${pct(p.share)}" aria-label="${p.label} ${pct(p.share)}. Buka penjelasan"></button>`).join('')}</div>`
                : '<p class="small muted">Sebagian penjualan bernilai minus (refund atau potongan), jadi porsinya tidak digambar sebagai batang. Rinciannya ada di daftar.</p>'}
              <p class="kep-note">${r.ready ? `<b>${pct(r.coverage, 0)}</b> penjualan (${fmt(c.labaTerhitung.dasarPenjualan)}) masuk dalam perhitungan laba.${covCaveat(c)}` : 'Laba belum bisa dihitung karena modal belum diisi.'}${CekReport.peringatanTotal(r).ada ? ` ${esc(CekReport.peringatanTotal(r).teks)}` : ''}</p>
              <div class="kep-actions">${cert.length ? `<button type="button" class="kep-count" data-sheet="kepastian" aria-haspopup="dialog"><b>${num(cert.length)}</b><span>hal perlu dilengkapi</span></button>` : '<span class="status verified">Tidak ada yang perlu dilengkapi</span>'}
                <button type="button" class="btn sm" data-sheet="kepastian" aria-haspopup="dialog">Lihat detail kepastian</button></div>
            </div>
            <div class="cov-side"><p class="cov-k">Kualitas dasar perhitungan <span>porsi penjualan per status</span></p><ul class="cov-legend">${parts.map((p) => `<li class="${p.v ? '' : 'is-zero'}"><span class="status ${p.cls}">${p.label}</span><b>${ok(p.share) ? pct(p.share) : '—'}</b><span class="cov-amt">${fmt(p.v)} · ${num(p.n)} pesanan</span></li>`).join('')}</ul></div>
          </div>
        </section>
      </div>

      ${kpiTiles}

      <section class="section-card trend d3-trend" id="monthly" aria-labelledby="trend-t">${trendCard(r)}</section>

      <section class="section-card attn d3-attn" aria-labelledby="attn-t">
        <div class="card-header"><h3 id="attn-t">Perlu perhatian</h3><p>${attn.length ? `${num(attn.length)} hal, diurutkan dari yang paling berdampak` : 'Tidak ada'}</p></div>
        ${attn.length ? `<ul class="attn-list attn-rail">${attn.slice(0, 6).map(attnItem).join('')}</ul>
          ${attn.length > 6 ? `<details class="disclose"><summary>${num(attn.length - 6)} hal lainnya</summary><ul class="attn-list">${attn.slice(6).map(attnItem).join('')}</ul></details>` : ''}`
          : '<div class="mini-empty"><span class="status verified">Tidak ada yang perlu ditindaklanjuti</span><p class="small muted">Data yang diunggah tidak menunjukkan masalah yang perlu dilengkapi.</p></div>'}
        ${!pro && r.insights.length > FREE ? `<p class="tiny faint">${num(r.insights.length - FREE)} temuan lain tersedia di Pro. <button class="btn link" type="button" data-upgrade>Lihat paket</button></p>` : ''}
      </section>

      ${bocorCard(r, false)}

      <div class="d3-pair">
        <section class="section-card money" aria-labelledby="money-t">${moneyCard(r)}</section>
        <section class="section-card prod-prev" aria-labelledby="prod-t">${productPreview(r)}</section>
      </div>

      ${others.length ? `<section class="section-card dash-ins" aria-labelledby="ins-t"><div class="card-header"><h3 id="ins-t">Temuan lain</h3><p>Dibuat otomatis dari data Anda</p></div>
        <ul class="insights">${others.map(insightItem).join('')}</ul></section>` : ''}

      <details class="section-card rincian" ${view.rincian ? 'open' : ''}>
        <summary><span><b>Rincian laba</b><span class="small muted">Nota laba dan angka per bulan/pesanan</span></span><span class="btn sm rincian-cta" aria-hidden="true">Lihat rincian laba</span></summary>
        <div class="grid-nota rincian-body">${nota(r)}<div class="stack">${facts(r)}</div></div>
      </details>
    </div>`;
  }

  /** Grafik tren bulanan: total per bulan dari r.months (tidak ada angka baru). Bisa disorot, diketuk, dan difokus keyboard. */
  /** opt.title dan opt.table: halaman Laba memakai judul sendiri dan tabel bulanannya sendiri (tanpa margin % buatan UI). */
  function trendCard(r, opt = {}) {
    const key = view.metric === 'sales' || !r.ready ? 'sales' : 'margin';
    const ms = r.months;
    const head = `<div class="card-header"><h3 id="trend-t">${opt.title || 'Tren bisnis'}</h3>
      <div class="seg" role="group" aria-label="Ukuran tren">${[['margin', 'Laba'], ['sales', 'Penjualan']].filter(([k]) => k !== 'margin' || r.ready).map(([k, l]) => `<button type="button" data-metric="${k}" aria-pressed="${key === k}">${l}</button>`).join('')}</div></div>`;
    if (!ms.length) return `${head}<div class="mini-empty"><p class="small muted">Belum ada data per bulan.</p></div>`;
    const last1 = ms[ms.length - 1];
    const monthEnd = new Date(+last1.month.slice(0, 4), +last1.month.slice(5), 0).toLocaleDateString('sv-SE');
    const running = r.last && r.last < monthEnd;
    const val = (m) => m.total[key];
    // Bulan yang labanya belum diketahui tidak digambar sebagai batang 0; diberi tanda "?" (dari metadata engine).
    const unknownM = (m) => key === 'margin' && !mKnown(m.total);
    const W = 640, H = 220, L = 52, R = 8, T = 12, B = 28;
    const vals = ms.map((m) => (unknownM(m) ? 0 : val(m)));
    let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const step = niceStep((hi - lo) / 4 || 1);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step || step;
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    const band = (W - L - R) / ms.length, bw = Math.max(6, Math.min(34, band * 0.56));
    let g = '';
    for (let v = lo; v <= hi + 1e-9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="${Math.abs(v) < 1e-9 ? 'axis0' : 'grid'}"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${fmtShort(v)}</text>`;
    const label = key === 'margin' ? 'Laba setelah modal' : 'Penjualan';
    ms.forEach((m, i) => {
      const unk = unknownM(m), v = unk ? 0 : val(m), cx = L + band * i + band / 2, x = cx - bw / 2, top = Math.min(y(0), y(v)), h = Math.max(1, Math.abs(y(v) - y(0)));
      const isRun = blmLengkap(m);   // B4: bulan belum lengkap / belum bisa dipastikan lengkap
      const part = key === 'margin' && mStat(m.total) === 'sebagian' ? ' (sebagian penjualan belum punya modal)' : '';
      const tip = unk ? `${monthLong(m.month)}${isRun ? ' (belum lengkap)' : ''}: ${label} belum diketahui, modal belum ada untuk ${num(m.total.orders)} pesanan`
        : `${monthLong(m.month)}${isRun ? ' (belum lengkap)' : ''}: ${label} ${fmt(v)} dari ${num(m.total.orders)} pesanan${part}`;
      g += `<g class="tbar ${v < 0 ? 'neg' : ''} ${isRun ? 'run' : ''} ${unk ? 'unknown' : ''}" tabindex="0" role="listitem" aria-label="${esc(tip)}" data-tip="${esc(tip)}">
        <rect class="hit" x="${cx - band / 2}" y="${T}" width="${band}" height="${H - T - B}"/>${unk ? `<text class="t-unk" x="${cx}" y="${y(0) - 6}" text-anchor="middle">?</text>` : `<rect class="bar" x="${x}" y="${top}" width="${bw}" height="${h}" rx="${Math.min(5, bw / 3)}"/>`}
        <text x="${cx}" y="${H - 8}" text-anchor="middle">${monthLabel(m.month)}${isRun ? '*' : ''}</text></g>`;
    });
    const best = r.insights.find((x) => /^Laba tertinggi di /.test(x.title));
    return `${head}
      <div class="tchart"><svg viewBox="0 0 ${W} ${H}" role="list" aria-label="${label} per bulan. Gunakan Tab untuk membaca tiap bulan."><defs aria-hidden="true"><linearGradient id="tg-pos" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="tg-a"/><stop offset="1" class="tg-b"/></linearGradient><linearGradient id="tg-neg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="tg-c"/><stop offset="1" class="tg-d"/></linearGradient></defs>${g}</svg><div class="tip" hidden></div></div>
      <p class="tiny faint">${ms.length < 2 ? 'Tren butuh minimal 2 bulan data. ' : ''}${ms.some(blmLengkap) ? '* Bulan belum lengkap: dana sebagian pesanan baru cair setelah periode laporan (perlu laporan sampai 14 hari setelah akhir bulan). Tidak dipakai untuk perbandingan. ' : ''}${key === 'margin' ? 'Laba setelah modal, dari pesanan yang modalnya diketahui.' : 'Penjualan per bulan pesanan.'}</p>
      ${best && key === 'margin' ? `<p class="trend-sum small"><span class="status estimate" aria-hidden="true"></span>${esc(best.title)}. ${esc(best.detail)}</p>` : ''}
      ${opt.table === false ? '' : `<details class="disclose"><summary>Lihat tabel per bulan</summary>
        <div class="tablewrap"><table class="data"><thead><tr><th>Bulan</th><th>Pesanan</th><th>Penjualan</th><th>Potongan</th><th>Laba setelah modal</th><th>Margin %</th>${r.fixedMonthly ? '<th>Laba dari data tersedia</th>' : ''}</tr></thead>
        <tbody>${ms.map((m) => `<tr><td>${monthLong(m.month)}</td><td>${num(m.total.orders)}</td><td>${fmt(m.total.sales)}</td><td class="neg">${fmt(m.total.fees)}</td>
          <td>${mLaba(r.ready, m.total, m.total.margin)}</td><td>${r.ready && mKnown(m.total) && m.total.knownSales ? pct(m.total.margin / m.total.knownSales) : '—'}</td>
          ${r.fixedMonthly ? `<td>${mLaba(r.ready, m.total, m.total.net)}</td>` : ''}</tr>`).join('')}</tbody></table></div></details>`}`;
  }
  function bindTrend(box) {
    if (!box) return;
    const tip = box.querySelector('.tip'), wrap = box.querySelector('.tchart');
    if (!tip || !wrap) return;
    const show = (el) => {
      box.querySelectorAll('.tbar.on').forEach((x) => x.classList.remove('on'));
      el.classList.add('on');
      const b = wrap.getBoundingClientRect(), r = el.querySelector('.bar').getBoundingClientRect();
      tip.textContent = el.dataset.tip; tip.hidden = false;
      tip.style.left = `${Math.min(Math.max(r.left - b.left + r.width / 2, 70), b.width - 70)}px`; tip.style.top = `${r.top - b.top}px`;
    };
    const hide = (el) => { el.classList.remove('on'); tip.hidden = true; };
    box.querySelectorAll('.tbar').forEach((el) => {
      el.addEventListener('mouseenter', () => show(el)); el.addEventListener('mouseleave', () => hide(el));
      el.addEventListener('focus', () => show(el)); el.addEventListener('blur', () => hide(el));
      el.addEventListener('click', () => show(el));   // ketuk di HP
    });
  }

  /** Ke mana uang pergi: nominal dari engine, tidak dipaksa menjadi 100%. */
  function moneyCard(r) {
    const c = r.kepastian.cakupan, rb = r.kepastian.risikoBarang;
    const opex = r.fixedMonthly > 0, OT = CekReport.opexTampil(r);
    const rows = [
      { label: 'Penjualan', v: r.totalSales, cls: 'base', note: `${num(r.orders)} pesanan terjual` },
      { label: 'Potongan marketplace', v: -r.totalFees, cls: 'cost', note: 'admin, ongkir, komisi, dan biaya lain dari laporan' },
      ...(ok(r.totalReceived) ? [{ label: 'Dana diterima', v: r.totalReceived, cls: 'base sub', note: 'menurut laporan penghasilan' }] : []),
      ...(r.ready ? [{ label: 'Modal / HPP', v: r.totalModal, cls: 'cost', note: 'dari penjualan yang modalnya diketahui' }] : [{ label: 'Modal / HPP', v: NaN, cls: 'unknown', note: 'modal belum diisi' }]),
      ...(r.knownPacking ? [{ label: typeOf(st()) === 'dropship' ? 'Biaya dropship' : 'Packing', v: r.knownPacking, cls: 'cost', note: 'biaya per pesanan yang Anda isi' }] : []),
      ...(r.lostCertain || rb.kerugianTanpaNilai ? [{ label: 'Kerugian barang retur', v: r.lostCertain || NaN, cls: 'cost', note: rb.kerugianTanpaNilai ? `${num(rb.kerugianTanpaNilai)} kasus tanpa nilai belum dikurangkan` : 'barang yang Anda tandai tidak kembali' }] : []),
      ...(opex ? [{ label: 'Biaya operasional', v: r.opex, cls: 'cost', note: `${fmt(r.fixedMonthly)} per bulan ${OT.asal} × ${teksBulan(r)}` }] : []),
      ...(Math.abs(c.dikeluarkan.danaDiterima) >= 1 ? [{ label: 'Tidak dihitung', v: c.dikeluarkan.danaDiterima, cls: 'unknown', note: `dana dari ${num(c.dikeluarkan.jumlahPesanan)} pesanan yang HPP-nya belum dapat dihitung` }] : []),
      ...(r.ready ? [{ label: OT.label, v: opex ? r.netProfit : r.totalMargin, cls: 'profit', note: OT.catatan || (opex ? 'setelah biaya operasional yang tercatat' : 'setelah modal dan biaya yang tercatat') }] : []),
    ];
    const max = Math.max(...rows.filter((x) => ok(x.v)).map((x) => Math.abs(x.v)), 1);
    return `<div class="card-header"><h3 id="money-t">Ke mana uang pergi</h3><p>Nominal dari laporan dan isian Anda</p></div>
      <ul class="flow">${rows.map((x) => `<li class="flow-row ${x.cls} ${ok(x.v) && x.v < 0 ? 'is-neg' : ''}"><div class="flow-lbl"><b>${x.label}</b><span>${esc(x.note)}</span></div>
        <div class="flow-track" aria-hidden="true">${ok(x.v) ? `<i style="--w:${((Math.abs(x.v) / max) * 100).toFixed(2)}%"></i>` : ''}</div>
        <span class="flow-val ${ok(x.v) && x.v < 0 ? 'neg' : ''}">${ok(x.v) ? fmt(x.cls === 'cost' ? -x.v : x.v) : 'Belum diketahui'}</span></li>`).join('')}</ul>
      ${warnTotal(r)}<p class="tiny faint">Komponen tidak dijumlahkan menjadi 100%: sebagian penjualan belum dihitung dan tiap laporan punya definisi sendiri. Berdasarkan laporan yang diunggah. Belum merupakan rekonsiliasi pencairan dana.</p>`;
  }

  /** Cuplikan produk: urutan dari angka engine (laba produk, status), tanpa status kepastian baru. */
  /* ---------- kebocoran untung (Langkah 3, KAMUS A.22) ----------
   * Gratis & tamu: total, 3 produk terburuk, 3 tindakan. Pro: semua. Semua dampak = perkiraan dengan asumsi tertulis. */
  const ASUMSI = {
    jumlah_dan_potongan_sama: 'Perkiraan, bila jumlah terjual dan persen potongan marketplace tetap sama.',
    berhenti_menjual_rugi: 'Perkiraan kerugian yang tidak terjadi bila produk ini berhenti dijual rugi. Harga impas belum bisa dihitung.',
    biaya_refund: 'Semua pesanan produk ini direfund atau batal, tetapi marketplace tetap memotong biaya. Kerugiannya dari refund, bukan dari harga.',
  };
  const tindakanTeks = (t) => (t.jenis === 'naikkan_ke_impas' ? `Naikkan harga ke ${fmt(t.ke)} (harga impas, sekarang rata-rata ${fmt(t.dari)})`
    : t.jenis === 'naikkan_ke_target' ? `Naikkan harga ke ${fmt(t.ke)} (harga target, sekarang rata-rata ${fmt(t.dari)})`
      : t.jenis === 'biaya_pesanan_refund' ? 'Rugi dari biaya pesanan yang direfund; cek alasan retur di Retur & refund'
        : 'Tinjau harga dan modalnya, atau hentikan penjualan yang rugi');
  function bocorCard(r, lengkap) {
    if (!r || !r.ready || !r.kebocoran) return '';
    const k = r.kebocoran, pro = isPro(), N = CekAkses.BATAS_KEBOCORAN_GRATIS;
    const bisaBuka = !perluAkun('produk');
    const nama = (x) => `${bisaBuka ? `<button type="button" class="lk-name" data-prod="${esc(x.key)}">` : '<span class="lk-name">'}<i class="sw" style="background:var(--${x.platform})" aria-hidden="true"></i>${esc(x.name)}<span class="lk-plat">${PNAME[x.platform]}</span>${bisaBuka ? '</button>' : '</span>'}`;
    const batas = (arr) => (pro ? (lengkap ? arr : arr.slice(0, N)) : arr.slice(0, N));
    const rugi = batas(k.kerugian.produk), tindakan = batas(k.tindakan);
    const sisaRugi = k.kerugian.produk.length - rugi.length;
    const bersih = k.kerugian.total <= 0 && k.potensi.total <= 0;
    const v = k.voucher;
    const head = `<div class="card-header"><h3 id="bocor-t">Kebocoran untung${qi('kebocoran')}</h3><p>Dari ${num(k.dinilai)} produk yang modalnya diketahui</p></div>`;
    if (bersih) return `<section class="section-card bocor" aria-labelledby="bocor-t">${head}
      <div class="mini-empty"><span class="status verified">Tidak ada produk yang rugi atau di bawah target margin</span>
      ${k.belumDinilai.produk ? `<p class="small muted">${num(k.belumDinilai.produk)} produk (penjualan ${fmt(k.belumDinilai.sales)}) belum bisa dinilai karena modalnya belum diisi.</p>` : ''}</div></section>`;
    return `<section class="section-card bocor" aria-labelledby="bocor-t">${head}
      <div class="bocor-hero">
        <div class="bh-main"><span class="bh-k">Hilang dari produk rugi</span>
          <b class="bh-v ${k.kerugian.total > 0 ? 'neg' : ''}">${k.kerugian.total > 0 ? `−${fmt(k.kerugian.total)}` : fmt(0)}</b>
          <span class="bh-s">${k.kerugian.produk.length ? `${num(k.kerugian.produk.length)} produk laku tetapi rugi` : 'Tidak ada produk yang rugi'}</span></div>
        <div class="bh-side">
          <div class="bh-stat"><span>Potensi tambahan${qi('potensi_target')}</span><b class="pos">+${fmt(k.potensi.total)}</b><small>bila ${num(k.potensi.produk.length)} produk tipis mencapai target margin ${pct(k.target, 0)} · perkiraan</small></div>
          ${v && v.penjual > 0 ? `<div class="bh-stat"><span>Voucher dari kantong Anda${qi('voucher_penjual')}</span><b>${fmt(v.penjual)}</b><small>${ok(v.pctPenjualan) ? `${pct(v.pctPenjualan, 1)} penjualan Shopee · ` : ''}sudah termasuk dalam laba</small></div>` : ''}
        </div>
      </div>
      <div class="bocor-cols">
        ${rugi.length ? `<div><h4 class="bc-t">Produk paling merugi</h4><ol class="bc-list">${rugi.map((x) => `<li>${nama(x)}<span class="bc-v neg">−${fmt(x.nilai)}</span></li>`).join('')}</ol>
          ${sisaRugi > 0 && !(pro && lengkap) ? `<p class="tiny faint">${pro ? `${num(sisaRugi)} produk rugi lainnya.` : `${num(sisaRugi)} produk rugi lainnya tersedia di Pro.`}</p>` : ''}</div>` : ''}
        ${tindakan.length ? `<div><h4 class="bc-t">Yang bisa dilakukan</h4><ol class="bc-act">${tindakan.map((t) => `<li><div class="ba-top">${nama(t)}<span class="bc-v pos">+${fmt(t.dampak)}</span></div>
          <p class="ba-do">${tindakanTeks(t)}</p><p class="tiny faint">${ASUMSI[t.asumsi] || 'Perkiraan.'}</p></li>`).join('')}</ol>
          ${k.tindakan.length > tindakan.length && !(pro && lengkap) ? `<p class="tiny faint">${pro ? `${num(k.tindakan.length - tindakan.length)} tindakan lainnya di halaman Produk.` : `${num(k.tindakan.length - tindakan.length)} tindakan lainnya tersedia di Pro.`}</p>` : ''}</div>` : ''}
      </div>
      <div class="bocor-foot">
        ${v && v.diskonShopee ? `<p class="tiny faint">"Diskon Produk dari Shopee" ${fmt(Math.abs(v.diskonShopee))} tidak disebut sebagai voucher Anda: artinya masih menunggu kepastian.</p>` : ''}
        ${k.belumDinilai.produk ? `<p class="tiny faint">${num(k.belumDinilai.produk)} produk (penjualan ${fmt(k.belumDinilai.sales)}) belum dinilai karena modalnya belum diisi.</p>` : ''}
        ${!pro && (k.kerugian.produk.length > N || k.tindakan.length > N) ? '<button class="btn sm" type="button" data-upgrade>Lihat semua dengan Pro</button>' : !lengkap && bisaBuka && (k.kerugian.produk.length > N || k.tindakan.length > N) ? '<button class="card-action" type="button" data-go="produk">Lihat semua di Produk</button>' : ''}
      </div>
    </section>`;
  }
  function productPreview(r) {
    const head = (n) => `<div class="card-header"><h3 id="prod-t">Produk</h3>${n ? `<button class="card-action" type="button" data-go="produk">Lihat semua produk (${num(n)})</button>` : ''}</div>`;
    if (!r.products.length) return `${head(0)}<div class="mini-empty"><p class="small muted">Belum ada rincian produk. Laporan penghasilan TikTok sering tidak mencantumkan produk.</p>${ctaBtn({ label: 'Unggah export pesanan', go: 'data', section: 'unggah' })}</div>`;
    const known = r.products.filter((p) => ok(p.margin));
    if (!known.length) return `${head(r.products.length)}<div class="mini-empty"><p class="small muted">Laba per produk muncul setelah modal produk diisi.</p>${ctaBtn({ label: 'Lengkapi modal', go: 'data', section: 'modal' })}</div>`;
    const top = [...known].sort((a, b) => b.margin - a.margin).slice(0, 3);
    const weak = known.filter((p) => p.health === 'rugi' || p.health === 'tipis' ).sort((a, b) => a.margin - b.margin).filter((p) => !top.includes(p)).slice(0, 3);
    const HL = { rugi: ['danger', 'Rugi'], tipis: ['pending', 'Tipis'], sehat: ['verified', 'Sehat'] };
    const row = (p) => `<li class="pp-row"><i class="sw" style="background:var(--${p.platform})" aria-hidden="true"></i><span class="pp-name">${esc(p.name)}<span class="sr-only"> (${PNAME[p.platform]})</span></span>
      <span class="pp-val ${p.margin < 0 ? 'neg' : ''}">${fmt(p.margin)}</span><span class="pp-pct">${pct(p.pct)}</span>${HL[p.health] ? `<span class="status ${HL[p.health][0]}">${HL[p.health][1]}</span>` : '<span></span>'}</li>`;
    const list = (title, arr) => (arr.length ? `<div class="pp-group"><span class="pp-k">${title}</span><ul>${arr.map(row).join('')}</ul></div>` : '');
    return `${head(r.products.length)}<div class="pp-cols">${list('Laba terbesar', top)}${list('Rugi atau di bawah target', weak)}</div>
      <p class="tiny faint">Laba produk dan margin (laba ÷ penjualan produk) dari perhitungan per produk.</p>`;
  }

  /**
   * Nota laba: Penjualan − potongan = dana diterima − modal − packing − kerugian retur (− biaya operasional) = laba.
   * Semua nilai dari engine. Nilai yang belum diketahui ditulis "Belum diketahui", tidak pernah Rp0.
   * Tanda "=" hanya dipakai bila angka engine memang cocok; bila laporan memuat komponen lain, tanda tidak dipaksakan.
   */
  function nota(r) {
    const lines = [];
    const L = (op, label, v, cls = '', note = '', key = '') => lines.push(`<div class="ln ${cls}"><dt>${op ? `<span class="op" aria-hidden="true">${op}</span>` : ''}<span class="lbl-t">${label}${key ? qi(key, label) : ''}</span>${note ? `<small>${note}</small>` : ''}</dt><dd>${ok(v) ? fmt(v) : '<span class="unk">Belum diketahui</span>'}</dd></div>`);
    const isDrop = typeOf(st()) === 'dropship';
    const rb = r.kepastian.risikoBarang, opex = r.fixedMonthly > 0, OT = CekReport.opexTampil(r);
    // Pengecekan kecocokan hanya memilih tanda "=", tidak menghasilkan angka baru.
    const near = (a, b) => ok(a) && ok(b) && Math.abs(a - b) < 1;
    L('', 'Penjualan', r.totalSales, '', `${num(r.orders)} pesanan terjual${heldShort(r)}`, 'penjualan');
    L('−', 'Potongan marketplace', r.totalFees, 'minus', `${pct(-r.totalFees / r.totalSales)} dari penjualan`, 'potongan');
    L(near(r.totalSales + r.totalFees, r.totalReceived) ? '=' : '', 'Dana diterima', r.totalReceived, 'sub', near(r.totalSales + r.totalFees, r.totalReceived) ? '' : 'menurut laporan; ada komponen lain di luar penjualan dan potongan', 'dana_diterima');
    if (r.ready) {
      // Dana dari pesanan yang dikeluarkan dari laba (modal tidak diketahui), langsung dari engine. Bisa negatif.
      const unknown = r.kepastian.cakupan.dikeluarkan.danaDiterima;
      const ck = r.kepastian.cakupan;
      if (Math.abs(unknown) >= 1) L('−', 'Dana dari pesanan yang HPP-nya belum diketahui', -unknown, 'muted', `${num(ck.dikeluarkan.jumlahPesanan)} pesanan, tidak dihitung sampai modal atau jumlah unitnya diketahui${daftarKeluar(ck.dikeluarkanDaftar, ck.dikeluarkan.jumlahPesanan)}`, 'tanpa_modal');
      L('−', 'Modal / HPP', -r.totalModal, 'minus', '', 'modal');
      if (r.knownPacking) L('−', isDrop ? 'Biaya dropship' : 'Packing', -r.knownPacking, 'minus', '', isDrop ? 'dropship_fee' : 'packing');
      // Kasus "tidak kembali" tanpa nilai tidak dikurangkan dan tidak ditampilkan sebagai Rp0.
      if (r.lostCertain || rb.kerugianTanpaNilai) L('−', 'Kerugian retur', r.lostCertain ? -r.lostCertain : NaN, 'minus', rb.kerugianTanpaNilai ? `+ ${num(rb.kerugianTanpaNilai)} kasus nilainya belum diketahui.` : 'barang yang Anda tandai tidak kembali', 'retur_hilang');
      // B2: kompensasi barang hilang yang modalnya diketahui (kompensasi − modal barang hilang).
      if (r.penyesuaian && r.penyesuaian.kompensasi.masukLaba.length) L(r.penyesuaian.kompensasi.bersih < 0 ? '−' : '+', 'Kompensasi barang hilang (bersih)', r.penyesuaian.kompensasi.bersih, r.penyesuaian.kompensasi.bersih < 0 ? 'minus' : '', 'ganti rugi marketplace dikurangi modal barang yang hilang');
      if (opex) { L('=', 'Laba setelah modal', r.totalMargin, 'sub', '', 'margin_kotor'); L('−', 'Biaya operasional', -r.opex, 'minus', `${fmt(r.fixedMonthly)} per bulan ${OT.asal} × ${teksBulan(r)}`, 'opex'); }
    } else L('−', 'Modal / HPP', NaN, 'minus', 'modal produk belum diisi', 'modal');
    const total = opex ? r.netProfit : r.totalMargin;
    const label = OT.label;
    const notes = [CekReport.peringatanTotal(r).teks, OT.catatan || (opex ? 'Setelah biaya operasional yang tercatat.' : 'Biaya operasional belum dicatat.'),
      r.coverage < 0.995 ? `Dari ${pct(r.coverage, 0)} penjualan yang masuk dalam perhitungan.` : '',
      // B1: rentang laba menggantikan "bisa turun" (sudah mencakup retur belum dicek + refund penuh tanpa catatan, tanpa hitung ganda).
      rentangTeks(r)].filter(Boolean).join(' ');
    return `<section class="nota" aria-label="Nota laba">
      <div class="nota-head"><b>Nota laba</b><span>${tgl(r.first)} sampai ${tgl(r.last)}<br>${['shopee', 'tiktok'].filter((k) => r.has[k]).map((k) => PNAME[k]).join(' dan ')}</span></div>
      <dl>${lines.join('')}</dl>
      <div class="nota-total"><span class="lbl"><span class="op" aria-hidden="true">=</span>${label}${qi(opex ? 'laba_bersih' : 'margin_total', label)}</span>
        ${r.ready ? `<span class="big ${total < 0 ? 'neg' : ''}">${fmt(total)}</span><span class="note">${notes}</span>`
          : `<span class="big faint">Belum dihitung</span><span class="note">${CekReport.peringatanTotal(r).teks} Isi modal produk agar laba bisa dihitung.</span>`
          + '<button class="btn sm primary" type="button" data-go="data" data-section="modal" style="justify-self:start;margin-top:6px">Isi modal</button>'}
      </div>${isianLuar(r)}</section>`;
  }
  /** A.25: pemasukan di luar marketplace (isian seller) dan laba setelahnya, terpisah dari laba utama. */
  function isianLuar(r) {
    const pl = r.pemasukanLain;
    if (!r.ready || !pl || !(pl.total > 0)) return '';
    return `<div class="nota-isian"><dl>
      <div class="ln"><dt><span class="op" aria-hidden="true">+</span><span class="lbl-t">Pemasukan di luar marketplace${qi('pemasukan_lain', 'Pemasukan di luar marketplace')}</span><small>isian Anda: ${esc(pl.rincian.map((x) => `${x.label || 'tanpa keterangan'} (${monthLong(x.bulan)})`).join(', '))}</small></dt><dd>${fmt(pl.total)}</dd></div>
      <div class="ln sub"><dt><span class="op" aria-hidden="true">=</span><span class="lbl-t">Laba setelah isian Anda</span><small>laba di atas + pemasukan yang Anda isi; tidak diperiksa dari laporan marketplace</small></dt><dd><b class="${r.labaSetelahIsian < 0 ? 'neg' : ''}">${fmt(r.labaSetelahIsian)}</b></dd></div>
    </dl></div>`;
  }
  /** B1 (keputusan pemilik 31 Okt 2026): laba dalam rentang bila ada barang refund/retur yang nasibnya belum diketahui.
   *  Angka dari engine (kepastian.rentangLaba); tidak dihitung ulang di sini. */
  function rentangTeks(r) {
    const R = r.kepastian && r.kepastian.rentangLaba;
    if (!R) return '';
    const v = r.fixedMonthly > 0 && R.setelahOperasional ? R.setelahOperasional : R;
    const tanpa = R.kelompokTanpaNilai ? ` ${num(R.kelompokTanpaNilai)} pesanan refund nilainya belum diketahui, jadi bisa lebih rendah lagi.` : '';
    if (!(R.eksposur > 0)) return tanpa ? `Nasib barang refund belum jelas:${tanpa}` : '';
    return `Rentang ${fmt(v.bawah)} (bila barang refund yang belum jelas tidak kembali) sampai ${fmt(v.atas)} (bila kembali).${tanpa}`;
  }
  /** B4 / A.17: bulan dianggap lengkap hanya menurut status engine (periode resmi s.d. 14 hari setelah akhir bulan). */
  const blmLengkap = (m) => !m.lengkap || m.lengkap.status !== 'lengkap';
  function facts(r) {
    // B4: perbandingan bulan terakhir vs sebelumnya hanya memakai bulan yang lengkap.
    const ms = r.months.filter((m) => m.total.sales > 0 && !blmLengkap(m));
    const a = ms[ms.length - 1], b = ms[ms.length - 2];
    const running = false;
    const delta = (x, y) => { if (!ok(x) || !ok(y) || !y) return ''; const d = (x - y) / Math.abs(y); return `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${pct(Math.abs(d), 0)}</span>`; };
    const target = st().targetProfit;
    const msKnown = r.months.filter((m) => mKnown(m.total));
    const hitN = ok(target) && target > 0 && r.ready ? msKnown.filter((m) => (r.fixedMonthly ? m.total.net : m.total.margin) >= target).length : null;
    // Laba bulan tanpa penjualan bermodal belum diketahui → NaN (tampil "—"), bukan Rp0; selisih juga tidak dihitung.
    const key = (m) => (r.ready ? (mKnown(m.total) ? m.total.margin : NaN) : m.total.sales);
    // Sama dengan sampul PDF: rata-rata hanya untuk data ≥ 1 bulan; di bawah itu laba periode data (bukan ekstrapolasi).
    const lb = CekReport.labaBulanan(r), lbDasar = lb.dasar === 'laba_dari_data_tersedia' ? CekReport.opexTampil(r).label.toLowerCase() : 'laba setelah modal';
    const lbSeb = r.statusHpp && r.statusHpp.total === 'sebagian' ? ', dari penjualan yang modalnya diketahui' : '';
    const lbNote = lb.jenis === 'rata' ? `${lbDasar} dibagi ${teksBulan(r)}${r.dasarBulan && r.dasarBulan.jenis === 'bulan_pesanan' ? '' : ' (dinormalisasi per 30,4 hari)'}${lbSeb}`
      : lb.jenis === 'periode' ? `${lbDasar} selama ${num(r.days)} hari data, belum sebulan penuh${lbSeb}` : 'modal belum diisi';
    return `<div class="facts">
      <div class="fact"><span>${lb.label}${qi('rata_bulan')}</span><b class="${lb.nilai < 0 ? 'neg' : ''}">${lb.jenis === 'belum' ? '<span class="unk">Belum diketahui</span>' : fmt(lb.nilai)}</b><small>${lbNote}</small></div>
      <div class="fact"><span>Laba per pesanan${qi('margin_pesanan')}</span><b>${r.ready ? fmt(r.perOrder) : '—'}</b><small>dari ${num(r.orders)} pesanan</small></div>
      ${a && b ? `<div class="fact"><span>${monthLong(a.month)}${running ? ' (berjalan)' : ''}${qi('bulan_ini')}</span><b>${ok(key(a)) ? fmt(key(a)) : '<span class="unk">Belum diketahui</span>'}</b><small>${r.ready ? 'laba' : 'penjualan'} ${delta(key(a), key(b))} dibanding ${monthLabel(b.month)}</small></div>
      <div class="fact"><span>Potongan ${monthLabel(a.month)}${qi('potongan_bulan')}</span><b>${pct(-a.total.fees / (a.total.sales || 1))}</b><small>${pct(-b.total.fees / (b.total.sales || 1))} di ${monthLabel(b.month)}</small></div>`
      : `<div class="fact"><span>Potongan marketplace${qi('potongan')}</span><b>${pct(-r.totalFees / r.totalSales)}</b><small>${fmt(-r.totalFees)}</small></div><div class="fact"><span>Modal diketahui${qi('modal_diketahui')}</span><b>${pct(r.coverage, 0)}</b><small>dari penjualan</small></div>`}
      ${hitN !== null ? `<div class="fact" style="grid-column:1/-1;border-right:0;border-top:1px solid var(--line)"><span>Target ${r.fixedMonthly ? 'laba' : 'laba setelah modal'} ${fmt(target)} per bulan${qi('target_laba')}</span><b>${hitN} dari ${msKnown.length} bulan</b><small>mencapai target</small></div>` : ''}
    </div>`;
  }
  const insightItem = (i) => `<li class="insight ${i.level}"><span class="bar" aria-hidden="true"></span><div><b>${esc(i.title)}</b><p>${esc(i.detail)}</p>${i.action ? `<div class="act">${esc(i.action)}</div>` : ''}</div></li>`;
  const lockVeil = (title, body) => `<div class="veil"><div><span class="badge pro">PRO</span><b>${esc(title)}</b><span class="small muted">${esc(body)}</span>
    <button class="btn sm primary" type="button" data-upgrade>Buka dengan Pro</button></div></div>`;

  function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x || 1)); const n = x / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  /* ---------- produk (UI-3): angka per produk dari engine; UI hanya menyaring, mengurutkan, dan menampilkan ---------- */
  const HEALTH = { sehat: 'Sehat', tipis: 'Tipis', rugi: 'Rugi', unknown: 'Modal belum ada' };
  const healthChip = (h) => `<span class="chip ${HEALTH[h] ? h : 'unknown'}">${HEALTH[h] || HEALTH.unknown}</span>`;
  const healthWhy = (p, r) => ({
    sehat: `Laba positif dan margin mencapai target ${pct(r.target, 0)}.`,
    tipis: `Masih untung, tetapi margin di bawah target ${pct(r.target, 0)}.`,
    rugi: 'Laba produk negatif, atau harga rata-rata di bawah harga impas.',
  })[p.health] || 'Modal produk belum diketahui, jadi laba produk belum dihitung (bukan dianggap nol).';
  const SORTS = [['margin', 'Laba terbesar'], ['margin-asc', 'Laba terkecil'], ['sales', 'Penjualan terbesar'], ['qty', 'Terjual terbanyak'], ['pct-asc', 'Margin terendah']];
  const sold = (p) => (p.qtyKnown ? num(p.qty) : `${num(p.rows)}×`);
  const money = (v, unknownText = 'Belum diketahui') => (ok(v) ? `<span class="${v < 0 ? 'neg' : ''}">${fmt(v)}</span>` : `<span class="unk">${unknownText}</span>`);
  function viewProduk() {
    const { r } = last;
    if (!r.products.length) return `<div class="panel empty"><span class="ic">${svg('produk', 24)}</span><h2>Belum ada rincian produk</h2><p>Laporan penghasilan TikTok sering tidak mencantumkan produk. Unggah export pesanan TikTok atau laporan Shopee untuk melihat analisis per produk.</p><button class="btn primary" type="button" data-go="data">Unggah file</button></div>`;
    return `${bocorCard(r, true)}<section class="section-card prod-card" aria-label="Daftar produk">
      <div class="prod-toolbar">
        <div class="prod-search"><label class="sr-only" for="q">Cari produk atau SKU</label>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
          <input class="plain" id="q" type="search" placeholder="Cari produk atau SKU" value="${esc(view.q)}" autocomplete="off"></div>
        <div class="prod-sort"><label for="sort">Urutkan</label><select class="compact" id="sort">${SORTS.map(([k, l]) => `<option value="${k}" ${view.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="prod-filters" id="prod-filters" role="group" aria-label="Saring menurut status"></div>
      <p class="sr-only" id="prod-count" aria-live="polite"></p>
      <div id="product-table" class="prod-list"></div>
    </section>`;
  }
  function renderProducts(animate = false) {
    const box = $('#product-table');
    if (!box || !last) return;
    const { r } = last;
    const q = Engine.norm(view.q);
    const val = (x) => (ok(x) ? x : -Infinity);
    const sorters = { margin: (a, b) => val(b.margin) - val(a.margin), 'margin-asc': (a, b) => (ok(a.margin) ? a.margin : Infinity) - (ok(b.margin) ? b.margin : Infinity),
      'pct-asc': (a, b) => (ok(a.pct) ? a.pct : Infinity) - (ok(b.pct) ? b.pct : Infinity), sales: (a, b) => b.sales - a.sales, qty: (a, b) => b.qty - a.qty };
    // Saringan status hanya menampilkan status yang memang ada di data.
    const counts = {}; r.products.forEach((p) => { const h = HEALTH[p.health] ? p.health : 'unknown'; counts[h] = (counts[h] || 0) + 1; });
    if (view.prodFilter !== 'all' && !counts[view.prodFilter]) view.prodFilter = 'all';
    const fbox = $('#prod-filters');
    if (fbox) fbox.innerHTML = [['all', 'Semua', r.products.length], ...['sehat', 'tipis', 'rugi', 'unknown'].filter((h) => counts[h]).map((h) => [h, HEALTH[h], counts[h]])]
      .map(([k, l, n]) => `<button type="button" class="fchip psum ${k}" data-pfilter="${k}" aria-pressed="${view.prodFilter === k}"><b class="n">${num(n)}</b><span class="pl">${k === 'all' ? '' : `<i class="fdot ${k}" aria-hidden="true"></i>`}${k === 'all' ? 'Semua produk' : l}</span></button>`).join('')
      // sebaran status (lebar = jumlah produk per status; gambar saja)
      + `<div class="ps-dist" aria-hidden="true">${['sehat', 'tipis', 'rugi', 'unknown'].filter((h) => counts[h]).map((h) => `<i class="${h}" style="flex:${counts[h]}"></i>`).join('')}</div>`;
    let list = r.products.filter((p) => (!q || Engine.norm(`${p.name} ${p.sku} ${p.code}`).includes(q)) && (view.prodFilter === 'all' || (HEALTH[p.health] ? p.health : 'unknown') === view.prodFilter));
    if (view.sort === 'pct-asc') list = list.filter((p) => p.rows >= 3);
    list.sort(sorters[view.sort] || sorters.margin);
    const pro = isPro(), FREE = BATAS_GRATIS.produk;
    const shown = !pro ? list.slice(0, FREE) : view.showAll ? list : list.slice(0, 20);
    const nameCell = (p) => `<button type="button" class="prod-open" data-prod="${esc(p.key)}">${PLAT_DOT(p.platform)}<span class="pn">${esc(p.name)}</span></button>${p.variant && p.variant !== 'Default' ? `<span class="pv">${esc(p.variant)}</span>` : ''}<span class="sr-only">, ${PNAME[p.platform]}</span>`;
    const row = (p, i) => `<tr data-prod="${esc(p.key)}" style="--i:${Math.min(i, 12)}" class="h-${HEALTH[p.health] ? p.health : 'unknown'} ${p.key === view.prodKey && sheetKind === 'produk' ? 'is-selected' : ''}"><th scope="row">${nameCell(p)}</th><td>${sold(p)}</td><td>${fmt(p.sales)}</td><td>${p.modalKnown ? `${fmt(p.modal)}${p.modalRiwayat ? '<span class="pv">per tanggal · perkiraan</span>' : ''}` : '<span class="unk">Belum diketahui</span>'}</td>
      <td>${money(p.margin)}</td><td>${ok(p.pct) ? `<span class="mcell"><span class="${p.pct < 0 ? 'neg' : ''}">${pct(p.pct)}</span><span class="mbar" aria-hidden="true"><i style="--m:${Math.max(2, Math.min(100, Math.abs(p.pct) * 200)).toFixed(0)}%"></i></span></span>` : '<span class="faint">—</span>'}</td><td>${ok(p.breakEven) ? fmt(p.breakEven) : '<span class="faint">—</span>'}</td><td>${healthChip(p.health)}</td><td class="row-go" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg></td></tr>`;
    const card = (p, i) => `<li style="--i:${Math.min(i, 12)}"><button type="button" class="pcard" data-prod="${esc(p.key)}" aria-label="${esc(p.name)}, ${PNAME[p.platform]}. Laba ${ok(p.margin) ? fmt(p.margin) : 'belum diketahui'}. Status ${HEALTH[p.health] || HEALTH.unknown}. Buka detail.">
      <span class="pc-top"><span class="pc-name">${PLAT_DOT(p.platform)}${esc(p.name)}</span>${healthChip(p.health)}</span>
      <span class="pc-meta"><span class="pc-plat">${PNAME[p.platform]}</span>${sold(p)} terjual${p.variant && p.variant !== 'Default' ? ` · ${esc(p.variant)}` : ''}</span>
      <span class="pc-nums"><span><small>Laba</small>${money(p.margin)}</span><span><small>Margin</small>${ok(p.pct) ? pct(p.pct) : '—'}</span><span><small>Penjualan</small>${fmt(p.sales)}</span></span></button></li>`;
    const head = `<thead><tr><th scope="col">Produk</th><th scope="col">Terjual${qi('terjual')}</th><th scope="col">Penjualan</th><th scope="col">HPP / Modal${qi('modal')}</th><th scope="col">Laba${qi('margin_produk')}</th><th scope="col">Margin${qi('margin_pct')}</th><th scope="col">Harga impas${qi('harga_impas')}</th><th scope="col">Status${qi('status')}</th><th scope="col" class="row-go"><span class="sr-only">Detail</span></th></tr></thead>`;
    const empty = `<div class="mini-empty"><p class="small muted">Tidak ada produk yang cocok${view.q ? ` dengan “${esc(view.q)}”` : ''}.</p></div>`;
    box.innerHTML = `${shown.length ? `<div class="tablewrap prod-table"><table class="data">${head}<tbody>${shown.map(row).join('')}</tbody></table></div>
      <ul class="pcards">${shown.map(card).join('')}</ul>` : empty}
      ${!pro && list.length > FREE ? `<div class="locked" style="min-height:200px"><div class="tablewrap blur" aria-hidden="true"><table class="data"><tbody>${list.slice(FREE, FREE + 4).map(row).join('')}</tbody></table></div>${lockVeil(`${num(list.length - FREE)} produk lainnya`, 'Lihat semua produk, status rugi atau tipis, dan harga yang disarankan.')}</div>` : ''}
      ${pro && list.length > 20 ? `<button class="btn quiet" type="button" id="show-all" style="margin-top:8px">${view.showAll ? 'Tampilkan lebih sedikit' : `Tampilkan semua ${num(list.length)} produk`}</button>` : ''}
      <p class="tiny faint prod-foot">${num(list.length)} produk${list.length !== r.products.length ? ` dari ${num(r.products.length)}` : ''}. Harga impas: harga minimum agar tidak rugi. Tanda × berarti jumlah baris, karena jumlah barang tidak tercatat.${view.sort === 'pct-asc' ? ' Urutan margin terendah hanya memuat produk dengan minimal 3 baris pesanan.' : ''} Ketuk produk untuk melihat detail dan harga target.</p>`;
    const live = $('#prod-count'); if (live) live.textContent = `${num(list.length)} produk ditampilkan.`;
    if (animate) { box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); }
  }
  /** Laci detail produk: hanya angka engine untuk produk itu. */
  function productSheet(r) {
    const p = r && r.products.find((x) => x.key === view.prodKey);
    const head = (t) => `<div class="d-head"><h2 id="sheet-t">${t}</h2><button class="x" type="button" data-sheet-close aria-label="Tutup">×</button></div>`;
    if (!p) return `${head('Produk')}<div class="d-body"><p class="small muted">Produk tidak ditemukan pada filter saat ini.</p></div>`;
    const item = (k, v, sub = '') => `<div><dt>${k}</dt><dd>${v}${sub ? `<small>${sub}</small>` : ''}</dd></div>`;
    const ids = [p.sku && `SKU ${esc(p.sku)}`, p.code && p.code !== p.sku && `Kode ${esc(p.code)}`, p.variant && p.variant !== 'Default' && `Variasi ${esc(p.variant)}`].filter(Boolean);
    return `${head(esc(p.name))}<div class="d-body pd">
      <div class="pd-meta"><span class="pd-plat">${PLAT_DOT(p.platform)}${PNAME[p.platform]}</span>${ids.map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="pd-status">${healthChip(p.health)}<p class="small muted">${healthWhy(p, r)}</p></div>
      <h3 class="pd-sec">Angka produk</h3>
      <dl class="pd-grid">
        ${item('Laba', money(p.margin), ok(p.margin) ? 'setelah potongan, modal, dan packing produk ini' : '')}
        ${item('Margin', ok(p.pct) ? pct(p.pct) : '<span class="unk">Belum diketahui</span>', ok(p.pct) ? 'laba ÷ penjualan produk' : '')}
        ${item('Terjual', p.qtyKnown ? `${num(p.qty)} barang` : `${num(p.rows)} baris pesanan`, p.qtyKnown ? `${num(p.rows)} baris pesanan` : 'jumlah barang tidak tercatat')}
        ${item('Penjualan', fmt(p.sales))}
        ${item('Potongan marketplace', money(p.fees))}
        ${item('Modal / HPP', p.modalKnown ? fmt(p.modal) : '<span class="unk">Belum diketahui</span>', p.modalRiwayat ? `modal per tanggal pesanan${p.modalRiwayat === 'rata' ? ' (rata-rata kulakan)' : ''} · perkiraan` : ok(p.unitCost) ? `${fmt(p.unitCost)} per unit` : 'modal per unit belum diisi')}
        ${ok(p.packing) && p.packing ? item('Packing', fmt(p.packing)) : ''}
      </dl>
      <h3 class="pd-sec">Harga</h3>
      <div class="pd-prices">
        <div><span>Harga rata-rata</span><b>${ok(p.avgPrice) ? fmt(p.avgPrice) : '—'}</b></div>
        <div><span>Harga impas</span><b>${ok(p.breakEven) ? fmt(p.breakEven) : '—'}</b></div>
        <div class="tgt"><span>Harga target <small>margin ${pct(r.target, 0)}</small></span><b>${ok(p.targetPrice) ? fmt(p.targetPrice) : '—'}</b></div>
      </div>
      <div class="pd-cta">
        <button class="btn primary" type="button" data-sim-prod="${esc(p.key)}">Buka simulator harga</button>
        ${demo ? '' : `<button class="btn" type="button" data-fix-modal="${esc(p.key)}">${p.modalKnown ? 'Perbaiki modal' : 'Isi modal'}</button>`}
      </div>
      <p class="tiny faint">Angka dari perhitungan per produk di Cek Untung. Simulator diisi harga rata-rata${ok(p.unitCost) ? ' dan modal per unit' : ''} produk ini.</p>
    </div>`;
  }

  /* ---------- laba (UI-3): semua angka dari engine; UI hanya menyusun dan memberi label ---------- */
  const barRows = (rows, total) => {
    const max = Math.max(...rows.map((x) => Math.abs(x.v)), 1);
    return rows.map((x) => `<div class="barrow"><span>${esc(x.label)}${x.k ? qi(x.k, x.label) : ''}</span><div class="track"><i style="width:${(Math.abs(x.v) / max) * 100}%"></i></div><span class="num">${fmt(x.v)} <span class="faint">${pct(Math.abs(x.v) / total)}</span></span></div>`).join('');
  };
  const PLAT_DOT = (k) => `<i class="sw" style="background:var(--${k})" aria-hidden="true"></i>`;
  /** Status laba & modal: dipakai kartu angka utama halaman Laba (sama dengan Ringkasan). */
  function labaKpis(r) {
    const K = r.kepastian, c = K.cakupan, opex = r.fixedMonthly > 0, OT = CekReport.opexTampil(r);
    const finalBadge = K.laba.final ? '<span class="status verified">Final</span>'
      : '<button type="button" class="status pending final-badge" data-sheet="kepastian" aria-haspopup="dialog" aria-label="Status laba: belum final. Lihat alasannya">Belum final</button>';
    const hppMixed = r.ready && (c.penjualan.estimasi || c.penjualan.estimasiMinimum || c.penjualan.belum);
    const card = (label, value, note, cls = '', extra = '', kind = '') => `<div class="metric-card ${cls}" ${kind ? `data-kpi="${kind}"` : ''}><span class="m-label">${kpiIc(kind)}${label}</span><span class="m-value ${typeof value === 'number' && value < 0 ? 'neg' : ''}">${typeof value === 'number' ? fmt(value) : value}</span>${extra}<span class="m-note">${note}</span></div>`;
    return `<section class="dash-hero laba-kpis" aria-label="Angka utama">
      ${card(`${OT.label}${qi(opex ? 'laba_bersih' : 'margin_total', OT.label)}`, r.ready ? (opex ? r.netProfit : r.totalMargin) : '<span class="faint">Belum dihitung</span>',
        `${r.ready ? `${OT.catatan ? esc(OT.catatan).replace(/\.$/, '') : opex ? 'setelah biaya operasional yang tercatat' : 'biaya operasional belum dicatat'}. ${pct(r.coverage, 0)} penjualan masuk dalam perhitungan` : 'isi modal produk agar laba bisa dihitung'}${heldShort(r)}${r.ready && rentangTeks(r) ? `. ${rentangTeks(r)}` : ''}`, 'is-hero', `<div class="m-status">${finalBadge}</div>`)}
      ${card(`Penjualan${qi('penjualan', 'Penjualan')}`, r.totalSales, `${num(r.orders)} pesanan terjual${heldShort(r)}`, '', '', 'sales')}
      ${card(`Modal / HPP${qi('modal', 'Modal')}`, r.ready ? r.totalModal : '<span class="faint">Belum diketahui</span>', r.ready ? 'dari penjualan yang modalnya diketahui' : 'modal belum diisi', '',
        hppMixed ? '<div class="m-status"><span class="status estimate">Sebagian perkiraan</span></div>' : r.ready && c.penjualan.terverifikasi > 0 ? '<div class="m-status"><span class="status verified">Terverifikasi</span></div>' : !r.ready ? '<div class="m-status"><span class="status unknown">Belum diketahui</span></div>' : '', 'modal')}
      ${card(`Potongan marketplace${qi('potongan', 'Potongan marketplace')}`, -r.totalFees, 'dipotong dari penjualan oleh marketplace', '', '', 'fees')}
    </section>`;
  }
  /** Jejak uang (agregat): tahapan dari penjualan sampai laba. Bukan pencocokan pencairan dana. */
  /* ---------- Jejak uang (Money Trace A1) ----------
   * Angka langkah 1–3 dan penyesuaian = angka engine yang sama (r.totalSales, r.totalFees, r.totalReceived,
   * r.adjustments). Yang baru hanya rincian refund dan status rekonsiliasi dari r.jejakUang; UI tidak menghitung apa pun. */
  const TR_ST = { terekonsiliasi: ['verified', 'Sesuai laporan dan terekonsiliasi'], berdasarkan_laporan: ['estimate', 'Berdasarkan laporan, belum sepenuhnya terekonsiliasi'],
    belum_tersedia: ['unknown', 'Belum tersedia'], perlu_dicek: ['pending', 'Perlu dicek'], perlu_rekonsiliasi: ['pending', 'Perlu rekonsiliasi'] };
  const trStatus = (s) => { const [c, l] = TR_ST[s] || TR_ST.belum_tersedia; return `<span class="status ${c} tr-st">${l}</span>`; };
  const TR_WHY = {
    tidak_cocok_ringkasan: 'jumlah baris tidak cocok dengan ringkasan resmi di file',
    gabungan_tidak_cocok: 'jumlah gabungan file tidak cocok dengan angka yang ditampilkan',
    tanda_refund_tidak_wajar: 'ada refund bernilai positif, tidak sesuai pola laporan',
    identitas_refund_tidak_cocok: 'di sebagian baris, subtotal setelah diskon + refund tidak sama dengan Total Pendapatan',
    kolom_tidak_ada: 'kolom yang dibutuhkan tidak ada di laporan yang diunggah',
    ringkasan_resmi_tidak_ada: 'ringkasan resmi untuk angka ini tidak ada di file',
    sheet_penyesuaian_tidak_ada: 'sheet Adjustment tidak ada di file',
    filter_tanggal: 'filter bulan sedang aktif, sedangkan ringkasan resmi mencakup seluruh periode file',
    konflik_antar_laporan: 'ada transaksi dengan isi berbeda di beberapa laporan; transaksi itu ditahan dan tidak dihitung',
    identitas_transaksi_belum_pasti: 'ada nomor transaksi yang sama dengan isi berbeda pada periode resmi yang tumpang tindih; belum pasti versi lain atau transaksi lain, jadi tetap dihitung',
    periode_resmi_rusak: 'periode resmi di sheet Laporan tidak terbaca',
    baris_di_luar_periode_resmi: 'ada transaksi dengan tanggal pembayaran di luar periode resmi file',
    zona_waktu_berbeda: 'zona waktu antarlaporan berbeda',
    cakupan_teramati: 'sebagian laporan tidak mencantumkan periode resmi; cakupannya hanya dari tanggal transaksi yang terlihat',
    laporan_tidak_saling_lengkap: 'ada transaksi yang tidak muncul di laporan lain yang mencakup tanggal yang sama',
    baris_non_pesanan: 'ringkasan file ikut memuat baris non-pesanan',
    hubungan_refund_belum_terbukti: 'kolom subtotal setelah diskon tidak ada, jadi hubungan refund dengan penjualan belum bisa dibuktikan',
  };
  // Sumber dan basis tanggal per komponen (teks tetap; angka tetap dari engine).
  const TR_SRC = {
    shopee: {
      penjualan: ['Penjualan', 'Sheet Penghasilan: Harga Produk + Jumlah Pengembalian Dana ke Pembeli + voucher penjual. Dicocokkan dengan "1. Total Pendapatan" di sheet Summary.', 'tanggal pesanan dibuat'],
      refund: ['Refund (sudah termasuk penjualan)', 'Kolom "Jumlah Pengembalian Dana ke Pembeli". Dicocokkan dengan baris yang sama di sheet Summary.', 'tanggal pesanan dibuat'],
      potongan: ['Potongan marketplace', 'Kolom biaya di sheet Penghasilan. Dicocokkan dengan "2. Total Pengeluaran".', 'tanggal pesanan dibuat'],
      dana: ['Dana pesanan dilepas', 'Kolom "Total Penghasilan". Dicocokkan dengan "3. Total yang Dilepas".', 'tanggal pesanan dibuat'],
      penyesuaian: ['Penyesuaian', 'Sheet Adjustment, kolom "Biaya Penyesuaian". Dicocokkan dengan "Total Penyesuaian".', 'tanggal penyesuaian dibuat'],
    },
    tiktok: {
      penjualan: ['Penjualan', 'Sheet Detail pesanan, kolom "Total Pendapatan" baris pesanan. Dicocokkan dengan sheet Laporan.', 'waktu pemesanan'],
      refund: ['Refund (sudah termasuk penjualan)', 'Kolom "Total pengembalian dana setelah diskon". Subtotal setelah diskon + refund = Total Pendapatan.', 'waktu pemesanan'],
      potongan: ['Potongan marketplace', 'Kolom "Total Biaya". Dicocokkan dengan sheet Laporan.', 'waktu pemesanan'],
      dana: ['Dana pesanan dilepas', 'Kolom "Jumlah penyelesaian pembayaran" baris pesanan. Dana pesanan + penyesuaian dicocokkan dengan sheet Laporan.', 'waktu pemesanan'],
      penyesuaian: ['Penyesuaian', 'Baris selain "Pesanan" di sheet Detail pesanan.', 'waktu pembayaran'],
    },
  };
  function traceSources(J) {
    const rows = (pf, x) => Object.entries(TR_SRC[pf]).map(([k, [label, src, basis]]) => {
      const c = x[k], why = (c.alasan || []).map((w) => TR_WHY[w]).filter(Boolean);
      const extra = k === 'refund' && ok(c.nilai) && c.jumlahPesanan ? ` ${num(c.jumlahPesanan)} pesanan (${num(c.penuh)} penuh, ${num(c.parsial)} sebagian).` : k === 'penyesuaian' ? ` ${num(c.jumlah)} transaksi; belum masuk laba.` : '';
      // Sheet Adjustment tidak ada → bukan "Rp0", melainkan tidak tercatat di file.
      const noSheet = k === 'penyesuaian' && !c.jumlah && (c.alasan || []).includes('sheet_penyesuaian_tidak_ada');
      return `<li><div class="ts-h"><b>${label}</b><span class="tr-v ${ok(c.nilai) && c.nilai < 0 ? 'neg' : ''}">${noSheet ? 'Tidak tercatat' : ok(c.nilai) ? fmt(c.nilai) : 'Belum tersedia'}</span></div>
        <p>${esc(src)}${extra} Basis tanggal: ${basis}.</p><div class="ts-st">${trStatus(c.status)}${why.length ? `<span>Alasan: ${esc(why.join('; '))}.</span>` : ''}</div></li>`;
    }).join('');
    const mp = Object.entries(J.marketplace).filter(([, x]) => x);
    return `<details class="tr-src"><summary>Sumber, tanggal, dan status per marketplace</summary>
      ${mp.map(([pf, x]) => `<p class="ts-pf">${PLAT_DOT(pf)}${PNAME[pf]} · ${num(x.file.jumlah)} Laporan Penghasilan${x.file.identik ? ` (+${num(x.file.identik)} file sama diabaikan)` : ''}</p>${x.gabungan.ditahan ? `<p class="ts-gab">${trStatus('perlu_rekonsiliasi')} ${num(x.gabungan.ditahan)} transaksi berbeda antarlaporan ditahan, tidak masuk angka di bawah.</p>` : x.gabungan.identitasBelumPasti ? `<p class="ts-gab">${trStatus('perlu_dicek')} ${num(x.gabungan.identitasBelumPasti)} transaksi dengan identitas belum pasti tetap dihitung; total perlu diverifikasi.</p>` : x.gabungan.duplikatDiabaikan ? `<p class="ts-gab">${num(x.gabungan.duplikatDiabaikan)} baris yang sama di beberapa laporan dihitung sekali.</p>` : ''}<ul class="ts-list">${rows(pf, x)}</ul>`).join('')}
      <p class="tiny faint">Angka pesanan dikelompokkan menurut tanggal pesanan, sedangkan periode Laporan Penghasilan mengikuti tanggal dana dilepas atau dibayar. Penyesuaian memakai tanggalnya sendiri. Jadi tidak semua angka di atas memakai basis tanggal yang sama.</p></details>`;
  }
  /* ---------- Money Trace Shopee v1: saldo penjual (CekSaldo) ----------
   * Hanya rekonsiliasi; tidak dipakai untuk penjualan, HPP, laba, atau margin. Mencakup seluruh periode file saldo. */
  const SD_ST = { cocok: ['verified', 'Cocok'], di_luar_periode: ['unknown', 'Di luar periode'], belum_direkonsiliasi: ['pending', 'Belum direkonsiliasi'],
    tidak_cukup_data: ['unknown', 'Tidak cukup data'] };
  const SD_WHY = {
    tanpa_data_bank: 'dana keluar dari Shopee; belum dicocokkan dengan rekening bank karena data bank tidak ada',
    status_belum_selesai: 'transaksi belum berstatus selesai', jenis_belum_dikenali: 'jenis transaksi belum dikenali',
    laporan_penghasilan_tidak_ada: 'Laporan Penghasilan Shopee belum diunggah', tanpa_nomor_pesanan: 'tanpa nomor pesanan',
    tidak_ada_di_penghasilan: 'nomor pesanan tidak ada di Laporan Penghasilan',
    tidak_ada_di_penghasilan_hari_terakhir: 'masuk saldo di hari terakhir periode Laporan Penghasilan yang diunggah, tetapi tidak ada di laporan itu; kemungkinan dilepas setelah laporan diunduh (di luar cakupan laporan, bukan uang hilang)',
    di_luar_periode_penghasilan: 'di luar periode Laporan Penghasilan yang diunggah', di_luar_periode_saldo: 'di luar periode laporan saldo yang diunggah',
    pasangan_sudah_dipakai: 'pasangannya sudah dipakai baris lain', versi_penghasilan_berbeda: 'isi pesanan berbeda di beberapa Laporan Penghasilan',
    nominal_berbeda: 'nominal berbeda dengan Laporan Penghasilan', tanggal_berbeda: 'tanggal berbeda dengan tanggal dana dilepas',
    nominal_atau_tanggal_berbeda: 'nominal atau tanggal berbeda dengan saldo', penyesuaian_tanpa_pasangan: 'penyesuaian ini tercatat di saldo, tetapi belum ada pasangan dengan tanggal dan nominal sama di sheet Adjustment Laporan Penghasilan',
    tidak_ada_di_saldo: 'tidak ada di laporan saldo', nilai_nol_tanpa_mutasi: 'bernilai Rp0, tidak ada mutasi saldo untuk dicocokkan',
  };
  const SD_JENIS = { pesanan: 'Penghasilan pesanan', penyesuaian: 'Penyesuaian', penarikan: 'Penarikan dana', lain: 'Transaksi lain' };
  function saldoTrace() {
    if (demo || typeof CekSaldo === 'undefined') return null;
    const sal = files.filter((f) => f.saldo && !f.error), inc = files.filter((f) => f.parsed && f.parsed.kind === 'shopee_income');
    return sal.length ? CekSaldo.trace(sal.map((f) => f.saldo), inc.map((f) => f.parsed)) : null;
  }
  const sdChip = (s, n, v) => { const [c, l] = SD_ST[s]; return `<span class="status ${c} sd-chip">${l} · ${num(n)}${ok(v) && n ? ` · ${fmt(v)}` : ''}</span>`; };
  function saldoPanel(t) {
    const S = t.saldo, sal = t.status.saldo;
    const kotak = [['Saldo awal', S.awal], ['Masuk', S.masuk], ['Keluar', S.keluar], ['Saldo akhir', S.akhir]]
      .map(([l, v]) => `<div class="sd-k"><span>${l}</span><b class="${v < 0 ? 'neg' : ''}">${fmt(v)}</b></div>`).join('');
    const kel = ['pesanan', 'penyesuaian', 'penarikan', 'lain'].filter((j) => t.kelompok[j].n)
      .map((j) => `<li><span>${SD_JENIS[j]}<small>${num(t.kelompok[j].n)} transaksi</small></span><b class="tr-v ${t.kelompok[j].jumlah < 0 ? 'neg' : ''}">${fmt(t.kelompok[j].jumlah)}</b></li>`).join('');
    const buka = t.item.filter((x) => x.status !== 'cocok');
    const grup = {};
    for (const x of buka) { const k = `${x.status}|${x.sumber}|${x.jenis}|${x.alasan}`; (grup[k] = grup[k] || []).push(x); }
    const rinci = Object.entries(grup).sort(([a], [b]) => SD_ST_ORDER(a) - SD_ST_ORDER(b)).map(([k, l]) => {
      const [stt, sumber, jenis, alasan] = k.split('|'); const tot = l.reduce((a, x) => a + x.jumlah, 0);
      const contoh = jenis === 'penarikan' ? '' : `<ul class="sd-ref">${l.slice(0, 20).map((x) => `<li><span>${tgl(x.tanggal)}${x.ref ? ` · ${esc(x.ref)}` : ''}</span><b class="${x.jumlah < 0 ? 'neg' : ''}">${fmt(x.jumlah)}</b></li>`).join('')}${l.length > 20 ? `<li class="faint">dan ${num(l.length - 20)} lainnya</li>` : ''}</ul>`;
      return `<li><div class="ts-h"><b>${SD_JENIS[jenis]} · ${sumber === 'saldo' ? 'di saldo' : 'di Laporan Penghasilan'}</b><span class="tr-v ${tot < 0 ? 'neg' : ''}">${fmt(tot)}</span></div>
        <div class="ts-st">${sdChip(stt, l.length)}<span>${esc(SD_WHY[alasan] || alasan)}.</span></div>${contoh}</li>`;
    }).join('');
    const pj = t.penyesuaian;
    // Rincian "Belum direkonsiliasi" per penyebab, agar total campuran tidak terbaca sebagai satu angka "uang hilang".
    const SD_BELUM = { tidak_ada_di_penghasilan_hari_terakhir: 'pesanan di luar cakupan Laporan Penghasilan yang diunggah', tidak_ada_di_penghasilan: 'pesanan belum ada di Laporan Penghasilan',
      penyesuaian_tanpa_pasangan: 'penyesuaian belum cocok dengan sheet Adjustment', nominal_berbeda: 'pesanan dengan nominal berbeda', tanggal_berbeda: 'pesanan dengan tanggal berbeda',
      pasangan_sudah_dipakai: 'transaksi yang pasangannya sudah dipakai', versi_penghasilan_berbeda: 'pesanan dengan versi laporan berbeda' };
    const belum = {};
    for (const x of t.item) if (x.sumber === 'saldo' && x.status === 'belum_direkonsiliasi') { const b = belum[x.alasan] = belum[x.alasan] || { n: 0, jumlah: 0 }; b.n++; b.jumlah += x.jumlah; }
    const belumList = Object.entries(belum).map(([k, v]) => `<li><b>${fmt(v.jumlah)}</b> · ${num(v.n)} ${esc(SD_BELUM[k] || SD_WHY[k] || k)}</li>`).join('');
    const peringatan = [
      !S.berantai && `Saldo akhir tidak berantai di ${num(S.putus)} titik, jadi persamaan saldo belum bisa dipastikan. Periode file mungkin terputus.`,
      !t.file.cocokRingkasan && 'Jumlah baris saldo tidak cocok dengan ringkasan di file.',
      t.file.barisRusak && `${num(t.file.barisRusak)} baris saldo tidak terbaca dan tidak ikut dihitung.`,
      pj.belumTerjelaskan && `Penyesuaian di saldo ${fmt(pj.saldo)}, yang cocok dengan Laporan Penghasilan ${fmt(pj.cocok)}. Selisih ${fmt(pj.belumTerjelaskan)} belum terjelaskan dan tidak dikoreksi otomatis.`,
    ].filter(Boolean);
    return `<div class="sd-panel" id="saldo-shopee">
      <p class="tr-after-k">${PLAT_DOT('shopee')}Saldo Penjual Shopee <span class="pd-tag beta">Beta</span></p>
      <p class="tiny faint">${tgl(t.periode.saldo.dari)} sampai ${tgl(t.periode.saldo.ke)} · seluruh periode file saldo; filter bulan tidak berlaku di sini.${t.file.identik || t.file.barisGanda ? ` ${num(t.file.barisGanda)} baris yang sama di beberapa file dihitung sekali.` : ''}</p>
      <div class="sd-grid">${kotak}</div>
      <p class="sd-eq">${S.berantai && S.persamaan ? '<span class="status verified">Saldo berantai</span> Saldo awal + masuk + keluar = saldo akhir.' : '<span class="status pending">Perlu dicek</span> Saldo dalam file tidak berantai.'}</p>
      <div class="sd-chips" aria-label="Status rekonsiliasi transaksi saldo">${Object.keys(SD_ST).map((k) => sdChip(k, sal[k].n, k === 'belum_direkonsiliasi' ? NaN : sal[k].jumlah)).join('')}</div>
      ${belumList ? `<div class="sd-belum"><p>Belum direkonsiliasi berarti belum ada pasangannya di laporan lain yang diunggah, <b>bukan uang hilang</b>:</p><ul>${belumList}</ul></div>` : ''}
      ${peringatan.length ? `<ul class="sd-warn">${peringatan.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <details class="tr-src"><summary>Rincian rekonsiliasi saldo</summary>
        <ul class="tr-list">${kel}</ul>
        ${rinci ? `<ul class="ts-list">${rinci}</ul>` : '<p class="tiny faint">Semua transaksi saldo cocok.</p>'}
        <p class="tiny faint">Dicocokkan per nomor pesanan dengan nominal dan tanggal yang sama persis, satu lawan satu. Transaksi tanpa pasangan tidak dianggap hilang atau salah. Penarikan dana hanya membuktikan dana keluar dari Shopee, bukan dana sudah diterima bank.</p>
      </details></div>`;
  }
  const SD_ST_ORDER = (k) => ['belum_direkonsiliasi', 'di_luar_periode', 'tidak_cukup_data', 'cocok'].indexOf(k.split('|')[0]);
  function moneyTrace(r) {
    const opex = r.fixedMonthly > 0, rb = r.kepastian.risikoBarang, isDrop = typeOf(st()) === 'dropship', OT = CekReport.opexTampil(r);
    const out = r.kepastian.cakupan.dikeluarkan;
    const J = r.jejakUang, JT = J.total, sdT = saldoTrace();
    const others = [
      ...(r.ready && r.knownPacking ? [[isDrop ? 'Biaya dropship' : 'Packing', -r.knownPacking]] : []),
      ...(r.ready && (r.lostCertain || rb.kerugianTanpaNilai) ? [['Kerugian retur', r.lostCertain ? -r.lostCertain : NaN, rb.kerugianTanpaNilai ? `+ ${num(rb.kerugianTanpaNilai)} kasus nilainya belum diketahui.` : '']] : []),
      ...(r.ready && opex ? [['Biaya operasional', -r.opex, OT.asal === 'yang Anda isi' ? '' : OT.asal]] : []),
    ];
    const val = (v, cls = '') => `<b class="tr-v ${cls} ${ok(v) && v < 0 ? 'neg' : ''}">${ok(v) ? fmt(v) : 'Belum diketahui'}</b>`;
    const step = (n, title, body, cls = '') => `<li class="tr-step ${cls}"><span class="tr-n" aria-hidden="true">${n}</span><div class="tr-body"><span class="tr-k">${title}</span>${body}</div></li>`;
    const rf = JT.refund;
    // Refund hanya rincian: sudah termasuk di penjualan, tidak pernah dikurangkan lagi.
    const rfSome = Object.values(J.marketplace).some((x) => x && ok(x.refund.nilai));
    const refundLine = !ok(rf.nilai) ? `<span class="tr-sub">Rincian refund belum tersedia${rfSome ? ' untuk sebagian marketplace' : ''}; penjualan tetap sesuai laporan. ${trStatus(rf.status)}</span>`
      : `<span class="tr-sub">${rf.nilai ? `Sudah termasuk refund <b class="neg">${fmt(rf.nilai)}</b> dari ${num(rf.jumlahPesanan)} pesanan. Refund tidak dikurangkan lagi.` : 'Refund menurut laporan: Rp0.'} ${trStatus(rf.status)}${rf.susulanTidakCocok ? ` Total cocok dengan laporan, tetapi ${num(rf.susulanTidakCocok)} refund susulan TikTok belum dapat dicocokkan ke pesanan asalnya.` : ''}</span>`;
    const adj = JT.penyesuaian;
    return `<div class="card-header"><h3 id="trace-t">Jejak uang ${qi('jejak_uang', 'jejak uang')}</h3><p>Agregat dari laporan dan isian Anda</p></div>
      <ol class="trace">
        ${step(1, 'Penjualan sesuai laporan', `${val(r.totalSales)}<span class="tr-note">${num(r.orders)} pesanan ${trStatus(JT.penjualan.status)}</span>${refundLine}`)}
        ${step(2, 'Potongan marketplace', `${val(r.totalFees)}<span class="tr-note">admin, komisi, ongkir, dan program ${trStatus(JT.potongan.status)}</span>`)}
        ${step(3, 'Dana pesanan dilepas', `${val(r.totalReceived)}<span class="tr-note">${r.ready && Math.abs(out.danaDiterima) >= 1 ? `${fmt(out.danaDiterima)} dari ${num(out.jumlahPesanan)} pesanan yang HPP-nya belum diketahui tidak dihitung dalam laba` : 'menurut Laporan Penghasilan'} ${trStatus(JT.dana.status)}</span>`)}
        ${step(4, 'Modal / HPP', `${val(r.ready ? -r.totalModal : NaN)}<span class="tr-note">${r.ready ? 'dari modal yang Anda isi' : 'modal belum diisi'}</span>`, r.ready ? '' : 'is-unknown')}
        ${step(5, 'Biaya lain', others.length ? `<ul class="tr-list">${others.map(([l, v, n]) => `<li><span>${l}${n ? `<small>${n}</small>` : ''}</span>${val(v)}</li>`).join('')}</ul>` : '<span class="tr-note">Tidak ada biaya lain yang tercatat</span>')}
        ${step(6, OT.label, `${val(r.ready ? (opex ? r.netProfit : r.totalMargin) : NaN)}<span class="tr-note">${r.ready ? `${pct(r.coverage, 0)} penjualan masuk dalam perhitungan` : 'belum bisa dihitung'}</span>${r.ready && OT.catatan ? `<span class="tr-sub">${esc(OT.catatan)}</span>` : ''}`, 'is-result')}
      </ol>
      <div class="tr-after">
        <p class="tr-after-k">Di luar perhitungan laba</p>
        <ul class="tr-list">
          <li><span>Penyesuaian dari marketplace${adj.jumlah ? `<small>${num(adj.jumlah)} transaksi, dicatat terpisah</small>` : '<small>Tidak ada penyesuaian tercatat di laporan</small>'}${trStatus(adj.status)}</span>${adj.jumlah ? val(adj.nilai) : ''}</li>
          ${sdT ? `<li><span>Penarikan dana dari saldo Shopee<small>${num(sdT.kelompok.penarikan.n)} penarikan. Dana keluar dari Shopee; belum dicocokkan dengan rekening bank. Bukan penjualan.</small>${sdChip('tidak_cukup_data', sdT.kelompok.penarikan.n)}</span>${val(sdT.kelompok.penarikan.jumlah)}</li>`
            : `<li><span>Pencairan dana ke rekening<small>Data pencairan belum tersedia dalam analisis ini. Unggah Laporan Saldo Penjual Shopee untuk melihat penarikan dana.</small>${trStatus(J.pencairan.status)}</span></li>`}
        </ul>
      </div>
      ${sdT ? saldoPanel(sdT) : ''}
      ${traceSources(J)}
      ${warnTotal(r)}<p class="tiny faint">Berdasarkan laporan yang diunggah. Dana dilepas belum tentu sama dengan dana yang sudah masuk rekening.</p>`;
  }
  /** Satu baris rincian biaya: label, nilai, arti singkat, dan sumbernya (teks dari penjelasan.js). */
  function costRow(label, v, key, src, share) {
    const info = key && CekInfo.get(key, null);
    return `<li class="cb-row"><div class="cb-l"><b>${esc(label)}</b>${info ? `<span>${esc(info.a)}</span>` : ''}${src ? `<span class="cb-src">Sumber: ${esc(src)}</span>` : ''}</div>
      <div class="cb-v"><b class="${ok(v) && v < 0 ? 'neg' : ''}">${ok(v) ? fmt(v) : 'Belum diketahui'}</b>${ok(share) ? `<span class="faint">${pct(share)} dari penjualan</span>` : ''}</div></li>`;
  }
  /** B2 (keputusan pemilik 1 Nov 2026): penyesuaian marketplace per klasifikasi. Angka dari engine (r.penyesuaian). */
  function penyesuaianGroup(r) {
    const P = r.penyesuaian;
    if (!P || (!P.kompensasi.masukLaba.length && !P.kompensasi.tanpaModal.length && !P.perluDicek.length)) return '';
    const K = P.kompensasi, rows = [];
    if (K.masukLaba.length) {
      const nilai = K.masukLaba.reduce((a, x) => a + x.nilai, 0), modal = K.masukLaba.reduce((a, x) => a + x.modal, 0);
      rows.push(costRow('Kompensasi barang hilang (bersih)', K.bersih, '', `kompensasi ${fmt(nilai)} dikurangi modal barang yang hilang ${fmt(modal)}, ${num(K.masukLaba.length)} pesanan; masuk laba`));
    }
    if (K.tanpaModal.length) rows.push(costRow('Kompensasi, belum masuk laba', K.tanpaModal.reduce((a, x) => a + x.nilai, 0), '',
      `${num(K.tanpaModal.length)} pesanan: modal barang yang hilang belum diketahui. Unggah export pesanan periode itu atau isi modal produknya.`));
    for (const x of P.perluDicek) rows.push(costRow(`${x.jenis} (perlu dicek)`, x.nilai, '', `${num(x.jumlah)} baris; jenisnya belum bisa dipastikan, jadi belum masuk laba`));
    return `<div class="cost-groups">${costGroup('Penyesuaian dari marketplace', K.bersih, rows, false,
      'Hanya kompensasi barang hilang yang modalnya diketahui yang masuk laba. Semua penyesuaian tetap tercatat di Jejak uang.')}</div>`;
  }
  function costGroup(title, total, rows, open = false, note = '') {
    return `<details class="cost-group" ${open ? 'open' : ''}><summary><span class="cg-t">${title}</span><span class="cg-v ${ok(total) && total < 0 ? 'neg' : ''}">${ok(total) ? fmt(total) : 'Belum diketahui'}</span><span class="cg-chev" aria-hidden="true"></span></summary>
      <div class="cg-body">${rows.length ? `<ul class="cb-list">${rows.join('')}</ul>` : ''}${note ? `<p class="tiny faint">${note}</p>` : ''}</div></details>`;
  }
  function costBreakdown(r) {
    const S = r.shopee, T = r.tiktok, rb = r.kepastian.risikoBarang, isDrop = typeOf(st()) === 'dropship';
    const fee = (P, list, src) => list.filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => a[1] - b[1]).map(([l, v, k]) => costRow(l, v, k, src, Math.abs(v) / P.sales));
    const groups = [];
    if (r.has.shopee) groups.push(costGroup(`${PLAT_DOT('shopee')}Potongan Shopee`, S.feeTotal, fee(S, [['Biaya administrasi', S.fees.admin, 'fee_admin'], ['Gratis Ongkir XTRA dan program', S.fees.xtra, 'fee_xtra'], ['Biaya proses pesanan', S.fees.proses, 'fee_proses'],
      ['Komisi AMS (afiliasi)', S.fees.ams, 'fee_ams'], ['Ongkir ditanggung penjual', S.fees.ship, 'fee_ship'], ['Biaya lain', S.fees.lain, 'fee_lain']], 'Laporan Penghasilan Shopee'), true));
    if (r.has.tiktok) groups.push(costGroup(`${PLAT_DOT('tiktok')}Potongan TikTok Shop`, T.feeTotal, fee(T, [['Komisi platform', T.fees.platform, 'fee_platform'], ['Komisi dinamis', T.fees.dinamis, 'fee_dinamis'], ['Biaya pemrosesan', T.fees.proses, 'fee_tt_proses'],
      ['Ongkir', T.fees.ongkir, 'fee_ongkir'], ['Komisi afiliasi', T.fees.afiliasi, 'fee_afiliasi'], ['Biaya lain', T.fees.lain, 'fee_lain']], 'Laporan Penghasilan TikTok Shop'), !r.has.shopee));
    const plats = ['shopee', 'tiktok'].filter((k) => r.has[k]);
    if (r.totalPacking) groups.push(costGroup(isDrop ? 'Biaya dropship' : 'Packing', r.ready ? -r.knownPacking : NaN,
      plats.map((k) => costRow(PNAME[k], r.ready ? -r[k].knownPacking : NaN, isDrop ? 'dropship_fee' : 'packing', 'isian Anda di Pengaturan')), false, r.ready ? 'Hanya pesanan yang modalnya diketahui.' : 'Packing dihitung setelah modal produk diisi.'));
    const retur = [];
    if (r.lostCertain || rb.kerugianTanpaNilai) retur.push(costRow('Kerugian retur (tidak kembali)', r.lostCertain ? -r.lostCertain : NaN, 'retur_hilang', 'file retur dan tanda dari Anda'));
    if (r.unknownRisk > 0) retur.push(costRow('Risiko retur yang belum dicek', -r.unknownRisk, '', 'file retur; belum dikurangkan dari laba'));
    if (r.cases.length || r.lostCertain) groups.push(costGroup('Refund & retur', r.lostCertain || rb.kerugianTanpaNilai ? (r.lostCertain ? -r.lostCertain : NaN) : 0, retur, false,
      [rb.kerugianTanpaNilai ? `+ ${num(rb.kerugianTanpaNilai)} kasus nilainya belum diketahui.` : '', rb.risikoTanpaNilai ? `${num(rb.risikoTanpaNilai)} kasus yang belum dicek belum punya nilai.` : '',
        'Refund ke pembeli sudah termasuk dalam penjualan, jadi tidak dikurangkan lagi di sini. Rinciannya ada di Jejak uang.'].filter(Boolean).join(' ')));
    if (r.fixedMonthly > 0) {
      // A.26: hanya biaya yang dibebankan ke tampilan ini (bersama hanya bila semua marketplace ditampilkan).
      const bebankan = (x) => { const u = x.untuk === 'shopee' || x.untuk === 'tiktok' ? x.untuk : 'semua'; return u === 'semua' ? r.opexBagian.semuaMarketplace : r.has[u]; };
      const fc = (st().fixedCosts || []).filter((x) => ok(x.amount) && x.amount > 0 && bebankan(x));
      groups.push(costGroup('Biaya operasional', r.ready ? -r.opex : NaN, fc.map((x) => `<li class="cb-row"><div class="cb-l"><b>${esc(x.label || 'Tanpa nama')}</b><span class="cb-src">Sumber: isian Anda${x.untuk === 'shopee' || x.untuk === 'tiktok' ? `, khusus ${PNAME[x.untuk]}` : ''}</span></div><div class="cb-v"><b>${fmt(x.amount)}</b><span class="faint">per bulan</span></div></li>`), false,
        [`${fmt(r.fixedMonthly)} per bulan × ${teksBulan(r)}, dihitung mesin hitung.`, CekReport.opexTampil(r).catatan].filter(Boolean).join(' ')));
    }
    // Komposisi biaya: lebar batang = besar tiap kelompok dari engine (gambar saja, tanpa persen buatan UI).
    const comp = [['Potongan Shopee', r.has.shopee ? S.feeTotal : 0, 'c-sh'], ['Potongan TikTok Shop', r.has.tiktok ? T.feeTotal : 0, 'c-tt'],
      [isDrop ? 'Biaya dropship' : 'Packing', r.ready ? -r.knownPacking : 0, 'c-pk'], ['Kerugian retur', r.ready ? -r.lostCertain : 0, 'c-rt'], ['Biaya operasional', r.ready && r.fixedMonthly > 0 ? -r.opex : 0, 'c-op']]
      .filter(([, v]) => ok(v) && Math.abs(v) >= 1);
    const compBar = comp.length > 1 ? `<div class="cost-comp" role="img" aria-label="Komposisi biaya: ${comp.map(([l, v]) => `${l} ${fmt(v)}`).join(', ')}">
        <div class="cc-bar">${comp.map(([, v, c]) => `<i class="${c}" style="flex:${Math.abs(v).toFixed(0)}"></i>`).join('')}</div>
        <ul class="cc-leg">${comp.map(([l, v, c]) => `<li><i class="${c}" aria-hidden="true"></i>${l}<b>${fmt(v)}</b></li>`).join('')}</ul></div>` : '';
    return `<div class="card-header"><h3 id="cost-t">Rincian biaya</h3><p>Ketuk untuk membuka rincian</p></div>${compBar}<div class="cost-groups">${groups.join('')}</div>
      ${penyesuaianGroup(r)}`;
  }
  /** Perbandingan per platform: nilai engine per platform berdampingan. Tidak ada peringkat "platform terbaik". */
  function platformCompare(r) {
    const plats = ['shopee', 'tiktok'].filter((k) => r.has[k]);
    const cols = plats.length > 1 ? [['total', 'Total'], ...plats.map((k) => [k, PNAME[k]])] : plats.map((k) => [k, PNAME[k]]);
    const sel = cols.some(([k]) => k === view.platCol) ? view.platCol : cols[0][0];
    const cell = (k, f) => f(k === 'total' ? null : r[k], k);
    const unk = '<span class="unk">Belum diketahui</span>';
    // HPP per kolom: modal 0 pada platform yang belum punya penjualan bermodal BUKAN HPP Rp0 (status dari engine).
    const hppOk = (k) => (r.statusHpp ? r.statusHpp[k === 'total' || !k ? 'total' : k] !== 'tidak_diketahui' : r.ready);
    const rows = [
      ['Pesanan terjual', (P) => num(P ? P.orders : r.orders)],
      ['Penjualan', (P) => fmt(P ? P.sales : r.totalSales)],
      [`Potongan marketplace${qi('potongan')}`, (P) => `<span class="neg">${fmt(P ? P.feeTotal : r.totalFees)}</span>`],
      [`Dana diterima${qi('dana_diterima')}`, (P) => fmt(P ? P.received : r.totalReceived)],
      ['Modal / HPP', (P, k) => (hppOk(k) ? `<span class="neg">${fmt(-(P ? P.modal : r.totalModal))}</span>` : unk)],
      ...(r.totalPacking ? [['Packing', (P, k) => (hppOk(k) ? `<span class="neg">${fmt(-(P ? P.knownPacking : r.knownPacking))}</span>` : unk)]] : []),
      ['Laba setelah modal', (P, k) => { const v = P ? P.margin : r.totalMargin; return hppOk(k) && ok(v) ? `<b class="${v < 0 ? 'neg' : ''}">${fmt(v)}</b>` : unk; }, 'total'],
      [`Tarif efektif${qi('tarif_efektif')}`, (P, k) => { const f = P && r.feeModel[k]; return f ? `${pct(f.pct)} + ${fmt(f.fixed)}<span class="faint tiny"> /pesanan</span>` : '<span class="faint">—</span>'; }],
      ['Modal diketahui', (P) => `<span class="faint">${pct(P ? P.coverage : r.coverage, 0)}</span>`],
    ];
    return `<div class="card-header"><h3 id="plat-t">Per platform</h3>
        ${cols.length > 1 ? `<div class="seg plat-seg" role="group" aria-label="Kolom yang ditampilkan di layar kecil">${cols.map(([k, l]) => `<button type="button" data-plat-col="${k}" aria-pressed="${k === sel}">${l}</button>`).join('')}</div>` : ''}</div>
      <div class="tablewrap"><table class="data plat-table show-${sel}"><thead><tr><th scope="col"><span class="sr-only">Komponen</span></th>${cols.map(([k, l]) => `<th scope="col" class="c-${k}">${k === 'total' ? l : `${PLAT_DOT(k)} ${l}`}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(([label, f, cls]) => `<tr class="${cls || ''}"><th scope="row">${label}</th>${cols.map(([k]) => `<td class="c-${k}">${cell(k, f)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="row-actions">${plats.filter((k) => r.feeModel[k]).map((k) => `<button class="btn sm" type="button" data-sim-use="${k}">Simulasikan harga dengan tarif ${PNAME[k]}</button>`).join('')}</div>
      ${r.has.tiktok ? `<p class="small muted">TikTok: diskon toko rata-rata ${pct(r.tiktok.discount)}.</p>${sourceBlock(r)}` : ''}`;
  }
  // Label sumber pesanan TikTok. Engine memakai "Lainnya" bila kolom "Sumber pesanan" kosong: tidak ditebak.
  const srcLabel = (k) => (k === 'Lainnya' ? 'Tanpa keterangan sumber' : k);
  /**
   * V1A: penjualan TikTok Shop menurut "Sumber pesanan" (data engine r.tiktok.bySource, sudah mengikuti filter).
   * Hanya penjualan dan jumlah baris pesanan; laba, modal, potongan, dan dana per sumber TIDAK ditampilkan karena
   * engine tidak mencatat kelengkapannya per sumber. Rincian disembunyikan bila jumlahnya tidak cocok dengan total.
   */
  function sourceBlock(r) {
    const all = Object.entries(r.tiktok.bySource || {});
    if (!all.length) return '';
    const known = all.filter(([k]) => k !== 'Lainnya');
    const sum = all.reduce((a, [, v]) => a + v.sales, 0);
    if (Math.abs(sum - r.tiktok.sales) > 1) return '<p class="small muted">Rincian penjualan per sumber pesanan tidak ditampilkan karena jumlahnya tidak cocok dengan total TikTok Shop.</p>';
    const noDetail = ((r.kepastian.cakupan.perMarketplace.tiktok || {}).dikeluarkan || { alasan: {} }).alasan.tanpa_rincian_produk || 0;
    const NOTE_INC = 'Pesanan Tokopedia dalam bagian ini sudah termasuk total Laporan Penghasilan TikTok Shop, bukan penjualan tambahan.';
    if (all.length === 1) {
      // Satu sumber: tidak perlu tabel. Bila sumbernya Tokopedia, tetap dijelaskan agar tidak diunggah ulang.
      return known.length && known[0][0] === 'Tokopedia' ? `<p class="small muted">Semua pesanan TikTok Shop pada periode ini bersumber Tokopedia. ${NOTE_INC}</p>` : '';
    }
    const tot = r.tiktok.sales;
    return `<section class="src-block" aria-labelledby="src-t"><h4 id="src-t">Penjualan TikTok Shop menurut sumber pesanan${qi('sumber_pesanan', 'Sumber pesanan')}</h4>
      <div class="tablewrap"><table class="data src-table"><thead><tr><th scope="col">Sumber</th><th scope="col">Baris pesanan</th><th scope="col">Penjualan</th><th scope="col"><span title="Porsi terhadap penjualan TikTok Shop">Porsi</span></th></tr></thead>
      <tbody>${all.sort((a, b) => b[1].sales - a[1].sales).map(([k, v]) => `<tr><th scope="row">${esc(srcLabel(k))}</th><td>${num(v.orders)}</td><td>${fmt(v.sales)}</td><td>${tot > 0 ? pct(v.sales / tot) : '—'}</td></tr>`).join('')}</tbody></table></div>
      <p class="tiny faint">${NOTE_INC} Laba dan modal per sumber belum ditampilkan karena data belum cukup untuk memastikan kelengkapannya.${all.some(([k]) => k === 'Lainnya') ? ' Sebagian baris tidak punya keterangan sumber di laporan dan tidak dimasukkan ke sumber mana pun.' : ''}${noDetail ? ` ${num(noDetail)} pesanan TikTok Shop tidak mencantumkan produk, jadi modalnya belum lengkap.` : ''} Baris pesanan dihitung per baris laporan (tanpa pesanan batal atau direfund penuh); satu nomor pesanan bisa muncul di lebih dari satu baris.</p></section>`;
  }
  /** Tabel bulanan: nilai per bulan dari engine (r.months). Tanpa margin bulanan buatan UI. */
  function monthTable(r) {
    if (!r.months.length) return '';
    const opex = r.fixedMonthly > 0;
    const lastM = r.months[r.months.length - 1];
    const running = r.last && r.last < new Date(+lastM.month.slice(0, 4), +lastM.month.slice(5), 0).toLocaleDateString('sv-SE');
    const lab = (m, v) => mLaba(r.ready, m.total, v);
    return `<details class="disclose month-table" ${view.monthOpen ? 'open' : ''} id="month-table"><summary>Tabel per bulan (${num(r.months.length)} bulan)</summary>
      <div class="tablewrap"><table class="data"><thead><tr><th scope="col">Bulan</th><th scope="col">Pesanan</th><th scope="col">Penjualan</th><th scope="col">Potongan</th><th scope="col">Dana diterima</th><th scope="col">Laba setelah modal</th>${opex ? `<th scope="col">${CekReport.opexTampil(r).label}</th>` : ''}</tr></thead>
      <tbody>${r.months.map((m) => `<tr><th scope="row">${monthLong(m.month)}${blmLengkap(m) ? ' <span class="faint tiny">(belum lengkap)</span>' : ''}</th><td>${num(m.total.orders)}</td><td>${fmt(m.total.sales)}</td><td class="neg">${fmt(m.total.fees)}</td><td>${fmt(m.total.received)}</td><td>${lab(m, m.total.margin)}</td>${opex ? `<td>${lab(m, m.total.net)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
      ${r.ready ? '' : '<p class="tiny faint">Laba per bulan muncul setelah modal produk diisi.</p>'}</details>`;
  }
  function viewBiaya() {
    const { r } = last;
    return `<div class="laba-page">
      ${labaKpis(r)}
      <div class="laba-main">
        <div class="laba-nota">${nota(r)}</div>
        <section class="section-card trace-card" aria-labelledby="trace-t" data-reveal="fade">${moneyTrace(r)}</section>
      </div>
      <section class="section-card cost-card" aria-labelledby="cost-t">${costBreakdown(r)}</section>
      <section class="section-card plat-card" aria-labelledby="plat-t">${platformCompare(r)}</section>
      <section class="section-card trend" id="monthly" aria-labelledby="trend-t">${trendCard(r, { title: 'Tren laba', table: false })}${monthTable(r)}</section>
      ${r.buckets.length > 1 ? `<section class="section-card"><div class="card-header"><h3>Potongan menurut nilai pesanan${qi('potongan_nilai')}</h3><p>Biaya tetap per pesanan membuat pesanan kecil terpotong lebih besar</p></div>
        <div>${r.buckets.map((b) => { const p = -b.fees / b.value; const maxp = Math.max(...r.buckets.map((x) => -x.fees / x.value));
          return `<div class="barrow"><span>${esc(b.label)} <span class="faint tiny">${num(b.orders)} pesanan${r.ready && b.known ? `, laba ${fmt(b.margin / b.known)} per pesanan` : ''}</span></span><div class="track"><i style="width:${(p / maxp) * 100}%"></i></div><span class="num">${pct(p)}</span></div>`; }).join('')}</div>
      </section>` : ''}
    </div>`;
  }

  /* ---------- retur ---------- */
  /* Status barang retur: kunci engine (c.state) → kelas, label. */
  const CASE_ST = { belum: ['pending', 'Belum dicek'], kembali: ['verified', 'Sudah kembali'], hilang: ['danger', 'Tidak kembali'] };
  /* Kasus yang tidak perlu ditandai: label singkat + artinya bagi laba + apa yang perlu dilakukan seller. */
  const CASE_INFO = {
    tidak_dikirim: { lbl: 'Tidak perlu ditandai', arti: 'Pembeli melaporkan barang kurang atau tidak dikirim, jadi tidak ada barang yang perlu kembali. Modalnya tidak dikurangkan dari laba.', aksi: 'Bila barang sebenarnya sudah Anda kirim lengkap, cek pesanan ini di Seller Centre marketplace.' },
    batal: { lbl: 'Dibatalkan', arti: 'Pengajuan pengembalian dibatalkan atau ditolak. Tidak ada refund dan laba tidak terpengaruh.', aksi: 'Tidak perlu tindakan.' },
  };
  function viewRetur() {
    const { r } = last;
    if (!r.cases.length) return `<div class="panel empty"><span class="ic">${svg('retur', 24)}</span><h2>Belum ada file retur</h2><p>Unggah file pengembalian Shopee atau retur TikTok untuk menandai barang yang tidak kembali. Tanpa data retur, kondisi barang setelah refund mungkin belum dapat dipastikan.</p><button class="btn primary" type="button" data-go="data">Unggah file retur</button></div>`;
    const rb = r.kepastian.risikoBarang;
    // Hanya menghitung jumlah kasus per status untuk tampilan; nilai rupiah diambil apa adanya dari engine.
    const chk = r.cases.filter((c) => c.needsCheck);
    const by = (st) => chk.filter((c) => c.state === st).length;
    const noVal = chk.filter((c) => !ok(c.estModal)).length;
    const tile = (cls, k, v, note) => `<div class="rt-tile ${cls}"><span class="rt-k">${k}</span><b>${v}</b>${note ? `<small>${note}</small>` : ''}</div>`;
    const lossV = r.lostCertain ? fmt(-r.lostCertain) : rb.kerugianTanpaNilai ? 'Belum diketahui' : fmt(0);
    const riskV = r.unknownRisk > 0 ? fmt(r.unknownRisk) : rb.risikoTanpaNilai ? 'Belum diketahui' : fmt(0);
    const list = r.cases.filter((c) => !view.onlyCheck || c.needsCheck).sort((a, b) => (b.needsCheck - a.needsCheck) || ((b.estModal || 0) - (a.estModal || 0))).slice(0, 300);
    const row = (c) => {
      const info = c.needsCheck ? null : CASE_INFO[c.cat] || CASE_INFO.batal;
      const [cls, lbl] = c.needsCheck ? CASE_ST[c.state] || CASE_ST.belum : ['none', info.lbl];
      return `<li class="rt-case st-${cls}">
        <div class="rt-main"><span class="rt-plat"><i class="sw" style="background:var(--${c.platform})"></i>${PNAME[c.platform]}</span>
          <b>${esc(c.product || '-')}${c.variant && !/^(Default|Not Specified)$/.test(c.variant) ? ` <span class="faint">${esc(c.variant)}</span>` : ''}</b>
          <span class="rt-why">${esc(catLabel(c.cat))}${c.note ? `: “${esc(c.note.slice(0, 70))}”` : ''}</span>${c.diLuarLaporan ? '<span class="rt-luar">Pesanan di luar laporan: tidak dihitung dalam laba periode ini</span>' : ''}${info ? `<span class="rt-info"><b>Artinya:</b> ${esc(info.arti)} ${esc(info.aksi)}</span>` : ''}</div>
        <div class="rt-meta"><span class="rt-k">Resi retur</span><span>${esc(c.resi || '–')}</span></div>
        <div class="rt-meta"><span class="rt-k">Perkiraan modal${qi('perkiraan_modal')}</span>${info ? (c.cat === 'batal' || !ok(c.estModal) ? '<span class="faint">Tidak dipakai</span>' : `<span class="num faint">${fmt(c.estModal)}</span><span class="tiny faint">tidak dikurangkan dari laba</span>`) : ok(c.estModal) ? `<b class="num">${fmt(c.estModal)}</b>` : '<span class="unk-v">Nilai belum diketahui</span>'}</div>
        <div class="rt-state"><span class="status ${cls}" aria-hidden="true"></span>${c.needsCheck ? `<select class="compact" data-case="${esc(c.key)}" aria-label="Status barang ${esc(c.product || '')}" ${demo ? 'disabled' : ''}>${[['belum', 'Belum dicek'], ['kembali', 'Sudah kembali'], ['hilang', 'Tidak kembali']].map(([v, l]) => `<option value="${v}" ${c.state === v ? 'selected' : ''}>${l}</option>`).join('')}</select>` : `<span class="faint small">${lbl}</span>`}</div></li>`;
    };
    return `<section class="rt-sum" aria-label="Ringkasan retur dan refund">
        ${tile('rt-all', 'Kasus retur & refund', num(r.cases.length), `${num(chk.length)} perlu ditandai`)}
        ${tile(by('belum') ? 'rt-warn' : 'rt-ok', 'Belum dicek', num(by('belum')), by('belum') ? 'tandai kembali atau tidak' : 'semua sudah ditandai')}
        ${tile('rt-risk', `Risiko, belum kerugian${qi('perkiraan_modal')}`, riskV, `Perkiraan modal kasus yang belum dicek. Baru menjadi kerugian bila barangnya Anda tandai Tidak kembali.${rb.risikoTanpaNilai ? ` + ${num(rb.risikoTanpaNilai)} kasus nilainya belum diketahui.` : ''}`)}
        ${tile('rt-loss', 'Kerugian retur (tidak kembali)', lossV, `Hanya barang yang Anda tandai Tidak kembali; sudah dikurangkan dari laba.${rb.kerugianTanpaNilai ? ` + ${num(rb.kerugianTanpaNilai)} kasus nilainya belum diketahui.` : ''}`)}
      </section>
      ${(() => {
        // B3: kasus dari pesanan yang tidak ada di Laporan Penghasilan yang diunggah (periode lain); terpisah dari laba.
        const PL = rb.periodeLain;
        if (!PL || !PL.kasus) return '';
        const nilai = [PL.kerugian ? `kerugian ${fmt(PL.kerugian)}` : '', PL.risiko ? `risiko ${fmt(PL.risiko)}` : '',
          PL.kerugianTanpaNilai + PL.risikoTanpaNilai ? `${num(PL.kerugianTanpaNilai + PL.risikoTanpaNilai)} kasus nilainya belum diketahui` : ''].filter(Boolean).join(', ');
        return `<p class="note-box rt-luar-note">${num(PL.kasus)} kasus berasal dari pesanan yang tidak ada di Laporan Penghasilan yang diunggah (pesanan periode lain).${nilai ? ` Nilainya (${nilai})` : ' Kasus ini'} tidak dikurangkan dari laba periode ini. Unggah laporan periode pesanan tersebut untuk menghitungnya.</p>`;
      })()}
      <section class="panel rt-panel">
        <div class="rt-head"><div class="rt-dist" aria-label="Status kasus">${['belum', 'kembali', 'hilang'].map((k) => `<span class="rt-pill st-${CASE_ST[k][0]}"><span class="status ${CASE_ST[k][0]}" aria-hidden="true"></span>${CASE_ST[k][1]} <b>${num(by(k))}</b></span>`).join('')}${noVal ? `<span class="rt-pill st-unknown"><span class="status unknown" aria-hidden="true"></span>Nilai belum diketahui <b>${num(noVal)}</b></span>` : ''}</div>
          ${r.cases.some((c) => !c.needsCheck) ? `<button class="btn sm quiet" type="button" id="only-check">${view.onlyCheck ? 'Tampilkan semua kasus' : 'Hanya yang perlu dicek'}</button>` : ''}</div>
        <div class="chips rt-cats">${r.catSummary.sort((a, b) => b.count - a.count).map((c) => `<span class="chip"><i class="sw" style="background:var(--${c.platform})"></i>${esc(catLabel(c.cat))}: ${c.count}</span>`).join('')}</div>
        <p class="note-box rt-note"><b>Yang perlu Anda lakukan:</b> untuk kasus berstatus <b>Belum dicek</b>, pilih <b>Sudah kembali</b> bila barangnya sudah Anda terima lagi, atau <b>Tidak kembali</b> bila hilang atau rusak (modalnya akan dikurangkan dari laba). Kasus berstatus <b>Tidak perlu ditandai</b> atau <b>Dibatalkan</b> hanya informasi.${r.unknownRisk > 0 ? ` Kasus yang belum dicek berisiko ${fmt(r.unknownRisk)} (belum dihitung sebagai kerugian)${rb.risikoTanpaNilai ? `, ditambah ${num(rb.risikoTanpaNilai)} kasus yang nilainya belum diketahui` : ''}.` : rb.risikoTanpaNilai ? ` ${num(rb.risikoTanpaNilai)} kasus yang belum dicek nilainya belum diketahui.` : ''}</p>
        <ul class="rt-list">${list.map(row).join('') || '<li class="muted small">Tidak ada kasus yang perlu dicek.</li>'}</ul>
      </section>`;
  }

  /* ---------- simulator ---------- */
  const resetSimFee = () => { sim.feePct = null; sim.feeFixed = null; };
  /** Sumber potongan untuk simulator: tarif efektif dari laporan (paling akurat) atau tabel tarif umum. */
  function simFee() {
    const r = last && last.r;
    const fm = (r && r.feeModel) || {};
    const avail = ['shopee', 'tiktok'].filter((k) => fm[k]);
    const src = sim.src === 'umum' || !avail.length ? 'umum' : 'laporan';
    const plat = src === 'laporan' ? (avail.includes(sim.plat) ? sim.plat : avail[0]) : (sim.plat === 'tiktok' ? 'tiktok' : 'shopee');
    if (src === 'laporan') {
      const f = fm[plat];
      return { src, plat, avail, pct: +(f.pct * 100).toFixed(2), fixed: Math.round(f.fixed), rincian: null, note: `Tarif efektif dari ${num(f.orders)} pesanan ${PNAME[plat]} di laporan Anda.` };
    }
    const d = CekTarif.DATA[plat];
    const kat = d.kategori.some((k) => k.id === sim.kat) ? sim.kat : d.kategori[0].id;
    const est = CekTarif.estimate({ platform: plat, status: sim.status, kategori: kat, opsi: sim.opsi, afiliasi: ok(sim.afiliasi) ? sim.afiliasi : 0 });
    return { src, plat, avail, kat, pct: est.pct, fixed: est.fixed, rincian: est.rincian, note: '' };
  }
  /* ================= Pajak Seller (Batch 4) =================
   * Simulasi deterministik dari CekPajak (assets/pajak.js). Isian hanya di memori halaman ini: tidak disimpan ke
   * penyimpanan browser, akun, URL, maupun analytics. Tidak mengubah laporan laba.
   * Batch 4B: tampilan dibuat bertahap (pertanyaan sederhana → hasil ringkas). Aturan dan angka tetap sepenuhnya dari
   * CekPajak.hitung; lapisan ini hanya memetakan jawaban ke input yang sama dengan versi sebelumnya. */
  const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const pajak = { tab: 'kalkulator', tahun: 2026, jenis: 'op', rezim: 'final', syaratFinal: false, surat: 'tidak_tahu', sampai: 12,
    usahaLain: null,   // 'ya' | 'tidak' | 'belum' (belum yakin) | null (belum dijawab)
    bulan: Array.from({ length: 12 }, () => ({ marketplace: null, lain: null, sumber: null })), dipungutAktual: null, cakupanDikonfirmasi: false, bulanSuratDiterima: null,
    buka: {} };        // bagian lipat yang sedang terbuka (bertahan saat tampilan dirender ulang)
  const hariIniLokal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  /** Input CekPajak.hitung dari jawaban. Hanya "Tidak" yang berarti tanpa usaha lain; "Belum yakin" dan belum dijawab membuat
   *  omzet usaha lain tetap kosong (data belum lengkap), tidak pernah dianggap Rp0. Isian "Ya" yang sudah diketik tidak
   *  dipakai bila jawabannya diganti. */
  function pajakInput() {
    const ya = pajak.usahaLain === 'ya';
    return { tahun: pajak.tahun, jenis: pajak.jenis, rezim: pajak.rezim, syaratFinal: pajak.syaratFinal, surat: pajak.surat, sampai: pajak.sampai,
      bulanSuratDiterima: pajak.bulanSuratDiterima, dipungutAktual: pajak.dipungutAktual, cakupanDikonfirmasi: pajak.cakupanDikonfirmasi,
      tanpaUsahaLain: pajak.usahaLain === 'tidak',
      bulan: pajak.bulan.map((b) => ({ marketplace: b.marketplace, sumber: b.sumber, lain: ya ? b.lain : null })), hariIni: hariIniLokal() };
  }
  const WAKTU = { terjadi: '', berjalan: 'bulan berjalan', mendatang: 'proyeksi', tidak_diketahui: '' };
  /** Omzet bulanan dari laporan yang diunggah (penjualan engine, tanggal pesanan). Hanya bantuan isian; bisa diubah. */
  function pajakDariLaporan() {
    const r = last && last.all;
    if (!r) return [];
    return r.months.filter((m) => m.month.startsWith(`${pajak.tahun}-`)).map((m) => ({ bulan: +m.month.slice(5, 7), nilai: Math.round(m.total.sales) }));
  }
  function isiPajakDariLaporan() {
    // Penjualan dari laporan per bulan (tanggal pesanan). Diberi label "dari laporan" dan bisa diubah.
    for (const { bulan, nilai } of pajakDariLaporan()) Object.assign(pajak.bulan[bulan - 1], { marketplace: nilai, sumber: 'laporan' });
    render(); toast('Omzet marketplace terisi dari laporan. Periksa kembali: potongan pajak marketplace dihitung dari harga sebelum diskon penjual.');
  }
  const rentangBln = (list) => (list.length ? (list.length === 1 ? BLN[list[0] - 1] : `${BLN[list[0] - 1]}–${BLN[list[list.length - 1] - 1]}`) : '');
  function viewPajak() {
    const tab = (k, l) => `<button type="button" role="tab" data-pj-tab="${k}" aria-selected="${pajak.tab === k}">${l}</button>`;
    const head = `<div class="pj-top"><h3 id="pj-t">Pajak Seller <span class="pd-tag beta">Simulasi</span></h3>
      <p class="small muted">Perkiraan pajak dari omzet Anda. Bukan bukti pajak telah dibayar dan bukan nasihat pajak. Isian tidak disimpan dan tidak dikirim ke server.</p></div>
      <div class="pd-mp pj-tabs" role="tablist" aria-label="Pajak Seller">${tab('kalkulator', 'Kalkulator pajak')}${tab('surat', 'Surat PMK 37/2025')}</div>`;
    if (pajak.tab === 'surat') return `<section class="panel pajak" aria-labelledby="pj-t">${head}${viewSurat()}</section>`;
    const opt = (id, cur, list) => `<select class="plain" id="${id}">${list.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const pil = (name, cur, list) => `<div class="pj-pil" role="radiogroup">${list.map(([v, l]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}" ${cur === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
    const buka = (k) => (pajak.buka[k] ? 'open' : '');
    const rp = (v) => (v === null || v === undefined ? '' : String(v));
    const hari = hariIniLokal();
    const baris = (k, i, b) => {
      const w = WAKTU[CekPajak.waktuBulan(pajak.tahun, i + 1, hari)];
      const mp = k === 'mp', val = mp ? b.marketplace : b.lain;
      return `<div class="pj-row ${w === 'proyeksi' ? 'is-proj' : ''}"><label class="pj-bln" for="pj-${k}-${i}">${BLN[i]}${w ? ` <small class="pj-w">${w}</small>` : ''}<span class="sr-only"> · omzet ${mp ? 'marketplace' : 'usaha lain'}</span></label>
        <span class="pj-in"><span class="input"><span>Rp</span><input id="pj-${k}-${i}" type="number" inputmode="numeric" min="0" step="1" value="${rp(val)}" placeholder="belum diisi"></span>${mp && b.sumber === 'laporan' ? '<small class="pj-src">dari laporan, setelah diskon</small>' : ''}</span></div>`;
    };
    const bulanPeriode = pajak.bulan.slice(0, pajak.sampai);
    const lap = pajakDariLaporan(), lapTotal = lap.reduce((a, b) => a + b.nilai, 0);
    const jenisUi = ['koperasi', 'badan'].includes(pajak.jenis) ? 'lain' : pajak.jenis;
    const final = ['op', 'pp'].includes(pajak.jenis) && pajak.rezim === 'final';
    return `<section class="panel pajak" aria-labelledby="pj-t">${head}<div class="sim" role="tabpanel"><div class="sim-in">
      <fieldset class="sim-grp"><legend><span class="sg-n">1</span>Usaha Anda terdaftar sebagai apa?</legend>
        ${pil('pj-jenis', jenisUi, [['op', 'Perorangan / pribadi'], ['pp', 'PT Perorangan'], ['lain', 'Badan usaha lain']])}
        ${jenisUi === 'lain' ? `<div class="field"><label for="pj-badan">Jenis badan usaha</label>${opt('pj-badan', pajak.jenis, [['badan', 'CV, firma, PT, BUMDes'], ['koperasi', 'Koperasi']])}</div>` : ''}
        ${final ? `<label class="check"><input type="checkbox" id="pj-syarat" ${pajak.syaratFinal ? 'checked' : ''}><span>${pajak.jenis === 'op' ? 'Saya memakai tarif UMKM 0,5% dan omzet seluruh usaha saya tidak lebih dari Rp4,8 miliar setahun.' : 'PT Perorangan ini memakai tarif UMKM 0,5% dan omzetnya tidak lebih dari Rp4,8 miliar setahun.'}</span></label>` : ''}
        ${pajak.jenis === 'op' ? `<div class="field"><span class="label">Sudah mengirim surat pernyataan omzet ke marketplace?</span>
          ${pil('pj-surat', pajak.surat, [['sudah', 'Sudah'], ['belum', 'Belum'], ['tidak_tahu', 'Belum tahu']])}
          <span class="tiny faint">Surat bisa dibuat di tab "Surat PMK 37/2025".</span></div>
          ${pajak.surat === 'sudah' ? `<div class="field"><label for="pj-surat-terima">Bila omzet sudah lewat Rp500 juta: bulan surat "melebihi" diterima marketplace</label>${opt('pj-surat-terima', pajak.bulanSuratDiterima ?? '', [['', 'Belum / anggap tepat waktu'], ...BLN.map((n, i) => [i + 1, n])])}</div>` : ''}` : ''}
        <details class="pj-lipat" data-pj-buka="lanjut" ${buka('lanjut')}><summary>Pengaturan lain</summary><div class="fields two align">
          <div class="field"><label for="pj-tahun">Tahun pajak</label>${opt('pj-tahun', pajak.tahun, [[2026, '2026'], [2025, '2025 (belum didukung)'], [2027, '2027 (belum didukung)']])}</div>
          ${['op', 'pp'].includes(pajak.jenis) ? `<div class="field"><label for="pj-rezim">Cara menghitung pajak</label>${opt('pj-rezim', pajak.rezim, [['final', 'Tarif UMKM 0,5%'], ['umum', 'Tarif umum (pembukuan/norma)']])}</div>` : ''}
        </div></details>
      </fieldset>
      <fieldset class="sim-grp"><legend><span class="sg-n">2</span>Apakah Anda punya omzet dari usaha atau toko lain?</legend>
        <p class="tiny faint">Misalnya toko offline, marketplace lain yang laporannya belum diunggah, atau jasa. Batas Rp500 juta dihitung dari seluruh usaha.</p>
        ${pil('pj-lain', pajak.usahaLain, [['ya', 'Ya'], ['tidak', 'Tidak'], ['belum', 'Belum yakin']])}
        ${pajak.usahaLain === 'ya' ? `<p class="tiny faint">Isi omzet usaha lain per bulan, karena batas Rp500 juta dihitung sejak bulan omzet melewatinya. Bulan kosong tidak dianggap Rp0.</p><div class="pj-rows">${bulanPeriode.map((b, i) => baris('ln', i, b)).join('')}</div>` : ''}
        ${pajak.usahaLain === 'belum' ? '<p class="small muted">Hasil belum bisa dihitung lengkap sampai omzet usaha lain dipastikan.</p>' : ''}
      </fieldset>
      <fieldset class="sim-grp"><legend><span class="sg-n">3</span>Omzet marketplace</legend>
        ${lap.length ? `<div class="pj-lap"><span>Penjualan dari laporan Cek Untung, ${rentangBln(lap.map((b) => b.bulan))} ${pajak.tahun}<small>setelah diskon penjual</small></span><b>${fmt(lapTotal)}</b></div>
          <button class="btn sm" type="button" id="pj-isi">Pakai angka laporan</button>`
    : `<p class="small muted">Belum ada laporan penghasilan ${pajak.tahun}. Unggah laporan, atau isi omzet marketplace di rincian per bulan.</p>`}
        <p class="small" id="pj-mp-sum" aria-live="polite"></p>
        <div class="field"><label for="pj-sampai">Hitung sampai bulan</label>${opt('pj-sampai', pajak.sampai, BLN.map((n, i) => [i + 1, `Januari – ${n} ${pajak.tahun}`]))}</div>
        <details class="pj-lipat" data-pj-buka="rincian" ${buka('rincian')}><summary>Lihat rincian per bulan</summary>
          <p class="tiny faint">Isi omzet sebelum diskon penjual, bukan dana yang dicairkan dan bukan laba. Bulan yang belum terjadi diberi label proyeksi.</p>
          <div class="pj-rows">${bulanPeriode.map((b, i) => baris('mp', i, b)).join('')}</div></details>
      </fieldset>
      <fieldset class="sim-grp"><legend><span class="sg-n">4</span>Pemeriksaan</legend>
        <label class="check pj-cakupan"><input type="checkbox" id="pj-cakupan" ${pajak.cakupanDikonfirmasi ? 'checked' : ''}><span>Omzet yang saya isi sudah mencakup <b>seluruh usaha</b> saya pada periode ini (semua marketplace, toko offline, dan jasa).</span></label>
        <div class="field"><label for="pj-aktual">Pajak yang sudah tercatat dipotong marketplace (opsional)</label><div class="input"><span>Rp</span><input id="pj-aktual" type="number" inputmode="numeric" min="0" step="1" value="${rp(pajak.dipungutAktual)}" placeholder="dari bukti potong"></div></div>
      </fieldset>
    </div><div class="sim-out" id="pj-out" aria-live="polite"></div></div></section>`;
  }
  /** Alasan singkat "belum bisa dihitung" (bahasa sederhana). Penjelasan aturan lengkap ada di "Penjelasan perhitungan". */
  const PJ_ALASAN = {
    tahun_belum_didukung: 'Baru tersedia untuk tahun pajak 2026.',
    badan_belum_didukung: 'Belum didukung untuk CV, firma, PT, dan BUMDes.',
    rezim_umum_belum_didukung: 'Tarif umum dihitung dari keuntungan usaha, bukan omzet saja.',
    syarat_belum_dikonfirmasi: 'Syarat tarif UMKM 0,5% belum dicentang.',
    data_belum_lengkap: 'Omzet belum lengkap. Bulan kosong tidak dianggap Rp0.',
    melebihi_batas_4_8_miliar: 'Omzet di atas Rp4,8 miliar setahun belum didukung.',
    bulan_surat_sebelum_batas: 'Bulan surat diterima lebih awal dari bulan omzet melewati Rp500 juta.',
    omzet_marketplace_belum_lengkap: 'Omzet marketplace belum diisi untuk semua bulan.',
    omzet_usaha_lain_belum_diisi: 'Omzet seluruh usaha belum lengkap atau belum dipastikan.',
    cakupan_belum_dipastikan: 'Belum dipastikan mencakup seluruh usaha.',
    koperasi_belum_didukung: 'Belum didukung untuk koperasi.',
  };
  /** Penjelasan rinci untuk kasus yang belum didukung (ditampilkan di "Penjelasan perhitungan"). */
  const PJ_ALASAN_RINCI = {
    badan_belum_didukung: 'Sejak PP 20/2026, CV, firma, PT, dan BUMDes yang baru terdaftar memakai tarif umum; yang lama punya masa transisi masing-masing, dan tarif umum membutuhkan laba fiskal, bukan omzet saja.',
    koperasi_belum_didukung: 'Jangka waktu tarif 0,5% untuk koperasi belum dapat dipastikan dari sumber resmi yang kami baca.',
    rezim_umum_belum_didukung: 'Tarif umum (pembukuan atau norma) membutuhkan penghasilan neto, bukan omzet saja.',
    melebihi_batas_4_8_miliar: 'Di atas Rp4,8 miliar setahun, tarif UMKM 0,5% tidak berlaku lagi; perlakuannya belum didukung kalkulator ini.',
  };
  /** Satu langkah berikutnya saat ada angka yang belum bisa dihitung. Urutan = hambatan paling awal dalam alur. */
  function pajakLangkah(h) {
    const T = h.terutang, Q = h.pph22, o = h.omzet;
    const qKurang = Q.status === 'rentang' ? Q.minimal === null : Q.nilai === null;
    if (T.nilai !== null && !qKurang) return null;
    if (T.alasan === 'tahun_belum_didukung') return { teks: 'Pilih tahun pajak 2026', ke: 'pj-tahun', buka: 'lanjut' };
    if (o.negatif) {
      const r = h.perBulan.find((x) => x.marketplace !== null && x.marketplace < 0);
      return r ? { teks: `Perbaiki omzet marketplace ${BLN[r.bulan - 1]} yang bernilai minus`, ke: `pj-mp-${r.bulan - 1}`, buka: 'rincian' }
        : { teks: `Perbaiki omzet usaha lain ${BLN[h.perBulan.find((x) => x.lain !== null && x.lain < 0).bulan - 1]} yang bernilai minus`, ke: `pj-ln-${h.perBulan.find((x) => x.lain !== null && x.lain < 0).bulan - 1}` };
    }
    if (o.kosongMarketplace.length) {
      const lap = pajakDariLaporan().map((b) => b.bulan);
      if (o.kosongMarketplace.some((b) => lap.includes(b))) return { teks: 'Pakai angka penjualan dari laporan', ke: 'pj-isi' };
      return { teks: `Isi omzet marketplace ${BLN[o.kosongMarketplace[0] - 1]}`, ke: `pj-mp-${o.kosongMarketplace[0] - 1}`, buka: 'rincian' };
    }
    if (o.kosongLain.length) {
      if (pajak.usahaLain === 'ya') return { teks: `Isi omzet usaha lain ${BLN[o.kosongLain[0] - 1]}`, ke: `pj-ln-${o.kosongLain[0] - 1}` };
      if (pajak.usahaLain === 'belum') return { teks: 'Pastikan omzet usaha lain, lalu pilih "Ya" atau "Tidak"', ke: 'pj-lain-ya' };
      return { teks: 'Jawab pertanyaan nomor 2: omzet dari usaha lain', ke: 'pj-lain-ya' };
    }
    if (o.status === 'cakupan_belum_dipastikan') return { teks: 'Centang pernyataan "seluruh usaha" di nomor 4', ke: 'pj-cakupan' };
    if (T.alasan === 'syarat_belum_dikonfirmasi') return { teks: 'Centang syarat tarif UMKM 0,5% di nomor 1', ke: 'pj-syarat' };
    if (Q.alasan === 'bulan_surat_sebelum_batas') return { teks: 'Periksa bulan surat diterima marketplace', ke: 'pj-surat-terima' };
    return { teks: 'Hitung bersama konsultan pajak atau kantor pajak (KPP): kalkulator ini belum mendukung kasus Anda.' };
  }

  /* Generator surat pernyataan PMK 37/2025. Identitas hanya di memori halaman ini (tidak disimpan, tidak dikirim). */
  const surat = { nama: '', nomor: '', alamat: '', kedudukan: 'wp', wp: { nama: '', nomor: '', alamat: '' }, pilihan: 'sampai', kota: '', tanggal: '',
    konfirmasi: { seluruhUsaha: false, benar: false }, galat: {}, siap: false };
  const SR_TUNGGU = '<p class="small muted">Pratinjau dan tombol unduh muncul setelah isian diperiksa.</p>';
  function viewSurat() {
    if (!surat.tanggal) surat.tanggal = hariIniLokal();
    const tersedia = typeof CekSurat !== 'undefined' && CekSurat.tersedia();
    const g = surat.galat;
    const err = (k) => (g[k] ? `<span class="pj-err" id="sr-e-${k}">${esc(g[k])}</span>` : '');
    const inp = (id, k, label, val, extra = '') => `<div class="field ${extra}"><label for="sr-${id}">${label}</label><input class="plain" id="sr-${id}" type="text" value="${esc(val)}" autocomplete="off" ${g[k] ? `aria-invalid="true" aria-describedby="sr-e-${k}"` : ''}>${err(k)}</div>`;
    const kuasa = surat.kedudukan === 'kuasa';
    return `<div class="pj-surat-wrap" role="tabpanel">
      ${tersedia ? '' : `<div class="pj-blocker" role="note"><b>Teks surat resmi belum dimuat.</b> Pratinjau dan PDF baru tersedia setelah teks lampiran PMK 37/2025 (halaman 14–15) disalin kata demi kata dari PDF resmi. Isi surat tidak dikarang.</div>`}
      <p class="small muted">Satu surat untuk satu NPWP/NIK dan dapat disampaikan ke semua marketplace. Data di bawah hanya diproses di browser ini: tidak disimpan dan tidak dikirim ke server.</p>
      <fieldset class="sim-grp"><legend><span class="sg-n">1</span>Identitas</legend><div class="fields two align">
        <div class="field span-all"><span class="label">Yang menandatangani</span><div class="checks">
          <label class="check"><input type="radio" name="sr-kedudukan" value="wp" ${!kuasa ? 'checked' : ''}><span>Wajib pajak sendiri</span></label>
          <label class="check"><input type="radio" name="sr-kedudukan" value="kuasa" ${kuasa ? 'checked' : ''}><span>Wakil/kuasa wajib pajak</span></label></div>${err('kedudukan')}</div>
        ${inp('nama', 'nama', kuasa ? 'Nama wakil/kuasa' : 'Nama', surat.nama)}${inp('nomor', 'nomor', kuasa ? 'NPWP/NIK wakil/kuasa' : 'NPWP/NIK', surat.nomor)}${inp('alamat', 'alamat', kuasa ? 'Alamat wakil/kuasa' : 'Alamat', surat.alamat, 'span-all')}
        ${kuasa ? `<p class="small span-all pj-sub">Wajib pajak yang diwakili</p>
        ${inp('wp-nama', 'wpNama', 'Nama wajib pajak', surat.wp.nama)}${inp('wp-nomor', 'wpNomor', 'NPWP/NIK wajib pajak', surat.wp.nomor)}${inp('wp-alamat', 'wpAlamat', 'Alamat wajib pajak', surat.wp.alamat, 'span-all')}` : ''}
      </div></fieldset>
      <fieldset class="sim-grp"><legend><span class="sg-n">2</span>Pernyataan omzet</legend>
        <div class="field"><span class="label">Peredaran bruto (omzet) seluruh usaha pada tahun pajak berjalan</span><div class="checks">
          <label class="check"><input type="radio" name="sr-pilihan" value="sampai" ${surat.pilihan === 'sampai' ? 'checked' : ''}><span>Sampai dengan Rp500.000.000,00</span></label>
          <label class="check"><input type="radio" name="sr-pilihan" value="melebihi" ${surat.pilihan === 'melebihi' ? 'checked' : ''}><span>Melebihi Rp500.000.000,00</span></label></div>${err('pilihan')}${err('jenisWp')}
          <p class="tiny faint">${{ melebihi: 'Menurut kalkulator, omzet tahun berjalan yang sudah terjadi melebihi Rp500 juta.', sampai: 'Menurut kalkulator, omzet tahun berjalan sampai bulan ini belum melebihi Rp500 juta.' }[kondisiKalkulator()] || 'Pilihan belum bisa dicocokkan dengan kalkulator (data omzet seluruh usaha belum lengkap atau belum dikonfirmasi). Pastikan pilihan sesuai keadaan sebenarnya.'}</p></div>
      </fieldset>
      <fieldset class="sim-grp"><legend><span class="sg-n">3</span>Pemeriksaan</legend><div class="fields two align">
        ${inp('kota', 'kota', 'Kota tempat surat dibuat', surat.kota)}
        <div class="field"><label for="sr-tanggal">Tanggal</label><input class="plain" id="sr-tanggal" type="date" value="${esc(surat.tanggal)}">${err('tanggal')}</div>
        <label class="check span-all"><input type="checkbox" id="sr-k-seluruh" ${surat.konfirmasi.seluruhUsaha ? 'checked' : ''}><span>Peredaran bruto yang saya nyatakan mencakup <b>seluruh usaha</b> wajib pajak (semua marketplace, toko offline, dan jasa). Kewajiban mengungkap omzet usaha lain ada pada saya.</span></label>${err('seluruhUsaha')}
        <label class="check span-all"><input type="checkbox" id="sr-k-benar" ${surat.konfirmasi.benar ? 'checked' : ''}><span>Isi surat ini sesuai keadaan sebenarnya, dan saya memahami akibat hukum bila tidak benar.</span></label>${err('benar')}
      </div>
        <div class="pj-acts"><button class="btn primary" type="button" id="sr-periksa">${tersedia ? 'Periksa & buat pratinjau' : 'Periksa isian'}</button></div>
      </fieldset>
      <fieldset class="sim-grp"><legend><span class="sg-n">4</span>Unduh PDF</legend>
        <div id="sr-out" aria-live="polite">${surat.siap && tersedia ? `<div class="pj-acts"><button class="btn primary" type="button" id="sr-pdf">Unduh PDF</button></div><p class="small muted">Pratinjau (format Lampiran A PMK 37/2025). Periksa sebelum mengunduh.</p><div class="sr-preview">${CekSurat.html(suratData())}</div>` : SR_TUNGGU}</div>
        <ul class="pj-warn pj-note"><li>Surat wajib ditandatangani dan dibubuhi meterai sesuai ketentuan.</li><li>Surat tidak dikirim otomatis ke marketplace atau DJP. Sampaikan sendiri melalui fasilitas yang disediakan masing-masing marketplace.</li><li>Bila peredaran bruto melewati Rp500 juta, surat "melebihi" disampaikan paling lambat akhir bulan saat batas terlewati (PMK 37/2025 Ps. 6).</li></ul>
      </fieldset>
    </div>`;
  }
  /** Kondisi peredaran bruto tahun berjalan dari kalkulator, HANYA bulan yang sudah terjadi/berjalan (tanpa proyeksi).
   *  'melebihi' bila yang sudah terjadi > Rp500 juta; 'sampai' bila data lengkap & dikonfirmasi s.d. bulan ini; selain itu null. */
  function kondisiKalkulator() {
    if (typeof CekPajak === 'undefined') return null;
    const h = CekPajak.hitung(pajakInput());
    const nyata = h.perBulan.filter((r) => r.waktu === 'terjadi' || r.waktu === 'berjalan');
    const total = nyata.reduce((a, r) => a + (r.marketplace || 0) + (r.lain || 0), 0);
    if (total > CekPajak.BATAS_SURAT) return 'melebihi';
    const mencakupBulanIni = h.perBulan.some((r) => r.waktu === 'berjalan') || h.perBulan.every((r) => r.waktu === 'terjadi');
    return h.omzet.status === 'lengkap_menurut_isian' && mencakupBulanIni && nyata.length ? 'sampai' : null;
  }
  const suratData = () => ({ ...surat, jenisWp: pajak.jenis, kondisiKalkulator: kondisiKalkulator() });
  /** Cetak surat lewat dialog cetak browser ("Simpan sebagai PDF"). Wadah cetak dikosongkan lagi setelah selesai. */
  function cetakSurat() {
    const isi = CekSurat.html(suratData());
    if (!isi) return;
    const box = $('#surat-cetak'); box.innerHTML = isi;
    document.documentElement.classList.add('cetak-surat');
    const old = document.title; document.title = 'Surat Pernyataan Peredaran Bruto';
    const selesai = () => { document.documentElement.classList.remove('cetak-surat'); box.innerHTML = ''; document.title = old; window.removeEventListener('afterprint', selesai); };
    window.addEventListener('afterprint', selesai);
    window.print();
  }
  function renderPajakOut() {
    const box = $('#pj-out');
    if (!box || typeof CekPajak === 'undefined') return;
    const h = CekPajak.hitung(pajakInput());
    const T = h.terutang, Q = h.pph22, A = h.aktual, o = h.omzet, sel = CekPajak.selisih(h);
    const per = `Januari – ${BLN[h.sampai - 1]} ${h.tahun}`;
    const BELUM = '<b class="pj-v unk">Belum bisa dihitung</b>';
    const why = (x) => (x.alasan ? `<p class="small muted">${esc(PJ_ALASAN[x.alasan] || x.alasan)}</p>` : '');
    const proy = (x) => (x.proyeksi ? ' <small class="pj-w">termasuk proyeksi</small>' : '');
    // Ringkasan omzet marketplace di langkah 3 (diperbarui saat mengetik).
    const sum = $('#pj-mp-sum');
    if (sum) {
      const terisi = h.sampai - o.kosongMarketplace.length;
      sum.innerHTML = terisi ? `Omzet marketplace yang dihitung: <b>${fmt(o.marketplace)}</b> <span class="muted">(${terisi} dari ${h.sampai} bulan terisi)</span>` : '<span class="muted">Omzet marketplace belum diisi.</span>';
    }
    // 1. Pajak usaha
    const v1 = T.nilai === null ? `${BELUM}${why(T)}` : `<b class="pj-v">${fmt(T.nilai)}</b>`;
    // 2. Potongan pajak marketplace
    let v2;
    if (Q.status === 'rentang') {
      v2 = Q.minimal === null ? `<b class="pj-v">Paling besar ${fmt(Q.maksimal)}</b><p class="small muted">Batas bawah belum bisa dihitung: omzet seluruh usaha belum lengkap atau belum dipastikan.</p>`
        : `<b class="pj-v">${fmt(Q.minimal)} – ${fmt(Q.maksimal)}</b>`;
      v2 += '<p class="small muted">Status surat pernyataan belum diketahui: angka terkecil bila surat sudah dikirim, terbesar bila belum.</p>';
    } else if (Q.nilai === null) v2 = `${BELUM}${why(Q)}`;
    else {
      const lewat = Q.bulanLewat500 ? BLN[Q.bulanLewat500 - 1] : '';
      const mulai = Q.mulaiDipungutBulan ? (Q.mulaiDipungutBulan <= 12 ? BLN[Q.mulaiDipungutBulan - 1] : 'tahun berikutnya') : '';
      const ket = { bukan_orang_pribadi: 'Dipotong dari seluruh omzet marketplace sejak 1 November 2026.', tanpa_surat: 'Tanpa surat pernyataan: dipotong dari seluruh omzet marketplace sejak 1 November 2026.' }[Q.skenario]
        || (lewat ? `Omzet seluruh usaha melewati Rp500 juta pada ${lewat}; dipotong mulai ${mulai}.` : 'Omzet seluruh usaha belum melewati Rp500 juta dan surat sudah dikirim, jadi tidak dipotong.');
      const asumsi = Q.asumsiSuratTepatWaktu ? `<p class="small warn-text"><b>Asumsi:</b> surat "melebihi" diterima marketplace tepat waktu pada ${lewat}.</p>`
        : Q.suratTerlambat ? `<p class="small warn-text">Surat diterima marketplace pada ${BLN[Q.bulanSuratDiterima - 1]} (terlambat dari batas akhir bulan).</p>` : '';
      v2 = `<b class="pj-v">${fmt(Q.nilai)}</b><p class="small muted">${ket}</p>${asumsi}`;
    }
    // 3. Pajak yang sudah tercatat (isian pengguna, tidak ditebak)
    const v3 = A.nilai === null ? '<b class="pj-v unk">Belum diisi</b><p class="small muted">Isi dari bukti potong marketplace di nomor 4. Angka ini tidak ditebak.</p>'
      : `<b class="pj-v">${fmt(A.nilai)}</b><p class="small muted">Isian Anda, bukan hasil hitung.</p>${sel !== null && sel !== 0 ? `<p class="small warn-text">${sel > 0 ? 'Lebih besar' : 'Lebih kecil'} ${fmt(Math.abs(sel))} dari perkiraan.</p>` : sel === 0 ? '<p class="small muted">Sama dengan perkiraan.</p>' : ''}`;
    // 4. Yang masih perlu diperiksa (peringatan digabung; empat peringatan material selalu dipertahankan bila berlaku)
    const cek = [];
    if (o.dariLaporan.length) cek.push('Omzet dari laporan Cek Untung adalah penjualan setelah diskon penjual. Marketplace memotong pajak dari harga sebelum diskon, jadi potongan sebenarnya bisa lebih besar.');
    cek.push('Laporan marketplace yang diunggah belum tentu mencakup seluruh usaha Anda (toko lain, toko offline, jasa).');
    if (o.proyeksi.length || o.berjalan.length) cek.push([o.proyeksi.length ? `${rentangBln(o.proyeksi)} belum terjadi: angkanya proyeksi, bukan transaksi nyata.` : '', o.berjalan.length ? `${rentangBln(o.berjalan)} masih berjalan, omzetnya belum final.` : ''].filter(Boolean).join(' '));
    if (sel) cek.push('Selisih potongan tercatat dengan perkiraan bisa karena harga sebelum diskon, marketplace yang ditunjuk, waktu surat pernyataan, atau pembatalan/retur.');
    cek.push('Semua angka di sini perkiraan. Bukan bukti pajak telah dibayar atau dipotong.');
    const langkah = pajakLangkah(h);
    const status = { belum_lengkap: 'Data belum lengkap', cakupan_belum_dipastikan: 'Cakupan seluruh usaha belum dipastikan', lengkap_menurut_isian: 'Lengkap menurut isian Anda (belum diverifikasi)' }[o.status];
    // Penjelasan teknis (dasar pengenaan, PPh final/PPh 22, tanggal surat, sumber aturan).
    const rinci = PJ_ALASAN_RINCI[T.alasan];
    const jelas1 = T.status === 'simulasi' ? `Dasar penghitungan: ${fmt(T.dasarKenaPajak)} × 0,5%${h.jenis === 'op' ? ` (omzet di atas Rp500 juta, kumulatif sejak Januari; bagian tidak kena pajak terpakai ${fmt(T.tidakKenaPajak)})` : ' (seluruh peredaran bruto; perseroan perorangan tidak mendapat bagian Rp500 juta)'}.`
      : rinci || esc(PJ_ALASAN[T.alasan] || '');
    const jelas2 = Q.skenario === 'dengan_surat' && Q.bulanLewat500 ? `Surat "melebihi" wajib disampaikan paling lambat akhir ${BLN[Q.bulanLewat500 - 1]} (PMK 37/2025 Ps. 6 ayat 7). Pemotongan mulai awal bulan berikutnya setelah surat diterima marketplace (Ps. 7 ayat 3) dan tidak sebelum 1 November 2026. ` : '';
    box.innerHTML = `<div class="pj-res">
      <p class="pj-per">Periode: <b>${per}</b> · ${esc(h.jenisLabel)}${o.proyeksi.length ? ` · <span class="warn-text">termasuk proyeksi ${o.proyeksi.map((b) => BLN[b - 1]).join(', ')}</span>` : ''}</p>
      <div class="pj-st"><span class="status ${o.status === 'lengkap_menurut_isian' ? 'estimate' : 'pending'}">${status}</span></div>
      ${langkah ? `<div class="pj-next" role="note"><span class="pj-k">Langkah berikutnya</span>${langkah.ke ? `<button type="button" class="btn sm primary" data-pj-ke="${langkah.ke}" ${langkah.buka ? `data-pj-buka-ke="${langkah.buka}"` : ''}>${esc(langkah.teks)}</button>` : `<p class="small">${esc(langkah.teks)}</p>`}</div>` : ''}
      <div class="pj-card" data-pj="terutang"><span class="pj-k">Perkiraan pajak usaha (PPh final)${T.nilai !== null ? proy(T) : ''}</span>${v1}</div>
      <div class="pj-card" data-pj="pph22"><span class="pj-k">Perkiraan potongan pajak marketplace (PPh 22)${Q.nilai !== null || Q.status === 'rentang' ? proy(Q) : ''}</span>${v2}</div>
      <div class="pj-card" data-pj="aktual"><span class="pj-k">Pajak yang sudah tercatat dipotong marketplace</span>${v3}</div>
      <div class="pj-cek"><span class="pj-k">Yang masih perlu diperiksa</span><ul class="pj-warn">${cek.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
      <details class="tr-src pj-lipat" data-pj-buka="penjelasan" ${pajak.buka.penjelasan ? 'open' : ''}><summary>Penjelasan perhitungan</summary>
        <dl class="pj-dl">
          <div><dt>Omzet marketplace</dt><dd>${fmt(o.marketplace)}</dd></div>
          <div><dt>Omzet usaha lain</dt><dd>${o.kosongLain.length ? 'Belum diisi' : fmt(o.lain)}</dd></div>
          <div class="pj-tot"><dt>Total omzet usaha</dt><dd>${o.lengkap ? fmt(o.total) : `${fmt(o.total)}<small> (dari bulan yang diisi)</small>`}</dd></div>
        </dl>
        <p class="small"><b>Pajak usaha (PPh final 0,5%).</b> ${jelas1}</p>
        <p class="small"><b>Potongan marketplace (PPh Pasal 22).</b> ${jelas2}Berlaku mulai 1 November 2026 (pengumuman DJP); omzet sebelum itu tidak dipotong. Tarif 0,5% dari peredaran bruto sebelum diskon penjual, tanpa PPN. Orang pribadi dengan omzet seluruh usaha sampai Rp500 juta yang sudah mengirim surat pernyataan tidak dipotong. Daftar marketplace pemotong akan ditunjuk ulang oleh DJP; hitungan ini menganggap omzet marketplace berasal dari marketplace yang ditunjuk.</p>
        <p class="small">PPh 22 yang dipotong marketplace adalah bagian dari pelunasan PPh final, bukan pajak tambahan; kekurangannya disetor sendiri. Pajak di sini tidak mengurangi laba pada laporan Cek Untung.</p>
        <p class="small"><b>Dasar aturan</b></p>
        <ul class="ts-list">${h.aturan.map((a) => `<li><div class="ts-h"><b>${esc(a.kode)}</b></div><p>${esc(a.isi)} Berlaku: ${esc(a.berlaku)}. <a href="${esc(a.sumber)}" target="_blank" rel="noopener">Sumber</a></p></li>`).join('')}</ul>
        <p class="tiny faint">Diperiksa 27 Oktober 2026. Aturan pajak bisa berubah; periksa kembali di pajak.go.id sebelum dipakai.</p></details></div>`;
  }
  function viewSimulator() {
    const f = simFee();
    const s = st();
    const field = (k, label, unit, v, info = '', hint = '') => `<div class="field"><label for="sim-${k}">${label}${info ? qi(info, label) : ''}</label><div class="input">${unit === 'Rp' ? '<span>Rp</span>' : ''}<input id="sim-${k}" type="number" step="${unit === 'Rp' ? (k === 'feeFixed' ? 50 : 1000) : 0.5}" inputmode="decimal" value="${v ?? ''}">${unit === '%' ? '<span>%</span>' : ''}</div>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
    const d = CekTarif.DATA[f.plat];
    const umum = f.src === 'umum' ? `<div class="fields two">
        <div class="field span-all"><label for="simx-kat">Kategori produk</label><select class="plain" id="simx-kat">${d.kategori.map((x) => `<option value="${x.id}" ${f.kat === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="simx-status">Status toko</label><select class="plain" id="simx-status">${d.status.map((x) => `<option value="${x.id}" ${sim.status === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>
        <div class="field"><label for="simx-aff">Komisi afiliasi</label><div class="input"><input id="simx-aff" type="number" min="0" max="50" step="0.5" value="${ok(sim.afiliasi) && sim.afiliasi ? sim.afiliasi : ''}" placeholder="0"><span>%</span></div></div>
        <div class="field span-all"><span class="label">Program yang diikuti</span><div class="checks">${d.opsi.map((o) => `<label class="check"><input type="checkbox" data-sim-opsi="${o.id}" ${sim.opsi.includes(o.id) ? 'checked' : ''}><span>${esc(o.label)} <span class="faint">${String(o.pct).replace('.', ',')}%</span></span></label>`).join('')}</div></div></div>
      <p class="tiny faint">Perkiraan dari tarif publik ${esc(d.nama)} (${esc(d.berlaku)}), dicek ${tgl(CekTarif.DATA.dicek)}. Angka pasti per subkategori ada di Seller Centre. Sumber: ${d.sumber.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(', ')}.</p>` : `<p class="tiny faint">${esc(f.note)} Angka ini otomatis mengikuti tarif terbaru, kategori, dan program yang Anda ikuti.</p>`;
    return `<section class="panel"><div class="sim"><div class="sim-in">
        <div class="sim-src">
          <div class="sim-src-head"><h3>Potongan marketplace${qi('sim_potongan')}</h3>
            <div class="seg" role="group" aria-label="Sumber potongan"><button type="button" data-sim-src="laporan" aria-pressed="${f.src === 'laporan'}" ${f.avail.length ? '' : 'disabled title="Unggah laporan penghasilan dulu"'}>Dari laporan toko</button><button type="button" data-sim-src="umum" aria-pressed="${f.src === 'umum'}">Tarif umum</button></div></div>
          <div class="seg" role="group" aria-label="Marketplace">${(f.src === 'laporan' ? f.avail : CekTarif.PLATFORMS).map((k) => `<button type="button" data-sim-plat="${k}" aria-pressed="${f.plat === k}">${f.src === 'umum' ? esc(CekTarif.DATA[k].nama) : PNAME[k]}</button>`).join('')}</div>
          ${umum}
        </div>
        <fieldset class="sim-grp"><legend><span class="sg-n">1</span>Harga</legend><div class="fields two align">
          ${field('listPrice', 'Harga jual normal', 'Rp', sim.listPrice ?? 100000)}
          ${field('disc', 'Diskon toko', '%', sim.disc ?? 0)}</div></fieldset>
        <fieldset class="sim-grp"><legend><span class="sg-n">2</span>Modal &amp; biaya</legend><div class="fields two align">
          ${field('cost', `${(TYPES[typeOf(s)] || { cost: 'Modal' }).cost} per unit`, 'Rp', sim.cost ?? 60000, 'modal')}
          ${field('packing', typeOf(s) === 'dropship' ? 'Biaya dropship per pesanan' : 'Packing per pesanan', 'Rp', ok(sim.packing) ? sim.packing : (ok(s.packing) ? s.packing : 0), typeOf(s) === 'dropship' ? 'dropship_fee' : 'packing_in')}</div></fieldset>
        <fieldset class="sim-grp"><legend><span class="sg-n">3</span>Potongan marketplace</legend><div class="fields two align">
          ${field('feePct', 'Potongan persen', '%', ok(sim.feePct) ? sim.feePct : f.pct, '', 'Terisi dari sumber di atas; boleh diubah.')}
          ${field('feeFixed', 'Biaya tetap per pesanan', 'Rp', ok(sim.feeFixed) ? sim.feeFixed : f.fixed, '', 'Biaya proses pesanan dan sejenisnya.')}
        </div></fieldset>
      </div><div class="sim-out" id="sim-out" aria-live="polite"></div></div></section>`;
  }
  function renderSimOut() {
    const box = $('#sim-out');
    if (!box) return;
    const s = st(), f = simFee();
    const g = (k, d) => (ok(sim[k]) ? sim[k] : d);
    const target = ok(s.targetMargin) ? s.targetMargin : 15;
    const res = Engine.simulate({ listPrice: g('listPrice', 100000), disc: g('disc', 0), cost: g('cost', 60000), feePct: g('feePct', f.pct),
      feeFixed: g('feeFixed', f.fixed), packing: g('packing', ok(s.packing) ? s.packing : 0), target });
    if (!(res.price > 0)) { box.innerHTML = '<p class="muted small">Isi harga dan diskon yang masuk akal.</p>'; return; }
    // Warna di atas kartu hijau gelap: dibuat terang agar tiap bagian terbaca.
    const parts = [['Modal', res.cost, 'rgb(255 255 255 / 52%)'], ['Potongan', res.fees, '#ff9a82'], [typeOf(s) === 'dropship' ? 'Dropship' : 'Packing', res.packing, 'var(--mark)'], ['Laba', Math.max(res.margin, 0), '#5fe0b3']].filter((p) => p[1] > 0);
    const tot = parts.reduce((a, p) => a + p[1], 0);
    box.innerHTML = `<div class="sim-hero ${res.margin < 0 ? 'is-neg' : ''}"><span class="sh-k">Laba per unit · simulasi${qi('sim_margin')}</span>
      <span class="sim-big ${res.margin < 0 ? 'neg' : ''}">${fmt(res.margin)}</span><span class="sh-m">margin <b>${pct(res.marginPct)}</b> dari harga dibayar pembeli</span>
      <div class="bar-stack" role="img" aria-label="Pembagian harga jual: ${parts.map(([l, v]) => `${l} ${fmt(v)}`).join(', ')}">${parts.map(([l, v, c]) => `<div title="${l}: ${fmt(v)}" style="flex:${v / tot};background:${c}"></div>`).join('')}</div>
      <div class="legend">${parts.map(([l, v, c]) => `<span><i class="sw" style="background:${c}"></i>${l} ${fmt(v)}</span>`).join('')}</div></div>
      <div class="facts" style="margin-top:4px"><div class="fact"><span>Harga impas${qi('harga_impas')}</span><b>${fmt(res.breakEvenPrice)}</b><small>di bawah ini rugi</small></div>
        <div class="fact"><span>Harga untuk target ${target}%${qi('harga_target')}</span><b>${fmt(res.targetPrice)}</b><small>dibayar pembeli</small></div>
        <div class="fact"><span>Dibayar pembeli${qi('sim_dibayar')}</span><b>${fmt(res.price)}</b><small>setelah diskon</small></div>
        <div class="fact"><span>Diskon maksimal${qi('sim_diskon_maks')}</span><b class="${res.maxDisc < 0 ? 'neg' : ''}">${pct(res.maxDisc / 100)}</b><small>sebelum rugi</small></div></div>
      ${f.rincian && !ok(sim.feePct) && !ok(sim.feeFixed) ? `<details class="small"><summary style="cursor:pointer;font-weight:650">Rincian potongan tarif umum</summary><ul class="plain-list">${f.rincian.map((x) => `<li><span>${esc(x.label)}</span><b>${x.pct !== undefined ? `${String(x.pct).replace('.', ',')}%` : fmt(x.rp)}</b></li>`).join('')}</ul></details>` : ''}`;
  }

  /* ---------- riwayat ---------- */
  async function maybeLoadReports(force) {
    if (!account.user || (account.reports && !force)) return;
    try { account.reports = await cloud.db.listReports(); } catch (e) { account.reports = []; toast(e.message); }
    if (viewName === 'riwayat') $('#view').innerHTML = viewRiwayat();
  }
  const FREE_HIST = BATAS_GRATIS.riwayat;
  function viewRiwayat() {
    if (!cloud.enabled) return `<div class="panel empty"><span class="ic">${svg('riwayat', 24)}</span><h2>Riwayat butuh akun</h2><p>Fitur akun belum diaktifkan di situs ini. Sementara itu, gunakan Laporan PDF atau Excel untuk menyimpan hasil.</p></div>`;
    if (!account.user) return `<div class="panel empty"><span class="ic">${svg('riwayat', 24)}</span><h2>Simpan hasil tiap bulan, bandingkan kapan saja</h2><p>Dengan akun gratis, ringkasan angka toko Anda tersimpan dan bisa dibandingkan antarperiode dari perangkat mana pun. File laporan tetap tidak diunggah.</p>
      <ol class="empty-steps"><li><b>1</b>Simpan ringkasan periode ini</li><li><b>2</b>Unggah laporan bulan berikutnya</li><li><b>3</b>Bandingkan penjualan dan laba antarperiode</li></ol>
      <div class="row-actions" style="justify-content:center"><a class="btn primary" href="akun.html?mode=daftar&next=dashboard.html%23riwayat">Daftar gratis</a><a class="btn" href="akun.html?next=dashboard.html%23riwayat">Masuk</a></div></div>`;
    if (!account.reports) return '<div class="skel-list" aria-busy="true"><span class="sr-only">Memuat riwayat…</span><i class="skeleton"></i><i class="skeleton"></i><i class="skeleton"></i></div>';
    const reps = account.reports;
    const cur = last && last.r && !demo ? snapshot(last.r) : null;
    const cmp = view.compare && reps.find((x) => x.id === view.compare);
    if (!reps.length) return `<div class="panel empty"><span class="ic">${svg('riwayat', 24)}</span><h2>Belum ada riwayat</h2><p>Setelah melihat hasil, klik <b>Simpan ke riwayat</b> di bagian atas. Simpan setiap bulan untuk melihat perkembangan toko.</p>${cur ? '<button class="btn primary" type="button" id="save-hist">Simpan hasil sekarang</button>' : '<button class="btn primary" type="button" data-go="data">Unggah laporan</button>'}</div>`;
    return `<div class="hist tl">${reps.map((x) => { const s = x.summary || {}; return `<div class="hist-row">
        <div><b>${esc(x.title || 'Tanpa judul')}</b><span class="k">${tgl(s.first)} sampai ${tgl(s.last)}, disimpan ${tgl(x.created_at)}</span></div>
        <div><span class="k">Penjualan</span><b>${fmt(s.sales)}</b></div><div><span class="k">Laba setelah modal</span><b class="${s.margin < 0 ? 'neg' : ''}">${fmt(s.margin)}</b></div>
        <div><span class="k">Laba dari data tersedia</span><b class="${s.net < 0 ? 'neg' : ''}">${s.opex ? fmt(s.net) : '—'}</b></div>
        <div class="row-actions">${cur ? `<button class="btn sm" type="button" data-compare="${esc(x.id)}">${view.compare === x.id ? 'Tutup' : 'Bandingkan'}</button>` : ''}<button class="btn sm quiet danger" type="button" data-del-report="${esc(x.id)}" aria-label="Hapus ${esc(x.title)}">Hapus</button></div></div>`; }).join('')}</div>
      ${!isPro() ? `<p class="small muted">Akun gratis menyimpan ${FREE_HIST} riwayat; Pro tanpa batas.</p>` : ''}
      ${!cur ? '<p class="small muted">Buka laporan Anda di Data &amp; modal untuk membandingkannya dengan riwayat.</p>' : ''}
      ${cmp && cur ? compareTable(cmp, cur) : ''}`;
  }
  function compareTable(saved, cur) {
    const s = saved.summary || {};
    const rows = [['Pesanan', s.orders, cur.orders, 'n'], ['Penjualan', s.sales, cur.sales], ['Potongan marketplace', s.feePct, cur.feePct, 'p', true], ['Laba setelah modal', s.margin, cur.margin], ['Laba dari data tersedia', s.opex ? s.net : null, cur.opex ? cur.net : null], ['Modal diketahui', s.coverage, cur.coverage, 'p']];
    const show = (v, t) => (v === null || v === undefined ? '—' : t === 'n' ? num(v) : t === 'p' ? pct(v) : fmt(v));
    const d = (a, b, t, inv) => { if (!ok(a) || !ok(b)) return ''; const diff = b - a; if (Math.abs(diff) < 1e-9) return '<span class="faint">sama</span>'; const good = inv ? diff < 0 : diff > 0; return `<span class="delta ${good ? 'up' : 'down'}">${diff > 0 ? '+' : '−'}${t === 'p' ? `${pct(Math.abs(diff))} poin` : t === 'n' ? num(Math.abs(diff)) : fmt(Math.abs(diff))}</span>`; };
    return `<section class="panel"><div class="panel-head"><h3>Perbandingan</h3><p>${esc(saved.title)} dibanding data yang sedang dibuka</p></div>
      <div class="tablewrap"><table class="data"><thead><tr><th></th><th>${esc(saved.title)}</th><th>Sekarang</th><th>Selisih</th></tr></thead><tbody>
      ${rows.map(([l, a, b, t, inv]) => `<tr><td>${l}</td><td>${show(a, t)}</td><td>${show(b, t)}</td><td>${d(a, b, t, inv)}</td></tr>`).join('')}</tbody></table></div></section>`;
  }

  /* ---------- data & modal ---------- */
  const typeIcon = (k, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TYPES[k].icon}</svg>`;
  /** Jenis usaha yang sedang dipakai + cara modal dihitung, di atas isian modal. Di mode contoh: penjelasan bahwa
   *  pilihan lain tersedia saat memakai laporan sendiri (pilihan tidak bisa diubah di data contoh). */
  const CARA_MODAL = { reseller: 'modal dihitung dari diskon terhadap harga acuan', stok: 'modal dari harga beli per produk', produsen: 'modal dari HPP produksi', dropship: 'modal dari harga supplier per unit' };
  // Label pendek untuk deretan tombol jenis usaha (desain B, pilihan pemilik 2 Nov 2026).
  const TYPE_SINGKAT = { reseller: 'Reseller', stok: 'Stok sendiri', produsen: 'Produsen', dropship: 'Dropshipper' };
  /** Video tutorial cara isi modal per jenis usaha (file sendiri di video/, tidak masuk cache offline; keputusan pemilik 5 Nov 2026). */
  const VIDEO_MODAL = { reseller: '1:13', stok: '1:08', produsen: '1:05', dropship: '0:55' };
  // Desain B (pilihan pemilik 5 Nov 2026): kartu dengan cuplikan video, judul berupa pertanyaan, dan durasi.
  const tombolVideo = (type) => (VIDEO_MODAL[type] ? `<button type="button" class="ts-vid" data-video-modal="${type}" aria-label="Tonton video cara isi modal ${TYPE_SINGKAT[type]}, ${VIDEO_MODAL[type]}">
      <span class="tv-th" aria-hidden="true"><img src="img/poster-modal-${type}.webp" alt="" loading="lazy" width="168" height="94"><i><svg viewBox="0 0 24 24" width="16" height="16"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg></i><em>${VIDEO_MODAL[type]}</em></span>
      <span class="tv-tx"><b>Bingung cara isi modal ${TYPE_SINGKAT[type]}?</b><span>Tonton panduan singkat langkah demi langkah</span></span>
      <span class="tv-go" aria-hidden="true">Tonton video →</span></button>` : '');
  function openVideoModal(type) {
    if (!VIDEO_MODAL[type]) return;
    track(`video-modal-${type}`);
    const d = dlg(); d.classList.add('dlg-video');
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    d.innerHTML = `${dHead(`Cara isi modal: ${TYPES[type].label}`, 'Tampilan dashboard dengan data contoh.')}
      <div class="d-body">${offline ? '<p class="note-box warn">Video butuh koneksi internet. Sambungkan internet, lalu coba lagi.</p>'
        : `<div class="vid-wrap"><video id="vid-modal" controls autoplay playsinline preload="metadata" poster="img/poster-modal-${type}.webp" width="1280" height="720" aria-label="Video cara isi modal ${TYPES[type].label}"><source src="video/modal-${type}.mp4" type="video/mp4"></video></div>
        <p class="small muted" id="vid-err" hidden>Video belum bisa diputar. Periksa koneksi internet, lalu coba lagi.</p>`}
        <button class="btn" type="button" data-close>Tutup</button></div>`;
    const v = $('#vid-modal');
    if (v) {
      v.addEventListener('error', () => { const e = $('#vid-err'); if (e) e.hidden = false; }, true);
      const pl = v.play && v.play(); if (pl && pl.catch) pl.catch(() => { /* autoplay ditolak: kontrol tetap tampil */ });
    }
    if (!d.open) d.showModal();
  }
  function typeLine(type) {
    return `<div class="type-seg-wrap"><span class="ts-k" id="ts-k">Jenis usaha${qi('jenis_usaha')}</span>
      <div class="type-seg" role="radiogroup" aria-labelledby="ts-k">${Object.keys(TYPES).map((k) => `<button type="button" role="radio" aria-checked="${k === type}" class="${k === type ? 'on' : ''}" data-type="${k}" title="${TYPES[k].label}" ${demo ? 'disabled' : ''}>${typeIcon(k, 16)}<span>${TYPE_SINGKAT[k]}</span></button>`).join('')}</div>
      <p class="ts-d">${typeIcon(type, 14)}<span>${CARA_MODAL[type].replace(/^./, (c) => c.toUpperCase())}${demo ? '. Data contoh memakai jenis ini; dengan laporan Anda, jenis lain bisa dipilih.' : '.'}</span></p>${tombolVideo(type)}</div>`;
  }
  function typePicker(cur) {
    return `<section class="panel type-pick" aria-labelledby="tp-h"><div class="panel-head" style="margin-bottom:12px"><h3 id="tp-h">Anda berjualan sebagai apa?${qi('jenis_usaha')}</h3><p>Mengatur cara modal dihitung. Bisa diubah kapan saja.</p></div>
      <div class="type-grid" role="radiogroup" aria-label="Jenis usaha">${Object.entries(TYPES).map(([k, t]) => `<button type="button" class="type-opt" role="radio" aria-checked="${cur === k}" data-type="${k}">
        <span class="ic">${typeIcon(k)}</span><span><b>${t.label}</b><span>${t.desc}</span></span></button>`).join('')}</div>
      ${cur ? '<div><button class="btn sm quiet" type="button" data-type-close>Batal</button></div>' : ''}</section>`;
  }
  /* ---------- Pusat Data Marketplace ----------
   * Peta jenis laporan per marketplace dan kategori. Hanya jenis yang punya parser di engine yang bisa diunggah;
   * sisanya ditampilkan jujur sebagai "Memerlukan sampel data" (tanpa parser, tanpa angka). Status unggah diambil dari
   * hasil parser dan engine (files, last.all.jejakUang), bukan dihitung ulang di sini. */
  const MP_NAMA = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia', lazada: 'Lazada' };
  const KATEGORI = [
    ['income', 'Penghasilan dan biaya marketplace', 'Sumber penjualan, potongan marketplace, dan dana diterima. Wajib untuk analisis laba.'],
    ['orders', 'Penjualan dan pesanan', 'Jumlah barang, SKU, dan variasi tiap pesanan agar modal per produk lebih tepat. Tidak menambah penjualan.'],
    ['ads', 'Iklan dan promosi', 'Biaya iklan dan promosi di luar potongan per pesanan.'],
    ['return', 'Retur dan refund', 'Kasus retur dan refund, termasuk barang yang tidak kembali.'],
    ['balance', 'Saldo marketplace', 'Mutasi saldo penjual.'],
    ['payout', 'Penarikan atau pencairan dana', 'Dana yang dipindahkan ke rekening Anda.'],
    ['product', 'Produk, SKU, variasi, dan stok', 'Daftar produk dan stok dari Seller Centre.'],
    ['modal', 'Modal, HPP, dan biaya tambahan', 'Modal per produk lewat template Cek Untung. Biaya tetap dan packing diisi di Pengaturan.'],
  ];
  const PERLU = { st: 'need' };
  const BETA_EXPORT = 'Format export marketplace dapat berubah. Hasil pencocokan ditandai bila belum dapat diverifikasi.';
  const MODAL_SUP = { st: 'ok', kind: 'modal_template', fmt: '.xlsx / .csv', how: 'Unduh template di bagian Modal & HPP, isi, lalu unggah kembali.' };
  const SUMBER = {
    shopee: {
      income: { st: 'ok', kind: 'shopee_income', fmt: '.xlsx', how: 'Keuangan › Penghasilan Saya › tab Sudah Dilepas › Unduh' },
      orders: { st: 'beta', kind: 'shopee_orders', fmt: '.xlsx', how: 'Pesanan Saya › Export', note: BETA_EXPORT },
      ads: { st: 'need', note: 'Laporan iklan belum dibaca. Agar tidak terhitung dua kali, biaya iklan bisa dicatat sebagai biaya tetap di Pengaturan.' },
      return: { st: 'ok', kind: 'shopee_return', fmt: '.xlsx' },
      balance: { st: 'beta', kind: 'shopee_balance', fmt: '.xlsx', how: 'Keuangan › Saldo Penjual › Laporan Transaksi › Unduh (pilih periode yang sama dengan Laporan Penghasilan)',
        note: 'Hanya untuk menelusuri dana di Jejak uang. Tidak mengubah penjualan, modal, atau laba. Format baru diuji dengan satu file asli.' },
      payout: { st: 'need', note: 'Penarikan dana terlihat dari Laporan Saldo Penjual, tetapi dana masuk ke rekening bank belum bisa dicocokkan. Pencairan tidak pernah dihitung sebagai penjualan.' },
      product: PERLU, modal: MODAL_SUP,
    },
    tiktok: {
      income: { st: 'ok', kind: 'tiktok_income', fmt: '.xlsx', how: 'Keuangan › Transaksi › Unduh (pesanan Tokopedia ikut di sini)' },
      orders: { st: 'beta', kind: 'tiktok_orders', fmt: '.xlsx / .csv', how: 'Pesanan › Kelola pesanan › Ekspor', note: BETA_EXPORT },
      ads: { st: 'need', note: 'Laporan iklan belum dibaca. Agar tidak terhitung dua kali, biaya iklan bisa dicatat sebagai biaya tetap di Pengaturan.' },
      return: { st: 'ok', kind: 'tiktok_return', fmt: '.xlsx / .csv' },
      balance: PERLU, payout: { st: 'need', note: 'Pencairan dana tidak pernah dihitung sebagai penjualan.' }, product: PERLU, modal: MODAL_SUP,
    },
    // Batch 3C: laporan keuangan Tokopedia = Laporan Penghasilan TikTok Shop gabungan (diuji dengan file asli); parser TikTok dipakai ulang.
    tokopedia: {
      income: { st: 'ok', kind: 'tiktok_income', fmt: '.xlsx', how: 'TikTok Seller Center › Keuangan › Transaksi › Unduh',
        guna: 'Satu file berisi transaksi Tokopedia dan TikTok Shop. Kanalnya dipisahkan dari kolom "Sumber pesanan".',
        note: 'File ini sama dengan Laporan Penghasilan di tab TikTok Shop. Cukup unggah sekali; bila terunggah di dua tab, transaksinya tetap dihitung sekali.' },
      orders: { st: 'beta', kind: 'tiktok_orders', fmt: '.xlsx / .csv', how: 'TikTok Seller Center › Pesanan › Kelola pesanan › Ekspor',
        guna: 'Membaca SKU, variasi, dan jumlah barang pesanan Tokopedia dan TikTok Shop. Tidak menambah penjualan.', note: BETA_EXPORT },
      ads: PERLU, return: PERLU,
      balance: PERLU, payout: PERLU, product: PERLU, modal: MODAL_SUP,
    },
    lazada: { income: PERLU, orders: PERLU, ads: PERLU, return: PERLU, balance: PERLU, payout: PERLU, product: PERLU,
      modal: { st: 'na', note: 'Berlaku setelah laporan Lazada didukung.' } },
  };
  /** Peran laporan di alur unggah: utama (wajib untuk laba) atau pendukung (opsional). Mengikuti parser yang ada. */
  const PERAN = { income: 'utama', modal: 'utama', orders: 'pendukung', return: 'pendukung', balance: 'pendukung' };   // modal: bukan file, tetapi wajib untuk laba
  const NAMA_SINGKAT = { income: 'Laporan Penghasilan', orders: 'Pesanan', return: 'Retur & refund', balance: 'Saldo Penjual', modal: 'Modal / HPP' };
  const GUNA_SINGKAT = { income: 'Sumber utama penjualan, potongan marketplace, dan dana diterima.',
    orders: 'Membaca jumlah barang, SKU, dan variasi agar modal per produk lebih tepat.',
    return: 'Memeriksa pengembalian dana dan barang yang tidak kembali.',
    balance: 'Menelusuri dana masuk, penyesuaian, dan penarikan. Tidak mengubah laba.', modal: 'Diisi di bagian Modal & HPP, lewat tabel atau template.' };
  /**
   * Status ringkas satu laporan dari hasil validasi nyata (parser + rekonsiliasi engine). Mengembalikan daftar
   * [kelas, teks]; rincian per file tetap ada di daftar file di bawah.
   */
  function statusKategori(pf, cat, sup) {
    const out = [];
    const salah = files.filter((f) => f.expect === sup.kind && f.kind !== sup.kind);
    const ok1 = files.filter((f) => !f.error && f.kind === sup.kind);
    if (ok1.length) out.push(['ok', `Berhasil dibaca · ${num(ok1.length)} file`]);
    if (cat === 'income' && ok1.length) {
      const J = last && last.all && last.all.jejakUang && last.all.jejakUang.marketplace && last.all.jejakUang.marketplace[pf === 'tokopedia' ? 'tiktok' : pf];
      const cocok = ok1.filter((f) => { const q = f.parsed; const ref = pf === 'shopee' ? q.check.summaryTotal : q.check.reportSettle; return ref !== null && Math.abs(ref - q.check.sum) <= 1; }).length;
      if (J && ((J.file && J.file.identik) || (J.gabungan && J.gabungan.duplikatDiabaikan))) out.push(['info', 'Duplikat diabaikan']);
      if (cocok < ok1.length || (J && J.gabungan && (J.gabungan.ditahan || J.gabungan.status === 'periode_perlu_dicek'))) out.push(['warn', 'Perlu diperiksa']);
    }
    if (salah.length) out.push(['bad', `Format tidak sesuai · ${num(salah.length)} file`]);
    // Tab Tokopedia: file yang sama dengan tab TikTok Shop; tampilkan bagian Tokopedia yang benar-benar terbaca.
    if (pf === 'tokopedia' && cat === 'income' && ok1.length) {
      const toko = last && last.all && last.all.tiktok && last.all.tiktok.bySource && last.all.tiktok.bySource.Tokopedia;
      out.push(['info', toko ? `Tokopedia: ${num(toko.orders)} pesanan terjual` : 'Belum ada pesanan bersumber Tokopedia']);
    }
    return out;
  }
  const chip = ([c, t]) => `<span class="pd-chip ${c}">${esc(t)}</span>`;
  /** Input file per jenis laporan (tidak `hidden`, agar terjangkau Tab). Label tombolnya ditulis oleh pemanggil. */
  const inputLaporan = (mp, cat, sup) => (demo || !sup.kind ? '' : `<input id="in-${mp}-${cat}" class="sr-only pick" type="file" multiple accept=".xlsx,.xls,.csv" data-expect="${sup.kind}" aria-label="Pilih file ${NAMA_SINGKAT[cat]} ${MP_NAMA[mp]}">`);
  const tagLaporan = (cat, sup) => `${PERAN[cat] === 'utama' ? '<span class="pd-tag wajib">Wajib</span>' : '<span class="pd-tag">Opsional</span>'}${sup.st === 'beta' ? '<span class="pd-tag beta" title="Belum diuji dengan semua format file asli">Beta</span>' : ''}`;
  /** Langkah unduh dari jalur menu yang sudah tercatat di SUMBER (tidak ditambah langkah karangan). */
  function caraDownload(mp, sup) {
    if (!sup.how) return [];
    const bagian = sup.how.split(' › ');
    const buka = /Seller Cent/.test(bagian[0]) ? `Buka ${bagian.shift()}` : `Buka ${mp === 'shopee' ? 'Shopee Seller Centre' : 'TikTok Seller Center'}`;
    return [buka, bagian.join(' › '), `Unggah file ${sup.fmt} ke kotak unggah`];
  }
  /** Kartu laporan tambahan (opsional): pesanan, retur & refund, saldo penjual. */
  function barisLaporan(mp, cat) {
    const sup = SUMBER[mp][cat];
    const st = statusKategori(mp, cat, sup);
    const bantu = sup.how || sup.note;
    // Pola sama dengan kotak Laporan Penghasilan (ikon, tombol hijau, seret-lepas), tetapi kotaknya lebih kecil.
    return `<li class="pd-card pd-drop">
      <span class="pu-ic" aria-hidden="true">${svg('data', 20)}</span>
      <div class="pd-name"><b>${NAMA_SINGKAT[cat]}</b>${tagLaporan(cat, sup)}</div>
      <p>${sup.guna || GUNA_SINGKAT[cat]}${sup.fmt ? ` <span class="pd-fmt">Format ${esc(sup.fmt)}</span>` : ''}</p>
      ${st.length ? `<div class="pd-chips">${st.map(chip).join('')}</div>` : ''}
      <div class="pd-act">${inputLaporan(mp, cat, sup)}${demo || !sup.kind ? '' : `<label class="btn primary" for="in-${mp}-${cat}" aria-hidden="true">Pilih file</label><span class="tiny faint">atau tarik file ke kotak ini</span>`}
        ${bantu ? `<details class="pd-help"><summary>${sup.how ? 'Cara download' : 'Catatan'}</summary><p>${sup.how ? `${esc(sup.how)}. ` : ''}${sup.note ? esc(sup.note) : ''}</p></details>` : ''}</div>
    </li>`;
  }
  /** Kotak utama Laporan Penghasilan: area unggah besar + cara mendapatkan file. Setelah terbaca: ringkasan status. */
  function kotakUtama(mp, S) {
    const sup = S.income;
    const st = statusKategori(mp, 'income', sup);
    const langkah = caraDownload(mp, sup);
    const how = `<div class="pu-how"><h4>Cara mendapatkan file</h4>${langkah.length ? `<ol>${langkah.map((x) => `<li><span>${esc(x)}</span></li>`).join('')}</ol>` : ''}
      ${sup.note ? `<p class="small muted">${esc(sup.note)}</p>` : ''}
      ${['ok', 'beta'].includes(S.orders.st) && S.orders.kind ? '<p class="pu-tip">Laba per produk lebih tepat bila Anda juga mengunggah <b>Pesanan</b> di bawah (opsional).</p>' : ''}</div>`;
    if (st.some(([c]) => c === 'ok')) {
      // "Cocok" hanya bila statusKategori tidak memberi tanda periksa/format salah (total file = ringkasan resmi di file).
      const periksa = st.some(([c]) => c === 'warn' || c === 'bad');
      return `<section class="pu-done ${periksa ? 'is-warn' : ''}" aria-label="Laporan Penghasilan ${MP_NAMA[mp]}"><span class="pu-ok" aria-hidden="true">${periksa ? '!' : '✓'}</span>
        <div class="pu-done-t"><b>Laporan Penghasilan ${MP_NAMA[mp]} terbaca</b><small>${periksa ? 'Ada yang perlu diperiksa. Lihat rincian file di bawah.' : 'Total di file cocok dengan ringkasan resmi di file yang sama.'}</small>
        <div class="pd-chips">${st.map(chip).join('')}</div></div>
        ${inputLaporan(mp, 'income', sup)}${demo ? '' : `<label class="btn sm" for="in-${mp}-income" aria-hidden="true">Tambah file</label>`}</section>`;
    }
    return `<section class="pu-main" aria-labelledby="pu-t-${mp}"><div class="pu-drop pd-drop">
        <span class="pu-ic" aria-hidden="true">${svg('data', 24)}</span>
        <h3 id="pu-t-${mp}">${NAMA_SINGKAT.income} ${tagLaporan('income', sup)}</h3>
        <p>${sup.guna || GUNA_SINGKAT.income}</p>
        <p><b>Format ${esc(sup.fmt)}</b> · bisa beberapa file sekaligus</p>
        ${st.length ? `<div class="pd-chips">${st.map(chip).join('')}</div>` : ''}
        ${inputLaporan(mp, 'income', sup)}${demo ? '<p class="small muted">Mode contoh: unggah file Anda setelah keluar dari mode contoh.</p>' : `<label class="btn primary" for="in-${mp}-income" aria-hidden="true">Pilih file</label><p class="tiny faint">atau tarik file ke kotak ini</p>`}
      </div>${how}</section>`;
  }
  /** Langkah halaman Data: status dari isian dan hasil engine yang sudah ada (tanpa perhitungan baru). */
  function langkahData(r) {
    const sec = view.section || 'unggah';
    const adaPenjualan = !!(r && r.totalSales);
    const L = [['unggah', 'Unggah laporan', adaPenjualan || demo, ''],
      ['modal', 'Isi modal barang', demo || (adaPenjualan && r.coverage >= 0.98), adaPenjualan ? `${pct(r.coverage, 0)} penjualan punya modal` : ''],
      ['ringkasan', 'Lihat laba', false, '']];
    return `<ol class="data-steps" aria-label="Langkah">${L.map(([k, t, done, info], i) => {
      const on = k === sec;
      return `<li><button type="button" class="${on ? 'on' : ''}${done ? ' done' : ''}" ${k === 'ringkasan' ? 'data-go="ringkasan"' : `data-go="data" data-section="${k}"`} ${on ? 'aria-current="step"' : ''} ${info ? `title="${info}"` : ''}>
        <b aria-hidden="true">${done ? '✓' : i + 1}</b><span>${t}${done ? '<span class="sr-only"> (selesai)</span>' : ''}</span></button></li>`;
    }).join('')}</ol>`;
  }
  function pusatData() {
    const ada = (k) => files.some((f) => f.kind && f.kind.startsWith(k));
    const mp = view.mp || (ada('tiktok') && !ada('shopee') ? 'tiktok' : 'shopee');
    const S = SUMBER[mp];
    const bisa = (cat) => ['ok', 'beta'].includes(S[cat].st) && S[cat].kind;
    const pend = KATEGORI.filter(([c]) => PERAN[c] === 'pendukung' && bisa(c)).map(([c]) => c);
    // Belum tersedia: kategori tanpa parser, termasuk saldo Shopee (dikenali tetapi tidak dipakai dalam laba).
    const utama = KATEGORI.filter(([c]) => PERAN[c] === 'utama' && (bisa(c) || (c === 'modal' && S[c].st !== 'na'))).map(([c]) => c);
    const belum = KATEGORI.filter(([c]) => !utama.includes(c) && !pend.includes(c) && S[c].st !== 'via');
    const via = KATEGORI.filter(([c]) => S[c].st === 'via');
    const isi = mp === 'lazada' || (!bisa('income') && !via.length)
      ? `<p class="pd-kosong">Laporan ${MP_NAMA[mp]} belum bisa dibaca. Kami memerlukan sampel file ekspor asli sebelum membuat pembacanya, agar tidak menghasilkan angka yang salah.</p>`
      : `${via.length ? `<div class="pd-via"><p><b>Pesanan Tokopedia</b> terbaca dari Laporan Penghasilan TikTok Shop. Unggah laporan itu di tab TikTok Shop; jangan unggah laporan Tokopedia terpisah untuk pesanan yang sama.</p><button class="btn sm" type="button" data-mp="tiktok">Buka tab TikTok Shop</button></div>` : ''}
        ${bisa('income') ? kotakUtama(mp, S) : ''}`;
    return `<div class="pusat-data" id="sec-unggah">
      <div class="pd-top"><h3 id="pd-t">Dari marketplace mana?</h3><p class="small muted">File diolah di browser Anda, tidak dikirim ke server.</p></div>
      <div class="pd-mp pd-mp-besar" role="tablist" aria-label="Marketplace">${Object.entries(MP_NAMA).map(([k, l]) => `<button type="button" role="tab" aria-selected="${mp === k}" data-mp="${k}"><i class="sw ${k}" aria-hidden="true"></i>${l}</button>`).join('')}</div>
      <div role="tabpanel" aria-label="Laporan ${MP_NAMA[mp]}" class="pd-panel">${isi}</div>
      <div id="upload-status" aria-live="polite"></div>
      <details class="files-wrap" id="file-wrap" hidden><summary id="file-rekap"></summary><ul class="files" id="file-list"></ul></details>
      ${files.length ? '<div><button class="btn sm quiet danger" type="button" id="clear-btn">Hapus semua file</button></div>' : ''}
      <div id="lokal-box">${teksInfoLokal()}</div>
      ${pend.length ? `<section class="pd-extra" aria-labelledby="pd-ex"><h4 id="pd-ex">Laporan tambahan <span class="pd-tag">Opsional</span></h4><p class="small muted">Tidak wajib. Membuat hasil lebih rinci.</p>
        <ul class="pd-cards">${pend.map((c) => barisLaporan(mp, c)).join('')}</ul></section>` : ''}
      ${belum.length ? `<details class="pd-lain" ${mp === 'lazada' ? 'open' : ''}><summary>Belum tersedia untuk ${MP_NAMA[mp]} (${num(belum.length)})</summary><ul>${belum.map(([c, nama]) => { const sup = S[c]; return `<li><b>${nama}</b><span>${esc(sup.note || (sup.st === 'na' ? 'Belum berlaku.' : 'Memerlukan sampel file ekspor asli. Belum ada angka yang dihitung.'))}</span></li>`; }).join('')}</ul></details>` : ''}
      <div class="drop drop-mini" id="drop"><span><b>Punya beberapa file sekaligus?</b> Tarik ke sini atau <label class="btn link" for="file-input">pilih banyak file</label>. Jenisnya dikenali otomatis dari isi file.</span>
        <input id="file-input" type="file" multiple accept=".xlsx,.xls,.csv" class="sr-only pick" aria-label="Pilih banyak file laporan sekaligus"></div>
    </div>`;
  }
  /** A.25: isian pemasukan di luar marketplace per bulan. Tidak mengubah laba utama (lihat engine pemasukanLain). */
  function pemasukanPanel(s, r, dis) {
    const list = s.pemasukanLain || [];
    const bulanData = (r && r.allMonths) || [];
    const opsi = (pilih) => [...new Set([...bulanData, ...(pilih ? [pilih] : [])])].sort().reverse()
      .map((m) => `<option value="${esc(m)}" ${m === pilih ? 'selected' : ''}>${esc(monthLong(m))}</option>`).join('');
    return `<div class="field"><span class="label">Pemasukan di luar marketplace${qi('pemasukan_lain')}</span>
      <span class="hint" style="margin:0 0 6px">Uang yang Anda terima di luar Shopee/TikTok untuk penjualan ini, misalnya penggantian komisi AMS dari perusahaan atau subsidi supplier. Laba utama tidak berubah; hasilnya tampil terpisah sebagai "Laba setelah isian Anda".</span>
      <div class="costs-list">${list.map((x, i) => `<div class="cost-row pm-row"><select class="plain" id="pm-bulan-${i}" aria-label="Bulan pemasukan ${i + 1}" ${dis}><option value="">Pilih bulan</option>${opsi(x.bulan)}</select>
        <input class="plain" id="pm-label-${i}" value="${esc(x.label || '')}" placeholder="Misalnya penggantian AMS" aria-label="Keterangan pemasukan ${i + 1}" ${dis}>
        <div class="input"><span>Rp</span><input id="pm-amount-${i}" type="number" min="0" step="1000" value="${ok(x.amount) ? x.amount : ''}" aria-label="Jumlah pemasukan ${i + 1}" ${dis}></div>
        ${demo ? '<span></span>' : `<button class="x" type="button" data-pm-del="${i}" aria-label="Hapus pemasukan ${i + 1}">×</button>`}</div>`).join('')}</div>
      ${demo ? '' : bulanData.length ? '<div><button class="btn sm quiet" type="button" id="pm-add">+ Tambah pemasukan</button></div>' : '<p class="tiny faint">Unggah laporan dulu agar bulan pesanan bisa dipilih.</p>'}</div>`;
  }
  function viewData() {
    const s = st();
    const r = last && last.all;
    const dis = demo ? 'disabled' : '';
    const type = demo ? 'stok' : typeOf(s);
    const isDrop = type === 'dropship';
    const sec = view.section || 'unggah';
    const contoh = demo ? '<p class="note-box warn">Mode contoh memakai data dan modal Toko Contoh Sejahtera. Unggah file Anda untuk mulai; data contoh akan diganti.</p>' : '';
    // Tiga bagian tampil terpisah: Unggah laporan → Isi modal barang (jenis usaha + HPP) → Pengaturan opsional.
    if (sec === 'unggah') return `${contoh}${langkahData(r)}${pusatData()}`;
    if (sec === 'modal') {
      return `${contoh}${langkahData(r)}
      ${!demo && (!type || view.typeOpen) ? typePicker(type) : ''}
      <section class="panel modal-panel" id="sec-modal" aria-label="Modal dan HPP">
          <div class="panel-head" style="margin:0"><h3><span class="grp-n" aria-hidden="true">2</span>${type === 'produsen' ? 'Modal produksi (HPP)' : 'Modal barang / HPP'}${qi('modal')} <span class="badge todo">Wajib untuk laba</span></h3>${r && r.totalSales ? `<span class="badge ${r.coverage >= 0.98 ? 'ok' : 'todo'}">${r.coverage >= 0.98 ? 'Lengkap' : `${pct(r.coverage, 0)} penjualan`}</span>` : ''}</div>
          ${type && !view.typeOpen ? typeLine(type) : ''}
          <p class="small muted">Laporan marketplace tidak berisi harga beli Anda. Pesanan tanpa modal tidak dihitung dalam laba, bukan dianggap nol.</p>
          ${modalBody(s, r, dis, type)}
        </section>
`;
    }
    return `${contoh}
      <section class="stack opt-groups" id="sec-pengaturan" aria-label="Pengaturan opsional">
        <div class="opt-intro"><h3>Pengaturan opsional</h3><p class="small muted">Tidak wajib. Laba sudah bisa dihitung dari laporan penghasilan dan modal barang. Buka bagian di bawah hanya bila perlu.</p></div>
        ${optSec('biaya', '4', 'Biaya tambahan', 'Biaya yang tidak tercatat di laporan marketplace, misalnya packing dan gaji admin.',
          [ok(s.packing) && s.packing > 0 ? `${isDrop ? 'Dropship' : 'Packing'} ${fmt(s.packing)}/pesanan` : '', (s.fixedCosts || []).length ? `${num(s.fixedCosts.length)} biaya operasional` : ''].filter(Boolean).join(' · ') || 'Belum diisi', `
          <div class="fields align">
            <div class="field"><label for="s-packing">${isDrop ? 'Biaya dropship per pesanan' : 'Packing per pesanan'}${qi(isDrop ? 'dropship_fee' : 'packing_in')}</label><div class="input"><span>Rp</span><input id="s-packing" type="number" min="0" step="100" inputmode="numeric" placeholder="Misalnya 2000" value="${ok(s.packing) && s.packing > 0 ? s.packing : ''}" ${dis}></div><span class="hint">${isDrop ? 'Packing atau jasa yang ditagih supplier per pesanan. Contoh: Rp3.000 per paket.' : 'Plastik, bubble wrap, dan lakban per paket. Contoh: Rp1.500. Dikurangkan dari laba setiap pesanan.'}</span></div>
          </div>
          <div class="field"><span class="label">Biaya operasional per bulan${qi('opex_in')}</span>
            <span class="hint" style="margin:0 0 6px">Biaya tetap toko yang tidak ada di laporan marketplace. Contoh: gaji admin Rp2.000.000, sewa gudang Rp1.000.000. Dikalikan jumlah bulan yang dipilih (tanpa pilihan bulan: lama data). Biaya "Semua marketplace" hanya dikurangkan saat Anda melihat semua marketplace; biaya khusus Shopee atau TikTok Shop dikurangkan dari marketplace itu.</span>
            <div class="costs-list">${(s.fixedCosts || []).map((c, i) => `<div class="cost-row"><input class="plain" id="fc-label-${i}" value="${esc(c.label)}" placeholder="Misalnya gaji admin" aria-label="Nama biaya ${i + 1}" ${dis}>
              <div class="input"><span>Rp</span><input id="fc-amount-${i}" type="number" min="0" step="10000" value="${ok(c.amount) ? c.amount : ''}" aria-label="Jumlah biaya ${i + 1}" ${dis}></div>
              ${demo ? '<span></span>' : `<button class="x" type="button" data-fc-del="${i}" aria-label="Hapus biaya ${i + 1}">×</button>`}
              <label class="fc-untuk"><span>Untuk</span><select class="plain" id="fc-untuk-${i}" aria-label="Biaya ${i + 1} untuk marketplace" ${dis}>${[['semua', 'Semua marketplace'], ['shopee', 'Shopee saja'], ['tiktok', 'TikTok Shop saja']].map(([k, l]) => `<option value="${k}" ${(c.untuk === 'shopee' || c.untuk === 'tiktok' ? c.untuk : 'semua') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>`).join('')}</div>
            ${demo ? '' : `<div><button class="btn sm quiet" type="button" id="fc-add">+ Tambah biaya: gaji, sewa, iklan${type === 'produsen' ? ', sewa dapur/alat' : ''}</button></div>`}</div>
          ${pemasukanPanel(s, r, dis)}`)}
        ${optSec('target', '5', 'Target bisnis', 'Patokan untuk menilai produk dan bulan. Tidak mengubah angka laba.',
          `Margin ${ok(s.targetMargin) ? s.targetMargin : 15}%${!ok(s.targetMargin) || s.targetMargin === 15 ? ' (nilai bawaan)' : ''}${ok(s.targetProfit) && s.targetProfit > 0 ? ` · laba ${fmt(s.targetProfit)}/bulan` : ''}`, `
          <div class="fields align">
            <div class="field"><label for="s-target">Target margin per produk${qi('target_margin')}</label><div class="input"><input id="s-target" type="number" min="0" max="80" step="1" inputmode="decimal" value="${ok(s.targetMargin) ? s.targetMargin : 15}" ${dis}><span>% dari harga</span></div><span class="hint">Contoh: 20% berarti dari harga jual Rp100.000 Anda ingin sisa laba Rp20.000. Dipakai untuk status produk dan harga target. Bawaan 15% bila tidak diubah; tidak mengubah angka laba.</span></div>
            <div class="field"><label for="s-tprofit">Target laba per bulan${qi('target_laba_in')}</label><div class="input"><span>Rp</span><input id="s-tprofit" type="number" min="0" step="100000" inputmode="numeric" placeholder="Misalnya 5000000" value="${ok(s.targetProfit) ? s.targetProfit : ''}" ${dis}></div><span class="hint">Contoh: Rp5.000.000. Ringkasan menunjukkan berapa bulan yang mencapai target.</span></div>
          </div>`)}
        ${optSec('identitas', '', 'Identitas laporan PDF (opsional)', 'Nama toko, penyusun, dan logo untuk sampul PDF. Tidak memengaruhi perhitungan laba.',
          prof().store ? esc(prof().store) : 'Belum diisi', `
          <p class="note-box">Informasi ini hanya digunakan sebagai identitas pada laporan PDF. Tidak memengaruhi perhitungan laba.</p>
          <div class="fields">
            <div class="field"><label for="pf-store">Nama toko</label><input class="plain" id="pf-store" value="${esc(prof().store)}" placeholder="Toko Sejahtera" ${dis}><span class="hint">Judul di sampul PDF. Contoh: Toko Buku Sejahtera.</span></div>
            <div class="field"><label for="pf-owner">Disusun oleh atau untuk</label><input class="plain" id="pf-owner" value="${esc(prof().owner)}" placeholder="Untuk: Bapak Andi" ${dis}><span class="hint">Baris kecil di sampul. Contoh: "Disusun oleh Rina untuk pemilik toko".</span></div>
            <div class="field"><span class="label">Logo</span><div class="row-actions">${prof().logo ? `<img src="${esc(prof().logo)}" alt="Logo toko" style="height:38px;max-width:120px;object-fit:contain;border-radius:6px">` : ''}
              <label class="btn sm" for="pf-logo" ${demo ? 'hidden' : ''}>${prof().logo ? 'Ganti' : 'Pilih gambar'}</label><input id="pf-logo" type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden>
              ${prof().logo && !demo ? '<button class="btn sm quiet" type="button" id="pf-logo-del">Hapus</button>' : ''}</div><span class="hint">PNG atau JPG. Tampil di pojok sampul PDF, menggantikan logo Cek Untung.</span></div>
          </div>`)}
      </section>`;
  }
  /** Bagian pengaturan opsional yang bisa dibuka-tutup. Status buka disimpan di view.openSec agar tidak tertutup saat render ulang. */
  function optSec(key, n, title, desc, summary, body) {
    return `<details class="panel opt-sec" data-sec="${key}" ${view.openSec[key] ? 'open' : ''}>
      <summary><span class="grp-n ${n ? '' : 'blank'}" aria-hidden="true">${n}</span><span class="opt-t"><b>${title}</b>${/opsional/i.test(title) ? '' : ' <span class="badge">Opsional</span>'}<small>${desc}</small></span><span class="opt-val">${summary}</span></summary>
      <div class="opt-body">${body}</div></details>`;
  }
  /** Isi panel modal sesuai jenis usaha. */
  function modalBody(s, r, dis, type) {
    if (!type) return '<p class="note-box">Pilih jenis usaha di atas, lalu isi modal sesuai cara Anda mendapatkan barang.</p>';
    if (type === 'reseller') {
      const mode = s.modalMode === 'acuan' ? 'acuan' : 'produk';
      return `<div class="tabs" role="tablist" aria-label="Cara menghitung modal">
          <button type="button" role="tab" data-mode="acuan" aria-selected="${mode === 'acuan'}" ${dis}>Diskon dari harga acuan</button>
          <button type="button" role="tab" data-mode="produk" aria-selected="${mode === 'produk'}" ${dis}>Modal per produk</button></div>
        ${mode === 'acuan' ? acuanPanel(s, dis) : produkPanel(s, r, dis, type)}`;
    }
    return produkPanel(s, r, dis, type);
  }
  /** Peringatan isian modal rata-rata yang tidak wajar (engine.periksaModalRata). Hanya teks; angka laba tidak berubah. */
  function cekModalRata(s, r) {
    if (!r || !r.totalSales) return null;
    const c = Engine.periksaModalRata(s.fallbackPct, -r.totalFees / r.totalSales);
    if (!c) return null;
    const m = String(c.modalPct).replace('.', ',');
    return c.jenis === 'pasti_rugi'
      ? { judul: `Modal rata-rata ${m}% tersimpan, tetapi membuat penjualan yang memakainya rugi`, teks: `Angka ini tetap dipakai dalam perhitungan. Potongan marketplace di laporan Anda ${pct(c.potonganPct / 100)} dari penjualan; ditambah modal ${m}%, totalnya ${pct((c.modalPct + c.potonganPct) / 100)} dari harga jual, jadi setiap penjualan yang memakai angka ini tercatat rugi. Bila memang begitu kenyataannya, tidak perlu diubah. Bila tidak, periksa lagi: modal rata-rata = harga beli ÷ harga jual, atau isi modal per produk.` }
      : { judul: `Modal rata-rata ${m}% tersimpan, tetapi tampak sangat rendah`, teks: `Angka ini tetap dipakai dalam perhitungan. Artinya barang seharga Rp100.000 dibeli hanya ${fmt(c.modalPct * 1000)}. Bila memang begitu, tidak perlu diubah. Bila tidak, laba akan terlihat jauh lebih besar dari kenyataan; periksa lagi: modal rata-rata = harga beli ÷ harga jual.` };
  }
  function produkPanel(s, r, dis, type) {
    const hasData = r && r.products.length;
    const missing = hasData ? r.products.filter((p) => !ok(p.unitCost)).length : 0;
    const word = (TYPES[type] || { cost: 'Modal' }).cost;
    const intro = { stok: 'Isi harga beli per unit setiap produk. Biaya kulakan ditambahkan otomatis.', produsen: 'Hitung HPP dengan kalkulator di bawah, lalu terapkan ke produk. Atau isi langsung lewat template.', dropship: 'Isi harga yang Anda bayar ke supplier untuk satu unit. Biaya dropship per pesanan diisi di bagian Biaya lain.', reseller: 'Ketik harga sampul setiap produk (modal dihitung dari diskon pemasok), harga beli, atau unggah price list dari supplier.' }[type] || '';
    return `
      ${intro ? `<p class="small">${intro}</p>` : ''}
      <div class="row-actions"><button class="btn sm" type="button" id="tpl-download" ${hasData ? '' : 'disabled'}>Unduh template modal</button>
        <label class="btn sm" for="tpl-input" ${demo ? 'hidden' : ''}>Unggah template terisi</label><input id="tpl-input" type="file" accept=".xlsx,.xls,.csv" hidden></div>
      <p class="tiny faint" style="margin-top:-8px">${hasData ? `Template berisi ${num(r.products.length)} produk dari laporan Anda. Isi kolom Modal per unit (${lower(word)}), simpan, lalu unggah.` : (r && r.shopeeFormatLama && !r.shopeeFormatLama.dariExport ? 'Laporan Shopee format lama tidak berisi nama produk. Unggah Export Pesanan periode yang sama agar template berisi produk Anda.' : 'Unggah laporan penghasilan dulu agar template berisi produk Anda.')}${s.catalog.length ? ` Tersimpan: ${num(s.catalog.length)} modal produk.` : ''}</p>
      ${type === 'stok' ? `<div class="field"><label for="s-extra">Biaya kulakan${qi('biaya_kulakan')}</label><div class="input"><input id="s-extra" type="number" min="0" max="100" step="0.5" inputmode="decimal" placeholder="Misalnya 3" value="${ok(s.extraCostPct) && s.extraCostPct > 0 ? s.extraCostPct : ''}" ${dis}><span>% dari harga beli</span></div><span class="hint">Ongkir dari supplier dan biaya angkut, ditambahkan ke modal setiap produk.</span></div>` : ''}
      ${type === 'produsen' ? hppPanel(s, r, dis) : ''}
      ${type !== 'produsen' && !demo ? `<div id="pl-box">${plPanel(s, r)}</div>` : ''}
      <div class="field"><label for="s-fallback">Modal rata-rata untuk produk yang belum diisi${qi('modal_rata')}</label>
        <div class="input"><input id="s-fallback" type="number" min="0" max="99" step="1" inputmode="decimal" placeholder="Misalnya 60" value="${ok(s.fallbackPct) ? s.fallbackPct : ''}" ${dis}><span>% dari harga jual</span></div>
        <span class="hint">Perkiraan cepat. Kosongkan bila hanya ingin memakai modal per produk yang Anda isi.</span>
        ${(() => { const w = cekModalRata(s, r); return w ? `<p class="note-box warn" role="status"><b>${esc(w.judul)}.</b> ${esc(w.teks)}</p>` : ''; })()}</div>
      ${r && r.totalSales ? `<div class="cover-meter"><div class="small"><b>${pct(r.coverage, 0)}</b> penjualan sudah punya modal${missing ? `, ${num(missing)} produk belum diisi` : ''}.${r.priceList && r.priceList.knownSalesShopee > 0 ? ` ${pct(r.priceList.knownSalesShopee / r.totalSales, 0)} penjualan memakai modal dari price list.` : ''}</div>
        <div class="progress" aria-hidden="true"><i style="width:${Math.round(r.coverage * 100)}%"></i></div>
        ${r.ttNoDetail && !r.hasOrderExport.tiktok ? `<p class="tiny faint">${num(r.ttNoDetail)} pesanan TikTok tidak mencantumkan produk. Unggah export pesanan TikTok, atau isi modal rata-rata.</p>` : ''}
        ${r.qtyAssumed && !r.hasOrderExport.shopee ? '<p class="tiny faint">Jumlah barang Shopee dianggap 1 per produk per pesanan. Unggah export pesanan Shopee agar tepat.</p>' : ''}</div>` : ''}
      ${hasData ? `<div class="rw-ajak"><span class="rw-ajak-ic" aria-hidden="true">${svg('riwayat', 18)}</span>
        <p class="small"><b>Harga beli sering naik-turun?</b> Catat harga baru beserta tanggalnya. Pesanan lama tetap memakai harga lama.${qi('riwayat_modal', 'riwayat harga')}</p>
        <button class="btn sm primary" type="button" id="rw-catat">${svg('plus', 16)}Catat harga beli baru</button></div>` : ''}
      ${hasData ? `<details ${(missing && missing <= 40) || view.costQ ? 'open' : ''}><summary class="small" style="cursor:pointer;font-weight:700">Isi ${isiSampulTersedia(type) && isiModal(s) === 'sampul' ? 'harga sampul' : lower(word)} per produk langsung di sini</summary>
        ${isiSampulTersedia(type) ? isiModalBar(s, r) : ''}
        <div class="searchrow" style="margin-top:10px"><input class="plain" id="cost-q" type="search" placeholder="Cari produk" value="${esc(view.costQ)}" aria-label="Cari produk"></div><div id="cost-table"></div></details>` : ''}`;
  }
  const lower = (w) => (w === 'HPP' ? w : w.toLowerCase());

  /* ---------- isi modal dengan harga sampul (Langkah 2b, KAMUS A.21) ---------- */
  /** Pilihan "Harga sampul" untuk reseller (atau seller yang sudah punya isian harga sampul). */
  const isiSampulTersedia = (type) => !demo && (type === 'reseller' || (settings.catalog || []).some((e) => ok(e.sampul)));
  /** Cara isi tabel modal: 'sampul' atau 'beli'. Bawaan reseller = harga sampul. */
  const isiModal = (s = st()) => (demo ? 'beli' : s.isiModal === 'sampul' || s.isiModal === 'beli' ? s.isiModal : typeOf(s) === 'reseller' ? 'sampul' : 'beli');
  function isiModalBar(s, r) {
    const mode = isiModal(s);
    const tanpa = r && r.sampulTanpaDiskon;
    return `<div class="isi-bar">
      <div class="isi-pilih"><span class="label">Isi dengan${qi('harga_sampul')}</span>
        <div class="tabs" role="tablist" aria-label="Cara mengisi modal">
          <button type="button" role="tab" data-isi="sampul" aria-selected="${mode === 'sampul'}">Harga sampul</button>
          <button type="button" role="tab" data-isi="beli" aria-selected="${mode === 'beli'}">Harga beli</button></div></div>
      ${mode === 'sampul' ? `<div class="field isi-diskon"><label for="cost-diskon">Diskon dari pemasok${qi('diskon_pemasok')}</label>
        <div class="input ${ok(s.mitra) ? '' : 'need'}"><input id="cost-diskon" type="number" min="0" max="99" step="0.5" inputmode="decimal" placeholder="Misalnya 30" value="${ok(s.mitra) ? s.mitra : ''}"><span>%</span></div></div>` : ''}
      <p class="tiny faint isi-rumus">${mode === 'sampul'
        ? (ok(s.mitra) ? `Ketik harga sampul. Modal dihitung otomatis: harga sampul × ${String(100 - s.mitra).replace('.', ',')}%. Contoh: sampul Rp100.000 → modal ${fmt(100000 * (100 - s.mitra) / 100)}.` : 'Isi diskon dari pemasok dulu, lalu ketik harga sampul setiap produk.')
        : 'Ketik harga beli satu unit. Isian terakhir menggantikan isian sebelumnya untuk produk yang sama.'}</p>
      ${tanpa ? `<p class="note-box warn">${num(tanpa)} produk diisi harga sampul, tetapi diskon pemasok belum diisi. Produk ini belum dihitung dalam laba (tidak dianggap diskon 0%).</p>` : ''}
    </div>`;
  }

  /* ---------- price list (Langkah 2a, Beta; hanya Shopee) ---------- */
  const PL_KOSONG = -1;
  const tglPendek = (ms) => (ms ? new Date(ms).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const plStatusTeks = () => (!account.user ? 'Tersimpan di browser ini. Masuk akun agar tersedia di perangkat lain.'
    : plSync.status === 'akun' ? 'Tersimpan di akun.'
      : plSync.status === 'belum-kolom' ? 'Belum tersimpan di akun (database belum diperbarui). Price list tetap dipakai di perangkat ini.'
        : plSync.status === 'belum' ? 'Belum tersimpan di akun, dicoba lagi otomatis.' : 'Menyimpan ke akun…');
  /** Render ulang kotak price list saja (tanpa menghitung ulang seluruh halaman). */
  function renderPL() { const box = $('#pl-box'); if (box) box.innerHTML = plPanel(st(), last && last.all); }
  function plPanel(s, r) {
    const head = `<div class="subsec-head"><b>Price list dari supplier${qi('price_list')} <span class="badge">Beta</span></b><span class="tiny faint">Isi modal sekaligus dari daftar harga supplier</span></div>`;
    if (plDraft) return `<div class="subsec" id="pl-map">${head}${plPeta(s)}</div>`;
    const pl = plAktif();
    const tombol = `<label class="btn sm" for="pl-input">${pl ? 'Ganti price list' : 'Unggah price list'}</label><input id="pl-input" type="file" accept=".xlsx,.xls,.csv" hidden>
      <button class="btn sm quiet" type="button" id="pl-template">Unduh template price list</button>`;
    if (!pl) {
      return `<div class="subsec">${head}
        <p class="small">Punya daftar harga dari supplier atau penerbit? Unggah filenya, pilih kolom kode, nama, dan harga. Modal produk yang cocok terisi otomatis, termasuk produk baru bulan berikutnya.</p>
        <div class="row-actions">${tombol}</div>
        <p class="tiny faint">Excel atau CSV dalam format apa pun. File tidak dikirim ke server; yang disimpan hanya kode, nama, variasi, dan harga. Saat ini dipakai untuk Shopee; TikTok menyusul.</p></div>`;
    }
    const sampul = pl.jenis === 'sampul';
    const P = r && r.priceList;
    const prodPL = r ? r.products.filter((p) => p.platform === 'shopee' && (p.modalSumber === 'pricelist' || p.modalSumber === 'campuran')).length : 0;
    const tanpa = r ? r.products.filter((p) => !p.modalKnown).sort((a, b) => b.sales - a.sales) : [];
    const tanpaRp = tanpa.reduce((a, p) => a + p.sales, 0);
    const beda = P ? P.bedaManual || [] : [];
    return `<div class="subsec">${head}
      <p class="small"><b>${esc(pl.namaFile || 'Price list')}</b> · ${num(pl.baris.length)} baris · ${sampul ? 'harga sampul' : 'harga modal'} · diunggah ${tglPendek(pl.diubah)}<br><span class="tiny faint">${plStatusTeks()}</span></p>
      ${sampul ? `<div class="field"><label for="pl-diskon">Diskon dari pemasok${qi('diskon_pemasok')}</label><div class="input ${ok(s.mitra) ? '' : 'need'}"><input id="pl-diskon" type="number" min="0" max="99" step="0.5" inputmode="decimal" placeholder="Misalnya 30" value="${ok(s.mitra) ? s.mitra : ''}"><span>%</span></div><span class="hint">Modal = harga sampul − diskon ini. Contoh: sampul Rp100.000, diskon 30% → modal Rp70.000.</span></div>` : ''}
      ${sampul && !ok(s.mitra) ? '<p class="note-box warn">Isi diskon dari pemasok agar price list dipakai. Tanpa diskon, modal tidak dihitung (tidak dianggap diskon 0%).</p>' : ''}
      ${s.modalMode === 'acuan' ? '<p class="note-box warn">Price list tidak dipakai selama cara modal "Diskon dari harga acuan" dipilih. Pilih "Modal per produk".</p>' : ''}
      ${P && r.totalSales ? `<ul class="pl-hasil small">
        <li><b>${pct(r.coverage, 0)}</b> penjualan sudah punya modal; <b>${pct(P.knownSalesShopee / r.totalSales, 0)}</b> memakai modal dari price list.</li>
        <li>${num(prodPL)} produk Shopee memakai modal dari price list.</li>
        <li>${tanpa.length ? `<b>${num(tanpa.length)} produk tanpa modal</b> (penjualan ${fmt(tanpaRp)}). Tidak dihitung dalam laba sampai modalnya diisi.` : 'Semua produk sudah punya modal.'}</li>
        <li>${num(Math.max(0, P.baris - P.terpakai))} baris price list belum terpakai. Baris ini tetap disimpan untuk produk yang terjual nanti.</li>
        ${pl.konflik || P.konflikKode || P.konflikNama ? `<li>${num(pl.konflik || P.konflikKode)} kode dengan harga berbeda di price list tidak dipakai. Periksa file supplier.</li>` : ''}
        ${pl.masalah ? `<li>${num(pl.masalah)} baris harganya kosong atau tidak terbaca, tidak dipakai.</li>` : ''}
        ${r.has && r.has.tiktok ? '<li>Produk TikTok belum memakai price list (menyusul).</li>' : ''}
      </ul>` : '<p class="tiny faint">Unggah laporan penghasilan Shopee untuk melihat produk yang cocok.</p>'}
      ${tanpa.length ? `<details><summary class="small" style="cursor:pointer;font-weight:700">Lihat produk tanpa modal (${num(Math.min(tanpa.length, 20))} teratas)</summary>
        <ul class="pl-list small">${tanpa.slice(0, 20).map((p) => `<li><span>${esc(p.name)} <span class="tiny faint">${esc(PNAME[p.platform])}${catKey(p) ? ` · ${esc(catKey(p))}` : ''}</span></span><b>${fmt(p.sales)}</b></li>`).join('')}</ul>
        <p class="tiny faint">Isi modalnya di tabel "Isi modal per unit" di bawah, atau tambahkan ke price list lalu unggah ulang.</p></details>` : ''}
      ${beda.length ? `<div class="pl-beda"><p class="small"><b>Modal manual berbeda dari price list (${num(beda.length)})</b>${qi('modal_beda_pl')}<br><span class="tiny faint">Modal yang Anda isi sendiri selalu dipakai. Pilih "Pakai price list" bila angka price list yang benar.</span></p>
        <div class="tablewrap"><table class="data"><thead><tr><th>Produk</th><th>Modal Anda</th><th>Price list</th><th><span class="sr-only">Pilihan</span></th></tr></thead><tbody>
        ${beda.slice(0, 50).map((b, i) => `<tr><td>${esc(b.nama)}${b.variasi ? ` <span class="tiny faint">${esc(b.variasi)}</span>` : ''}</td><td>${fmt(b.manual)}</td><td>${fmt(b.priceList)}${b.hargaSampul ? `<br><span class="tiny faint">sampul ${fmt(b.hargaSampul)}</span>` : ''}</td>
          <td><button class="btn sm quiet" type="button" data-pl-pakai="${i}">Pakai price list</button></td></tr>`).join('')}</tbody></table></div></div>` : ''}
      <div class="row-actions">${tombol}<button class="btn sm quiet" type="button" id="pl-hapus">Hapus price list</button></div></div>`;
  }
  /** Formulir pemetaan kolom + contoh hasil bacaan (sebelum disimpan). */
  function plPeta(s) {
    const d = plDraft, aoa = d.sheets[d.sheet] || [], m = d.peta;
    const header = aoa[m.header] || [];
    const namaKol = (i) => { const h = String(header[i] ?? '').trim(); return `${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}${h ? ` · ${h.slice(0, 40)}` : ''}`; };
    const lebar = Math.max(0, ...aoa.slice(m.header, m.header + 50).map((row) => (row || []).length));
    const pilihKol = (id, label, nilai, wajib) => `<div class="field"><label for="${id}">${label}</label><select class="compact" id="${id}">
      <option value="${PL_KOSONG}">${wajib ? 'Pilih kolom…' : 'Tidak dipakai'}</option>${Array.from({ length: lebar }, (_, i) => `<option value="${i}" ${nilai === i ? 'selected' : ''}>${esc(namaKol(i))}</option>`).join('')}</select></div>`;
    const pil = (name, cur, list) => `<div class="pj-pil" role="radiogroup">${list.map(([v, l]) => `<label><input type="radio" name="${name}" id="${name}-${v}" value="${v}" ${cur === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
    let hasil = null, galat = '';
    try { if (m.harga >= 0 && (m.kode >= 0 || m.nama >= 0) && m.jenis && m.format) hasil = CekPriceList.bangun(aoa, m); } catch (e) { galat = e.message; }
    const contoh = m.harga >= 0 && m.format ? CekPriceList.contoh(aoa, m, 6) : [];
    const ALASAN = { harga_kosong: 'harga kosong', harga_tidak_terbaca: 'harga tidak terbaca', harga_nol_atau_negatif: 'harga 0 atau minus', tanpa_kode_nama: 'tanpa kode dan nama' };
    const siap = hasil && hasil.baris.length > 0;
    return `<p class="small">File <b>${esc(d.namaFile)}</b>. Pilih kolom yang sesuai, lalu periksa contoh hasil bacaan sebelum menyimpan.</p>
      <div class="fields">
        ${Object.keys(d.sheets).length > 1 ? `<div class="field"><label for="pl-sheet">Sheet</label><select class="compact" id="pl-sheet">${Object.keys(d.sheets).map((n) => `<option ${n === d.sheet ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>` : ''}
        <div class="field"><label for="pl-header">Baris judul kolom</label><select class="compact" id="pl-header">${aoa.slice(0, 30).map((row, i) => `<option value="${i}" ${i === m.header ? 'selected' : ''}>Baris ${i + 1}: ${esc((row || []).filter((c) => String(c).trim() !== '').slice(0, 4).join(' | ').slice(0, 60) || '(kosong)')}</option>`).join('')}</select></div>
        ${pilihKol('pl-kode', 'Kode / SKU / ISBN', m.kode)}
        ${pilihKol('pl-nama', 'Nama produk / judul', m.nama)}
        ${pilihKol('pl-variasi', 'Variasi (mis. jenis cover)', m.variasi)}
        ${pilihKol('pl-harga', 'Harga', m.harga, true)}
      </div>
      <div class="field"><span class="label">Harga di kolom ini adalah</span>${pil('pl-jenis', m.jenis, [['modal', 'Harga modal (harga beli saya)'], ['sampul', 'Harga sampul / katalog']])}</div>
      ${m.jenis === 'sampul' ? `<div class="field"><label for="pl-diskon">Diskon dari pemasok${qi('diskon_pemasok')}</label><div class="input ${ok(s.mitra) ? '' : 'need'}"><input id="pl-diskon" type="number" min="0" max="99" step="0.5" inputmode="decimal" placeholder="Misalnya 30" value="${ok(s.mitra) ? s.mitra : ''}"><span>%</span></div><span class="hint">Modal = harga sampul − diskon ini.</span></div>` : ''}
      <div class="field"><span class="label">Format angka di file</span>${pil('pl-format', m.format, [['titik', '45.000 atau 45000,00'], ['koma', '45,000 atau 45000.00']])}<span class="hint">Pilih yang sama dengan penulisan harga di file. Sel angka biasa di Excel terbaca apa adanya.</span></div>
      ${contoh.length ? `<div class="tablewrap"><table class="data pl-contoh"><caption class="tiny faint" style="text-align:left">Contoh hasil bacaan</caption><thead><tr><th>Baris</th><th>Tertulis</th><th>Terbaca</th>${m.jenis === 'sampul' && ok(s.mitra) ? '<th>Modal</th>' : ''}<th>Kode</th><th>Nama</th></tr></thead><tbody>
        ${contoh.map((c) => `<tr class="${c.periksa ? 'periksa' : ''}"><td>${c.baris}</td><td>${esc(c.asli)}</td>
          <td>${ok(c.harga) ? fmt(c.harga) : '<span class="cost">tidak terbaca</span>'}${c.periksa && ok(c.harga) ? ' <span class="badge todo">periksa</span>' : ''}</td>${m.jenis === 'sampul' && ok(s.mitra) ? `<td>${ok(c.harga) ? fmt(c.harga * (100 - s.mitra) / 100) : '—'}</td>` : ''}
          <td>${esc(c.kode)}</td><td>${esc(c.nama)}${c.variasi ? ` <span class="tiny faint">${esc(c.variasi)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
      ${galat ? `<p class="note-box warn">${esc(galat)}</p>` : ''}
      ${hasil ? `<p class="small"><b>${num(hasil.baris.length)}</b> baris siap dipakai${hasil.masalah.length ? ` · ${num(hasil.masalah.length)} baris tidak dipakai` : ''}${hasil.konflik.length ? ` · ${num(hasil.konflik.length)} kode dengan harga berbeda` : ''}.</p>
        ${hasil.masalah.length || hasil.konflik.length ? `<details><summary class="small" style="cursor:pointer">Lihat baris yang tidak dipakai</summary><ul class="tiny">
          ${hasil.masalah.slice(0, 15).map((x) => `<li>Baris ${x.baris}: ${ALASAN[x.alasan] || x.alasan}${x.nilai ? ` ("${esc(x.nilai.slice(0, 30))}")` : ''}</li>`).join('')}
          ${hasil.konflik.slice(0, 15).map((k) => `<li>Kode ${esc(k.kode)} muncul dengan harga berbeda (${k.harga.map(fmt).join(', ')}) di baris ${k.baris.join(', ')}</li>`).join('')}
          ${hasil.masalah.length + hasil.konflik.length > 30 ? '<li>…</li>' : ''}</ul></details>` : ''}` : ''}
      ${m.jenis === 'sampul' && !ok(s.mitra) ? '<p class="note-box warn">Isi diskon dari pemasok. Tanpa diskon, price list harga sampul tidak dipakai.</p>' : ''}
      <div class="row-actions"><button class="btn sm" type="button" id="pl-simpan" ${siap ? '' : 'disabled'}>Simpan price list</button><button class="btn sm quiet" type="button" id="pl-batal">Batal</button></div>`;
  }
  /** Baca file price list menjadi tabel per sheet, lalu siapkan saran pemetaan. */
  function bukaPriceList(file) {
    const reader = new FileReader();
    const isCsv = /\.csv$/i.test(file.name);
    reader.onload = () => {
      try {
        if (!window.XLSX) throw new Error('Pembaca Excel gagal dimuat. Muat ulang halaman.');
        const wbx = isCsv ? XLSX.read(reader.result, { type: 'string', raw: true }) : XLSX.read(new Uint8Array(reader.result), { type: 'array' });
        const sheets = Engine.sheetsFromSheetJS(XLSX, wbx);
        const nama = Object.keys(sheets).sort((a, b) => sheets[b].length - sheets[a].length)[0];
        if (!nama || !sheets[nama].length) throw new Error('File kosong.');
        plDraft = { namaFile: file.name, sheets, sheet: nama, peta: petaAwal(sheets[nama]) };
      } catch (e) { plDraft = null; toast(`Price list tidak bisa dibaca: ${e.message}`); }
      renderPL();
      const box = $('#pl-map'); if (box) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    if (isCsv) reader.readAsText(file); else reader.readAsArrayBuffer(file);
  }
  /** Saran awal pemetaan dari isi sheet (hanya saran; seller memilih). */
  function petaAwal(aoa) {
    const header = Math.max(0, CekPriceList.cariHeader(aoa));
    const t = CekPriceList.tebakKolom(aoa[header] || []);
    const nilaiHarga = t.harga >= 0 ? aoa.slice(header + 1, header + 200).map((row) => (row || [])[t.harga]).filter((v) => v !== '' && v !== null && v !== undefined) : [];
    return { header, kode: t.kode, nama: t.nama, variasi: t.variasi, harga: t.harga, jenis: t.jenis || (typeOf(settings) === 'reseller' ? 'sampul' : 'modal'), format: CekPriceList.tebakFormat(nilaiHarga) || 'titik' };
  }
  function simpanPriceList() {
    if (!plDraft) return;
    const aoa = plDraft.sheets[plDraft.sheet], m = plDraft.peta;
    let hasil;
    try { hasil = CekPriceList.bangun(aoa, m); } catch (e) { toast(e.message); return; }
    const header = aoa[m.header] || [];
    const namaKolom = Object.fromEntries(['kode', 'nama', 'variasi', 'harga'].filter((k) => m[k] >= 0).map((k) => [k, String(header[m[k]] ?? '').slice(0, 60)]));
    const baru = CekPriceList.buatSimpanan({ hasil, peta: m, namaKolom, namaFile: plDraft.namaFile, kini: Date.now() });
    if (CekPriceList.terlaluBesar(baru)) { toast(`Price list terlalu besar (${num(baru.baris.length)} baris). Pisahkan menjadi beberapa file atau buang kolom yang tidak perlu.`); return; }
    priceList = baru; simpanPLLokal();
    plDraft = null;
    settings.modalMode = 'produk';
    plSync.status = '';
    save();
    track('price-list-simpan');
    render();
    toast(`Price list tersimpan: ${num(baru.baris.length)} baris.`);
  }
  function hapusPriceList() {
    if (!confirm('Hapus price list? Modal yang berasal dari price list tidak dihitung lagi. Modal yang Anda isi sendiri tidak terhapus.')) return;
    priceList = { dihapus: true, diubah: Date.now() }; simpanPLLokal();
    plSync.status = '';
    save(); render();
    toast('Price list dihapus.');
  }
  /** "Pakai price list": hapus modal manual produk itu, sehingga angka price list yang dipakai. */
  function pakaiPriceList(i) {
    const b = last && last.all.priceList && (last.all.priceList.bedaManual || [])[+i];
    if (!b) return;
    const sama = (e) => Engine.norm(e.kode || '') === Engine.norm(b.kode) && Engine.norm(e.nama || '') === Engine.norm(b.namaModal) && Engine.norm(e.variasi || '') === Engine.norm(b.variasiModal);
    settings.catalog = settings.catalog.filter((e) => !sama(e));
    save(); render();
    toast(`Modal ${b.nama} kini memakai price list (${fmt(b.priceList)}).`);
  }
  function downloadTemplatePL() {
    const wb = XLSX.utils.book_new();
    const prods = last ? last.all.products.filter((p) => p.platform === 'shopee').sort((a, b) => b.sales - a.sales) : [];
    const rows = [['Kode', 'Nama produk', 'Variasi', 'Harga (Rp)'], ...prods.map((p) => [catKey(p), p.name, '', ''])];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 18 }, { wch: 52 }, { wch: 16 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Price list');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Petunjuk'],
      ['1. Satu baris per produk atau per variasi. Isi Kode (SKU/ISBN) bila ada; bila tidak, Nama produk harus sama persis dengan nama di Shopee.'],
      ['2. Harga: harga modal (harga beli Anda) ATAU harga sampul/katalog. Pilih jenisnya saat mengunggah.'],
      ['3. Variasi (mis. Soft Cover / Hard Cover) diisi bila modal tiap variasi berbeda.'],
      ['4. Simpan, lalu unggah di Cek Untung, halaman Modal & HPP, bagian Price list.']]), 'Petunjuk');
    XLSX.writeFile(wb, 'template-price-list-cekuntung.xlsx');
    track('unduh-template-price-list');
  }
  const HPP_FIELDS = [['bahan', 'Bahan baku', 'Rp', 'per produksi'], ['tenaga', 'Tenaga kerja', 'Rp', 'per produksi'], ['overhead', 'Overhead', 'Rp', 'listrik, gas, alat'], ['hasil', 'Hasil jadi', 'unit', 'per produksi'], ['kemasan', 'Kemasan', 'Rp', 'per unit']];
  function hppPanel(s, r, dis) {
    const list = s.hppList || [];
    const prods = r && r.products.length ? [...r.products].sort((a, b) => b.sales - a.sales) : [];
    const row = (h, i) => `<div class="hpp-row">
        <div class="hpp-top"><input class="plain" id="h-nama-${i}" value="${esc(h.nama)}" placeholder="Nama produk, misalnya Keripik 100 g" aria-label="Nama produk ${i + 1}" ${dis}>
          ${demo ? '' : `<button class="x" type="button" data-hpp-del="${i}" aria-label="Hapus perhitungan ${i + 1}">×</button>`}</div>
        <div class="hpp-fields">${HPP_FIELDS.map(([k, l, u, hint]) => `<div class="field"><label for="h-${k}-${i}">${l}</label><div class="input">${u === 'Rp' ? '<span>Rp</span>' : ''}<input id="h-${k}-${i}" type="number" min="0" step="${u === 'Rp' ? 100 : 1}" inputmode="numeric" value="${ok(h[k]) ? h[k] : ''}" ${dis}>${u === 'unit' ? '<span>unit</span>' : ''}</div><span class="hint">${hint}</span></div>`).join('')}</div>
        <div class="hpp-out"><span>HPP per unit <b id="h-out-${i}">${fmt(Engine.hpp(h))}</b></span>
          ${prods.length && !demo ? `<span class="row-actions"><select class="compact" id="h-prod-${i}" aria-label="Produk untuk HPP ${i + 1}"><option value="">Pakai untuk produk…</option>${prods.map((p) => `<option value="${esc(p.key)}" ${h.prod === p.key ? 'selected' : ''}>${esc(p.name.slice(0, 60))} (${PNAME[p.platform]})</option>`).join('')}</select>
            <button class="btn sm" type="button" data-hpp-apply="${i}">Terapkan</button></span>` : '<span class="tiny faint">Unggah laporan untuk menerapkan HPP ke produk.</span>'}</div></div>`;
    return `<div class="subsec"><div class="subsec-head"><b>Kalkulator HPP${qi('hpp')}</b><span class="tiny faint">Biaya satu kali produksi ÷ hasil jadi + kemasan</span></div>
      ${list.map(row).join('')}
      ${demo ? '' : `<div><button class="btn sm quiet" type="button" id="hpp-add">+ ${list.length ? 'Tambah produk' : 'Hitung HPP produk'}</button></div>`}</div>`;
  }
  /** Batas harga aman untuk reseller: dinyatakan sebagai persen dari harga acuan. */
  function batasAman(s) {
    if (!ok(s.mitra)) return '';
    const r = last && last.all;
    const A = ok(s.acuanContoh) && s.acuanContoh > 0 ? s.acuanContoh : 100000;
    const target = ok(s.targetMargin) ? s.targetMargin : 15;
    const packing = ok(s.packing) ? s.packing : 0;
    const plats = r && (r.feeModel.shopee || r.feeModel.tiktok) ? ['shopee', 'tiktok'].filter((k) => r.feeModel[k]) : ['shopee', 'tiktok'];
    const cols = plats.map((k) => {
      const fm = r && r.feeModel[k];
      const f = fm ? { pct: fm.pct * 100, fixed: fm.fixed, src: 'laporan Anda' } : { ...CekTarif.estimate({ platform: k }), src: 'tarif umum (perkiraan)' };
      const x = Engine.simulate({ listPrice: A, disc: 0, cost: A * (1 - s.mitra / 100), feePct: f.pct, feeFixed: f.fixed, packing, target });
      return { k, f, x };
    });
    const cell = (v) => `<b>${fmt(v)}</b><span class="faint tiny sub-val">${pct(v / A, 0)} dari acuan</span>`;
    return `<div class="subsec"><div class="subsec-head"><b>Batas harga aman${qi('batas_aman')}</b>
        <div class="input sm-input"><span>Harga acuan Rp</span><input id="s-acuan-contoh" type="number" min="1000" step="1000" inputmode="numeric" value="${A}" aria-label="Contoh harga acuan"></div></div>
      <div class="tablewrap"><table class="data tight"><thead><tr><th></th>${cols.map((c) => `<th>${PNAME[c.k]}</th>`).join('')}</tr></thead><tbody>
        <tr><td>Harga beli Anda</td>${cols.map(() => `<td>${fmt(A * (1 - s.mitra / 100))}</td>`).join('')}</tr>
        <tr><td>Harga jual minimum (impas)</td>${cols.map((c) => `<td>${cell(c.x.breakEvenPrice)}</td>`).join('')}</tr>
        <tr><td>Diskon maksimal dari harga acuan</td>${cols.map((c) => `<td class="${c.x.maxDisc < 0 ? 'neg' : ''}"><b>${pct(c.x.maxDisc / 100)}</b></td>`).join('')}</tr>
        <tr><td>Harga untuk margin ${target}%</td>${cols.map((c) => `<td>${cell(c.x.targetPrice)}</td>`).join('')}</tr>
      </tbody></table></div>
      <p class="tiny faint">Potongan: ${cols.map((c) => `${PNAME[c.k]} ${pct(c.f.pct / 100)} + ${fmt(c.f.fixed)} per pesanan (${c.f.src})`).join('; ')}. Packing ${fmt(packing)} per pesanan. Satu barang per pesanan; bila pembeli membeli lebih dari satu, batasnya sedikit lebih rendah.</p></div>`;
  }
  function acuanPanel(s, dis) {
    const ready = ok(s.mitra);
    const p = s.periods[s.periods.length - 1];
    // Bagian lanjutan otomatis terbuka bila seller sudah mengisi nilai selain bawaan.
    const resellerCustom = (s.coret || 100) !== 100 || s.periods.length > 1 || s.periods.some((q) => q.markup || q.disc || q.start);
    const sell = 100 * (1 + (p.markup || 0) / 100) * (1 - (p.disc || 0) / 100), cost = 100 - (s.mitra || 0);
    return `<p class="small muted">Untuk reseller yang membeli dengan potongan dari harga acuan pemasok, misalnya harga sampul buku atau harga katalog distributor.</p>
      ${demo ? '' : `<p class="note-box">${plAktif() ? 'Price list Anda tersimpan, tetapi tidak dipakai di cara ini. Pilih "Modal per produk" agar modal diambil dari price list.' : 'Ingin modal tepat per judul, juga saat flash sale? Pilih "Modal per produk": ketik harga sampul setiap judul, atau unggah price list dari supplier.'}</p>
        <div class="rw-ajak"><span class="rw-ajak-ic" aria-hidden="true">${svg('riwayat', 18)}</span><p class="small"><b>Harga beli sering berubah setiap minggu?</b> Cara ini memakai satu persen diskon untuk semua pesanan. Untuk mencatat harga per tanggal, pakai "Modal per produk".</p>
          <button class="btn sm" type="button" data-mode="produk">Pakai Modal per produk</button></div>`}
      <div class="fields two align">
        <div class="field"><label for="s-mitra">Diskon dari pemasok${qi('diskon_pemasok')}</label><div class="input ${!ready && files.length ? 'need' : ''}"><input id="s-mitra" type="number" min="0" max="99" step="0.5" inputmode="decimal" placeholder="Misalnya 30" value="${ready ? s.mitra : ''}" ${dis}><span>%</span></div><span class="hint">Harga beli = harga acuan − diskon ini. Contoh: mitra penerbit dapat diskon 30% dari harga sampul.</span></div>
      </div>
      <details class="opt-sec sub" data-sec="reseller" ${(view.openSec.reseller ?? resellerCustom) ? 'open' : ''}>
        <summary><span class="grp-n" aria-hidden="true">3</span><span class="opt-t"><b>Pengaturan harga reseller</b> <span class="badge">Opsional</span><small>Isi bila harga jual Anda berbeda dari harga acuan, misalnya dinaikkan atau didiskon toko.</small></span><span class="opt-val">${resellerCustom ? 'Sudah Anda atur' : 'Memakai nilai bawaan: harga coret = harga acuan, harga jual Shopee = harga acuan. Nilai ini ikut menentukan perkiraan modal.'}</span></summary>
        <div class="opt-body"><div class="fields two align">
        <div class="field"><label for="s-coret">Harga coret di TikTok${qi('harga_coret')}</label><div class="input"><input id="s-coret" type="number" min="1" step="1" value="${s.coret || 100}" ${dis}><span>% dari acuan</span></div><span class="hint">100% bila harga coret sama dengan harga acuan. Contoh: buku harga sampul Rp100.000 dicoret Rp110.000 → isi 110.</span></div></div>
      <div class="subsec"><div class="subsec-head"><b>Pola harga di Shopee${qi('pola_shopee')}</b><span class="tiny faint">Shopee tidak mencatat harga sebelum diskon</span></div>
        <div class="periods"><div class="period period-head"><span>Mulai tanggal pesanan</span><span>Kenaikan dari acuan</span><span>Diskon toko</span><span></span></div>
        ${s.periods.map((q, i) => `<div class="period"><div class="input"><input type="date" id="p-start-${i}" value="${esc(q.start)}" aria-label="Mulai periode ${i + 1}" ${dis}></div>
          <div class="input"><input type="number" id="p-markup-${i}" step="0.5" value="${q.markup}" aria-label="Kenaikan dari harga acuan periode ${i + 1}" ${dis}><span>%</span></div>
          <div class="input"><input type="number" id="p-disc-${i}" step="0.5" min="0" max="99" value="${q.disc}" aria-label="Diskon toko periode ${i + 1}" ${dis}><span>%</span></div>
          ${s.periods.length > 1 && !demo ? `<button class="x" type="button" data-del="${i}" aria-label="Hapus periode ${i + 1}">×</button>` : '<span></span>'}</div>`).join('')}</div>
        ${demo ? '' : '<div><button class="btn sm quiet" type="button" id="add-period">+ Tambah periode harga</button></div>'}</div>
        </div></details>
      <p class="formula">${ready ? `Contoh harga acuan Rp100.000: Anda membeli Rp${(cost * 1000).toLocaleString('id-ID')} dan menjual Rp${Math.round(sell * 1000).toLocaleString('id-ID')} di Shopee (periode terakhir), sisa ${pct((sell - cost) / sell)} sebelum potongan marketplace.` : 'Isi diskon dari pemasok untuk menghitung modal.'}</p>
      ${batasAman(s)}`;
  }
  function renderCostTable() {
    const box = $('#cost-table');
    if (!box || !last) return;
    const q = Engine.norm(view.costQ);
    const cocok = last.all.products.filter((p) => !q || Engine.norm(`${p.name} ${p.sku} ${p.code}`).includes(q));
    const nRiwayat = (p) => ((entriModal(p) || {}).riwayat || []).length;
    // Filter cepat (24 Nov 2026): semua / harga berubah (punya riwayat) / belum diisi (modal tidak diketahui, tanpa riwayat).
    const belum = (p) => !ok(p.baseCost) && !nRiwayat(p);
    const hitungF = { all: cocok.length, berubah: cocok.filter((p) => nRiwayat(p)).length, belum: cocok.filter(belum).length };
    const f = view.costFilter && hitungF[view.costFilter] !== undefined ? view.costFilter : 'all';
    const list = f === 'berubah' ? cocok.filter((p) => nRiwayat(p)) : f === 'belum' ? cocok.filter(belum) : cocok;
    list.sort((a, b) => (ok(a.baseCost) - ok(b.baseCost)) || b.sales - a.sales);
    const shown = view.costAll ? list : list.slice(0, 25);
    const word = (TYPES[demo ? 'stok' : typeOf(st())] || { cost: 'Modal' }).cost;
    const sampul = isiModal() === 'sampul';
    const manualSampul = (p) => ok(p.hargaSampul) && p.modalSumber === 'manual';
    /** Keterangan kecil di bawah isian: dari mana modal berasal, dan berapa modalnya bila diisi harga sampul. */
    const ket = (p) => {
      if (!ok(p.baseCost)) return '';
      if (sampul) return manualSampul(p) ? `modal ${fmt(p.baseCost)}` : p.modalSumber === 'pricelist' ? `modal ${fmt(p.baseCost)} dari price list` : `harga beli ${fmt(p.baseCost)}`;
      return manualSampul(p) ? `dari harga sampul ${fmt(p.hargaSampul)}` : '';
    };
    const isian = (p) => {
      const val = sampul ? (manualSampul(p) ? p.hargaSampul : '') : (ok(p.baseCost) ? p.baseCost : '');
      const label = sampul ? `Harga sampul ${esc(p.name)}` : `${word} per unit ${esc(p.name)}`;
      return `<div class="cost-in"><input type="number" min="0" step="100" inputmode="numeric" class="${ok(p.baseCost) ? '' : 'missing'}" ${sampul ? 'data-sampul' : 'data-cost'}="${esc(p.key)}" value="${val}" placeholder="${ok(p.baseCost) ? 'Rp' : 'Isi modal (Rp)'}" aria-label="${label}" ${demo ? 'disabled' : ''}>${ket(p) ? `<span class="tiny faint">${ket(p)}</span>` : ''}</div>`;
    };
    /** Kolom modal: produk ber-riwayat menampilkan modal yang berlaku hari ini (diubah lewat garis waktu). */
    const kolomModal = (p) => {
      if (!nRiwayat(p)) return isian(p);
      const w = infoRiwayat(p);
      return `<div class="cost-now"><b>${w.sekarang ? fmt(w.sekarang.baseCost) : '<span class="unk">tidak diketahui</span>'}</b><span class="tiny faint">${w.sekarangRec ? `sejak ${tgl(w.sekarangRec.mulai)}` : 'modal awal'}${w.sekarang && w.sekarang.metodeRiwayat === 'rata' ? ' · rata-rata' : ''} · perkiraan</span></div>`;
    };
    const kolomRiwayat = (p) => {
      const n = nRiwayat(p), buka = view.rwKey === p.key;
      if (n) return `<button type="button" class="rw-chip on ${buka ? 'open' : ''}" data-rw="${esc(p.key)}" aria-expanded="${buka}">${num(n)} harga<span aria-hidden="true">${buka ? '▴' : '▾'}</span></button>`;
      if (!ok(p.baseCost)) return '<span class="faint" aria-label="Belum ada modal">—</span>';
      return `<button type="button" class="rw-chip ${buka ? 'open' : ''}" data-rw="${esc(p.key)}" aria-expanded="${buka}">+ Harga berubah</button>`;
    };
    const chip = (k, label) => `<button type="button" class="cf-chip cf-${k} ${f === k ? 'on' : ''}" data-cf="${k}" aria-pressed="${f === k}">${label} ${num(hitungF[k])}</button>`;
    box.innerHTML = `<div class="cf-row" role="group" aria-label="Saring produk">${chip('all', 'Semua')}${chip('berubah', 'Harga berubah')}${chip('belum', 'Belum diisi')}</div>
      <div class="tablewrap cost-wrap"><table class="data cost-table"><thead><tr><th>Produk</th><th>Terjual</th><th>Harga rata-rata</th><th>${sampul ? 'Harga sampul' : `${word} per unit`}</th><th>Riwayat harga</th></tr></thead><tbody>
      ${shown.map((p) => `<tr class="${view.rwKey === p.key ? 'rw-open' : ''}"><td data-k="Produk"><i class="sw" style="background:var(--${p.platform})"></i> ${esc(p.name)}<br><span class="tiny faint">${esc(catKey(p) || '-')}${p.modalSumber === 'pricelist' ? ' · dari price list' : p.modalSumber === 'campuran' ? ' · sebagian dari price list' : ''}</span></td>
        <td data-k="Terjual">${p.qtyKnown ? num(p.qty) : `${p.rows}×`}</td><td data-k="Harga rata-rata">${fmt(p.avgPrice)}</td>
        <td data-k="${sampul ? 'Harga sampul' : `${word} per unit`}">${kolomModal(p)}</td><td data-k="Riwayat harga">${kolomRiwayat(p)}</td></tr>
        ${view.rwKey === p.key ? `<tr class="rw-row"><td colspan="5">${garisWaktu(p)}</td></tr>` : ''}`).join('') || `<tr><td colspan="5" class="muted">${f === 'all' ? 'Tidak ada produk yang cocok.' : 'Tidak ada produk di saringan ini.'}</td></tr>`}</tbody></table></div>
      ${list.length > 25 ? `<button class="btn sm quiet" type="button" id="cost-all">${view.costAll ? 'Tampilkan lebih sedikit' : `Tampilkan semua ${num(list.length)} produk`}</button>` : ''}`;
  }
  /** Simpan modal satu produk. jenis 'beli' = harga beli; 'sampul' = harga sampul (modal mengikuti diskon pemasok).
   *  Satu entri per produk: isian terakhir menggantikan isian sebelumnya, apa pun jenisnya. Kosong = hapus. */
  /* ---------- riwayat modal (Langkah R1, KAMUS A.23) ---------- */
  /** Entri modal manual milik produk (aturan kunci sama dengan setProductCost). */
  function entriModal(p) {
    const kode = catKey(p), nama = p.name;
    return settings.catalog.find((e) => (kode ? Engine.norm(e.kode) === Engine.norm(kode) : !e.kode && Engine.norm(e.nama) === Engine.norm(nama))) || null;
  }
  const hariIniISO = () => new Date().toLocaleDateString('sv-SE');
  /** Ringkasan riwayat modal satu produk. Aturan hitung sama dengan laba: Engine.buildCatalog + pada (A.23). */
  function infoRiwayat(p) {
    const e = entriModal(p) || {};
    const list = (e.riwayat || []).map((x, i) => ({ ...x, i })).sort((a, b) => a.mulai.localeCompare(b.mulai));
    const cat = Engine.buildCatalog([{ ...e, kode: 'x', nama: 'x', variasi: '' }], 0, null, st().mitra);
    const ent = cat.find(['x'], '', '');
    const modalPada = (d) => { const h = ent ? cat.pada(ent, d) : null; return h && ok(h.baseCost) ? h : null; };
    const hari = hariIniISO();
    return { e, list, ent, modalPada, awal: ent && ok(ent.baseCost) ? ent.baseCost : NaN,
      sekarangRec: [...list].reverse().find((x) => x.mulai <= hari) || null, sekarang: modalPada(hari),
      jml: Engine.pesananPerPeriode(p.tglPesanan, list.map((x) => x.mulai)) };
  }
  /** Naik/turun dibanding titik sebelumnya (modal yang dipakai, bukan angka yang diketik). */
  const ubahHarga = (baru, lama) => {
    if (!ok(baru) || !ok(lama) || lama <= 0) return '';
    const d = baru - lama;
    if (Math.abs(d) < 0.5) return '<span class="rw-sama">sama</span>';
    return `<span class="${d > 0 ? 'rw-naik' : 'rw-turun'}">${d > 0 ? 'naik' : 'turun'} ${pct(Math.abs(d) / lama, 1)}</span>`;
  };
  /** Garis waktu harga satu produk (desain disetujui pemilik 24 Nov 2026), dibuka di bawah barisnya. */
  function garisWaktu(p) {
    const w = infoRiwayat(p), sampul = isiModal() === 'sampul', s = st();
    const titik = [];
    if (ok(w.awal) || w.jml.sebelum || !w.list.length) {
      titik.push({ awal: true, modal: w.awal, judul: 'Modal awal', ket: w.list.length ? `sebelum ${tgl(w.list[0].mulai)}` : 'semua pesanan', n: w.jml.sebelum });
    }
    w.list.forEach((x, j) => {
      const h = w.modalPada(x.mulai);
      titik.push({ rec: x, modal: h ? h.baseCost : NaN, rata: h && h.metodeRiwayat === 'rata', judul: `sejak ${tgl(x.mulai)}`, n: w.jml.periode[j],
        isi: ok(x.sampul) ? `harga sampul ${fmt(x.sampul)}` : '', jumlah: x.jumlah });
    });
    const html = titik.map((t, k) => {
      const kini = t.rec ? w.sekarangRec && t.rec.i === w.sekarangRec.i : !w.sekarangRec;
      const harga = ok(t.modal) ? fmt(t.modal) : '<span class="unk">belum diisi</span>';
      return `<li class="rw-pt ${kini ? 'now' : ''}"><span class="rw-dot" aria-hidden="true"></span>
        <b class="rw-harga">${harga}${t.rata ? ' <span class="tiny faint">rata-rata</span>' : ''}</b>
        <span class="rw-ket">${t.awal ? `Modal awal · ${t.ket}` : t.judul} · ${num(t.n || 0)} pesanan${kini ? ' · berlaku sekarang' : ''}</span>
        ${t.isi || t.jumlah ? `<span class="tiny faint">${[t.isi, t.jumlah ? `${num(t.jumlah)} unit` : ''].filter(Boolean).join(' · ')}</span>` : ''}
        ${k > 0 ? ubahHarga(t.modal, titik[k - 1].modal) : ''}
        ${t.rec ? `<button type="button" class="rw-del" data-rw-del="${t.rec.i}" aria-label="Hapus harga ${tgl(t.rec.mulai)}">Hapus</button>` : ''}</li>`;
    }).join('');
    const label = sampul ? 'Harga sampul' : 'Harga beli';
    return `<div class="rw-tl" role="region" aria-label="Riwayat harga ${esc(p.name)}">
      <ol class="rw-line">${html}</ol>
      ${w.jml.tanpaTanggal ? `<p class="tiny faint">${num(w.jml.tanpaTanggal)} pesanan tanpa tanggal tidak bisa dipasangkan ke harga mana pun.</p>` : ''}
      <div class="rw-add">
        <div class="field"><label for="rw-tgl">Mulai tanggal</label><input class="plain" id="rw-tgl" type="date" value="${hariIniISO()}"></div>
        <div class="field"><label for="rw-harga">${label} baru per unit</label><div class="input"><span>Rp</span><input id="rw-harga" type="number" min="0" step="100" inputmode="numeric" placeholder="72000"></div></div>
        <div class="field"><label for="rw-jml">Jumlah dibeli <span class="tiny faint">(opsional)</span></label><input class="plain" id="rw-jml" type="number" min="1" step="1" inputmode="numeric" placeholder="Misalnya 20"></div>
        <button class="btn sm primary" type="button" id="rw-tambah" data-rw-key="${esc(p.key)}">Tambah harga</button>
      </div>
      ${w.list.length ? `<div class="rw-awal"><label for="rw-awal-in" class="small">Modal awal (pesanan sebelum ${tgl(w.list[0].mulai)})</label>
        <input id="rw-awal-in" type="number" min="0" step="100" inputmode="numeric" placeholder="Rp" ${sampul ? 'data-sampul' : 'data-cost'}="${esc(p.key)}" value="${sampul ? (ok(w.e.sampul) ? w.e.sampul : '') : (ok(w.e.cost) ? w.e.cost : '')}" ${demo ? 'disabled' : ''}>
        ${ok(w.awal) ? '' : '<span class="tiny faint">Kosong: pesanan sebelum harga pertama tidak dihitung dalam laba.</span>'}</div>` : ''}
      <p class="tiny faint">Setiap pesanan memakai harga yang berlaku pada tanggal pesanannya. Tanggal yang sama menggantikan harga lama. Angkanya berlabel <b>perkiraan</b>.${qi('riwayat_modal')}</p>
      ${sampul && !ok(s.mitra) ? '<p class="note-box warn">Isi diskon dari pemasok agar harga sampul bisa dihitung menjadi modal.</p>' : ''}
    </div>`;
  }
  /** Simpan satu catatan harga untuk produk p. Satu catatan per tanggal: tanggal sama menggantikan yang lama. */
  function simpanCatatan(p, rec) {
    let e = entriModal(p);
    if (!e) { e = { kode: catKey(p), nama: p.name, variasi: '' }; settings.catalog.push(e); }
    const idx = settings.catalog.indexOf(e);
    settings.catalog[idx] = { ...e, riwayat: [...(e.riwayat || []).filter((x) => x.mulai !== rec.mulai), rec].sort((a, b) => a.mulai.localeCompare(b.mulai)) };
  }
  const catatanBaru = (mulai, harga, jml) => ({ mulai, ...(isiModal() === 'sampul' ? { sampul: harga } : { cost: harga }), ...(+jml > 0 ? { jumlah: Math.round(+jml) } : {}) });
  function tambahRiwayat(key) {
    const p = last && last.all.products.find((x) => x.key === key);
    if (!p) return;
    if (demo) { toast('Data contoh tidak disimpan. Unggah laporan Anda untuk mencatat harga.'); return; }
    const mulai = ($('#rw-tgl') || {}).value, harga = +(($('#rw-harga') || {}).value), jml = ($('#rw-jml') || {}).value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(mulai || '')) { toast('Isi tanggal mulai.'); return; }
    if (!(harga > 0)) { toast('Isi harga per unit.'); $('#rw-harga')?.focus(); return; }
    simpanCatatan(p, catatanBaru(mulai, harga, jml));
    settings.modalMode = 'produk';
    save(); render(); track('riwayat-modal-tambah');
    toast(`Harga sejak ${tgl(mulai)} tersimpan.`);
  }
  /* ---------- "Catat harga beli baru": banyak produk sekaligus (desain disetujui pemilik 24 Nov 2026) ---------- */
  const catat = { tgl: '', pilih: [], harga: {}, jml: {}, q: '', denganJumlah: false };
  const isoLokal = (d) => d.toLocaleDateString('sv-SE');
  /** Senin terakhir sebelum hari ini (hari Senin → seminggu lalu). */
  const seninLalu = () => { const d = new Date(); const mundur = ((d.getDay() + 6) % 7) || 7; d.setDate(d.getDate() - mundur); return isoLokal(d); };
  function bukaCatat(key) {
    Object.assign(catat, { tgl: hariIniISO(), pilih: key ? [key] : [], harga: {}, jml: {}, q: '', denganJumlah: false });
    openSheet('catat');
    setTimeout(() => (key ? $(`[data-ct-harga="${CSS.escape(key)}"]`) : $('#ct-q'))?.focus(), 60);
  }
  const produkDari = (key) => last && last.all.products.find((x) => x.key === key);
  /** Modal lama (yang berlaku pada tanggal catatan, sebelum disimpan) dan modal baru dari isian. */
  function bandingCatat(p) {
    const w = infoRiwayat(p), lama = w.modalPada(catat.tgl);
    const v = +catat.harga[p.key], sampul = isiModal() === 'sampul', mitra = st().mitra;
    const baru = !(v > 0) ? NaN : sampul ? (ok(mitra) ? (v * (100 - mitra)) / 100 : NaN) : v;
    return { w, lama: lama ? lama.baseCost : NaN, baru };
  }
  function teksBanding(p) {
    const { lama, baru } = bandingCatat(p);
    const awal = ok(lama) ? `lama ${fmt(lama)}` : 'belum ada harga sebelumnya';
    if (!ok(baru) || !ok(lama)) return awal;
    const d = baru - lama;
    return `${awal} · ${Math.abs(d) < 0.5 ? '<span class="rw-sama">sama</span>' : `<span class="${d > 0 ? 'rw-naik' : 'rw-turun'}">${d > 0 ? 'naik' : 'turun'} ${fmt(Math.abs(d))}</span>`}`;
  }
  /** Pesanan yang memakai harga baru: dari tanggal catatan sampai catatan berikutnya yang sudah ada. */
  function dampakCatat() {
    return catat.pilih.reduce((a, key) => {
      const p = produkDari(key); if (!p || !(+catat.harga[key] > 0)) return a;
      const next = infoRiwayat(p).list.find((x) => x.mulai > catat.tgl);
      return a + Engine.pesananAntara(p.tglPesanan, catat.tgl, next ? next.mulai : '');
    }, 0);
  }
  const terisiCatat = () => catat.pilih.filter((k) => +catat.harga[k] > 0).length;
  function catatHasil() {
    const q = Engine.norm(catat.q);
    if (!q || !last) return '';
    const hasil = last.all.products.filter((p) => !catat.pilih.includes(p.key) && Engine.norm(`${p.name} ${p.sku} ${p.code}`).includes(q)).slice(0, 6);
    if (!hasil.length) return '<p class="tiny faint ct-kosong">Produk tidak ditemukan.</p>';
    return hasil.map((p) => { const w = infoRiwayat(p); return `<button type="button" class="ct-hasil-i" data-ct-add="${esc(p.key)}"><span><b>${esc(p.name)}</b><span class="tiny faint">${MP_NAMA[p.platform] || ''}${catKey(p) ? ` · ${esc(catKey(p))}` : ''}${w.sekarang ? ` · sekarang ${fmt(w.sekarang.baseCost)}` : ''}</span></span><span class="ct-plus" aria-hidden="true">+</span></button>`; }).join('');
  }
  function catatKaki() {
    const n = terisiCatat(), dampak = dampakCatat();
    return `<p class="small muted" id="ct-dampak">${n ? `Berdampak ke <b>${num(dampak)} pesanan</b> sejak ${tgl(catat.tgl)} · ditandai <b>perkiraan</b>` : 'Pilih produk dan isi harga barunya.'}</p>
      <button class="btn primary ct-simpan" type="button" id="ct-simpan" ${n ? '' : 'disabled'}>${n ? `Simpan ${num(n)} harga baru` : 'Simpan harga baru'}</button>`;
  }
  function catatSheet() {
    const sampul = isiModal() === 'sampul', s = st(), hari = hariIniISO(), senin = seninLalu();
    const cepat = [[hari, 'Hari ini'], [senin, 'Senin lalu']];
    const baris = catat.pilih.map((key) => {
      const p = produkDari(key); if (!p) return '';
      return `<li class="ct-item"><div class="ct-nama"><b><i class="sw" style="background:var(--${p.platform})" aria-hidden="true"></i> ${esc(p.name)} <span class="tiny faint">${MP_NAMA[p.platform] || ''}</span></b><span class="tiny" id="ct-b-${esc(key)}">${teksBanding(p)}</span></div>
        <div class="input ct-harga"><span>Rp</span><input type="number" min="0" step="100" inputmode="numeric" data-ct-harga="${esc(key)}" value="${catat.harga[key] ?? ''}" placeholder="${sampul ? 'Harga sampul' : 'Harga baru'}" aria-label="${sampul ? 'Harga sampul' : 'Harga beli'} baru ${esc(p.name)}"></div>
        ${catat.denganJumlah ? `<input class="plain ct-jml" type="number" min="1" step="1" inputmode="numeric" data-ct-jml="${esc(key)}" value="${catat.jml[key] ?? ''}" placeholder="Jumlah" aria-label="Jumlah dibeli ${esc(p.name)}">` : ''}
        <button type="button" class="x ct-del" data-ct-del="${esc(key)}" aria-label="Hapus ${esc(p.name)} dari daftar">×</button></li>`;
    }).join('');
    return `<div class="d-head"><h2 id="sheet-t">Catat harga beli baru</h2><button class="x" type="button" data-sheet-close aria-label="Tutup">×</button></div>
      <div class="d-body ct-body">
        <p class="small muted">Pesanan mulai tanggal ini memakai harga baru. Pesanan sebelumnya tetap memakai harga lama.</p>
        <div class="field"><span class="ct-label" id="ct-tgl-l">Berlaku mulai</span>
          <div class="ct-cepat" role="group" aria-labelledby="ct-tgl-l">${cepat.map(([d, l]) => `<button type="button" class="cf-chip ${catat.tgl === d ? 'on' : ''}" data-ct-tgl="${d}" aria-pressed="${catat.tgl === d}">${l}</button>`).join('')}
            <input class="plain ct-tgl" id="ct-tgl" type="date" value="${esc(catat.tgl)}" aria-label="Tanggal berlaku"></div></div>
        <div class="field"><label for="ct-q">Produk yang harganya berubah</label><input class="plain" id="ct-q" type="search" placeholder="Cari judul atau kode, lalu pilih…" value="${esc(catat.q)}" autocomplete="off">
          <div class="ct-hasil" id="ct-hasil">${catatHasil()}</div></div>
        ${baris ? `<ul class="ct-list">${baris}</ul>` : ''}
        ${catat.pilih.length ? `<label class="cek-baris"><input type="checkbox" id="ct-jumlah" ${catat.denganJumlah ? 'checked' : ''}><span>Saya tahu jumlah yang dibeli<small class="tiny faint" style="display:block;font-weight:400">Modal dihitung rata-rata bila stok lama dan baru tercampur.</small></span></label>` : ''}
        ${sampul && !ok(s.mitra) ? '<p class="note-box warn">Isi diskon dari pemasok dulu agar harga sampul bisa dihitung menjadi modal.</p>' : ''}
        <div class="ct-kaki" id="ct-kaki">${catatKaki()}</div>
      </div>`;
  }
  function simpanCatat() {
    if (demo) { toast('Data contoh tidak disimpan. Unggah laporan Anda untuk mencatat harga.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(catat.tgl)) { toast('Isi tanggal berlaku.'); return; }
    const isi = catat.pilih.filter((k) => +catat.harga[k] > 0);
    if (!isi.length) { toast('Isi harga baru minimal satu produk.'); return; }
    for (const key of isi) { const p = produkDari(key); if (p) simpanCatatan(p, catatanBaru(catat.tgl, +catat.harga[key], catat.denganJumlah ? catat.jml[key] : '')); }
    settings.modalMode = 'produk';
    save(); closeSheet(); view.costFilter = 'berubah'; render(); track('riwayat-modal-catat-banyak');
    toast(`${num(isi.length)} harga baru tersimpan, berlaku sejak ${tgl(catat.tgl)}.`);
  }
  function hapusRiwayat(key, i) {
    if (demo) { toast('Data contoh tidak disimpan.'); return; }
    const p = last && last.all.products.find((x) => x.key === key);
    const e = p && entriModal(p);
    if (!e || !e.riwayat) return;
    const idx = settings.catalog.indexOf(e);
    const riwayat = e.riwayat.filter((_, j) => j !== +i);
    const { riwayat: _lama, ...tanpa } = e;
    if (riwayat.length) settings.catalog[idx] = { ...e, riwayat };
    else if (ok(e.cost) || ok(e.sampul)) settings.catalog[idx] = tanpa;
    else settings.catalog.splice(idx, 1);
    save(); render();
  }
  function setProductCost(key, raw, jenis = 'beli') {
    const p = last && last.all.products.find((x) => x.key === key);
    if (!p) return;
    const kode = catKey(p), nama = p.name;
    const same = (e) => (kode ? Engine.norm(e.kode) === Engine.norm(kode) : !e.kode && Engine.norm(e.nama) === Engine.norm(nama));
    const riwayat = (settings.catalog.find((e) => same(e) && Array.isArray(e.riwayat)) || {}).riwayat;   // riwayat modal tidak ikut terhapus
    settings.catalog = settings.catalog.filter((e) => !same(e));
    const rw = riwayat && riwayat.length ? { riwayat } : {};
    if (jenis === 'sampul' && raw !== '' && +raw > 0) settings.catalog.push({ kode, nama, variasi: '', sampul: +raw, ...rw });
    else if (jenis !== 'sampul' && raw !== '' && +raw >= 0) settings.catalog.push({ kode, nama, variasi: '', cost: +raw, ...rw });
    else if (rw.riwayat) settings.catalog.push({ kode, nama, variasi: '', ...rw });
    settings.modalMode = 'produk';
    save();
  }
  function mergeCatalog(entries) {
    const map = new Map(settings.catalog.map((e) => [catKeyOf(e), e]));
    for (const e of entries) { const lama = map.get(catKeyOf(e)); map.set(catKeyOf(e), lama && lama.riwayat ? { ...e, riwayat: lama.riwayat } : e); }   // riwayat modal dipertahankan
    settings.catalog = [...map.values()];
    settings.modalMode = 'produk';
    save();
  }
  function downloadTemplate() {
    if (!last) return;
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(Engine.templateRows(last.all));
    ws['!cols'] = [{ wch: 11 }, { wch: 22 }, { wch: 52 }, { wch: 16 }, { wch: 9 }, { wch: 20 }, { wch: 20 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Modal');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Petunjuk'],
      ['1. Isi kolom "Modal per unit (Rp)": harga beli atau produksi satu unit, tanpa ongkir ke pembeli.'],
      ['   Atau isi "Harga sampul (Rp)" saja: modal dihitung dari harga sampul dikurangi diskon pemasok yang Anda isi di Cek Untung. Bila keduanya diisi, Modal per unit yang dipakai.'],
      ['2. Jangan ubah kolom "Kode"; kolom ini dipakai untuk mencocokkan dengan laporan marketplace.'],
      ['3. Boleh menambah baris: isi Kode (SKU) atau Nama produk, lalu Modal per unit.'],
      ['4. Simpan, lalu unggah file ini di Cek Untung, halaman Data & modal.']]), 'Petunjuk');
    XLSX.writeFile(wb, 'template-modal-cekuntung.xlsx');
    track('unduh-template');
  }

  /* ---------- daftar file ---------- */
  const readFile = (file) => new Promise((resolve) => {
    const reader = new FileReader();
    const isCsv = /\.csv$/i.test(file.name);
    reader.onload = () => {
      try {
        if (!window.XLSX) throw new Error('Pembaca Excel gagal dimuat. Muat ulang halaman.');
        const wbx = isCsv ? XLSX.read(reader.result, { type: 'string', raw: true }) : XLSX.read(new Uint8Array(reader.result), { type: 'array' });
        const sheets = Engine.sheetsFromSheetJS(XLSX, wbx);
        // File tanpa satu pun sel berisi: beri tahu terus terang, jangan dianggap laporan dengan nilai nol.
        const isi = Object.values(sheets).some((rows) => (rows || []).some((r) => (r || []).some((c) => c !== null && c !== undefined && String(c).trim() !== '')));
        if (!isi) { resolve({ name: file.name, kind: 'unknown', error: 'File kosong: tidak ada data yang bisa dibaca.' }); return; }
        const parsed = Engine.parseWorkbook({ name: file.name, sheets });
        // Saldo Shopee dibaca CekSaldo, disimpan terpisah (f.saldo). parsed tetap {kind} sehingga Engine.compute tidak berubah.
        const saldo = parsed.kind === 'shopee_balance' && typeof CekSaldo !== 'undefined' ? CekSaldo.parse(sheets) : null;
        resolve({ name: file.name, kind: parsed.kind, parsed, ...(saldo ? { saldo } : {}) });
      } catch (err) { resolve({ name: file.name, kind: 'unknown', error: err.message || 'File tidak bisa dibaca.' }); }
    };
    reader.onerror = () => resolve({ name: file.name, kind: 'unknown', error: 'File tidak bisa dibaca.' });
    if (isCsv) reader.readAsText(file, 'utf-8'); else reader.readAsArrayBuffer(file);
  });
  async function addFiles(list, expect = '') {
    if (!list || !list.length) return;
    if (demo) { demo = false; files = []; resetView(); }
    const fw = $('#file-wrap'), fr = $('#file-rekap'); if (fw && fr) { fw.hidden = false; fr.innerHTML = `<span class="fr-main">Membaca ${num(list.length)} file…</span>`; }
    toast(`Membaca ${list.length} file…`);
    const results = await Promise.all([...list].map(readFile));
    if (expect) results.forEach((f) => { f.expect = expect; });
    for (const f of results) if (f.parsed && f.parsed.kind === 'modal_template') {
      mergeCatalog(f.parsed.entries);
      f.note = `${num(f.parsed.entries.length)} modal produk dimuat`;
      f.warn = isianTakTerbaca(f.parsed.tidakTerbaca);
      toast(f.warn ? `${f.note}. ${f.warn}` : f.note);
    }
    const hadIncome = !!last;
    files.push(...results);
    simpanLokalNanti();
    track('unggah-file');
    render();
    if (!hadIncome && last) toast(last.all.ready ? 'Laporan terbaca. Tekan "Lihat hasil analisis" untuk membuka hasilnya.' : 'Laporan terbaca. Langkah berikutnya: isi modal barang.');
    else if (!last) toast('File terbaca. Laporan Penghasilan masih dibutuhkan untuk analisis laba.');
    // Bawa seller ke status unggah agar langkah berikutnya terlihat (terutama di HP).
    const box = $('#upload-status'); if (box && box.firstElementChild) box.scrollIntoView({ block: 'center' });
  }
  /** Pesan untuk isian template modal yang tidak terbaca (tidak dipakai, bukan dianggap Rp0). Teks polos: di-escape saat ditampilkan. */
  function isianTakTerbaca(list) {
    if (!list || !list.length) return '';
    const contoh = list.slice(0, 3).map((x) => `${x.nama || x.kode}${x.variasi ? ` (${x.variasi})` : ''} ("${x.isi.slice(0, 20)}")`).join(', ');
    const sisa = list.length > 3 ? ` dan ${num(list.length - 3)} lainnya` : '';
    return `${num(list.length)} isian modal tidak terbaca dan belum dipakai: ${contoh}${sisa}. Tulis angka saja, contoh 45000.`;
  }
  function fileStatus(f) {
    const beda = f.expect && f.kind !== f.expect
      ? `<br><span class="warn">Dipilih untuk ${esc(KIND[f.expect] ? KIND[f.expect][1] : 'kategori lain')}, tetapi ${f.kind === 'unknown' ? 'isinya tidak sesuai format itu' : `isinya ${esc(KIND[f.kind] ? KIND[f.kind][1] : 'jenis lain')}. Diproses sesuai isinya`}.</span>` : '';
    return fileStatusDasar(f) + beda;
  }
  /** Keterangan laporan Shopee format lama: produk diambil dari Export Pesanan (Tahap 2, 25 Nov 2026). Teks polos tanpa input pengguna. */
  function teksFormatLama() {
    const fl = last && last.all && last.all.shopeeFormatLama;
    if (!fl || !fl.dariExport) return 'Laporan ini tidak berisi nama produk. Unggah Export Pesanan Shopee untuk periode yang sama agar laba per produk bisa dihitung, atau isi modal rata-rata (%) di Modal &amp; HPP.';
    const bulan = Object.entries(fl.bulanTanpaExport).filter(([m]) => m !== '—').sort().map(([m, n]) => `${monthLong(m)}: ${num(n)}`).join(', ');
    return `Nama produk diambil dari Export Pesanan: ${num(fl.dariExport)} pesanan cocok${fl.perkiraan ? `, ${num(fl.perkiraan)} di antaranya dibagi per produk sebagai perkiraan` : ''}.`
      + (fl.tanpaExport ? `<br><span class="warn">${num(fl.tanpaExport)} pesanan belum ada di Export Pesanan${bulan ? ` (bulan pesanan ${bulan})` : ''}. Unggah Export Pesanan bulan tersebut agar produknya ikut terhitung.</span>` : '');
  }
  function fileStatusDasar(f) {
    if (f.error) return `<span class="bad">${esc(f.error)}</span>`;
    if (f.note) return `<span class="ok">${esc(f.note)}</span>${f.warn ? `<br><span class="warn">${esc(f.warn)}</span>` : ''}`;
    const p = f.parsed;
    if (p.kind === 'shopee_income' || p.kind === 'tiktok_income') {
      const ref = p.kind === 'shopee_income' ? p.check.summaryTotal : p.check.reportSettle;
      const n = p.kind === 'shopee_income' ? `${num(p.orders.length)} pesanan` : `${num(p.rows.length)} transaksi`;
      const chk = ref === null ? '<span class="warn">Ringkasan tidak ditemukan, total tidak bisa dicocokkan</span>'
        : Math.abs(ref - p.check.sum) <= 1 ? `<span class="ok">Cocok dengan ringkasan resmi (${fmt(p.check.sum)})</span>` : `<span class="warn">Selisih ${fmt(p.check.sum - ref)} dengan ringkasan resmi</span>`;
      // P13: TikTok membedakan periode resmi (sheet Laporan) dari rentang tanggal transaksi yang teramati.
      const per = p.check.periode;
      const range = p.kind === 'tiktok_income' && per
        ? (per.status === 'resmi' ? `, periode ${tgl(per.from)} sampai ${tgl(per.to)}${per.diLuar ? ` <span class="warn">(${num(per.diLuar)} transaksi di luar periode)</span>` : ''}`
          : `${p.check.from ? `, transaksi teramati ${tgl(p.check.from)} sampai ${tgl(p.check.to)}` : ''}${per.status === 'rusak' ? ' <span class="warn">(periode resmi tidak terbaca)</span>' : ''}`)
        : p.check.from ? `, ${tgl(p.check.from)} sampai ${tgl(p.check.to)}` : '';
      // Format lama Shopee (sheet "Income", 25 Nov 2026): tanpa nama produk. Label Beta + arahan modal rata-rata.
      const lama = p.check.formatLama ? `<br><span class="badge">Format lama · Beta</span> <span class="tiny">${teksFormatLama()}</span>${p.check.kompensasiLama && p.check.kompensasiLama.baris ? `<br><span class="warn">${num(p.check.kompensasiLama.baris)} pesanan punya kolom Kompensasi (${fmt(p.check.kompensasiLama.nilai)}). Perlu dicek di Seller Centre.</span>` : ''}` : '';
      return `${n}${range}<br>${chk}${lama}`;
    }
    if (p.kind === 'shopee_orders' || p.kind === 'tiktok_orders') return `${num(p.lines.length)} baris produk`;
    if (p.kind === 'shopee_return' || p.kind === 'tiktok_return') return `${p.cases.length} pengajuan retur atau refund`;
    if (p.kind === 'shopee_balance') {
      const q = f.saldo;
      if (!q) return '<span class="warn">Dikenali sebagai laporan saldo, tetapi belum bisa dibaca.</span>';
      const per = q.meta.dari ? `, ${tgl(q.meta.dari)} sampai ${tgl(q.meta.ke)}` : '';
      return `${num(q.rows.length)} transaksi saldo${per}<br>${q.cocokRingkasan === false ? '<span class="warn">Jumlah baris tidak cocok dengan ringkasan di file</span>'
        : q.cocokRingkasan ? '<span class="ok">Cocok dengan ringkasan di file</span>' : '<span class="warn">Ringkasan tidak ditemukan</span>'}${q.rantai.berantai ? '' : `<br><span class="warn">Saldo akhir tidak berantai di ${num(q.rantai.putus)} baris</span>`}${q.barisRusak.length ? `<br><span class="warn">${num(q.barisRusak.length)} baris tidak terbaca</span>` : ''}`;
    }
    return '<span class="bad">Format belum dikenali. Lihat daftar file yang dibaca.</span>';
  }
  // Kegunaan tiap jenis file, agar seller tahu mengapa file itu diunggah.
  const FILE_USE = { shopee_income: 'penjualan, potongan marketplace, dan dana diterima', tiktok_income: 'penjualan, potongan marketplace, dan dana diterima',
    shopee_orders: 'jumlah barang dan variasi tiap pesanan, agar modal lebih tepat', tiktok_orders: 'jumlah barang dan variasi tiap pesanan, agar modal lebih tepat',
    shopee_balance: 'menelusuri saldo, penyesuaian, dan penarikan dana di Jejak uang (tidak masuk laba)',
    shopee_return: 'kasus retur dan refund, termasuk barang yang tidak kembali', tiktok_return: 'kasus retur dan refund, termasuk barang yang tidak kembali',
    modal_template: 'modal per produk' };
  /**
   * Status setelah unggah: apa yang sudah terbaca dan apakah sudah cukup untuk analisis laba. Semua dari hasil parser
   * dan engine (last.all); tidak ada angka baru. "Terbaca" ≠ tervalidasi.
   */
  function uploadStatus() {
    if (demo || !files.length) return '';
    const ok1 = files.filter((f) => !f.error && f.kind !== 'unknown');
    const kinds = new Set(ok1.map((f) => f.kind));
    const bad = files.length - ok1.length;
    const r = last && last.all;
    const plat = ['shopee', 'tiktok'].filter((k) => [...kinds].some((x) => x.startsWith(k)));
    // Pesanan bersumber Tokopedia sudah ada di Laporan Penghasilan TikTok Shop (kolom "Sumber pesanan").
    const toko = r && r.tiktok && r.tiktok.bySource && r.tiktok.bySource.Tokopedia;
    const tokoNote = (k) => (k === 'tiktok' && kinds.has('tiktok_income') && toko ? `<span class="tiny faint up-st-toko">Termasuk ${num(toko.orders)} baris pesanan bersumber Tokopedia. Tidak perlu mengunggah laporan Tokopedia terpisah untuk pesanan yang sama.</span>` : '');
    const rows = plat.map((k) => `<li><span class="ftag ${k}">${PNAME[k]}</span>${kinds.has(`${k}_income`) ? '<span class="ok">Laporan Penghasilan ada</span>' : '<span class="warn">Laporan Penghasilan belum ada</span>'}${kinds.has(`${k}_orders`) ? ' · export pesanan' : ''}${kinds.has(`${k}_return`) ? ' · file retur' : ''}${tokoNote(k)}</li>`).join('');
    const MODAL = '<button class="btn" type="button" data-go="data" data-section="modal">Isi modal barang</button>';
    const HASIL = '<button class="btn primary" type="button" data-go="ringkasan">Lihat hasil analisis</button>';
    let cls, title, body, ctas;
    if (!r || !(r.totalSales || r.orders)) {
      cls = 'pending'; title = 'File terbaca, tetapi belum cukup untuk analisis laba';
      body = 'Laporan Penghasilan dari Seller Centre masih dibutuhkan. File itulah sumber penjualan, potongan marketplace, dan dana yang Anda terima. Export pesanan dan file retur hanya melengkapi. Cara mengunduhnya ada di kotak Laporan Penghasilan di atas.';
      ctas = '';
    } else if (!r.ready) {
      cls = 'pending'; title = 'Penjualan dan potongan sudah bisa dilihat';
      body = 'Laba belum bisa dihitung karena modal barang (HPP) belum diisi. Pesanan tanpa modal tidak dihitung dalam laba, bukan dianggap nol.';
      ctas = HASIL + MODAL;
    } else if (r.statusHpp && r.statusHpp.total === 'sebagian') {
      cls = 'estimate'; title = 'Data cukup untuk analisis awal';
      body = `${pct(r.coverage, 0)} penjualan masuk dalam perhitungan laba karena modalnya sudah diketahui. Sisanya belum dihitung sampai modalnya diisi, jadi laba belum final.`;
      ctas = HASIL + MODAL;
    } else {
      cls = 'verified'; title = 'Data cukup untuk analisis laba';
      body = 'Semua penjualan sudah punya modal. Laba tetap ditandai belum final sampai semua komponen terverifikasi; rinciannya ada di Kepastian Profit.';
      ctas = HASIL;
    }
    return `<section class="up-status ${cls}" aria-labelledby="up-st-h"><div class="up-st-head"><span class="status ${cls}" aria-hidden="true"></span><h3 id="up-st-h">${title}</h3></div>
      ${rows ? `<ul class="up-st-plat">${rows}</ul>` : ''}<p class="small">${body}</p>
      ${bad ? `<p class="small warn">${num(bad)} file belum dikenali dan tidak dipakai. Lihat keterangan di daftar file.</p>` : ''}
      ${ctas ? `<div class="row-actions">${ctas}</div>` : ''}
      <p class="tiny faint">"Terbaca" berarti format file dikenali. Total Laporan Penghasilan dicocokkan dengan ringkasan resmi; hal lain yang belum pasti ditandai di Kepastian Profit.</p></section>`;
  }
  function renderFiles() {
    const st0 = $('#upload-status'); if (st0) st0.innerHTML = uploadStatus();
    const el = $('#file-list');
    if (!el) return;
    const list = demo ? CekDemo.make().map((wb) => ({ name: wb.name, demo: true, kind: Engine.detect(wb) })) : files;
    rekapFile(list);
    el.innerHTML = list.map((f, i) => {
      const [cls, label] = KIND[f.kind] || KIND.unknown;
      const [plat, ...rest] = label.split(', ');
      const st = statusFile(f);
      return `<li class="file fs-${st}"><span class="file-ic ${cls}" aria-hidden="true">${svg('laporan', 18)}</span><div class="file-body"><div class="name">${esc(f.name)}</div>
        <div class="file-tags"><span class="ftag ${cls}">${esc(plat)}</span>${rest.length ? `<span class="ftag">${esc(rest.join(', '))}</span>` : ''}${f.kind === 'shopee_orders' || f.kind === 'tiktok_orders' ? `<span class="ftag beta-tag" title="${BETA_NOTE}">Beta</span>` : ''}<span class="ftag st ${st}">${st === 'ok' ? '✓ Terbaca' : st === 'warn' ? '! Periksa' : '✕ Tidak terbaca'}</span></div>
        <div class="muted file-st">${f.demo ? 'Data contoh' : fileStatus(f)}</div>${!f.demo && FILE_USE[f.kind] ? `<div class="tiny faint file-use">Dipakai untuk: ${FILE_USE[f.kind]}</div>` : ''}</div>
        ${f.demo ? '<span></span>' : `<button class="x" type="button" data-rm="${i}" aria-label="Hapus ${esc(f.name)}">×</button>`}</li>`;
    }).join('');
    // Area seret-lepas: unggah massal (#drop) dan kotak Laporan Penghasilan. Jenis file dikenali dari isinya.
    document.querySelectorAll('#drop, .pd-drop').forEach((drop) => {
      if (drop.dataset.bound) return;
      drop.dataset.bound = '1';
      ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
      ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
      drop.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));
    });
  }
  // Status per file untuk daftar dan rekap: satu sumber agar keduanya tidak pernah berbeda.
  function statusFile(f) {
    return f.demo ? 'ok' : f.error || f.kind === 'unknown' ? 'bad' : /class="warn"/.test(fileStatus(f)) ? 'warn' : 'ok';
  }
  function rekapFile(list) {
    const wrap = $('#file-wrap'), sum = $('#file-rekap');
    if (!wrap || !sum) return;
    wrap.hidden = !list.length;
    if (!list.length) return;
    const n = { ok: 0, warn: 0, bad: 0 };
    list.forEach((f) => { n[statusFile(f)]++; });
    const perlu = list.filter((f) => statusFile(f) !== 'ok').map((f) => esc(f.name));
    const bagian = [n.ok && `<span class="ok">${num(n.ok)} terbaca</span>`, n.warn && `<span class="warn">${num(n.warn)} perlu diperiksa</span>`,
      n.bad && `<span class="bad">${num(n.bad)} tidak terbaca</span>`].filter(Boolean).join(' · ');
    sum.innerHTML = `<span class="fr-main"><b>${demo ? 'Data contoh' : `${num(list.length)} file diunggah`}</b> · ${bagian}</span>
      ${perlu.length ? `<span class="fr-perlu small">Perlu tindakan: ${perlu.join(', ')}</span>` : ''}<span class="fr-buka small" aria-hidden="true"></span>`;
    // Tertutup bawaan agar halaman ringkas; pilihan buka/tutup seller dipertahankan saat halaman digambar ulang.
    wrap.open = !!view.fileOpen;
    if (!wrap.dataset.bound) { wrap.dataset.bound = '1'; wrap.addEventListener('toggle', () => { view.fileOpen = wrap.open; }); }
  }
  const resetView = () => Object.assign(view, { platform: 'all', from: '', to: '', showAll: false, q: '', costQ: '', costAll: false, compare: null, prodFilter: 'all', prodKey: null, platCol: 'total' });

  /* ---------- penjelasan angka (tombol ?) ---------- */
  function infoPop() {
    let pop = $('#info-pop');
    if (!pop) { document.body.insertAdjacentHTML('beforeend', '<div id="info-pop" class="info-pop" role="dialog" aria-labelledby="info-pop-t" hidden></div>'); pop = $('#info-pop'); }
    return pop;
  }
  function hideInfo() {
    const pop = $('#info-pop');
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    document.querySelectorAll('.qi[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  function showInfo(btn) {
    const info = CekInfo.get(btn.dataset.info, last && last.r);
    if (!info) return;
    const pop = infoPop();
    if (!pop.hidden && pop.dataset.key === btn.dataset.info) { hideInfo(); return; }
    hideInfo();
    pop.dataset.key = btn.dataset.info;
    pop.innerHTML = `<div class="ip-head"><b id="info-pop-t">${esc(info.t)}</b><button class="x" type="button" data-info-close aria-label="Tutup">×</button></div>
      <p>${esc(info.a)}</p>${info.h ? `<p><span class="ip-k">Cara dihitung</span>${esc(info.h)}</p>` : ''}${info.b ? `<p><span class="ip-k">Cara membaca</span>${esc(info.b)}</p>` : ''}
      ${info.d ? `<p class="ip-d">${esc(info.d)}</p>` : ''}`;
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const sheet = window.innerWidth < 600;
    pop.classList.toggle('sheet', sheet);
    if (sheet) { pop.style.left = ''; pop.style.top = ''; return; }
    const b = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.min(Math.max(12, b.left - 16), window.innerWidth - w - 12);
    const below = b.bottom + 8;
    pop.style.left = `${left}px`;
    pop.style.top = `${below + h > window.innerHeight - 12 && b.top - h - 8 > 12 ? b.top - h - 8 : below}px`;
  }

  /* ================= 6. dialog ================= */
  const dlg = () => $('#dlg');
  const PLANS = () => { const p = C.prices || {}; return [['pro_bulanan', 'Pro bulanan', `${p.pro || ''} ${p.proUnit || ''}`.trim()], ['pro_tahunan', 'Pro tahunan', (p.proNote || '').replace(/^atau\s+/i, '')]]; };
  const waLink = (msg) => (C.whatsapp ? `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(msg)}` : '');
  const dHead = (t, s) => `<div class="d-head"><div><h2 style="font-size:22px">${t}</h2>${s ? `<p class="small muted" style="margin-top:4px">${s}</p>` : ''}</div><button class="x" type="button" data-close aria-label="Tutup">×</button></div>`;
  /* ---------- Kirim masukan (keputusan pemilik 4 Nov 2026; desain baru 11 Nov 2026) ----------
   * Tombol "Masukan" mengambang + panel cepat (tanpa menutup halaman). Baris "Angka ini sesuai?" di kartu angka
   * sempat dicoba lalu dihapus atas keputusan pemilik (11 Nov 2026).
   * Form hanya untuk akun yang sudah masuk; tamu diarahkan ke masuk/daftar atau WhatsApp. Yang dikirim hanya jenis,
   * pesan, nama halaman, dan centang boleh dihubungi. Angka laporan dan isi file TIDAK ikut dikirim. */
  const JENIS_MASUKAN = [['saran', 'Ide fitur', '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'],
    ['masalah', 'Ada yang salah', '<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'],
    ['lainnya', 'Lainnya', '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>']];
  const PETUNJUK_MASUKAN = { saran: 'Contoh: Saya ingin bisa melihat laba per minggu.', masalah: 'Contoh: Biaya iklan di halaman Laba berbeda dengan Seller Centre.', lainnya: 'Tulis apa saja yang ingin Anda sampaikan.' };
  // Nomor bantuan (bukan nomor pembayaran) dibaca oleh situs.js; app.js tidak menyentuh kunci config-nya.
  const waMasukan = () => (typeof CekSitus !== 'undefined' ? CekSitus.bantuanWa(C, 'Halo Cek Untung, saya ingin memberi masukan: ') : '');
  const tombolWa = (label = 'Kirim lewat WhatsApp') => (waMasukan() ? `<a class="btn" href="${esc(waMasukan())}" target="_blank" rel="noopener">${label}</a>` : '');
  const fb = { jenis: 'saran', pembuka: null, terkirim: false };
  const fbPanel = () => $('#fb-panel');
  const fbIkon = (d, w = 20) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  function renderMasukan() {
    const P = fbPanel(); if (!P) return;
    const lama = $('#fb-pesan') ? $('#fb-pesan').value : '';
    const kontakLama = $('#fb-kontak') ? $('#fb-kontak').checked : false;
    const tutup = `<button class="fb-x" type="button" data-fb-tutup aria-label="Tutup">${fbIkon('<path d="M6 6l12 12M18 6L6 18"/>', 16)}</button>`;
    const kepala = (judul, sub) => `<div class="fb-head"><div><h2 id="fb-t">${judul}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${tutup}</div>`;
    if (fb.terkirim) {
      P.innerHTML = `${kepala('Terima kasih!', '')}<div class="fb-done"><span class="fb-done-ic" aria-hidden="true">${fbIkon('<path d="M5 12l5 5L20 7"/>', 26)}</span>
        <p>Masukan Anda sudah kami terima.${fb.kontak ? ' Kami akan menghubungi Anda bila perlu penjelasan lebih lanjut.' : ''}</p>
        <button class="btn primary" type="button" data-fb-tutup>Tutup</button></div>`;
      return;
    }
    if (!cloud.enabled || !account.user) {
      const ke = encodeURIComponent(`dashboard.html#${viewName}`);
      P.innerHTML = `${kepala('Kirim masukan', 'Saran dan laporan masalah sangat membantu kami memperbaiki Cek Untung.')}
        <div class="fb-body">${cloud.enabled ? `<p class="small">Masuk ke akun untuk mengirim masukan lewat form ini, atau kirim langsung lewat WhatsApp.</p>
        <div class="row-actions"><a class="btn primary" href="akun.html?next=${ke}">Masuk</a><a class="btn" href="akun.html?mode=daftar&next=${ke}">Daftar gratis</a></div>` : ''}
        ${tombolWa()}</div>`;
      return;
    }
    const halaman = (VIEWS.find((v) => v[0] === viewName) || [])[1] || 'Dashboard';
    P.innerHTML = `${kepala('Kirim masukan', 'Butuh 30 detik. Kami baca setiap masukan.')}
      <div class="fb-body">
        <div class="fb-jenis" role="radiogroup" aria-label="Jenis masukan">${JENIS_MASUKAN.map(([k, l, ic]) => `<button type="button" role="radio" aria-checked="${fb.jenis === k}" class="fb-j fb-j-${k}" data-fb-jenis="${k}">${fbIkon(ic, 22)}<span>${l}</span></button>`).join('')}</div>
        <div class="fb-field"><label class="fb-label" for="fb-pesan">${fb.jenis === 'masalah' ? 'Apa yang terjadi?' : fb.jenis === 'saran' ? 'Ide apa yang ingin Anda usulkan?' : 'Pesan'}</label>
          <textarea id="fb-pesan" rows="4" maxlength="2000" placeholder="${PETUNJUK_MASUKAN[fb.jenis]}" aria-describedby="fb-hint fb-msg">${esc(lama)}</textarea>
          <div class="fb-meta" id="fb-hint"><span class="fb-chip">${fbIkon('<path d="M4 4h16v16H4zM4 9h16"/>', 13)}Halaman: ${esc(halaman)}</span><span>Angka laporan Anda tidak ikut terkirim. Jangan menulis data pembeli, nomor rekening, atau kata sandi.</span></div></div>
        <label class="fb-kontak"><input type="checkbox" id="fb-kontak" ${kontakLama ? 'checked' : ''}><span>Boleh dihubungi untuk tindak lanjut<small>Kami memakai email${account.profile && account.profile.whatsapp ? ' atau WhatsApp' : ''} di akun Anda.</small></span></label>
        <p class="small" id="fb-msg" role="alert"></p>
        <button class="btn primary fb-kirim" type="button" id="fb-kirim">Kirim masukan<kbd class="fb-kbd" aria-hidden="true">⌘ Enter</kbd></button>
      </div>`;
  }
  function openMasukan() {
    const P = fbPanel(); if (!P) return;
    if (!P.hidden) { tutupMasukan(); return; }   // tombol Masukan ditekan lagi = tutup
    track('buka-masukan');
    P.innerHTML = ''; fb.terkirim = false; fb.jenis = 'saran'; fb.pembuka = document.activeElement;
    renderMasukan();
    P.hidden = false;
    document.body.classList.add('fb-open');
    const ta = $('#fb-pesan'); (ta || P.querySelector('a, button')).focus();
  }
  function tutupMasukan() {
    const P = fbPanel(); if (!P || P.hidden) return;
    P.hidden = true;
    document.body.classList.remove('fb-open');
    if (fb.terkirim) { fb.terkirim = false; P.innerHTML = ''; }
    if (fb.pembuka && document.contains(fb.pembuka)) fb.pembuka.focus();
  }
  async function kirimMasukan(btn) {
    const ta = $('#fb-pesan'), msg = $('#fb-msg');
    const pesan = (ta.value || '').trim();
    if (pesan.length < 5) { msg.className = 'small bad'; msg.textContent = 'Tulis masukan Anda dulu, minimal 5 huruf.'; ta.focus(); return; }
    busy(btn, true); msg.textContent = '';
    try {
      const kontak = $('#fb-kontak').checked;
      await cloud.db.kirimMasukan({ jenis: fb.jenis, pesan, halaman: viewName, bolehDihubungi: kontak });
      track('kirim-masukan');
      fb.terkirim = true; fb.kontak = kontak;
      renderMasukan();
      const tb = fbPanel().querySelector('[data-fb-tutup].btn'); if (tb) tb.focus();
    } catch (e) {
      busy(btn, false);
      msg.className = 'small bad';
      // Tabel belum dibuat (SQL belum dijalankan) atau offline: jangan diam-diam gagal; tawarkan WhatsApp. Isi pesan tetap ada.
      msg.innerHTML = e.status === 404 ? `Form masukan belum aktif. Silakan kirim lewat WhatsApp. ${tombolWa('Buka WhatsApp')}`
        : e.status === 0 ? `Tidak bisa terhubung ke server. Periksa internet Anda, lalu coba lagi. ${tombolWa('Atau kirim lewat WhatsApp')}`
          : esc(e.message || 'Masukan belum terkirim. Silakan coba lagi.');
    }
  }
  // ---------- pembayaran online Pro (Duitku) ----------
  // Tombol beli hanya muncul bila server mengizinkan akun ini (status_pembayaran.boleh_beli): selama Sandbox
  // hanya akun penguji. Harga yang ditampilkan dan ditagih berasal dari server, bukan dari config.js.
  const LINK_DUITKU = /^https:\/\/app-(?:sandbox|prod)\.duitku\.com\//;
  const ID_PESANAN = /^[A-Z0-9-]{1,50}$/;
  function dialogBeli(d, bayar) {
    const p = account.profile;
    const harga = fmt(Number(bayar.harga));
    d.innerHTML = `${dHead('Cek Untung Pro', proAkun(p) ? `Aktif sampai ${tgl(p.pro_until)}. Pembelian baru memperpanjang 1 tahun.` : 'Berlaku 1 tahun sejak aktif, tanpa perpanjangan otomatis.')}
      <div class="d-body">${bayar.mode === 'sandbox' ? '<p class="note-box"><span class="badge">Mode uji</span> Pembayaran Sandbox Duitku memakai uang tiruan dan hanya untuk akun penguji.</p>' : ''}
      <ul class="benefits"><li>Laporan PDF siap kirim, dengan nama dan logo toko</li><li>Semua produk dengan status rugi, tipis, atau sehat</li><li>Harga impas dan harga target per produk</li><li>Semua temuan, ekspor Excel, riwayat tanpa batas</li></ul>
      <div class="plans"><div class="plan-opt"><span><b>Pro 1 tahun</b>${bayar.harga_pengguna_awal ? '<br><span class="tiny muted">Harga pengguna awal, tahun pertama</span>' : ''}</span><span class="p">${harga}</span></div></div>
      <button class="btn primary" type="button" id="beli-pro">Bayar ${harga}</button>
      <p class="tiny faint">Anda akan diarahkan ke halaman pembayaran Duitku (QRIS, virtual account, atau e-wallet). Dengan membayar, Anda menyetujui <a href="privasi.html#pembelian" target="_blank" rel="noopener">ketentuan pembelian</a>.</p>
      <p class="small" id="beli-msg" aria-live="polite"></p></div>`;
  }
  async function beliPro(btn) {
    busy(btn, true);
    try {
      const r = await cloud.db.buatPesananPro();
      const u = String((r && r.payment_url) || '');
      if (!LINK_DUITKU.test(u)) throw new Error('Halaman pembayaran belum bisa dibuka. Silakan coba lagi.');
      track('beli-pro');
      location.href = u;
    } catch (e) {
      busy(btn, false);
      const m = $('#beli-msg');
      if (m) m.innerHTML = `<span class="bad">${esc(e.status === 0 ? 'Tidak bisa terhubung ke server. Periksa internet Anda, lalu coba lagi.' : e.message || 'Pembayaran belum bisa dimulai. Silakan coba lagi.')}</span>`;
    }
  }
  // Setelah kembali dari Duitku (dashboard.html?bayar=<nomor pesanan>). Status diambil dari server; parameter
  // resultCode di URL TIDAK dipakai (anjuran Duitku): yang menentukan hanya notifikasi server ke server.
  async function cekPembayaran(orderId, ulang = false) {
    if (!ulang) { const u = new URL(location.href); u.searchParams.delete('bayar'); ['merchantOrderId', 'reference', 'resultCode'].forEach((k) => u.searchParams.delete(k)); history.replaceState(null, '', u.pathname + u.search + u.hash); }
    if (!ID_PESANAN.test(orderId) || !cloud.auth.user()) return;
    const d = dlg();
    const kontak = `<a href="mailto:${esc(C.email || 'support@cekuntung.id')}">${esc(C.email || 'support@cekuntung.id')}</a>`;
    const tampil = (judul, sub, isi) => { d.innerHTML = `${dHead(judul, sub)}<div class="d-body">${isi}</div>`; if (!d.open) d.showModal(); };
    tampil('Pembayaran sedang diproses', `Nomor pesanan ${esc(orderId)}`, '<p class="small">Kami menunggu konfirmasi dari Duitku, biasanya kurang dari 1 menit. Halaman ini memperbarui sendiri.</p>');
    for (let i = 0; i < 20 && d.open; i++) {
      let o = null, gagalSambung = false;
      try { o = await cloud.db.pesananPro(orderId); } catch (e) { gagalSambung = e.status === 0; }
      if (o && o.status === 'lunas') {
        await loadAccount();
        const p = account.profile;
        track('bayar-lunas');
        tampil('Pro aktif', p && p.pro_until ? `Sampai ${tgl(p.pro_until)}` : '', '<p class="small">Terima kasih. Semua fitur Pro sudah terbuka di akun ini.</p><button class="btn primary" type="button" data-close>Mulai pakai</button>');
        return;
      }
      if (o && (o.status === 'gagal' || o.status === 'kedaluwarsa')) {
        tampil('Pembayaran belum berhasil', o.status === 'kedaluwarsa' ? 'Batas waktu pembayaran sudah lewat' : 'Pembayaran dibatalkan atau gagal', '<p class="small">Tidak ada biaya yang ditagihkan untuk pesanan ini. Anda bisa mencoba lagi.</p><button class="btn primary" type="button" data-upgrade>Coba bayar lagi</button>');
        return;
      }
      if (!o && !gagalSambung && i >= 2) { tampil('Pesanan tidak ditemukan', '', `<p class="small">Pesanan ini tidak ada di akun yang sedang masuk. Bila Anda sudah membayar, hubungi ${kontak} dengan nomor pesanan <b>${esc(orderId)}</b>.</p>`); return; }
      await new Promise((r) => setTimeout(r, 3000));
    }
    if (d.open) tampil('Konfirmasi belum diterima', `Nomor pesanan ${esc(orderId)}`, `<p class="small">Bila Anda sudah membayar, Pro aktif otomatis begitu konfirmasi dari Duitku kami terima. Bila dalam 1×24 jam Pro belum aktif, hubungi ${kontak} dengan nomor pesanan di atas.</p><button class="btn" type="button" data-cek-bayar="${esc(orderId)}">Cek lagi</button>`);
  }
  async function openUpgrade() {
    track('buka-upgrade');
    const d = dlg();
    const p = account.profile;
    let bayar = null;
    if (cloud.enabled && account.user && !demo) { try { bayar = await cloud.db.statusPembayaran(); } catch (e) { /* belum dimigrasi / offline: alur lama */ } }
    if (bayar && bayar.boleh_beli && Number(bayar.harga) > 0) { dialogBeli(d, bayar); if (!d.open) d.showModal(); return; }
    let pending = null;
    if (account.user && !isPro()) { try { pending = (await cloud.db.myRequests()).find((x) => x.status === 'baru' || x.status === 'diproses'); } catch (e) { /* abaikan */ } }
    if (!demo && !proSendiri() && betaGratis()) {
      // Masa beta gratis: semua fitur terbuka; pembelian belum dibuka. Harga khusus hanya untuk yang membuat akun.
      const harga = esc(C.hargaPenggunaAwal || 'Rp99.000');
      d.innerHTML = `${dHead('Masa beta gratis', `Semua fitur Pro gratis sampai ${tgl(betaGratis())}`)}
        <div class="d-body"><ul class="benefits"><li>Laporan PDF dengan nama dan logo toko</li><li>Analisis semua produk dan saran harga</li><li>Semua temuan, ekspor Excel, riwayat tanpa batas</li></ul>
        <p class="note-box">Yang membuat akun selama masa beta mendapat <b>harga khusus ${harga} untuk tahun pertama</b>, berlaku bila membeli dalam 30 hari sejak pembelian Pro dibuka. Setelah masa beta, fitur Pro kembali hanya untuk akun Pro; riwayat yang sudah tersimpan tidak dihapus.</p>
        ${cloud.enabled && !account.user ? '<a class="btn primary" href="akun.html?mode=daftar&next=dashboard.html">Daftar gratis</a>' : ''}</div>`;
    } else if (isPro() && !demo) {
      d.innerHTML = `${dHead('Pro aktif', proAkun(p) ? `Sampai ${tgl(p.pro_until)}` : license.ok ? `Kode atas nama ${esc(license.name || '-')}${license.exp ? `, sampai ${tgl(license.exp)}` : ''}` : '')}
        <div class="d-body"><ul class="benefits"><li>Laporan PDF dengan nama dan logo toko</li><li>Analisis semua produk dan saran harga</li><li>Semua temuan, ekspor Excel, riwayat tanpa batas</li></ul>
        ${license.ok ? '<button class="btn quiet" type="button" id="code-remove">Hapus kode dari browser ini</button>' : ''}</div>`;
    } else {
      const codeBlock = `<details><summary class="small" style="cursor:pointer;font-weight:650">Punya kode akses?</summary><div style="display:grid;gap:8px;margin-top:10px">
        <textarea class="plain code" id="code-input" placeholder="Tempel kode yang diawali CP1." spellcheck="false"></textarea><span class="tiny" id="code-msg">${license.error ? `<span class="bad">${esc(license.error)}</span>` : ''}</span>
        <button class="btn" type="button" id="code-apply">Aktifkan kode</button></div></details>`;
      let action;
      // P0 rilis: pembayaran Pro baru bisa diselesaikan bila kontak WhatsApp sudah diisi di config.js. Selama kosong,
      // tombol yang mengarah ke pembayaran tidak ditampilkan (kode alurnya tetap ada; otomatis aktif setelah diisi).
      const SOON = '<p class="note-box"><span class="badge">Segera hadir</span> Pembayaran Pro sedang kami siapkan. Semua fitur gratis tetap bisa Anda pakai. Bila sudah punya kode akses, aktifkan di bawah.</p>';
      if (!PAY_READY) action = pending ? `<p class="note-box">Permintaan <b>${pending.plan === 'pro_tahunan' ? 'Pro tahunan' : 'Pro bulanan'}</b> tercatat ${tgl(pending.created_at)}. Pro aktif setelah pembayaran dikonfirmasi.</p>${SOON}` : SOON;
      else if (pending) action = `<p class="note-box">Permintaan <b>${pending.plan === 'pro_tahunan' ? 'Pro tahunan' : 'Pro bulanan'}</b> tercatat ${tgl(pending.created_at)} dan sedang diproses. Pro aktif setelah pembayaran dikonfirmasi.</p>
        ${C.whatsapp ? `<a class="btn primary" href="${esc(waLink(`${C.waMessage} Email akun: ${account.user.email}. Paket: ${pending.plan === 'pro_tahunan' ? 'Pro tahunan' : 'Pro bulanan'}.`))}" target="_blank" rel="noopener">Kirim bukti bayar lewat WhatsApp</a>` : ''}`;
      else if (cloud.enabled && !account.user) action = '<a class="btn primary" href="akun.html?mode=daftar&next=dashboard.html%23upgrade">Daftar atau masuk untuk berlangganan</a>';
      else if (cloud.enabled) action = '<button class="btn primary" type="button" id="req-upgrade">Lanjut ke pembayaran</button><p class="tiny faint">Kami catat permintaan Anda, lalu Anda membayar lewat transfer atau QRIS melalui WhatsApp. Pro aktif di akun ini setelah dikonfirmasi.</p>';
      else action = C.whatsapp ? `<a class="btn primary" href="${esc(waLink(C.waMessage))}" target="_blank" rel="noopener" data-track="beli-wa">Pesan lewat WhatsApp</a>` : '<p class="small warn">Kontak pembelian belum diatur.</p>';
      d.innerHTML = `${dHead('Cek Untung Pro', 'Untuk keputusan harga dan produk yang berbasis angka.')}
        <div class="d-body"><ul class="benefits"><li>Laporan PDF siap kirim, dengan nama dan logo toko</li><li>Semua produk dengan status rugi, tipis, atau sehat</li><li>Harga impas dan harga target per produk</li><li>Semua temuan, ekspor Excel, riwayat tanpa batas</li></ul>
        ${pending || !PAY_READY ? '' : `<div class="plans">${PLANS().map(([k, l, pr], i) => `<label class="plan-opt"><input type="radio" name="plan" value="${k}" ${i === 0 ? 'checked' : ''}><span><b>${l}</b></span><span class="p">${esc(pr)}</span></label>`).join('')}</div>`}
        ${action}${codeBlock}</div>`;
    }
    if (!d.open) d.showModal();
  }
  async function saveHistory() {
    if (!last) return;
    if (!cloud.enabled) { toast('Fitur akun belum aktif. Gunakan Laporan PDF atau Excel untuk menyimpan hasil.'); return; }
    if (!account.user) { location.href = 'akun.html?mode=daftar&next=dashboard.html%23riwayat'; return; }
    if (demo) { toast('Data contoh tidak disimpan. Unggah laporan Anda dulu.'); return; }
    if (!account.reports) { try { account.reports = await cloud.db.listReports(); } catch (e) { account.reports = []; } }
    if (!isPro() && account.reports.length >= FREE_HIST) { toast(`Akun gratis menyimpan ${FREE_HIST} riwayat. Hapus yang lama atau upgrade ke Pro.`); openUpgrade(); return; }
    const r = last.r;
    const def = `${prof().store ? `${prof().store}, ` : ''}${r.first.slice(0, 7) === r.last.slice(0, 7) ? monthLong(r.first.slice(0, 7)) : `${monthLabel(r.first.slice(0, 7))} sampai ${monthLabel(r.last.slice(0, 7))}`}`;
    const d = dlg();
    d.innerHTML = `${dHead('Simpan ke riwayat', 'Yang disimpan hanya ringkasan angka, bukan data pesanan atau pembeli.')}
      <div class="d-body"><div class="field"><label for="hist-title">Nama</label><input class="plain" id="hist-title" value="${esc(def)}"></div><button class="btn primary" type="button" id="hist-confirm">Simpan</button></div>`;
    if (!d.open) d.showModal();
  }

  /* ================= 7. ekspor & laporan ================= */
  function exportXlsx() {
    if (!last) return;
    if (perluAkun('riwayat')) { go('riwayat'); return; }
    if (!boleh('excel')) { openUpgrade(); return; }
    const { r } = last;
    const R = (v) => (ok(v) ? Math.round(v) : '');
    const plats = ['shopee', 'tiktok'].filter((k) => r.has[k]);
    // HPP yang belum diketahui ditulis sebagai teks, bukan 0 (status dari engine; 0 hanya bila HPP memang 0).
    const UNK = 'Belum diketahui';
    const st = r.statusHpp || { total: r.ready ? 'lengkap' : 'tidak_diketahui' };
    const known = (k) => st[k] !== 'tidak_diketahui';
    const RH = (k, v) => (known(k) && ok(v) ? Math.round(v) : UNK);
    const wb = XLSX.utils.book_new();
    const held = CekReport.peringatanTotal(r);   // P11/P13: total belum lengkap (ditahan) / perlu diverifikasi (ambigu)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Cek Untung', prof().store || ''], ['Periode data', `${r.first} s.d. ${r.last}`],
      ...[held.ditahan, held.ambigu].filter((x) => x.n).map((x) => ['Status total', x.teks]), [], ['Komponen', ...plats.map((k) => PNAME[k]), 'Total'],
      ['Pesanan terjual', ...plats.map((k) => r[k].orders), r.orders], ['Penjualan', ...plats.map((k) => R(r[k].sales)), R(r.totalSales)],
      ['Potongan marketplace', ...plats.map((k) => R(r[k].feeTotal)), R(r.totalFees)], ['Dana diterima', ...plats.map((k) => R(r[k].received)), R(r.totalReceived)],
      ['Modal', ...plats.map((k) => RH(k, -r[k].modal)), RH('total', -r.totalModal)], ['Packing', ...plats.map((k) => RH(k, -r[k].knownPacking)), RH('total', -r.knownPacking)],
      ...(r.ready && Math.abs(r.kepastian.cakupan.dikeluarkan.danaDiterima) >= 1 ? [['Dana dari pesanan tanpa modal (tidak dihitung)', ...plats.map((k) => R(-r.kepastian.cakupan.perMarketplace[k].dikeluarkan.danaDiterima)), R(-r.kepastian.cakupan.dikeluarkan.danaDiterima)]] : []),
      ['Retur tidak kembali', ...plats.map(() => ''), R(-r.lostCertain)],
      ...(r.kepastian.risikoBarang.kerugianTanpaNilai ? [['Kasus retur tidak kembali tanpa nilai (belum dikurangkan)', ...plats.map(() => ''), r.kepastian.risikoBarang.kerugianTanpaNilai]] : []),
      ['Laba setelah modal', ...plats.map((k) => RH(k, r[k].margin)), RH('total', r.totalMargin)],
      ['Biaya operasional', ...plats.map(() => ''), R(-r.opex)], [CekReport.opexTampil(r).bersama ? CekReport.opexTampil(r).label : 'Laba dari data tersedia (setelah biaya operasional)', ...plats.map(() => ''), R(r.netProfit)],
      ...(CekReport.opexTampil(r).catatan ? [['Catatan biaya operasional', ...plats.map(() => ''), CekReport.opexTampil(r).catatan]] : []),
      ['Porsi penjualan dengan modal diketahui (%)', ...plats.map((k) => +(r[k].coverage * 100).toFixed(1)), +(r.coverage * 100).toFixed(1)]]), 'Ringkasan');
    // Laba bulanan: "Belum diketahui" bila bulan itu tanpa penjualan bermodal; kosong bila tanpa transaksi (bukan 0).
    const STATUS_BLN = { tidak_diketahui: 'Belum diketahui', sebagian: 'Modal sebagian', lengkap: 'Modal lengkap', kosong: 'Tidak ada transaksi' };
    const RM = (t, v) => (!r.ready || mStat(t) === 'kosong' ? '' : mKnown(t) ? R(v) : UNK);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Bulan pesanan', 'Pesanan', 'Penjualan', 'Potongan', 'Dana diterima', 'Laba setelah modal', 'Laba dari data tersedia', 'Status modal', ...plats.flatMap((k) => [`Penjualan ${PNAME[k]}`, `Laba setelah modal ${PNAME[k]}`])],
      ...r.months.map((m) => [m.month, m.total.orders, R(m.total.sales), R(m.total.fees), R(m.total.received), RM(m.total, m.total.margin), RM(m.total, m.total.net), STATUS_BLN[mStat(m.total)] || '',
        ...plats.flatMap((k) => [R(m[k].sales), RM(m[k], m[k].margin)])])]), 'Per bulan');
    if (r.products.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Platform', 'Kode', 'Produk', 'Terjual', 'Penjualan', 'Dana diterima', 'Modal', 'Laba', 'Margin %', 'Modal per unit', 'Harga rata-rata', 'Harga impas', 'Harga target', 'Status'],
      ...[...r.products].sort((a, b) => (ok(b.margin) ? b.margin : -1e15) - (ok(a.margin) ? a.margin : -1e15)).map((p) => [PNAME[p.platform], catKey(p), p.name, p.qtyKnown ? Math.round(p.qty) : '', R(p.sales), R(p.received), p.modalKnown ? R(p.modal) : UNK, p.modalKnown && ok(p.margin) ? R(p.margin) : UNK, ok(p.pct) ? +(p.pct * 100).toFixed(1) : '', R(p.unitCost), R(p.avgPrice), R(p.breakEven), R(p.targetPrice), p.health])]), 'Produk');
    if (r.insights.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Tingkat', 'Temuan', 'Rincian', 'Saran'], ...r.insights.map((i) => [i.level, i.title, i.detail, i.action])]), 'Temuan');
    if (r.cases.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Platform', 'No. pesanan', 'Produk', 'Kategori', 'Alasan', 'Resi retur', 'Nilai refund', 'Perkiraan modal', 'Status barang'],
      ...r.cases.map((c) => [PNAME[c.platform], c.orderId, c.product, Engine.CAT_LABEL[c.cat], c.reason, c.resi, R(c.amount), R(c.estModal), c.needsCheck ? c.state : 'tidak perlu'])]), 'Retur');
    XLSX.writeFile(wb, `cek-untung-${(prof().store || 'toko').replace(/[^\w-]+/g, '-')}-${r.first || ''}-${r.last || ''}.xlsx`);
    track('unduh-excel');
  }
  function buildReport() {
    if (!last) return false;
    $('#report').innerHTML = CekReport.html(last.r, { settings: last.st, profile: prof(), demo, filter: { ...view }, brand: C.brand || 'Cek Untung' });
    return true;
  }
  function openReport() {
    if (!last) return;
    if (perluAkun('riwayat')) { go('riwayat'); return; }
    if (!boleh('pdf')) { openUpgrade(); return; }
    buildReport();
    const old = document.title;
    const db = last.r.dasarBulan || {};
    document.title = `Laporan Profit ${prof().store || 'Toko'} ${db.jenis === 'bulan_pesanan' ? `Pesanan ${db.dari === db.sampai ? db.dari : `${db.dari} sd ${db.sampai}`}` : `${last.r.first} sd ${last.r.last}`}`;
    const restore = () => { document.title = old; window.removeEventListener('afterprint', restore); };
    window.addEventListener('afterprint', restore);
    track(demo ? 'pdf-contoh' : 'unduh-pdf');
    if (!demo) markDone('pdf');
    toast('Pilih "Simpan sebagai PDF" di jendela cetak.');
    setTimeout(() => window.print(), 50);
  }

  /* ================= 8. event & mulai ================= */
  document.addEventListener('input', (e) => {
    if (e.target.id === 'fb-pesan') { const c = $('#fb-count'); if (c) c.textContent = num(e.target.value.length); const m = $('#fb-msg'); if (m && m.classList.contains('bad') && e.target.value.trim().length >= 5) { m.textContent = ''; m.className = 'small'; } return; }
    const t = e.target, id = t.id || '', v = t.value;
    if (id === 'q') { view.q = v; renderProducts(); return; }
    if (id === 'cost-q') { view.costQ = v; renderCostTable(); return; }
    if (id === 'ct-q') { catat.q = v; const h = $('#ct-hasil'); if (h) h.innerHTML = catatHasil(); return; }
    if (t.dataset.ctHarga !== undefined) {
      catat.harga[t.dataset.ctHarga] = v; const p = produkDari(t.dataset.ctHarga);
      const b = $(`#ct-b-${CSS.escape(t.dataset.ctHarga)}`); if (b && p) b.innerHTML = teksBanding(p);
      const k = $('#ct-kaki'); if (k) k.innerHTML = catatKaki(); return;
    }
    if (t.dataset.ctJml !== undefined) { catat.jml[t.dataset.ctJml] = v; return; }
    if (id.startsWith('sim-')) { sim[id.slice(4)] = v === '' ? null : +v; renderSimOut(); return; }
    if (id.startsWith('pj-mp-') || id.startsWith('pj-ln-')) {
      const i = +id.slice(6); pajak.bulan[i][id.startsWith('pj-mp-') ? 'marketplace' : 'lain'] = v === '' ? null : +v;
      if (id.startsWith('pj-mp-')) pajak.bulan[i].sumber = null;   // diubah pengguna → isian, bukan lagi dari laporan
      renderPajakOut(); return;
    }
    if (id === 'pj-aktual') { pajak.dipungutAktual = v === '' ? null : +v; renderPajakOut(); return; }
    if (id.startsWith('sr-')) {
      const map = { 'sr-nama': 'nama', 'sr-nomor': 'nomor', 'sr-alamat': 'alamat', 'sr-kota': 'kota', 'sr-tanggal': 'tanggal' };
      if (map[id]) surat[map[id]] = v; else if (id.startsWith('sr-wp-')) surat.wp[id.slice(6)] = v;
      surat.siap = false; const o = $('#sr-out'); if (o) o.innerHTML = SR_TUNGGU;
      return;
    }
    if (demo) return;
    const n = (x, lo, hi) => (x === '' ? null : Math.min(hi, Math.max(lo, +x)));
    if (id === 's-mitra' || id === 'pl-diskon' || id === 'cost-diskon') settings.mitra = n(v, 0, 99);
    else if (id === 's-packing') settings.packing = n(v, 0, 1e9);
    else if (id === 's-coret') settings.coret = Math.max(1, +v || 100);
    else if (id === 's-fallback') settings.fallbackPct = n(v, 0, 99);
    else if (id === 's-target') settings.targetMargin = n(v, 0, 80) ?? 15;
    else if (id === 's-tprofit') settings.targetProfit = n(v, 0, 1e13);
    else if (id === 's-extra') settings.extraCostPct = n(v, 0, 100);
    else if (id === 's-acuan-contoh') settings.acuanContoh = n(v, 1000, 1e10) ?? 100000;
    else if (/^h-\w+-\d+$/.test(id)) {
      const [, f, i] = id.split('-'); const h = settings.hppList[+i];
      if (!h) return;
      if (f === 'nama' || f === 'prod') h[f] = v; else h[f] = v === '' ? null : Math.max(0, +v);
      const out = $(`#h-out-${i}`); if (out) out.textContent = fmt(Engine.hpp(h));
      save();
      return;
    }
    else if (id.startsWith('p-')) { const [, f, i] = id.split('-'); const p = settings.periods[+i]; if (f === 'start') p.start = v; else p[f] = +v || 0; }
    else if (id.startsWith('pm-')) {
      const [, f, i] = id.split('-'); const x = (settings.pemasukanLain || [])[+i]; if (!x) return;
      if (f === 'label') { x.label = v; save(); return; }
      if (f === 'bulan') x.bulan = /^\d{4}-\d{2}$/.test(v) ? v : '';
      else x.amount = n(v, 0, 1e12);
    }
    else if (id.startsWith('fc-')) {
      const [, f, i] = id.split('-'); const c = settings.fixedCosts[+i]; if (!c) return;
      if (f === 'label') { c.label = v; save(); return; }
      // A.26: data lama tanpa `untuk` tetap dibaca sebagai biaya bersama; hanya nilai yang dikenal yang disimpan.
      if (f === 'untuk') { if (v === 'shopee' || v === 'tiktok') c.untuk = v; else delete c.untuk; }
      else c.amount = n(v, 0, 1e12);
    }
    else if (id === 'pf-store' || id === 'pf-owner') { profile[id === 'pf-store' ? 'store' : 'owner'] = v; saveProfile(); return; }
    else return;
    save();
    clearTimeout(render.t);
    render.t = setTimeout(() => { const a = document.activeElement && document.activeElement.id; const y = window.scrollY; render(); window.scrollTo({ top: y }); if (a && $(`#${a}`)) $(`#${a}`).focus(); }, 300);
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'ct-tgl') { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { catat.tgl = e.target.value; renderSheet(); } return; }
    if (e.target.id === 'ct-jumlah') { catat.denganJumlah = e.target.checked; renderSheet(); return; }
    const t = e.target;
    if (t.dataset.cost !== undefined || t.dataset.sampul !== undefined) { const jenis = t.dataset.sampul !== undefined ? 'sampul' : 'beli'; setProductCost(t.dataset[jenis === 'sampul' ? 'sampul' : 'cost'], t.value, jenis); const y = window.scrollY; render(); window.scrollTo({ top: y }); return; }
    if (t.dataset.case) { caseState[t.dataset.case] = t.value; store.set(KEYS.cases, caseState); render(); }
    else if (t.id === 'from' || t.dataset.filter === 'from') { view.from = t.value; render(); }
    else if (t.id === 'to' || t.dataset.filter === 'to') { view.to = t.value; render(); }
    else if (t.id === 'sort') { view.sort = t.value; renderProducts(true); }
    else if (t.id === 'pj-surat-terima') { pajak.bulanSuratDiterima = t.value === '' ? null : +t.value; renderPajakOut(); }
    else if (['pj-tahun', 'pj-rezim', 'pj-sampai'].includes(t.id)) { const k = t.id.slice(3); pajak[k] = ['tahun', 'sampai'].includes(k) ? +t.value : t.value; render(); $(`#${t.id}`)?.focus(); }
    else if (t.id === 'pj-badan') { pajak.jenis = t.value; render(); $('#pj-badan')?.focus(); }
    else if (['pj-jenis', 'pj-surat', 'pj-lain'].includes(t.name)) {
      // "Badan usaha lain" → CV/firma/PT/BUMDes sampai jenisnya dipilih; jawaban lain dipetakan apa adanya.
      if (t.name === 'pj-jenis') pajak.jenis = t.value === 'lain' ? 'badan' : t.value; else pajak[{ 'pj-surat': 'surat', 'pj-lain': 'usahaLain' }[t.name]] = t.value;
      render(); $(`#${t.name}-${t.value}`)?.focus();
    }
    else if (t.id === 'pj-syarat') { pajak.syaratFinal = t.checked; renderPajakOut(); }
    else if (t.id === 'pj-cakupan') { pajak.cakupanDikonfirmasi = t.checked; renderPajakOut(); }
    else if (t.name === 'sr-kedudukan' || t.name === 'sr-pilihan') { surat[t.name.slice(3)] = t.value; surat.siap = false; render(); document.querySelector(`[name="${t.name}"][value="${t.value}"]`)?.focus(); }
    else if (t.id === 'sr-k-seluruh' || t.id === 'sr-k-benar') { surat.konfirmasi[t.id === 'sr-k-seluruh' ? 'seluruhUsaha' : 'benar'] = t.checked; surat.siap = false; }
    else if (t.id === 'sr-tanggal') { surat.tanggal = t.value; surat.siap = false; }
    else if (t.id === 'simx-status' || t.id === 'simx-kat') { sim[t.id.slice(5)] = t.value; resetSimFee(); render(); }
    else if (t.id === 'simx-aff') { sim.afiliasi = Math.min(50, Math.max(0, +t.value || 0)); resetSimFee(); render(); }
    else if (t.dataset.simOpsi) { const k = t.dataset.simOpsi; sim.opsi = t.checked ? [...new Set([...sim.opsi, k])] : sim.opsi.filter((x) => x !== k); resetSimFee(); render(); }
    else if (t.id === 'file-input' || t.id === 'tpl-input') { addFiles(t.files); t.value = ''; }
    else if (t.id === 'pl-input' && t.files[0]) { bukaPriceList(t.files[0]); t.value = ''; }
    else if (plDraft && ['pl-sheet', 'pl-header', 'pl-kode', 'pl-nama', 'pl-variasi', 'pl-harga'].includes(t.id)) {
      if (t.id === 'pl-sheet') { plDraft.sheet = t.value; plDraft.peta = petaAwal(plDraft.sheets[t.value]); }
      else if (t.id === 'pl-header') {   // baris judul berubah → saran kolom dihitung ulang dari baris itu; jenis & format tetap
        const tk = CekPriceList.tebakKolom(plDraft.sheets[plDraft.sheet][+t.value] || []);
        plDraft.peta = { ...plDraft.peta, header: +t.value, kode: tk.kode, nama: tk.nama, variasi: tk.variasi, harga: tk.harga };
      }
      else plDraft.peta[t.id.slice(3)] = +t.value;
      renderPL(); $(`#${t.id}`)?.focus();
    }
    else if (plDraft && (t.name === 'pl-jenis' || t.name === 'pl-format')) { plDraft.peta[t.name.slice(3)] = t.value; renderPL(); $(`#${t.name}-${t.value}`)?.focus(); }
    else if (t.dataset.expect) { addFiles(t.files, t.dataset.expect); t.value = ''; }
    else if (t.id === 'pf-logo' && t.files[0]) {
      const f = t.files[0];
      if (f.size > 400000) { toast('Logo maksimal 400 KB.'); t.value = ''; return; }
      const rd = new FileReader();
      rd.onload = () => { profile.logo = rd.result; saveProfile(); render(); };
      rd.readAsDataURL(f); t.value = '';
    }
  });
  document.addEventListener('click', async (e) => {
    // Menu "Unduh" (details): tutup bila klik di luar, atau setelah memilih salah satu isinya.
    document.querySelectorAll('details.dd[open]').forEach((d) => { if (!d.contains(e.target) || e.target.closest('.dd-menu button')) d.open = false; });
    // Klik di latar lembar bawah (di luar isinya) menutup lembar.
    if (e.target.id === 'sheet') { closeSheet(); return; }
    const qb = e.target.closest('[data-info]');
    if (qb) { e.preventDefault(); showInfo(qb); return; }
    if (e.target.closest('[data-info-close]') || !e.target.closest('#info-pop')) hideInfo();
    if (e.target.closest('#info-pop')) return;
    const prow = e.target.closest('tr[data-prod]');
    if (prow && !e.target.closest('button, a, select, input')) { openProduct(prow.dataset.prod); return; }
    const t = e.target.closest('button, a[data-track]');
    if (!t) { if (account.menu && !e.target.closest('.menu')) { account.menu = false; renderAccount(); } return; }
    if (t.dataset.track) { track(t.dataset.track); return; }
    if (t.dataset.sheet) { openSheet(t.dataset.sheet); return; }
    if (t.hasAttribute('data-masukan')) { if ($('#sheet').open) closeSheet(); openMasukan(); return; }
    if (t.id === 'fb-kirim') { kirimMasukan(t); return; }
    if (t.hasAttribute('data-fb-tutup')) { tutupMasukan(); return; }
    if (t.dataset.fbJenis) { fb.jenis = t.dataset.fbJenis; renderMasukan(); const j = fbPanel().querySelector(`[data-fb-jenis="${fb.jenis}"]`); if (j) j.focus(); return; }
    if (t.dataset.prod) { openProduct(t.dataset.prod); return; }
    if (t.dataset.pfilter) { view.prodFilter = t.dataset.pfilter; view.showAll = false; renderProducts(true); return; }
    if (t.dataset.platCol) { view.platCol = t.dataset.platCol; const tb = $('.plat-table'); if (tb) { tb.className = `data plat-table show-${view.platCol}`; } document.querySelectorAll('[data-plat-col]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.platCol === view.platCol))); return; }
    if (t.dataset.simProd) {
      // Simulator diisi angka produk dari engine (harga rata-rata, modal per unit); tidak ada hitungan baru di sini.
      const p = last && last.r.products.find((x) => x.key === t.dataset.simProd);
      if (p) { sim.listPrice = ok(p.avgPrice) ? Math.round(p.avgPrice) : null; sim.disc = 0; if (ok(p.unitCost)) sim.cost = Math.round(p.unitCost); sim.src = last.r.feeModel[p.platform] ? 'laporan' : 'umum'; sim.plat = p.platform; sim.kat = null; resetSimFee(); }
      closeSheet(); go('simulator'); return;
    }
    if (t.dataset.fixModal) { const p = last && last.r.products.find((x) => x.key === t.dataset.fixModal); view.costQ = p ? p.name : ''; closeSheet(); go('data', true, 'modal'); return; }
    if (t.hasAttribute('data-sheet-close')) { closeSheet(); return; }
    if (t.id === 'sr-periksa') {
      const v = CekSurat.validasi(suratData()); surat.galat = v.galat; surat.siap = v.ok && CekSurat.tersedia(); render();
      const first = Object.keys(v.galat)[0]; const fe = first && document.querySelector('[aria-invalid="true"], .pj-err');
      if (fe) fe.scrollIntoView({ block: 'center' }); else toast(CekSurat.tersedia() ? 'Pratinjau surat siap. Periksa kembali sebelum mengunduh.' : 'Isian lengkap. Pratinjau menunggu teks resmi PMK 37/2025.');
      return;
    }
    if (t.id === 'sr-pdf') { cetakSurat(); return; }
    if (t.dataset.pjTab) { pajak.tab = t.dataset.pjTab; render(); const b = document.querySelector(`[data-pj-tab="${t.dataset.pjTab}"]`); if (b) b.focus(); return; }
    if (t.id === 'pj-isi') { isiPajakDariLaporan(); return; }
    if (t.dataset.pjKe) {
      // Satu langkah berikutnya: buka bagian terkait lalu arahkan ke isiannya.
      const ke = t.dataset.pjKe;
      if (ke === 'pj-isi') { isiPajakDariLaporan(); return; }
      if (t.dataset.pjBukaKe) { pajak.buka[t.dataset.pjBukaKe] = true; render(); }
      const el = document.getElementById(ke); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); }
      return;
    }
    if (t.dataset.mp) { view.mp = t.dataset.mp; render(); const b = document.querySelector(`[data-mp="${t.dataset.mp}"]`); if (b) b.focus(); return; }
    if (t.dataset.go) { closeSheet(); go(t.dataset.go, true, t.dataset.section); return; }
    // Tombol di lembar Filter & unduh memakai fungsi yang sama dengan menu Unduh di bilah atas.
    if (t.dataset.act) { closeSheet(); ({ pdf: openReport, export: exportXlsx, 'save-hist': saveHistory })[t.dataset.act](); return; }
    if (t.hasAttribute('data-upgrade')) { closeSheet(); account.menu = false; renderAccount(); openUpgrade(); return; }
    if (t.dataset.close !== undefined) { dlg().close(); return; }
    if (t.dataset.videoModal) { openVideoModal(t.dataset.videoModal); return; }
    if (t.id === 'acct-toggle') { account.menu = !account.menu; renderAccount(); return; }
    if (t.id === 'logout') { account.menu = false; renderAccount(); await tanyaKeluar(); return; }
    if (t.id === 'keluar-ya') { await keluar(!!($('#hapus-data') && $('#hapus-data').checked)); return; }
    if (t.id === 'code-apply') {
      busy(t, true);
      const res = await checkLicense($('#code-input').value, false);
      busy(t, false);
      if (res.ok) { dlg().close(); toast(`Pro aktif${res.name ? ` atas nama ${res.name}` : ''}.`); track('kode-aktif'); render(); }
      else $('#code-msg').innerHTML = `<span class="bad">${esc(res.reason)}</span>`;
      return;
    }
    if (t.id === 'code-remove') { store.del(KEYS.license); license = { ok: false }; dlg().close(); render(); return; }
    if (t.id === 'beli-pro') { beliPro(t); return; }
    if (t.hasAttribute('data-cek-bayar')) { cekPembayaran(t.getAttribute('data-cek-bayar'), true); return; }
    if (t.id === 'req-upgrade') {
      const plan = (document.querySelector('input[name="plan"]:checked') || {}).value || 'pro_bulanan';
      busy(t, true);
      try {
        await cloud.db.requestUpgrade(plan, '');
        track('minta-upgrade');
        if (C.whatsapp) window.open(waLink(`${C.waMessage} Email akun: ${account.user.email}. Paket: ${plan === 'pro_tahunan' ? 'Pro tahunan' : 'Pro bulanan'}.`), '_blank', 'noopener');
        openUpgrade();
      } catch (err) { toast(err.message); busy(t, false); }
      return;
    }
    if (t.id === 'hist-confirm') {
      busy(t, true);
      try {
        const r = last.r;
        const row = await cloud.db.addReport({ title: $('#hist-title').value.trim() || 'Tanpa judul', period_from: r.first || null, period_to: r.last || null, summary: snapshot(r) });
        account.reports = [row, ...(account.reports || [])];
        markDone('saved'); dlg().close(); toast('Tersimpan di riwayat.'); track('simpan-riwayat'); render();
      } catch (err) {
        toast(err.message); busy(t, false);
        // Ditolak server karena batas riwayat akun gratis (tahap 2): status lokal mungkin usang → segarkan.
        if (/BATAS_RIWAYAT/.test(String(err.body && err.body.message))) { account.reports = null; loadStatus(); }
      }
      return;
    }
    if (t.dataset.compare) { view.compare = view.compare === t.dataset.compare ? null : t.dataset.compare; $('#view').innerHTML = viewRiwayat(); return; }
    if (t.dataset.delReport) {
      if (!confirm('Hapus riwayat ini?')) return;
      try { await cloud.db.deleteReport(t.dataset.delReport); account.reports = account.reports.filter((x) => x.id !== t.dataset.delReport); toast('Riwayat dihapus.'); $('#view').innerHTML = viewRiwayat(); } catch (err) { toast(err.message); }
      return;
    }
    if (t.dataset.mode && !demo) { settings.modalMode = t.dataset.mode; save(); render(); return; }
    if (t.dataset.type && !demo) {
      const k = t.dataset.type;
      if (k === typeOf(settings) && !view.typeOpen) return;   // jenis yang sama: jangan mengatur ulang mode modal
      settings.sellerType = k;
      settings.modalMode = k === 'reseller' ? 'acuan' : 'produk';
      view.typeOpen = false; save(); render(); track(`jenis-${k}`);
      toast(`Jenis usaha: ${TYPES[k].label}. ${k === 'reseller' ? 'Isi diskon dari pemasok.' : k === 'produsen' ? 'Hitung HPP di kalkulator.' : 'Isi modal per produk.'}`);
      return;
    }
    if (t.hasAttribute('data-type-open')) { view.typeOpen = true; render(); return; }
    if (t.hasAttribute('data-type-close')) { view.typeOpen = false; render(); return; }
    if (t.dataset.simSrc) { sim.src = t.dataset.simSrc; sim.plat = null; resetSimFee(); render(); return; }
    if (t.dataset.simPlat) { sim.plat = t.dataset.simPlat; sim.kat = null; resetSimFee(); render(); return; }
    if (t.dataset.simUse) { sim.src = 'laporan'; sim.plat = t.dataset.simUse; resetSimFee(); go('simulator'); return; }
    if (t.id === 'hpp-add' && !demo) { settings.hppList = [...(settings.hppList || []), { nama: '', bahan: null, tenaga: null, overhead: null, hasil: null, kemasan: null, prod: '' }]; save(); render(); const i = settings.hppList.length - 1; const el = $(`#h-nama-${i}`); if (el) el.focus(); return; }
    if (t.dataset.hppDel !== undefined && !demo) { settings.hppList.splice(+t.dataset.hppDel, 1); save(); render(); return; }
    if (t.dataset.hppApply !== undefined && !demo) {
      const i = +t.dataset.hppApply, h = settings.hppList[i], key = ($(`#h-prod-${i}`) || {}).value;
      const v = Engine.hpp(h || {});
      if (!ok(v)) { toast('Isi biaya dan hasil jadi dulu agar HPP bisa dihitung.'); return; }
      if (!key) { toast('Pilih produk yang memakai HPP ini.'); return; }
      h.prod = key; setProductCost(key, String(Math.round(v)));
      const p = last && last.all.products.find((x) => x.key === key);
      toast(`HPP ${fmt(v)} dipakai untuk ${p ? p.name.slice(0, 40) : 'produk'}.`); track('hpp-terapkan'); render();
      return;
    }
    if (t.dataset.del !== undefined) { settings.periods.splice(+t.dataset.del, 1); save(); render(); }
    else if (t.id === 'add-period') { const p = settings.periods[settings.periods.length - 1]; settings.periods.push({ start: '', markup: p.markup, disc: p.disc }); save(); render(); }
    else if (t.dataset.fcDel !== undefined) { settings.fixedCosts.splice(+t.dataset.fcDel, 1); save(); render(); }
    else if (t.dataset.pmDel !== undefined) { settings.pemasukanLain.splice(+t.dataset.pmDel, 1); save(); render(); }
    else if (t.id === 'pm-add') { if (!settings.pemasukanLain) settings.pemasukanLain = []; const bl = (last && last.all && last.all.allMonths) || []; settings.pemasukanLain.push({ bulan: view.to || bl[bl.length - 1] || '', label: '', amount: null }); save(); render(); const i = settings.pemasukanLain.length - 1; const el = $(`#pm-label-${i}`); if (el) el.focus(); }
    else if (t.id === 'fc-add') { settings.fixedCosts.push({ label: '', amount: null }); save(); render(); const i = settings.fixedCosts.length - 1; $(`#fc-label-${i}`).focus(); }
    else if (t.id === 'pf-logo-del') { profile.logo = ''; saveProfile(); render(); }
    else if (t.id === 'tpl-download') downloadTemplate();
    else if (t.id === 'pl-template') downloadTemplatePL();
    else if (t.dataset.rw !== undefined) { view.rwKey = view.rwKey === t.dataset.rw ? null : t.dataset.rw; renderCostTable(); const pn = $('.rw-row'); if (pn) { pn.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' }); $('#rw-harga')?.focus({ preventScroll: true }); } }
    else if (t.dataset.cf) { view.costFilter = t.dataset.cf; view.costAll = false; renderCostTable(); }
    else if (t.id === 'rw-catat') bukaCatat();
    else if (t.dataset.ctTgl) { catat.tgl = t.dataset.ctTgl; renderSheet(); }
    else if (t.dataset.ctAdd) { catat.pilih.push(t.dataset.ctAdd); catat.q = ''; renderSheet(); $(`[data-ct-harga="${CSS.escape(t.dataset.ctAdd)}"]`)?.focus(); }
    else if (t.dataset.ctDel) { catat.pilih = catat.pilih.filter((k) => k !== t.dataset.ctDel); delete catat.harga[t.dataset.ctDel]; renderSheet(); }
    else if (t.id === 'ct-simpan') simpanCatat();
    else if (t.id === 'rw-tambah') tambahRiwayat(t.dataset.rwKey);
    else if (t.dataset.rwDel !== undefined) hapusRiwayat(view.rwKey, t.dataset.rwDel);
    else if (t.dataset.isi && !demo) { settings.isiModal = t.dataset.isi; save(); render(); $(`[data-isi="${t.dataset.isi}"]`)?.focus(); }
    else if (t.id === 'pl-simpan') simpanPriceList();
    else if (t.id === 'pl-batal') { plDraft = null; renderPL(); }
    else if (t.id === 'pl-hapus') hapusPriceList();
    else if (t.dataset.plPakai !== undefined) pakaiPriceList(t.dataset.plPakai);
    else if (t.id === 'cost-all') { view.costAll = !view.costAll; renderCostTable(); }
    else if (t.hasAttribute('data-demo')) { demo = true; files = []; resetView(); track('klik-demo'); go('ringkasan'); }
    else if (t.id === 'exit-demo') { demo = false; resetView(); render(); }
    else if (t.id === 'clear-btn') { files = []; demo = false; resetView(); simpanLokalNanti(); render(); }
    else if (t.dataset.rm !== undefined) { files.splice(+t.dataset.rm, 1); simpanLokalNanti(); render(); }
    else if (t.id === 'hapus-lokal') { files = []; resetView(); await hapusLokal(); render(); toast('Data laporan sudah dihapus dari perangkat ini.'); }
    else if (t.dataset.platform) { view.platform = t.dataset.platform; render(); }
    else if (t.dataset.metric) { view.metric = t.dataset.metric; render(); }
    else if (t.id === 'show-all') { view.showAll = !view.showAll; renderProducts(); }
    else if (t.id === 'only-check') { view.onlyCheck = !view.onlyCheck; render(); }
    else if (t.id === 'export') exportXlsx();
    else if (t.id === 'pdf') openReport();
    else if (t.id === 'save-hist') saveHistory();
    else if (t.id === 'wipe-btn') {
      if (!confirm('Hapus data laporan, modal produk, pengaturan, profil laporan, status retur, dan kode akses yang tersimpan di browser ini? Data di akun tidak ikut terhapus.')) return;
      Object.values(KEYS).forEach((k) => store.del(k)); store.del('cekprofit.v2');
      await hapusLokal(); files = []; resetView();
      settings = structuredClone(DEFAULTS); profile = { store: '', owner: '', logo: '' }; caseState = {}; license = { ok: false }; done = {}; priceList = null; plDraft = null;
      dasarSettings = salin(settings); dasarProfil = salin(profile);   // bukan penghapusan modal: data di akun tidak ikut terhapus
      render(); toast('Data di browser ini sudah dihapus.');
    }
  });
  // Ingat apakah "Rincian laba" sedang dibuka, agar tidak tertutup saat halaman dirender ulang (mis. ganti filter).
  // Baris produk terpilih hanya ditandai selama lacinya terbuka.
  // Dialog video: berhenti memutar (dan berhenti mengunduh) begitu ditutup.
  $('#dlg').addEventListener('close', () => { const v = $('#vid-modal'); if (v) { v.pause(); v.removeAttribute('src'); v.querySelectorAll('source').forEach((x) => x.remove()); v.load(); } dlg().classList.remove('dlg-video'); });
  $('#sheet').addEventListener('close', () => document.querySelectorAll('tr.is-selected').forEach((tr) => tr.classList.remove('is-selected')));
  // Bilah judul: garis bawah & bayangan tipis muncul setelah halaman digulir (penanda di atas halaman, bukan event scroll).
  if ('IntersectionObserver' in window && $('#top-sentinel')) new IntersectionObserver(([en]) => $('#main-top').classList.toggle('is-stuck', !en.isIntersecting)).observe($('#top-sentinel'));
  document.addEventListener('toggle', (e) => { if (!e.target.classList) return; if (e.target.classList.contains('rincian')) view.rincian = e.target.open; if (e.target.id === 'month-table') view.monthOpen = e.target.open; if (e.target.dataset && e.target.dataset.sec) view.openSec[e.target.dataset.sec] = e.target.open; if (e.target.dataset && e.target.dataset.pjBuka) pajak.buka[e.target.dataset.pjBuka] = e.target.open; }, true);
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && e.target && e.target.id === 'fb-pesan') { const k = $('#fb-kirim'); if (k && !k.disabled) kirimMasukan(k); return; }
    if (e.key !== 'Escape') return;
    if (fbPanel() && !fbPanel().hidden && fbPanel().contains(document.activeElement)) { tutupMasukan(); return; }
    hideInfo();
    document.querySelectorAll('details.dd[open]').forEach((d) => { d.open = false; d.querySelector('summary').focus(); });
  });
  window.addEventListener('scroll', () => { const pop = $('#info-pop'); if (pop && !pop.hidden && !pop.classList.contains('sheet')) hideInfo(); }, { passive: true });
  window.addEventListener('resize', hideInfo);
  window.addEventListener('popstate', () => go(location.hash.slice(1) || 'ringkasan', false));
  cloud.auth.onChange((s) => { if (!s && account.user) { account.user = null; account.profile = null; hapusLokal(); renderAccount(); loadStatus(); } });

  const params = new URLSearchParams(location.search);
  if (params.has('demo')) demo = true;
  const hash = location.hash.slice(1);
  viewName = VIEWS.some((v) => v[0] === hash) ? hash : (demo ? 'ringkasan' : 'data');
  render();
  const savedCode = store.get(KEYS.license, '');
  if (savedCode) checkLicense(savedCode, true).then(render);
  try { if (sessionStorage.getItem('cekprofit.keluar') === 'hapus') { sessionStorage.removeItem('cekprofit.keluar'); toast('Anda sudah keluar. Data toko di browser ini sudah dihapus.'); } } catch (e) { /* abaikan */ }
  if (account.user) loadAccount(); else { loadStatus(); muatLokal(); }
  if (params.has('bayar')) cekPembayaran(String(params.get('bayar')));
  else if (hash === 'upgrade' || params.has('pro')) openUpgrade();
  if (params.has('demo') && params.has('print')) { buildReport(); document.documentElement.classList.add('print-preview'); }
  window.CekApp = { buildReport, state: () => ({ demo, files: files.length, view: viewName, license: license.ok, account: { user: !!account.user, pro: proAkun() }, server: !!serverStatus, last }) };
})();
