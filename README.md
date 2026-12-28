# JOGLO RADAR

**JOGLO RADAR** adalah direktori statis terbuka untuk menampung dan memantau jadwal event **AI, teknologi, developer, dan anime/jejepangan** di wilayah **Yogyakarta (DIY), Surakarta (Solo), dan sekitarnya** (Sleman, Bantul, Kulon Progo, Gunungkidul, Sukoharjo, Karanganyar, Klaten, Boyolali, Sragen, Wonogiri, dan Magelang).

- **Live Website**: https://piscokz.github.io/joglo-event-radar/
- **Feed Kalender (`.ics`)**: https://piscokz.github.io/joglo-event-radar/data/events.ics
- **Feed RSS**: https://piscokz.github.io/joglo-event-radar/data/feed.xml
- **Data Mentah JSON**: https://piscokz.github.io/joglo-event-radar/data/events.json

## Fitur Utama

- Pencarian instan, filter **topik** (`AI & Riset`, `Teknologi & Dev`, `Anime & Jejepangan`), filter **area** (`Yogyakarta`, `Solo / Surakarta`, `Sekitarnya`), filter **Gratis saja**, serta tab **Mendatang / Dipantau (TBA) / Arsip / Tersimpan**.
- Tampilan ganda: **Kartu** dan **Tabel Ringkas** dengan state tersinkronisasi ke URL (`?cat=anime&area=sekitar&view=table`).
- Modal detail acara lengkap dengan ekspor **Google Calendar**, unduh **`.ics`** per event, **Peta Lokasi**, salin tautan deep-link, dan bookmark lokal di peramban.
- Mode **Terang / Gelap** adaptif mengikuti preferensi sistem dengan override manual.
- Tanpa build framework atau dependensi runtime eksternal (HTML5 semantik, Vanilla CSS `@layer`, ES Modules, Node.js 22+).

## Struktur Repositori

```text
├── index.html                           # Halaman utama (semantik & aksesibel)
├── favicon.svg                          # Ikon situs
├── .nojekyll                            # Nonaktifkan Jekyll di GitHub Pages
├── assets/joglo-radar-hero.jpg          # Ilustrasi editorial Tugu Jogja & Pendopo Solo
├── styles/main.css                      # Sistem desain warm-paper + light-dark()
├── js/app.js                            # Filter, pengurutan, modal, ICS, bookmark
├── data/
│   ├── events.json                      # Sumber kebenaran daftar event terverifikasi
│   ├── meta.json                        # Ringkasan jumlah, waktu cek WIB & changelog
│   ├── events.ics                       # Feed kalender RFC 5545 otomatis
│   └── feed.xml                         # Feed RSS 2.0 otomatis
├── scripts/sync-events.mjs              # Scraper ringan, validator skema & generator feed
├── test/sync.test.mjs                   # Pengujian otomatis node:test
└── .github/
    ├── workflows/weekly-update.yml      # Cron mingguan (Jumat 15:00 WIB) + auto-push
    ├── workflows/deploy-pages.yml       # Deploy otomatis ke GitHub Pages
    └── ISSUE_TEMPLATE/usulkan-event.yml # Formulir usulan event komunitas
```

## Skema Pembaruan Otomatis Mingguan (Hybrid)

1. **GitHub Actions Cron** ([`weekly-update.yml`](.github/workflows/weekly-update.yml)): berjalan otomatis setiap **Jumat pukul 15:00 WIB** (`0 8 * * 5` UTC) untuk mengarsipkan event yang sudah lewat tanggalnya, mengecek feed publik (RuangCosplay, GDG Jogja & kampus, Inixindo Jogja, Seminar UDB Surakarta), memvalidasi skema JSON, memperbarui `meta.json` / `events.ics` / `feed.xml`, lalu melakukan *commit & push* otomatis ke `main`.
2. **Kurasi Riset Web Mingguan**: setiap **Jumat pukul 16:00 WIB**, tugas terjadwal Antigravity melakukan pencarian & verifikasi sumber primer lintas portal kampus, komunitas tech, dan jadwal jejepangan DIY–Solo Raya, lalu melakukan *push* otomatis ke `main`.
3. **Auto-Deploy GitHub Pages** ([`deploy-pages.yml`](.github/workflows/deploy-pages.yml)): terpicu otomatis setiap kali ada *push* baru ke `main` maupun setelah `Weekly Event Auto-Update` selesai sukses.

## Menjalankan & Menguji Secara Lokal

Prasyarat: **Node.js 22+**.

```bash
# Regenerasi meta.json, events.ics, dan feed.xml tanpa scraping jaringan
npm run build-feeds

# Validasi skema data/events.json
npm run validate

# Jalankan unit test
npm test

# Sinkronisasi feed publik + validasi (opsional)
npm run sync

# Pratinjau lokal
python3 -m http.server 8765
```

## Usulkan Event

Kunjungi tab **Issues → Usulkan Event Baru** atau tekan tombol **Usulkan Event** di bagian kanan atas website.
