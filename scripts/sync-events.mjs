import { readFile, writeFile, access } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SITE_URL = 'https://piscokz.github.io/joglo-event-radar/';
export const VALID_CATEGORIES = new Set(['ai', 'tech', 'anime']);
export const VALID_REGIONS = new Set(['jogja', 'solo', 'sekitar']);
export const VALID_STATUSES = new Set(['upcoming', 'tba', 'past']);

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const EVENTS_PATH = resolve(ROOT_DIR, 'data/events.json');
const META_PATH = resolve(ROOT_DIR, 'data/meta.json');
const ICS_PATH = resolve(ROOT_DIR, 'data/events.ics');
const RSS_PATH = resolve(ROOT_DIR, 'data/feed.xml');

const MONTH_MAP = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, ags: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

export const REGION_KEYWORDS = {
  sekitar: [
    'sleman', 'bantul', 'kulon progo', 'gunungkidul', 'gunung kidul',
    'depok', 'banguntapan', 'mlati', 'kaliurang', 'jec', 'jogja expo center',
    'sukoharjo', 'kartasura', 'karanganyar', 'colomadu', 'klaten',
    'boyolali', 'sragen', 'wonogiri', 'magelang', 'solo raya', 'pabelan',
  ],
  solo: ['surakarta', 'kota solo', 'solo'],
  jogja: ['yogyakarta', 'jogjakarta', 'jogja'],
};

const NON_LOCAL_EXCLUSIONS = [
  'jakarta', 'bandung', 'surabaya', 'bekasi', 'depok, jawa barat',
  'tangerang', 'bogor', 'banjarmasin', 'sidoarjo', 'sukabumi',
  'makassar', 'medan', 'bali', 'denpasar', 'malang', 'semarang',
  'simatupang', 'ice bsd',
];

export function getTodayWib(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function formatWibTimestamp(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}:00+07:00`;
}

export function isValidIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysIso(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yr = String(dt.getUTCFullYear()).padStart(4, '0');
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const da = String(dt.getUTCDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

export function isSafeHttpsUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return false;
  try {
    const u = new URL(value);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeTitle(title) {
  return String(title ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugify(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

export function computeStatus(event, todayWib = getTodayWib()) {
  if (event.isTba || !event.startDate) {
    return 'tba';
  }
  const endDate = event.endDate || event.startDate;
  return endDate < todayWib ? 'past' : 'upcoming';
}

export function classifyRegion(text) {
  const hay = String(text ?? '').toLowerCase();
  if (!hay.trim()) return null;

  // Reject clear out-of-region markers unless Jogja/Solo appears explicitly alongside.
  const hasJogjaOrSolo = /\b(yogyakarta|jogjakarta|jogja|surakarta|solo raya|kota solo|sleman|bantul|kulon progo|gunungkidul|sukoharjo|karanganyar|klaten|boyolali|sragen|wonogiri|magelang)\b/.test(hay);
  if (!hasJogjaOrSolo) return null;

  // Guard against false positives like "Solo Travel" or "Depok, Jawa Barat".
  if (hay.includes('jawa barat') && !/(yogyakarta|jogja|surakarta|sleman|bantul)/.test(hay)) {
    return null;
  }
  if (NON_LOCAL_EXCLUSIONS.some((city) => hay.includes(city)) && !/(yogyakarta|jogja|surakarta|sleman|bantul|karanganyar|sukoharjo)/.test(hay)) {
    return null;
  }

  for (const kw of REGION_KEYWORDS.sekitar) {
    if (hay.includes(kw)) {
      if (kw === 'depok' && !/(sleman|yogyakarta|jogja|babarsari)/.test(hay)) continue;
      return 'sekitar';
    }
  }
  for (const kw of REGION_KEYWORDS.solo) {
    if (new RegExp(`\\b${kw}\\b`).test(hay)) return 'solo';
  }
  for (const kw of REGION_KEYWORDS.jogja) {
    if (hay.includes(kw)) return 'jogja';
  }
  return null;
}

export function classifyCategory(text) {
  const hay = String(text ?? '').toLowerCase();
  if (/\b(anime|cosplay|coswalk|matsuri|jejepangan|wibu|manga|comic|comipara|ichipop|doujin|anisong|otaku|pop culture)\b/.test(hay)) {
    return 'anime';
  }
  if (/\b(artificial intelligence|generative ai|agentic ai|machine learning|deep learning|llm|nlp|computer vision|data mining|data science|data analytics|kecerdasan buatan|\bai\b)\b/.test(hay)) {
    return 'ai';
  }
  return 'tech';
}

export function sortEvents(events) {
  const groupRank = { upcoming: 0, tba: 1, past: 2 };
  return events.toSorted((a, b) => {
    const ga = groupRank[a.status] ?? 3;
    const gb = groupRank[b.status] ?? 3;
    if (ga !== gb) return ga - gb;
    if (a.status === 'upcoming') {
      const cmp = (a.startDate || '').localeCompare(b.startDate || '');
      return cmp !== 0 ? cmp : a.title.localeCompare(b.title, 'id');
    }
    if (a.status === 'past') {
      const cmp = (b.startDate || '').localeCompare(a.startDate || '');
      return cmp !== 0 ? cmp : a.title.localeCompare(b.title, 'id');
    }
    return a.title.localeCompare(b.title, 'id');
  });
}

function makeDedupKey(ev) {
  return `${normalizeTitle(ev.title)}|${ev.startDate || 'tba'}`;
}

function canonicalUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    u.hash = '';
    const pathname = u.pathname.replace(/\/+$/, '');
    return `${u.origin}${pathname}${u.search}`.toLowerCase();
  } catch {
    return String(url).trim().toLowerCase();
  }
}

export function deduplicateAndMerge(existingEvents, incomingEvents, todayWib = getTodayWib()) {
  const merged = existingEvents.map((ev) => ({
    ...structuredClone(ev),
    status: computeStatus(ev, todayWib),
  }));

  const byId = new Map(merged.map((ev, i) => [ev.id, i]));
  const byTitleDate = new Map(merged.map((ev, i) => [makeDedupKey(ev), i]));
  const byUrl = new Map();
  merged.forEach((ev, i) => {
    const u = canonicalUrl(ev.sourceUrl);
    // Avoid collapsing distinct directory listing events that share an aggregator page URL.
    if (u && !isAggregatorUrl(u)) byUrl.set(u, i);
  });

  let added = 0;
  let updated = 0;

  for (const raw of incomingEvents) {
    if (!raw || !raw.title) continue;
    const candidate = {
      ...structuredClone(raw),
      id: raw.id || `${slugify(raw.title)}-${raw.startDate || 'tba'}`,
      status: computeStatus(raw, todayWib),
    };
    const titleDateKey = makeDedupKey(candidate);
    const urlKey = canonicalUrl(candidate.sourceUrl);

    let matchIdx = byId.has(candidate.id)
      ? byId.get(candidate.id)
      : byTitleDate.has(titleDateKey)
        ? byTitleDate.get(titleDateKey)
        : (urlKey && !isAggregatorUrl(urlKey) && byUrl.has(urlKey))
          ? byUrl.get(urlKey)
          : -1;

    if (matchIdx >= 0) {
      const current = merged[matchIdx];
      let changed = false;
      const fields = ['endDate', 'time', 'venue', 'price', 'summary', 'registrationUrl', 'organizer'];
      for (const f of fields) {
        if (candidate[f] && candidate[f] !== 'TBA' && (!current[f] || current[f] === 'TBA')) {
          current[f] = candidate[f];
          changed = true;
        }
      }
      if (candidate.startDate && current.isTba) {
        current.startDate = candidate.startDate;
        current.endDate = candidate.endDate || candidate.startDate;
        current.isTba = false;
        current.status = computeStatus(current, todayWib);
        changed = true;
      }
      if (changed) {
        current.updatedAt = todayWib;
        updated += 1;
      }
    } else {
      let uniqueId = candidate.id;
      let suffix = 2;
      while (byId.has(uniqueId)) {
        uniqueId = `${candidate.id}-${suffix}`;
        suffix += 1;
      }
      candidate.id = uniqueId;
      candidate.foundAt = candidate.foundAt || todayWib;
      candidate.updatedAt = candidate.updatedAt || todayWib;
      const idx = merged.length;
      merged.push(candidate);
      byId.set(uniqueId, idx);
      byTitleDate.set(titleDateKey, idx);
      if (urlKey && !isAggregatorUrl(urlKey)) byUrl.set(urlKey, idx);
      added += 1;
    }
  }

  return {
    events: sortEvents(merged),
    added,
    updated,
  };
}

function isAggregatorUrl(url) {
  return (
    url.includes('allconferencealert.com/yogyakarta/artificial-intelligence') ||
    url.endsWith('/news') ||
    url.endsWith('/jadwal-uiiacademy') ||
    url.endsWith('seminar.udb.ac.id')
  );
}

export function validateDataset(dataset) {
  const errors = [];
  if (!dataset || typeof dataset !== 'object') {
    return { valid: false, errors: ['Dataset root harus berupa objek JSON.'] };
  }
  if (!Array.isArray(dataset.events)) {
    return { valid: false, errors: ['Field "events" harus berupa array.'] };
  }
  const seenIds = new Set();
  dataset.events.forEach((ev, index) => {
    const label = `events[${index}] (${ev?.id || ev?.title || 'tanpa-id'})`;
    if (!ev || typeof ev !== 'object') {
      errors.push(`${label}: item bukan objek.`);
      return;
    }
    if (!ev.id || typeof ev.id !== 'string' || !/^[a-z0-9-]+$/.test(ev.id)) {
      errors.push(`${label}: id tidak valid.`);
    } else if (seenIds.has(ev.id)) {
      errors.push(`${label}: id duplikat "${ev.id}".`);
    } else {
      seenIds.add(ev.id);
    }
    if (!ev.title || typeof ev.title !== 'string' || ev.title.trim().length < 3) {
      errors.push(`${label}: title wajib diisi.`);
    }
    if (!VALID_CATEGORIES.has(ev.category)) {
      errors.push(`${label}: category "${ev.category}" harus salah satu dari ai, tech, anime.`);
    }
    if (!VALID_REGIONS.has(ev.region)) {
      errors.push(`${label}: region "${ev.region}" harus salah satu dari jogja, solo, sekitar.`);
    }
    if (!VALID_STATUSES.has(ev.status)) {
      errors.push(`${label}: status "${ev.status}" tidak valid.`);
    }
    if (ev.isTba) {
      if (ev.startDate !== null) {
        errors.push(`${label}: event TBA harus memiliki startDate null.`);
      }
    } else {
      if (!isValidIsoDate(ev.startDate)) {
        errors.push(`${label}: startDate "${ev.startDate}" bukan YYYY-MM-DD valid.`);
      }
      if (ev.endDate && !isValidIsoDate(ev.endDate)) {
        errors.push(`${label}: endDate "${ev.endDate}" bukan YYYY-MM-DD valid.`);
      }
      if (isValidIsoDate(ev.startDate) && isValidIsoDate(ev.endDate) && ev.endDate < ev.startDate) {
        errors.push(`${label}: endDate mendahului startDate.`);
      }
    }
    if (!isSafeHttpsUrl(ev.sourceUrl)) {
      errors.push(`${label}: sourceUrl harus URL https:// yang valid.`);
    }
    if (ev.registrationUrl && !isSafeHttpsUrl(ev.registrationUrl)) {
      errors.push(`${label}: registrationUrl harus URL https:// yang valid.`);
    }
  });
  return { valid: errors.length === 0, errors };
}

export function escapeIcs(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDate(isoDate) {
  return isoDate.replace(/-/g, '');
}

function toIcsTimestamp(date = new Date()) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildIcs(events, now = new Date()) {
  const stamp = toIcsTimestamp(now);
  const upcoming = events.filter((ev) => ev.status === 'upcoming' && isValidIsoDate(ev.startDate));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JOGLO RADAR//Event AI Teknologi Anime Jogja-Solo//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:JOGLO RADAR — Event AI, Teknologi & Anime',
    'X-WR-TIMEZONE:Asia/Jakarta',
    'X-WR-CALDESC:Jadwal event AI, teknologi, dan anime di Yogyakarta, Solo, dan sekitarnya.',
  ];

  for (const ev of upcoming) {
    const start = toIcsDate(ev.startDate);
    const endInclusive = isValidIsoDate(ev.endDate) ? ev.endDate : ev.startDate;
    const dtEnd = toIcsDate(addDaysIso(endInclusive, 1));
    const description = [
      ev.summary,
      `Kategori: ${ev.category.toUpperCase()} · ${ev.type}`,
      `Waktu: ${ev.time || 'TBA'}`,
      `Biaya: ${ev.price || 'TBA'}`,
      `Sumber: ${ev.sourceUrl}`,
    ].filter(Boolean).join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@joglo-event-radar.github.io`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${dtEnd}`,
      `SUMMARY:${escapeIcs(ev.title)}`,
      `LOCATION:${escapeIcs(`${ev.venue} — ${ev.city}`)}`,
      `DESCRIPTION:${escapeIcs(description)}`,
      `URL:${ev.registrationUrl || ev.sourceUrl}`,
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR', '');
  return lines.join('\r\n');
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildRss(events, now = new Date()) {
  const pubDate = now.toUTCString();
  const items = events
    .filter((ev) => ev.status !== 'past')
    .slice(0, 30)
    .map((ev) => {
      const link = `${SITE_URL}?event=${encodeURIComponent(ev.id)}`;
      const dateText = ev.isTba ? 'Tanggal TBA' : (ev.endDate && ev.endDate !== ev.startDate ? `${ev.startDate} s.d. ${ev.endDate}` : ev.startDate);
      const desc = `${dateText} · ${ev.city} · ${ev.venue} — ${ev.summary} (Biaya: ${ev.price || 'TBA'})`;
      const itemDate = isValidIsoDate(ev.updatedAt)
        ? new Date(`${ev.updatedAt}T09:00:00+07:00`).toUTCString()
        : pubDate;
      return [
        '    <item>',
        `      <title>${escapeXml(ev.title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(ev.id)}</guid>`,
        `      <category>${escapeXml(ev.category)}</category>`,
        `      <pubDate>${escapeXml(itemDate)}</pubDate>`,
        `      <description>${escapeXml(desc)}</description>`,
        '    </item>',
      ].join('\n');
    });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>JOGLO RADAR — Event AI, Teknologi &amp; Anime Jogja–Solo</title>',
    `    <link>${escapeXml(SITE_URL)}</link>`,
    `    <atom:link href="${escapeXml(`${SITE_URL}data/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    '    <description>Direktori kurasi event AI, teknologi, dan budaya pop Jepang di Yogyakarta, Surakarta (Solo), dan sekitarnya. Diperbarui setiap minggu.</description>',
    '    <language>id</language>',
    `    <lastBuildDate>${escapeXml(pubDate)}</lastBuildDate>`,
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

export function buildMeta(events, previousMeta, stats, now = new Date(), actor = 'sync-script') {
  const checkedAt = formatWibTimestamp(now);
  const byCategory = Object.groupBy(events.filter((e) => e.status === 'upcoming'), (e) => e.category);
  const counts = {
    total: events.length,
    upcoming: events.filter((e) => e.status === 'upcoming').length,
    tba: events.filter((e) => e.status === 'tba').length,
    past: events.filter((e) => e.status === 'past').length,
    aiUpcoming: (byCategory.ai ?? []).length,
    techUpcoming: (byCategory.tech ?? []).length,
    animeUpcoming: (byCategory.anime ?? []).length,
  };

  const hasContentChange =
    !previousMeta ||
    stats.added > 0 ||
    stats.updated > 0 ||
    stats.archived > 0;

  const prevLog = Array.isArray(previousMeta?.changelog) ? previousMeta.changelog : [];
  const noteParts = [];
  if (stats.added > 0) noteParts.push(`+${stats.added} event baru`);
  if (stats.updated > 0) noteParts.push(`${stats.updated} diperbarui`);
  if (stats.archived > 0) noteParts.push(`${stats.archived} diarsipkan`);
  const summaryNote = noteParts.length > 0
    ? noteParts.join(', ')
    : 'Pengecekan rutin selesai — tidak ada perubahan jadwal.';

  const entry = {
    date: getTodayWib(now),
    timestamp: checkedAt,
    actor,
    added: stats.added,
    updated: stats.updated,
    archived: stats.archived,
    sourcesChecked: stats.sourcesChecked ?? 0,
    note: summaryNote,
  };

  const shouldAppend =
    !previousMeta ||
    hasContentChange ||
    prevLog.length === 0 ||
    prevLog[0].date !== entry.date ||
    prevLog[0].actor !== entry.actor;

  const changelog = shouldAppend
    ? [entry, ...prevLog].slice(0, 12)
    : [entry, ...prevLog.slice(1)].slice(0, 12);

  return {
    siteName: 'JOGLO RADAR',
    siteUrl: SITE_URL,
    schedule: 'Setiap Jumat 16:00 WIB',
    lastCheckedAt: checkedAt,
    lastContentUpdateAt: hasContentChange
      ? checkedAt
      : (previousMeta?.lastContentUpdateAt || checkedAt),
    todayWib: getTodayWib(now),
    counts,
    sources: [
      { name: 'RuangCosplay', url: 'https://ruangcosplay.com/event', type: 'otomatis + kurasi' },
      { name: 'GDG Jogjakarta & Kampus', url: 'https://gdg.community.dev/gdg-jogjakarta/', type: 'otomatis + kurasi' },
      { name: 'Inixindo Jogja', url: 'https://inixindojogja.co.id/news/', type: 'otomatis + kurasi' },
      { name: 'Seminar UDB Surakarta', url: 'https://seminar.udb.ac.id/', type: 'otomatis + kurasi' },
      { name: 'ISRITI UTDI', url: 'https://isriti.utdi.ac.id/', type: 'kurasi mingguan' },
      { name: 'PAPTEKINDO UNS', url: 'https://paptekindo.co/international-conference', type: 'kurasi mingguan' },
      { name: 'Comic Paradise (Comipara)', url: 'https://www.comipara.com/', type: 'kurasi mingguan' },
      { name: 'AniEvo Yogyakarta', url: 'https://anievo.id/events/cities/yogyakarta', type: 'kurasi mingguan' },
    ],
    changelog,
  };
}

function stripTags(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDateRangeText(text) {
  const m = String(text ?? '').match(/(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?\s+([A-Za-z]+)\s+(20\d{2})/);
  if (!m) return null;
  const dayStart = Number(m[1]);
  const dayEnd = m[2] ? Number(m[2]) : dayStart;
  const month = MONTH_MAP[m[3].toLowerCase()];
  const year = Number(m[4]);
  if (!month) return null;
  const startDate = `${year}-${String(month).padStart(2, '0')}-${String(dayStart).padStart(2, '0')}`;
  const endDate = `${year}-${String(month).padStart(2, '0')}-${String(dayEnd).padStart(2, '0')}`;
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate)) return null;
  return { startDate, endDate };
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'JogloEventRadarBot/1.0 (+https://piscokz.github.io/joglo-event-radar/)' },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

export async function fetchRuangCosplayEvents(todayWib = getTodayWib()) {
  const html = await fetchText('https://ruangcosplay.com/event');
  const results = [];
  const seen = new Set();
  const anchorRegex = /<a[^>]+href=["'](https?:\/\/ruangcosplay\.com\/event\/[^"'?#]+|\/event\/[^"'?#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = match[1];
    const url = rawHref.startsWith('http') ? rawHref : `https://ruangcosplay.com${rawHref}`;
    if (seen.has(url)) continue;
    const context = stripTags(match[2] + ' ' + html.slice(match.index, match.index + 500));
    const region = classifyRegion(context);
    if (!region) continue;
    const dates = parseDateRangeText(context);
    if (!dates || dates.endDate < todayWib) continue;
    const title = stripTags(match[2]).split(/\s+\d{1,2}(?:[-–]\d{1,2})?\s+[A-Za-z]+\s+20\d{2}/)[0].trim();
    if (!title || title.length < 3 || title.length > 120) continue;
    seen.add(url);
    results.push({
      id: `${slugify(title)}-${dates.startDate}`,
      title,
      category: 'anime',
      type: 'Festival',
      region,
      city: region === 'solo' ? 'Surakarta (Solo), Jawa Tengah' : 'Yogyakarta & Sekitarnya',
      venue: 'Lihat tautan sumber untuk detail venue',
      organizer: 'Komunitas / Penyelenggara (via RuangCosplay)',
      startDate: dates.startDate,
      endDate: dates.endDate,
      time: 'TBA',
      format: 'Offline',
      price: 'TBA',
      isFree: false,
      isTba: false,
      summary: `Event budaya pop Jepang / cosplay terdeteksi otomatis dari jadwal RuangCosplay di wilayah ${region === 'solo' ? 'Solo' : 'DIY / Solo Raya'}.`,
      tags: ['Cosplay', 'Auto-Sync', 'Jejepangan'],
      sourceUrl: url,
      registrationUrl: url,
      verified: false,
      status: 'upcoming',
      foundAt: todayWib,
      updatedAt: todayWib,
    });
  }
  return results;
}

export function mapGdgEventIfLocal(item, todayWib = getTodayWib()) {
  const ch = item?.chapter;
  if (!ch || ch.country !== 'ID') return null;
  const chapterLoc = `${ch.city || ''} ${ch.chapter_location || ''} ${ch.title || ''}`;
  const region = classifyRegion(chapterLoc);
  if (!region) return null;

  const startIso = typeof item.start_date === 'string' ? item.start_date.slice(0, 10) : null;
  if (!startIso || !isValidIsoDate(startIso) || startIso < todayWib) return null;
  const endIso = typeof item.end_date === 'string' && isValidIsoDate(item.end_date.slice(0, 10))
    ? item.end_date.slice(0, 10)
    : startIso;
  const title = String(item.title ?? '').trim();
  if (!title) return null;
  const eventUrl = isSafeHttpsUrl(item.url)
    ? item.url
    : (isSafeHttpsUrl(ch.url) ? ch.url : 'https://gdg.community.dev/gdg-jogjakarta/');
  const organizer = String(ch.title || 'GDG Indonesia').split(' - ')[0].trim();
  const cityLabel = ch.city
    ? `${ch.city}, Indonesia`
    : (region === 'solo' ? 'Surakarta (Solo), Jawa Tengah' : 'Yogyakarta, D.I. Yogyakarta');

  return {
    id: `${slugify(title)}-${startIso}`,
    title,
    category: classifyCategory(`${title} ${item.description_short || ''}`),
    type: item.event_type_title || 'Meetup',
    region,
    city: cityLabel,
    venue: String(item.venue_name || item.venue_address || cityLabel),
    organizer,
    startDate: startIso,
    endDate: endIso,
    time: 'Lihat tautan resmi',
    format: item.event_type_title || 'Offline / Hybrid',
    price: 'Gratis (RSVP)',
    isFree: true,
    isTba: false,
    summary: String(item.description_short || `Agenda komunitas developer dari ${organizer}.`).slice(0, 280),
    tags: [organizer, 'Developer', 'Auto-Sync'],
    sourceUrl: eventUrl,
    registrationUrl: eventUrl,
    verified: true,
    status: 'upcoming',
    foundAt: todayWib,
    updatedAt: todayWib,
  };
}

export async function fetchGdgChapterEvents(todayWib = getTodayWib()) {
  const results = [];
  const seenUrls = new Set();
  for (let page = 1; page <= 5; page += 1) {
    const apiUrl = `https://gdg.community.dev/api/event/?status=Live&page_size=500&page=${page}`;
    const res = await fetch(apiUrl, {
      headers: { Accept: 'application/json', 'User-Agent': 'JogloEventRadarBot/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for GDG page ${page}`);
    const payload = await res.json();
    const list = Array.isArray(payload?.results) ? payload.results : [];
    for (const item of list) {
      const mapped = mapGdgEventIfLocal(item, todayWib);
      if (mapped && !seenUrls.has(mapped.sourceUrl)) {
        seenUrls.add(mapped.sourceUrl);
        results.push(mapped);
      }
    }
    if (!payload?.pagination?.next_page || list.length === 0) break;
  }
  return results;
}

export async function fetchInixindoEvents(todayWib = getTodayWib()) {
  const html = await fetchText('https://inixindojogja.co.id/news/');
  const text = stripTags(html);
  const results = [];
  const regex = /(AI[^–—-]{3,70}?)\s*[-–—]\s*(\d{1,2}\s*[-–]\s*\d{1,2}\s+[A-Za-z]+\s+20\d{2})/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const title = match[1].replace(/\s+/g, ' ').trim();
    const dates = parseDateRangeText(match[2]);
    if (!dates || dates.endDate < todayWib || title.length > 90) continue;
    results.push({
      id: `${slugify(`inixindo-${title}`)}-${dates.startDate}`,
      title: `${title} — Inixindo Jogja`,
      category: classifyCategory(title),
      type: 'Workshop',
      region: 'jogja',
      city: 'Kota Yogyakarta, D.I. Yogyakarta',
      venue: 'Inixindo Jogja, Jl. Kenari No. 69, Yogyakarta',
      organizer: 'Inixindo Jogja',
      startDate: dates.startDate,
      endDate: dates.endDate,
      time: '09:00 - 16:00 WIB',
      format: 'Offline / Hybrid',
      price: 'Lihat situs resmi',
      isFree: false,
      isTba: false,
      summary: 'Pelatihan atau event AI & teknologi informasi terdeteksi otomatis dari laman berita Inixindo Jogja.',
      tags: ['Inixindo', 'Workshop', 'Auto-Sync'],
      sourceUrl: 'https://inixindojogja.co.id/news/',
      registrationUrl: 'https://inixindojogja.co.id/news/',
      verified: false,
      status: 'upcoming',
      foundAt: todayWib,
      updatedAt: todayWib,
    });
  }
  return results;
}

export async function fetchUdbSeminarEvents(todayWib = getTodayWib()) {
  const html = await fetchText('https://seminar.udb.ac.id/');
  const text = stripTags(html);
  const results = [];
  const regex = /((?:Seminar|International Conference|Workshop)[^.]{8,110}?)\s+(20\d{2}-\d{2}-\d{2})/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const rawTitle = match[1].replace(/\s+/g, ' ').trim();
    const startDate = match[2];
    if (!isValidIsoDate(startDate) || startDate < todayWib) continue;
    const lower = rawTitle.toLowerCase();
    if (!/(ai|artificial intelligence|teknologi|sains|digital|cyber|data|it|bisnis|hubisintek|garuda|senatib|inovasi)/.test(lower)) {
      continue;
    }
    results.push({
      id: `${slugify(rawTitle)}-${startDate}`,
      title: rawTitle.slice(0, 120),
      category: classifyCategory(rawTitle),
      type: lower.includes('conference') ? 'Konferensi' : lower.includes('workshop') ? 'Workshop' : 'Seminar',
      region: 'solo',
      city: 'Surakarta (Solo), Jawa Tengah',
      venue: 'Universitas Duta Bangsa Surakarta / Online via Zoom',
      organizer: 'Universitas Duta Bangsa (UDB) Surakarta',
      startDate,
      endDate: startDate,
      time: '08:00 WIB - selesai',
      format: 'Hybrid / Online (Host Solo)',
      price: 'Lihat situs resmi',
      isFree: false,
      isTba: false,
      summary: 'Agenda ilmiah teknologi atau AI terdeteksi otomatis dari portal seminar Universitas Duta Bangsa Surakarta.',
      tags: ['UDB Solo', 'Seminar', 'Auto-Sync'],
      sourceUrl: 'https://seminar.udb.ac.id/',
      registrationUrl: 'https://seminar.udb.ac.id/',
      verified: false,
      status: 'upcoming',
      foundAt: todayWib,
      updatedAt: todayWib,
    });
  }
  return results;
}

async function readJsonIfExists(filePath) {
  try {
    await access(filePath);
    const content = await readFile(filePath, 'utf8');
    return JSON.parse(content);
  } catch {
    return null;
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const actorArg = process.argv.find((a) => a.startsWith('--actor='));
  const actor = actorArg ? actorArg.split('=')[1] : 'sync-script';
  const doFetch = args.has('--fetch');
  const doTouch = args.has('--touch');
  const doValidateOnly = args.has('--validate') && !doFetch && !doTouch;

  const dataset = await readJsonIfExists(EVENTS_PATH);
  if (!dataset) {
    console.error(`[error] File tidak ditemukan: ${EVENTS_PATH}`);
    process.exit(1);
  }

  if (doValidateOnly) {
    const check = validateDataset(dataset);
    if (!check.valid) {
      console.error('[error] Validasi data/events.json gagal:');
      for (const err of check.errors) console.error(`  - ${err}`);
      process.exit(1);
    }
    console.log(`[ok] data/events.json valid (${dataset.events.length} event).`);
    return;
  }

  const now = new Date();
  const todayWib = getTodayWib(now);
  const previousMeta = await readJsonIfExists(META_PATH);

  const prevStatuses = new Map(dataset.events.map((e) => [e.id, e.status]));
  const incoming = [];
  let sourcesChecked = 0;

  if (doFetch) {
    const fetchers = [
      ['RuangCosplay', fetchRuangCosplayEvents],
      ['GDG Jogja & Kampus', fetchGdgChapterEvents],
      ['Inixindo Jogja', fetchInixindoEvents],
      ['UDB Surakarta', fetchUdbSeminarEvents],
    ];
    for (const [name, fn] of fetchers) {
      sourcesChecked += 1;
      try {
        const items = await fn(todayWib);
        console.log(`[fetch] ${name}: ${items.length} kandidat mendatang.`);
        incoming.push(...items);
      } catch (err) {
        console.warn(`[fetch] ${name} gagal (dilewati aman): ${err.message}`);
      }
    }
  }

  const merged = deduplicateAndMerge(dataset.events, incoming, todayWib);
  let archived = 0;
  for (const ev of merged.events) {
    if (prevStatuses.get(ev.id) === 'upcoming' && ev.status === 'past') {
      archived += 1;
    }
  }

  const nextDataset = {
    schemaVersion: dataset.schemaVersion || 1,
    siteName: dataset.siteName || 'JOGLO RADAR',
    coverage: dataset.coverage || 'Yogyakarta (DIY), Surakarta (Solo), dan sekitarnya',
    schedule: dataset.schedule || 'Setiap Jumat 16:00 WIB',
    events: merged.events,
  };

  const check = validateDataset(nextDataset);
  if (!check.valid) {
    console.error('[error] Validasi dataset hasil sync gagal:');
    for (const err of check.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const stats = {
    added: merged.added,
    updated: merged.updated,
    archived,
    sourcesChecked,
  };

  const nextMeta = buildMeta(nextDataset.events, previousMeta, stats, now, actor);
  const nextIcs = buildIcs(nextDataset.events, now);
  const nextRss = buildRss(nextDataset.events, now);

  await writeFile(EVENTS_PATH, JSON.stringify(nextDataset, null, 2) + '\n', 'utf8');
  await writeFile(META_PATH, JSON.stringify(nextMeta, null, 2) + '\n', 'utf8');
  await writeFile(ICS_PATH, nextIcs, 'utf8');
  await writeFile(RSS_PATH, nextRss, 'utf8');

  console.log(
    `[ok] Sinkronisasi selesai (${todayWib}): ${nextMeta.counts.upcoming} mendatang, ` +
    `${nextMeta.counts.tba} TBA, ${nextMeta.counts.past} arsip ` +
    `(baru: ${stats.added}, diperbarui: ${stats.updated}, diarsipkan: ${stats.archived}).`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((err) => {
    console.error('[fatal]', err);
    process.exit(1);
  });
}
