import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeStatus,
  classifyRegion,
  classifyCategory,
  deduplicateAndMerge,
  validateDataset,
  buildIcs,
  buildRss,
  addDaysIso,
  mapGdgEventIfLocal,
} from '../scripts/sync-events.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const EVENTS_PATH = resolve(__dirname, '../data/events.json');

test('computeStatus accurately classifies upcoming, multi-day active, past, and TBA', () => {
  assert.equal(computeStatus({ isTba: true, startDate: null }, '2026-12-28'), 'tba');
  assert.equal(computeStatus({ isTba: false, startDate: '2026-12-28', endDate: '2026-12-29' }, '2026-12-28'), 'upcoming');
  assert.equal(computeStatus({ isTba: false, startDate: '2026-12-27', endDate: '2026-12-28' }, '2026-12-28'), 'upcoming');
  assert.equal(computeStatus({ isTba: false, startDate: '2026-12-26', endDate: '2026-12-27' }, '2026-12-28'), 'past');
});

test('addDaysIso advances across month and leap-year boundaries', () => {
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2028-02-28', 1), '2028-02-29');
  assert.equal(addDaysIso('2027-02-28', 1), '2027-03-01');
});

test('classifyRegion distinguishes Jogja, Solo, Sekitarnya, and rejects outside cities', () => {
  assert.equal(classifyRegion('Jogja Expo Center, Banguntapan, Bantul, Yogyakarta'), 'sekitar');
  assert.equal(classifyRegion('Sahid Raya Hotel, Babarsari, Depok, Sleman'), 'sekitar');
  assert.equal(classifyRegion('Auditorium UNS Surakarta'), 'solo');
  assert.equal(classifyRegion('Inixindo, Jl. Kenari No. 69, Yogyakarta'), 'jogja');
  assert.equal(classifyRegion('Ra Suites Simatupang, Jakarta Selatan'), null);
  assert.equal(classifyRegion('ITC Depok, Jawa Barat'), null);
});

test('classifyCategory identifies anime, ai, and tech accurately', () => {
  assert.equal(classifyCategory('Comipara 8 Comic & Cosplay Festival'), 'anime');
  assert.equal(classifyCategory('Workshop Agentic AI dan Machine Learning'), 'ai');
  assert.equal(classifyCategory('DevFest Jogjakarta Cloud & Web Meetup'), 'tech');
});

test('deduplicateAndMerge skips duplicates by URL or normalized title + date and updates TBA', () => {
  const existing = [
    {
      id: 'comipara-8-2027-bantul',
      title: 'Comipara 8 — Comic Paradise 8',
      category: 'anime',
      region: 'sekitar',
      startDate: '2027-04-03',
      endDate: '2027-04-04',
      time: 'TBA',
      venue: 'JEC Bantul',
      sourceUrl: 'https://ruangcosplay.com/event/comipara-8',
      status: 'upcoming',
    },
    {
      id: 'ichipop-2027',
      title: 'ICHIPOP 2027',
      category: 'anime',
      region: 'sekitar',
      startDate: null,
      endDate: null,
      isTba: true,
      venue: 'Solo Raya',
      sourceUrl: 'https://ruangcosplay.com/event/episode-zero-road-to-ichipop-2027',
      status: 'tba',
    },
  ];

  const incoming = [
    {
      id: 'dup-comipara',
      title: 'Comipara 8: Comic Paradise 8!',
      category: 'anime',
      region: 'sekitar',
      startDate: '2027-04-03',
      endDate: '2027-04-04',
      time: '09:00 - 18:00 WIB',
      sourceUrl: 'https://ruangcosplay.com/event/comipara-8/',
    },
    {
      id: 'ichipop-2027',
      title: 'ICHIPOP 2027',
      category: 'anime',
      region: 'sekitar',
      startDate: '2027-07-10',
      endDate: '2027-07-11',
      isTba: false,
      sourceUrl: 'https://ruangcosplay.com/event/episode-zero-road-to-ichipop-2027',
    },
    {
      id: 'solo-ai-meetup-2027-03-01',
      title: 'Solo AI Builders Meetup',
      category: 'ai',
      region: 'solo',
      startDate: '2027-03-01',
      endDate: '2027-03-01',
      sourceUrl: 'https://example.org/solo-ai-meetup',
    },
  ];

  const res = deduplicateAndMerge(existing, incoming, '2026-12-28');
  assert.equal(res.events.length, 3);
  assert.equal(res.added, 1);
  assert.equal(res.updated, 2);
  const comipara = res.events.find((e) => e.id === 'comipara-8-2027-bantul');
  assert.equal(comipara.time, '09:00 - 18:00 WIB');
  const ichipop = res.events.find((e) => e.id === 'ichipop-2027');
  assert.equal(ichipop.isTba, false);
  assert.equal(ichipop.startDate, '2027-07-10');
  assert.equal(ichipop.status, 'upcoming');
});

test('validateDataset rejects malformed dates, duplicate IDs, and unsafe URLs', () => {
  const bad = {
    events: [
      {
        id: 'dup-id',
        title: 'Event A',
        category: 'robot',
        region: 'mars',
        status: 'upcoming',
        isTba: false,
        startDate: '2027-02-30',
        sourceUrl: 'javascript:alert(1)',
      },
      {
        id: 'dup-id',
        title: 'Event B',
        category: 'ai',
        region: 'jogja',
        status: 'upcoming',
        isTba: false,
        startDate: '2027-03-01',
        sourceUrl: 'https://example.com/b',
      },
    ],
  };
  const check = validateDataset(bad);
  assert.equal(check.valid, false);
  assert.ok(check.errors.length >= 4);
});

test('buildIcs exports only upcoming events with RFC 5545 CRLF and exclusive DTEND', () => {
  const events = [
    {
      id: 'upcoming-1',
      title: 'Test, AI; Workshop',
      category: 'ai',
      type: 'Workshop',
      city: 'Yogyakarta',
      venue: 'Jl. Kenari, Jogja',
      startDate: '2027-01-27',
      endDate: '2027-01-28',
      time: '09:00',
      price: 'Gratis',
      summary: 'Baris 1\nBaris 2',
      sourceUrl: 'https://example.com/1',
      status: 'upcoming',
    },
    {
      id: 'past-1',
      title: 'Old Event',
      category: 'tech',
      type: 'Meetup',
      city: 'Solo',
      venue: 'Solo',
      startDate: '2026-01-01',
      endDate: '2026-01-01',
      sourceUrl: 'https://example.com/2',
      status: 'past',
    },
  ];
  const ics = buildIcs(events, new Date('2026-12-28T08:00:00Z'));
  assert.ok(ics.includes('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270127\r\n'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20270129\r\n'));
  assert.ok(ics.includes('SUMMARY:Test\\, AI\\; Workshop\r\n'));
  assert.ok(!ics.includes('past-1'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
});

test('buildRss emits valid XML and escapes special entities', () => {
  const events = [
    {
      id: 'rss-1',
      title: 'AI & Tech <Jogja>',
      category: 'ai',
      city: 'Yogyakarta',
      venue: 'UGM',
      startDate: '2027-02-01',
      endDate: '2027-02-01',
      isTba: false,
      price: 'Gratis',
      summary: 'Diskusi "AI" & komunitas',
      updatedAt: '2026-12-28',
      status: 'upcoming',
    },
  ];
  const xml = buildRss(events, new Date('2026-12-28T08:00:00Z'));
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('AI &amp; Tech &lt;Jogja&gt;'));
  assert.ok(xml.includes('&quot;AI&quot;'));
  assert.ok(xml.includes('</rss>'));
});

test('seed data/events.json passes strict schema validation', async () => {
  const raw = JSON.parse(await readFile(EVENTS_PATH, 'utf8'));
  const check = validateDataset(raw);
  assert.equal(check.valid, true, check.errors.join('\n'));
  assert.ok(raw.events.length >= 15);
});

test('mapGdgEventIfLocal keeps only ID Jogja-Solo chapters', () => {
  const foreign = mapGdgEventIfLocal({
    title: 'Solo AI Sprint',
    start_date: '2027-02-01T10:00:00Z',
    chapter: { country: 'US', city: 'Miami', title: 'GDG Miami' },
  }, '2026-12-28');
  assert.equal(foreign, null);

  const otherIdCity = mapGdgEventIfLocal({
    title: 'GDG Semarang AI Day',
    start_date: '2027-02-01T10:00:00Z',
    chapter: { country: 'ID', city: 'Semarang', title: 'GDG Semarang' },
  }, '2026-12-28');
  assert.equal(otherIdCity, null);

  const jogja = mapGdgEventIfLocal({
    title: 'Build with AI Jogjakarta 2027',
    start_date: '2027-02-10T09:00:00Z',
    url: 'https://gdg.community.dev/events/details/build-with-ai-jogja/',
    chapter: { country: 'ID', city: 'Yogyakarta', chapter_location: 'Yogyakarta, Indonesia', title: 'GDG Jogjakarta - Yogyakarta, Indonesia' },
  }, '2026-12-28');
  assert.ok(jogja);
  assert.equal(jogja.region, 'jogja');
  assert.equal(jogja.category, 'ai');
  assert.equal(jogja.organizer, 'GDG Jogjakarta');
});

