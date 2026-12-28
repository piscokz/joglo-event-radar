const CATEGORY_META = {
  ai: { label: 'AI & Riset', badgeClass: 'badge-ai' },
  tech: { label: 'Teknologi & Dev', badgeClass: 'badge-tech' },
  anime: { label: 'Anime & Jejepangan', badgeClass: 'badge-anime' },
};

const REGION_LABELS = {
  jogja: 'Yogyakarta',
  solo: 'Solo / Surakarta',
  sekitar: 'Sekitarnya',
};

const STORAGE_BOOKMARKS = 'joglo-radar:saved';
const STORAGE_THEME = 'color-scheme';

const state = {
  events: [],
  meta: null,
  savedIds: loadSavedIds(),
  filters: {
    q: '',
    cat: 'all',
    region: 'all',
    status: 'upcoming',
    freeOnly: false,
    sort: 'date-asc',
    view: 'cards',
  },
  activeEventId: null,
  lastTriggerEl: null,
};

const cardNodeMap = new Map();
const rowNodeMap = new Map();

const els = {
  themeToggle: document.getElementById('theme-toggle'),
  metaColorScheme: document.querySelector('meta[name="color-scheme"]'),
  loadError: document.getElementById('load-error'),
  metricUpcoming: document.getElementById('metric-upcoming'),
  metricTba: document.getElementById('metric-tba'),
  metricUpdated: document.getElementById('metric-updated'),
  spotlightTitle: document.getElementById('spotlight-title'),
  spotlightOpen: document.getElementById('spotlight-open'),
  filterForm: document.getElementById('filter-form'),
  searchInput: document.getElementById('event-search'),
  sortSelect: document.getElementById('event-sort'),
  freeCheckbox: document.getElementById('free-only'),
  viewCardsBtn: document.getElementById('view-cards-btn'),
  viewTableBtn: document.getElementById('view-table-btn'),
  categoryFilters: document.getElementById('category-filters'),
  regionFilters: document.getElementById('region-filters'),
  statusFilters: document.getElementById('status-filters'),
  savedCount: document.getElementById('saved-count'),
  resultsStatus: document.getElementById('results-status'),
  resultsSummary: document.getElementById('results-summary'),
  resetInline: document.getElementById('reset-filters-inline'),
  resetEmptyBtn: document.getElementById('reset-filters-btn'),
  cardsShell: document.getElementById('cards-shell'),
  eventGrid: document.getElementById('event-grid'),
  tableShell: document.getElementById('table-shell'),
  eventTbody: document.getElementById('event-tbody'),
  emptyState: document.getElementById('empty-state'),
  metaSchedule: document.getElementById('meta-schedule'),
  metaChecked: document.getElementById('meta-checked'),
  metaContentUpdated: document.getElementById('meta-content-updated'),
  changelogList: document.getElementById('changelog-list'),
  dialog: document.getElementById('event-dialog'),
  dialogBadges: document.getElementById('dialog-badges'),
  dialogTitle: document.getElementById('dialog-title'),
  dialogOrganizer: document.getElementById('dialog-organizer'),
  dialogSummary: document.getElementById('dialog-summary'),
  dialogFacts: document.getElementById('dialog-facts'),
  dialogTags: document.getElementById('dialog-tags'),
  dialogCta: document.getElementById('dialog-cta'),
  dialogGcal: document.getElementById('dialog-gcal'),
  dialogIcs: document.getElementById('dialog-ics'),
  dialogMaps: document.getElementById('dialog-maps'),
  dialogBookmark: document.getElementById('dialog-bookmark'),
  dialogShare: document.getElementById('dialog-share'),
};

function loadSavedIds() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_BOOKMARKS) || '[]');
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function persistSavedIds() {
  try {
    localStorage.setItem(STORAGE_BOOKMARKS, JSON.stringify([...state.savedIds]));
  } catch {}
}

function getTodayWib() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function parseIsoParts(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

function toUtcDayNumber(iso) {
  const p = parseIsoParts(iso);
  if (!p) return null;
  return Math.floor(Date.UTC(p.y, p.m - 1, p.d) / 86_400_000);
}

function formatDateId(iso, style = 'medium') {
  const p = parseIsoParts(iso);
  if (!p) return 'TBA';
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d));
  const opts = style === 'long'
    ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
    : { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat('id-ID', opts).format(dt);
}

function formatEventDateRange(ev, style = 'medium') {
  if (ev.isTba || !ev.startDate) return 'Tanggal TBA';
  if (!ev.endDate || ev.endDate === ev.startDate) {
    return formatDateId(ev.startDate, style);
  }
  const s = parseIsoParts(ev.startDate);
  const e = parseIsoParts(ev.endDate);
  if (s && e && s.y === e.y && s.m === e.m && style !== 'long') {
    const monthYear = new Intl.DateTimeFormat('id-ID', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(e.y, e.m - 1, e.d)));
    return `${s.d}–${e.d} ${monthYear}`;
  }
  return `${formatDateId(ev.startDate, style)} – ${formatDateId(ev.endDate, style)}`;
}

function formatCountdown(ev, todayWib) {
  if (ev.isTba || !ev.startDate) return { text: 'Menunggu tanggal', isSoon: false };
  const todayNum = toUtcDayNumber(todayWib);
  const startNum = toUtcDayNumber(ev.startDate);
  const endNum = toUtcDayNumber(ev.endDate || ev.startDate);
  if (todayNum === null || startNum === null) return { text: '', isSoon: false };
  if (endNum < todayNum) return { text: 'Selesai', isSoon: false };
  if (startNum <= todayNum && endNum >= todayNum) {
    return { text: 'Sedang berlangsung', isSoon: true };
  }
  const diff = startNum - todayNum;
  if (diff === 1) return { text: 'Besok', isSoon: true };
  return { text: `H-${diff}`, isSoon: diff <= 14 };
}

function formatMetaTimestamp(isoWithOffset) {
  if (!isoWithOffset) return '—';
  const dt = new Date(isoWithOffset);
  if (Number.isNaN(dt.getTime())) return isoWithOffset;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(dt) + ' WIB';
}

function safeHref(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '#';
  } catch {
    return '#';
  }
}

function addDaysIso(iso, days) {
  const p = parseIsoParts(iso);
  if (!p) return iso;
  const dt = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function escapeIcs(val) {
  return String(val ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function downloadSingleIcs(ev) {
  if (!ev.startDate) return;
  const start = ev.startDate.replace(/-/g, '');
  const endExcl = addDaysIso(ev.endDate || ev.startDate, 1).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JOGLO RADAR//ID',
    'BEGIN:VEVENT',
    `UID:${ev.id}@joglo-event-radar.github.io`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${start}`,
    `DTEND;VALUE=DATE:${endExcl}`,
    `SUMMARY:${escapeIcs(ev.title)}`,
    `LOCATION:${escapeIcs(`${ev.venue} — ${ev.city}`)}`,
    `DESCRIPTION:${escapeIcs(`${ev.summary}\nSumber: ${ev.sourceUrl}`)}`,
    `URL:${ev.registrationUrl || ev.sourceUrl}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${ev.id}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildGoogleCalendarUrl(ev) {
  if (!ev.startDate) return null;
  const start = ev.startDate.replace(/-/g, '');
  const endExcl = addDaysIso(ev.endDate || ev.startDate, 1).replace(/-/g, '');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${start}/${endExcl}`,
    details: `${ev.summary}\n\nSumber: ${ev.registrationUrl || ev.sourceUrl}`,
    location: `${ev.venue}, ${ev.city}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function buildMapsUrl(ev) {
  const query = `${ev.venue}, ${ev.city}`;
  const params = new URLSearchParams({ api: '1', query });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function createBookmarkIcon(isSaved) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', isSaved ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z');
  svg.append(path);
  return svg;
}

/* Theme toggle (2-state system-aware override per Modern Web Guidance) */
function initThemeToggle() {
  const systemDarkMq = window.matchMedia('(prefers-color-scheme: dark)');

  const getCurrentRenderedScheme = () => {
    const content = els.metaColorScheme.content;
    if (content === 'light' || content === 'dark') return content;
    return systemDarkMq.matches ? 'dark' : 'light';
  };

  els.themeToggle.addEventListener('click', () => {
    const current = getCurrentRenderedScheme();
    const target = current === 'dark' ? 'light' : 'dark';
    const systemScheme = systemDarkMq.matches ? 'dark' : 'light';

    try {
      if (target === systemScheme) {
        localStorage.removeItem(STORAGE_THEME);
        els.metaColorScheme.content = 'light dark';
      } else {
        localStorage.setItem(STORAGE_THEME, target);
        els.metaColorScheme.content = target;
      }
    } catch {
      els.metaColorScheme.content = target === systemScheme ? 'light dark' : target;
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_THEME) return;
    els.metaColorScheme.content =
      event.newValue === 'light' || event.newValue === 'dark'
        ? event.newValue
        : 'light dark';
  });
}

/* Native dialog light-dismiss fallback for Safari */
function initDialogLightDismiss() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    els.dialog.addEventListener('click', (event) => {
      if (event.target !== els.dialog) return;
      const rect = els.dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) els.dialog.close();
    });
  }

  els.dialog.addEventListener('close', () => {
    state.activeEventId = null;
    syncUrlParams();
    if (state.lastTriggerEl && typeof state.lastTriggerEl.focus === 'function') {
      state.lastTriggerEl.focus();
      state.lastTriggerEl = null;
    }
  });
}

function readFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q');
  const cat = params.get('cat');
  const area = params.get('area');
  const status = params.get('status');
  const sort = params.get('sort');
  const free = params.get('free');
  const view = params.get('view');
  const eventId = params.get('event');

  if (q) state.filters.q = q;
  if (cat && ['all', 'ai', 'tech', 'anime'].includes(cat)) state.filters.cat = cat;
  if (area && ['all', 'jogja', 'solo', 'sekitar'].includes(area)) state.filters.region = area;
  if (status && ['upcoming', 'tba', 'past', 'saved'].includes(status)) state.filters.status = status;
  if (sort && ['date-asc', 'date-desc', 'title-asc', 'recent'].includes(sort)) state.filters.sort = sort;
  if (free === '1') state.filters.freeOnly = true;
  if (view === 'table' || view === 'cards') state.filters.view = view;
  return eventId;
}

function syncUrlParams() {
  const params = new URLSearchParams();
  if (state.filters.q.trim()) params.set('q', state.filters.q.trim());
  if (state.filters.cat !== 'all') params.set('cat', state.filters.cat);
  if (state.filters.region !== 'all') params.set('area', state.filters.region);
  if (state.filters.status !== 'upcoming') params.set('status', state.filters.status);
  if (state.filters.sort !== 'date-asc') params.set('sort', state.filters.sort);
  if (state.filters.freeOnly) params.set('free', '1');
  if (state.filters.view !== 'cards') params.set('view', state.filters.view);
  if (state.activeEventId) params.set('event', state.activeEventId);

  const query = params.toString();
  const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', nextUrl);
}

function buildCardElement(ev, todayWib) {
  const li = createEl('li', 'event-card');
  li.dataset.eventId = ev.id;
  li.dataset.status = ev.status;

  const top = createEl('div', 'card-top');
  const badges = createEl('div', 'card-badges');
  const catInfo = CATEGORY_META[ev.category] || CATEGORY_META.tech;
  badges.append(createEl('span', `badge ${catInfo.badgeClass}`, catInfo.label));
  badges.append(createEl('span', 'badge badge-neutral', ev.type || 'Event'));
  if (ev.isFree) {
    badges.append(createEl('span', 'badge badge-free', 'Gratis'));
  }

  const bookmarkBtn = createEl('button', 'bookmark-btn');
  bookmarkBtn.type = 'button';
  bookmarkBtn.dataset.bookmarkId = ev.id;
  updateBookmarkButton(bookmarkBtn, ev.title, state.savedIds.has(ev.id));
  bookmarkBtn.addEventListener('click', () => toggleBookmark(ev.id));

  top.append(badges, bookmarkBtn);

  const dateRow = createEl('div', 'card-date-row');
  dateRow.append(createEl('span', 'card-date', formatEventDateRange(ev)));
  const cd = formatCountdown(ev, todayWib);
  if (cd.text) {
    dateRow.append(createEl('span', `card-countdown${cd.isSoon ? ' is-soon' : ''}`, cd.text));
  }

  const h3 = createEl('h3', 'card-title');
  const titleBtn = createEl('button', 'card-title-btn', ev.title);
  titleBtn.type = 'button';
  titleBtn.addEventListener('click', (e) => openEventDialog(ev, e.currentTarget));
  h3.append(titleBtn);

  const meta = createEl('div', 'card-meta');
  meta.append(createEl('span', '', `${REGION_LABELS[ev.region] || ev.city} · ${ev.venue}`));
  meta.append(createEl('span', '', `${ev.organizer} · ${ev.format || 'Offline'}`));

  const summary = createEl('p', 'card-summary', ev.summary);

  const footer = createEl('div', 'card-footer');
  footer.append(createEl('span', 'card-price', ev.price || 'TBA'));
  const detailBtn = createEl('button', 'card-action', 'Detail →');
  detailBtn.type = 'button';
  detailBtn.setAttribute('aria-label', `Lihat detail ${ev.title}`);
  detailBtn.addEventListener('click', (e) => openEventDialog(ev, e.currentTarget));
  footer.append(detailBtn);

  li.append(top, dateRow, h3, meta, summary, footer);
  return li;
}

function buildTableRow(ev) {
  const tr = document.createElement('tr');
  tr.dataset.eventId = ev.id;

  const tdDate = createEl('td', 'table-date', formatEventDateRange(ev));

  const tdEvent = document.createElement('td');
  const titleBtn = createEl('button', 'table-title-btn', ev.title);
  titleBtn.type = 'button';
  titleBtn.addEventListener('click', (e) => openEventDialog(ev, e.currentTarget));
  tdEvent.append(titleBtn, createEl('span', 'table-sub', ev.organizer));

  const tdCat = document.createElement('td');
  const catInfo = CATEGORY_META[ev.category] || CATEGORY_META.tech;
  tdCat.append(createEl('span', `badge ${catInfo.badgeClass}`, catInfo.label));

  const tdLoc = createEl('td');
  tdLoc.append(createEl('span', '', REGION_LABELS[ev.region] || ev.city));
  tdLoc.append(createEl('span', 'table-sub', ev.venue));

  const tdPrice = createEl('td', '', ev.price || 'TBA');

  const tdAction = document.createElement('td');
  const btn = createEl('button', 'card-action', 'Detail');
  btn.type = 'button';
  btn.setAttribute('aria-label', `Lihat detail ${ev.title}`);
  btn.addEventListener('click', (e) => openEventDialog(ev, e.currentTarget));
  tdAction.append(btn);

  tr.append(tdDate, tdEvent, tdCat, tdLoc, tdPrice, tdAction);
  return tr;
}

function updateBookmarkButton(btn, title, isSaved) {
  btn.setAttribute('aria-pressed', String(isSaved));
  btn.setAttribute('aria-label', isSaved ? `Hapus ${title} dari tersimpan` : `Simpan ${title}`);
  btn.replaceChildren(createBookmarkIcon(isSaved));
}

function toggleBookmark(id) {
  const ev = state.events.find((item) => item.id === id);
  if (!ev) return;
  if (state.savedIds.has(id)) {
    state.savedIds.delete(id);
  } else {
    state.savedIds.add(id);
  }
  persistSavedIds();

  const isSaved = state.savedIds.has(id);
  const cardBtn = cardNodeMap.get(id)?.querySelector('.bookmark-btn');
  if (cardBtn) updateBookmarkButton(cardBtn, ev.title, isSaved);
  if (state.activeEventId === id) {
    els.dialogBookmark.setAttribute('aria-pressed', String(isSaved));
    els.dialogBookmark.textContent = isSaved ? 'Tersimpan ✓' : 'Simpan Event';
  }
  updateCounts();
  if (state.filters.status === 'saved') {
    applyFiltersAndRender(false);
  }
  announce(isSaved ? `Event disimpan: ${ev.title}` : `Event dihapus dari simpanan: ${ev.title}`);
}

function openEventDialog(ev, triggerEl = null) {
  state.lastTriggerEl = triggerEl || document.activeElement;
  state.activeEventId = ev.id;
  syncUrlParams();

  const catInfo = CATEGORY_META[ev.category] || CATEGORY_META.tech;
  const badgeNodes = [
    createEl('span', `badge ${catInfo.badgeClass}`, catInfo.label),
    createEl('span', 'badge badge-neutral', ev.type || 'Event'),
  ];
  if (ev.isFree) badgeNodes.push(createEl('span', 'badge badge-free', 'Gratis'));
  if (ev.status === 'past') badgeNodes.push(createEl('span', 'badge badge-neutral', 'Arsip Selesai'));
  if (ev.status === 'tba') badgeNodes.push(createEl('span', 'badge badge-neutral', 'Dipantau / TBA'));
  els.dialogBadges.replaceChildren(...badgeNodes);

  els.dialogTitle.textContent = ev.title;
  els.dialogOrganizer.textContent = `Penyelenggara: ${ev.organizer}`;
  els.dialogSummary.textContent = ev.summary;

  const facts = [
    ['Tanggal', formatEventDateRange(ev, 'long')],
    ['Waktu', ev.time || 'TBA'],
    ['Kota / Area', ev.city],
    ['Lokasi / Venue', ev.venue],
    ['Format', ev.format || 'Offline'],
    ['Biaya', ev.price || 'TBA'],
  ];
  const factNodes = [];
  for (const [k, v] of facts) {
    const wrap = document.createElement('div');
    wrap.append(createEl('dt', '', k), createEl('dd', '', v));
    factNodes.push(wrap);
  }
  els.dialogFacts.replaceChildren(...factNodes);

  const tagNodes = (ev.tags || []).map((t) => createEl('span', 'badge badge-neutral', `#${t}`));
  els.dialogTags.replaceChildren(...tagNodes);

  els.dialogCta.href = safeHref(ev.registrationUrl || ev.sourceUrl);
  const gcalUrl = buildGoogleCalendarUrl(ev);
  if (gcalUrl) {
    els.dialogGcal.hidden = false;
    els.dialogGcal.href = gcalUrl;
  } else {
    els.dialogGcal.hidden = true;
  }
  els.dialogIcs.hidden = ev.isTba || !ev.startDate;
  els.dialogMaps.href = buildMapsUrl(ev);

  const isSaved = state.savedIds.has(ev.id);
  els.dialogBookmark.setAttribute('aria-pressed', String(isSaved));
  els.dialogBookmark.textContent = isSaved ? 'Tersimpan ✓' : 'Simpan Event';
  els.dialogShare.textContent = 'Salin Tautan';

  if (!els.dialog.open) {
    els.dialog.showModal();
  }
}

function getFilteredAndSorted() {
  const query = state.filters.q.trim().toLowerCase();
  const filtered = state.events.filter((ev) => {
    if (state.filters.status === 'saved') {
      if (!state.savedIds.has(ev.id)) return false;
    } else if (ev.status !== state.filters.status) {
      return false;
    }

    if (state.filters.cat !== 'all' && ev.category !== state.filters.cat) return false;
    if (state.filters.region !== 'all' && ev.region !== state.filters.region) return false;
    if (state.filters.freeOnly && !ev.isFree) return false;

    if (query) {
      const hay = [
        ev.title,
        ev.summary,
        ev.city,
        ev.venue,
        ev.organizer,
        ev.type,
        ...(ev.tags || []),
      ].join(' ').toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return filtered.toSorted((a, b) => {
    switch (state.filters.sort) {
      case 'date-desc': {
        const cmp = (b.startDate || '').localeCompare(a.startDate || '');
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title, 'id');
      }
      case 'title-asc':
        return a.title.localeCompare(b.title, 'id');
      case 'recent': {
        const cmp = (b.updatedAt || b.foundAt || '').localeCompare(a.updatedAt || a.foundAt || '');
        return cmp !== 0 ? cmp : (a.startDate || '9999').localeCompare(b.startDate || '9999');
      }
      case 'date-asc':
      default: {
        const cmp = (a.startDate || '9999-99-99').localeCompare(b.startDate || '9999-99-99');
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title, 'id');
      }
    }
  });
}

function reorderNodes(container, orderedNodes) {
  const move = Object.hasOwn(Element.prototype, 'moveBefore')
    ? (node) => container.moveBefore(node, null)
    : (node) => container.append(node);
  for (const node of orderedNodes) move(node);
}

function reorderWithTransition(container, orderedNodes, useTransition) {
  const update = () => reorderNodes(container, orderedNodes);
  if (!useTransition || orderedNodes.length > 100) {
    update();
    return;
  }
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) {
    update();
    return;
  }
  if (typeof container.startViewTransition === 'function') {
    container.startViewTransition(update);
  } else if (typeof document.startViewTransition === 'function') {
    document.startViewTransition(update);
  } else {
    update();
  }
}

function announce(message) {
  els.resultsStatus.textContent = message;
}

function updateCounts() {
  const scopeEvents = state.filters.status === 'saved'
    ? state.events.filter((e) => state.savedIds.has(e.id))
    : state.events.filter((e) => e.status === state.filters.status);

  const grouped = Object.groupBy(scopeEvents, (e) => e.category);
  const allCountEl = els.categoryFilters.querySelector('[data-count-cat="all"]');
  if (allCountEl) allCountEl.textContent = String(scopeEvents.length);
  for (const cat of ['ai', 'tech', 'anime']) {
    const el = els.categoryFilters.querySelector(`[data-count-cat="${cat}"]`);
    if (el) el.textContent = String((grouped[cat] ?? []).length);
  }
  els.savedCount.textContent = String(state.savedIds.size);
}

function syncControlsUi() {
  els.searchInput.value = state.filters.q;
  els.sortSelect.value = state.filters.sort;
  els.freeCheckbox.checked = state.filters.freeOnly;

  for (const btn of els.categoryFilters.querySelectorAll('[data-cat]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.cat === state.filters.cat));
  }
  for (const btn of els.regionFilters.querySelectorAll('[data-region]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.region === state.filters.region));
  }
  for (const btn of els.statusFilters.querySelectorAll('[data-status]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.status === state.filters.status));
  }
  els.viewCardsBtn.setAttribute('aria-pressed', String(state.filters.view === 'cards'));
  els.viewTableBtn.setAttribute('aria-pressed', String(state.filters.view === 'table'));

  els.cardsShell.hidden = state.filters.view !== 'cards';
  els.tableShell.hidden = state.filters.view !== 'table';

  const isFiltered =
    state.filters.q.trim() !== '' ||
    state.filters.cat !== 'all' ||
    state.filters.region !== 'all' ||
    state.filters.freeOnly ||
    state.filters.status !== 'upcoming';
  els.resetInline.hidden = !isFiltered;
}

function applyFiltersAndRender(useTransition = true) {
  syncControlsUi();
  updateCounts();

  const ordered = getFilteredAndSorted();
  const visibleIds = new Set(ordered.map((e) => e.id));

  const orderedCards = ordered.map((e) => cardNodeMap.get(e.id)).filter(Boolean);
  const orderedRows = ordered.map((e) => rowNodeMap.get(e.id)).filter(Boolean);

  for (const [id, node] of cardNodeMap) {
    node.hidden = !visibleIds.has(id);
  }
  for (const [id, node] of rowNodeMap) {
    node.hidden = !visibleIds.has(id);
  }

  reorderWithTransition(
    state.filters.view === 'cards' ? els.eventGrid : els.eventTbody,
    state.filters.view === 'cards' ? orderedCards : orderedRows,
    useTransition,
  );
  // Keep hidden container order in sync without transition.
  reorderNodes(
    state.filters.view === 'cards' ? els.eventTbody : els.eventGrid,
    state.filters.view === 'cards' ? orderedRows : orderedCards,
  );

  els.emptyState.hidden = ordered.length > 0;
  if (ordered.length === 0) {
    els.cardsShell.hidden = true;
    els.tableShell.hidden = true;
  }

  const statusNames = {
    upcoming: 'mendatang',
    tba: 'dipantau (TBA)',
    past: 'arsip',
    saved: 'tersimpan',
  };
  const sortLabel = els.sortSelect.options[els.sortSelect.selectedIndex]?.textContent || '';
  const summary = `Menampilkan ${ordered.length} event ${statusNames[state.filters.status]} · Urutan: ${sortLabel}`;
  els.resultsSummary.textContent = summary;
  announce(summary);
  syncUrlParams();
}

function resetFilters() {
  state.filters.q = '';
  state.filters.cat = 'all';
  state.filters.region = 'all';
  state.filters.status = 'upcoming';
  state.filters.freeOnly = false;
  state.filters.sort = 'date-asc';
  applyFiltersAndRender(true);
}

function bindEvents() {
  els.filterForm.addEventListener('submit', (e) => e.preventDefault());

  let searchTimer;
  els.searchInput.addEventListener('input', (e) => {
    state.filters.q = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => applyFiltersAndRender(false), 120);
  });

  els.sortSelect.addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    applyFiltersAndRender(true);
  });

  els.freeCheckbox.addEventListener('change', (e) => {
    state.filters.freeOnly = e.target.checked;
    applyFiltersAndRender(true);
  });

  els.categoryFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.filters.cat = btn.dataset.cat;
    applyFiltersAndRender(true);
  });

  els.regionFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-region]');
    if (!btn) return;
    state.filters.region = btn.dataset.region;
    applyFiltersAndRender(true);
  });

  els.statusFilters.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    state.filters.status = btn.dataset.status;
    state.filters.sort = btn.dataset.status === 'past' ? 'date-desc' : 'date-asc';
    applyFiltersAndRender(true);
  });

  els.viewCardsBtn.addEventListener('click', () => {
    state.filters.view = 'cards';
    applyFiltersAndRender(false);
  });

  els.viewTableBtn.addEventListener('click', () => {
    state.filters.view = 'table';
    applyFiltersAndRender(false);
  });

  els.resetInline.addEventListener('click', resetFilters);
  els.resetEmptyBtn.addEventListener('click', resetFilters);

  els.dialogIcs.addEventListener('click', () => {
    const ev = state.events.find((item) => item.id === state.activeEventId);
    if (ev) downloadSingleIcs(ev);
  });

  els.dialogBookmark.addEventListener('click', () => {
    if (state.activeEventId) toggleBookmark(state.activeEventId);
  });

  els.dialogShare.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      els.dialogShare.textContent = 'Tautan Disalin ✓';
      announce('Tautan event berhasil disalin ke papan klip.');
    } catch {
      els.dialogShare.textContent = 'Gagal Menyalin';
    }
  });
}

function renderMetadata(todayWib) {
  const upcoming = state.events.filter((e) => e.status === 'upcoming');
  const tba = state.events.filter((e) => e.status === 'tba');

  els.metricUpcoming.textContent = String(upcoming.length);
  els.metricTba.textContent = String(tba.length);

  if (state.meta) {
    els.metricUpdated.textContent = formatDateId(state.meta.todayWib || todayWib);
    els.metaSchedule.textContent = state.meta.schedule || 'Setiap Jumat 16:00 WIB';
    els.metaChecked.textContent = formatMetaTimestamp(state.meta.lastCheckedAt);
    els.metaContentUpdated.textContent = formatMetaTimestamp(state.meta.lastContentUpdateAt);

    const logEntries = (state.meta.changelog || []).slice(0, 5).map((entry) => {
      const li = document.createElement('li');
      li.append(
        createEl('span', 'changelog-date', `${formatDateId(entry.date)} · ${entry.actor}`),
        createEl('span', '', entry.note),
      );
      return li;
    });
    if (logEntries.length > 0) {
      els.changelogList.replaceChildren(...logEntries);
    } else {
      els.changelogList.replaceChildren(createEl('li', '', 'Belum ada catatan sinkronisasi.'));
    }
  } else {
    els.metricUpdated.textContent = formatDateId(todayWib);
  }

  const nearest = upcoming
    .toSorted((a, b) => (a.startDate || '').localeCompare(b.startDate || ''))[0];
  if (nearest) {
    const cd = formatCountdown(nearest, todayWib);
    els.spotlightTitle.textContent = `${nearest.title} (${formatEventDateRange(nearest)}${cd.text ? ` · ${cd.text}` : ''})`;
    els.spotlightOpen.hidden = false;
    els.spotlightOpen.addEventListener('click', (e) => openEventDialog(nearest, e.currentTarget));
  } else {
    els.spotlightTitle.textContent = 'Belum ada event mendatang minggu ini.';
    els.spotlightOpen.hidden = true;
  }
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} saat memuat ${url}`);
  return res.json();
}

async function init() {
  initThemeToggle();
  initDialogLightDismiss();
  const deepLinkEventId = readFiltersFromUrl();
  bindEvents();

  try {
    const [eventsPayload, metaPayload] = await Promise.all([
      fetchJson('data/events.json'),
      fetchJson('data/meta.json').catch(() => null),
    ]);

    state.events = Array.isArray(eventsPayload?.events) ? eventsPayload.events : [];
    state.meta = metaPayload;

    const todayWib = getTodayWib();
    // Re-classify status dynamically on client so stale browser loads stay accurate.
    for (const ev of state.events) {
      if (ev.isTba || !ev.startDate) {
        ev.status = 'tba';
      } else {
        ev.status = (ev.endDate || ev.startDate) < todayWib ? 'past' : 'upcoming';
      }
    }

    const cards = [];
    const rows = [];
    for (const ev of state.events) {
      const card = buildCardElement(ev, todayWib);
      const row = buildTableRow(ev);
      cardNodeMap.set(ev.id, card);
      rowNodeMap.set(ev.id, row);
      cards.push(card);
      rows.push(row);
    }
    els.eventGrid.replaceChildren(...cards);
    els.eventTbody.replaceChildren(...rows);

    renderMetadata(todayWib);
    applyFiltersAndRender(false);

    if (deepLinkEventId) {
      const target = state.events.find((e) => e.id === deepLinkEventId);
      if (target) openEventDialog(target);
    }
  } catch (err) {
    els.loadError.hidden = false;
    els.loadError.textContent = `Gagal memuat data event terbaru (${err.message}). Silakan muat ulang halaman beberapa saat lagi.`;
    els.resultsSummary.textContent = 'Data belum tersedia.';
  }
}

init();
