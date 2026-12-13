/* dives-core.js
 * Data layer for the Dives section: loads the three CSV files and joins them.
 *   logbook-scuba.csv : raw SSI export (overwrite it whenever you re-export)
 *   sites.csv         : site name -> lat/lon (columns: site,lat,lon; you maintain it)
 *   extras.csv        : robot dives, photogrammetry flags, report links
 * Works in the browser (window.DivesCore) and in node (for tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DivesCore = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MONTHS = { jan: 0, gen: 0, feb: 1, mar: 2, apr: 3, may: 4, mag: 4, jun: 5, giu: 5,
                   jul: 6, lug: 6, aug: 7, ago: 7, sep: 8, set: 8, oct: 9, ott: 9, nov: 10, dec: 11, dic: 11 };
  const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const normKey = s => String(s == null ? '' : s).replace(/^\uFEFF/, '').replace(/[’'`´"]/g, '')
                         .replace(/\s+/g, ' ').trim().toLowerCase();
  const normSite = s => clean(String(s == null ? '' : s).normalize('NFC')).toLowerCase();
  const num = s => { const m = /-?\d+(?:[.,]\d+)?/.exec(String(s == null ? '' : s)); return m ? parseFloat(m[0].replace(',', '.')) : null; };
  // dive type of a row of extras.csv: robot | photo (photogrammetry only, no dive) | scuba
  const normType = (t, fallback) => {
    t = clean(t).toLowerCase();
    if (t === 'robot') return 'robot';
    if (t === 'photo' || t === 'photogrammetry') return 'photo';
    if (t === 'scuba') return 'scuba';
    return fallback;
  };
  const yes = s => /^(1|y|yes|true|si|sì|x)$/i.test(clean(s));

  // Column names of the SSI export (Italian and English), apostrophes removed + lowercase.
  const COLS = {
    nr: ['nr.', 'nr', 'no.', 'no', '#'],
    date: ['data', 'date'],
    time: ['ora', 'time'],
    site: ['sito dimmersione', 'dive site', 'site', 'sito'],
    country: ['paese', 'country'],
    kind: ['tipo dimmersione', 'dive type'],
    subkind: ['scegliere il tipo di immersione', 'choose dive type'],
    depth: ['profondità', 'profondita', 'depth', 'max depth'],
    duration: ['durata', 'duration'],
    temp: ['temperatura dellacqua', 'water temperature'],
    center: ['training center']
  };

  function reader(row) {
    const map = {};
    Object.keys(row).forEach(k => { map[normKey(k)] = row[k]; });
    return name => {
      for (const c of COLS[name]) if (c in map && clean(map[c]) !== '') return clean(map[c]);
      return '';
    };
  }

  function parseDate(s) {
    s = clean(s);
    let m = /^(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\.?\s+(\d{4})$/.exec(s);
    if (m) {
      const mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
      if (mo !== undefined) return new Date(Date.UTC(+m[3], mo, +m[1]));
    }
    m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return null;
  }

  function fmtDate(d) {
    if (!d) return '';
    return String(d.getUTCDate()).padStart(2, '0') + ' ' + MONTH_NAMES[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  const validCoord = (lat, lon) => lat != null && lon != null && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;

  function extraFields(ex) {
    return {
      photo: yes(ex.photogrammetry),
      report: clean(ex.report),
      model: clean(ex.model),
      thumb: clean(ex.thumb),
      title: clean(ex.title),
      notes: clean(ex.notes)
    };
  }

  /** Join the three tables. Pure function: easy to test. */
  function buildModel(logRows, siteRows, extraRows) {
    logRows = logRows || []; siteRows = siteRows || []; extraRows = extraRows || [];

    const siteTbl = new Map();
    siteRows.forEach(r => {
      const name = clean(r.site);
      if (!name) return;
      let lat = num(r.lat), lon = num(r.lon);
      if (!validCoord(lat, lon)) { lat = null; lon = null; }
      siteTbl.set(normSite(name), { lat, lon });
    });

    const extraByNr = new Map();
    const standalone = [];
    extraRows.forEach(r => {
      if (clean(r.nr)) extraByNr.set(clean(r.nr), r);
      else if (clean(r.site)) standalone.push(r);
    });

    const dives = [];
    logRows.forEach((row, i) => {
      const g = reader(row);
      const site = g('site');
      if (!site) return;
      const nr = g('nr');
      const ex = extraByNr.get(nr) || {};
      const type = normType(ex.type, 'scuba') === 'robot' ? 'robot' : 'scuba';   // an SSI dive is scuba, or a robot dive
      dives.push(Object.assign({
        id: 'ssi-' + (nr || i), nr, source: 'ssi', type,
        date: parseDate(g('date')), time: g('time'), site, country: g('country'),
        depth: num(g('depth')), duration: num(g('duration')), temp: num(g('temp')),
        center: g('center'), tags: [g('kind'), g('subkind')].filter(Boolean).join(' · ')
      }, extraFields(ex)));
    });

    standalone.forEach((r, i) => {
      const type = normType(r.type, 'robot');                                  // empty type = robot dive
      let lat = num(r.lat), lon = num(r.lon);
      if (!validCoord(lat, lon)) { lat = null; lon = null; }
      dives.push(Object.assign({
        id: 'extra-' + i, nr: '', source: 'extra', type,
        date: parseDate(r.date), time: '', site: clean(r.site), country: clean(r.country),
        depth: num(r.depth), duration: num(r.duration), temp: null, center: '', tags: '',
        _lat: lat, _lon: lon
      }, extraFields(r), type === 'photo' ? { photo: true } : {}));
    });

    dives.sort((a, b) => (b.date ? b.date.getTime() : 0) - (a.date ? a.date.getTime() : 0));

    const sites = new Map();
    dives.forEach(d => {
      const key = normSite(d.site);
      let s = sites.get(key);
      if (!s) {
        const t = siteTbl.get(key) || {};
        s = { key, site: d.site, country: d.country, lat: t.lat == null ? null : t.lat, lon: t.lon == null ? null : t.lon, dives: [] };
        sites.set(key, s);
      }
      if (s.lat == null && d._lat != null) { s.lat = d._lat; s.lon = d._lon; }
      if (!s.country && d.country) s.country = d.country;
      s.dives.push(d);
    });

    const list = Array.from(sites.values());
    return { dives, sites: list, missing: list.filter(s => s.lat == null) };
  }

  function summarize(dives) {
    const sites = new Set(dives.map(d => normSite(d.site)));
    const depths = dives.map(d => d.depth).filter(v => v != null);
    const minutes = dives.reduce((a, d) => a + (d.duration || 0), 0);
    return { dives: dives.length, sites: sites.size, maxDepth: depths.length ? Math.max.apply(null, depths) : null, hours: minutes / 60 };
  }

  async function fetchCsv(url, optional) {
    if (typeof Papa === 'undefined') throw new Error('PapaParse is not loaded');
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) {
      if (optional) return [];
      throw new Error(url + ' -> HTTP ' + res.status);
    }
    const text = (await res.text()).replace(/^\uFEFF/, '');
    return Papa.parse(text, { header: true, skipEmptyLines: true,
                              transformHeader: h => h.replace(/^\uFEFF/, '').trim() }).data;
  }

  async function load(base) {
    base = base.replace(/\/$/, '');
    const [log, sites, extras] = await Promise.all([
      fetchCsv(base + '/logbook-scuba.csv', false),
      fetchCsv(base + '/sites.csv', true),
      fetchCsv(base + '/extras.csv', true)
    ]);
    return buildModel(log, sites, extras);
  }

  return { buildModel, summarize, load, fmtDate, normSite, parseDate, num };
}));
