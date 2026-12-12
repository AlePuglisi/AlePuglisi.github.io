/* locate.js - helper to assign coordinates to dive sites and export sites.csv */
(function () {
  'use strict';
  const C = window.DivesCore;
  const root = document.getElementById('dv-locate');
  if (!root || !C) return;
  const $ = id => document.getElementById(id);
  const STORE = 'dives-locate-v1';
  let sites = [], selected = null, map = null, marker = null, candidate = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const status = s => (s.lat == null ? ['&#10007;', 'missing'] : s.confidence === 'exact' ? ['&#10003;', 'exact'] : ['&asymp;', s.confidence || 'approx']);

  function loadEdits() { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { return {}; } }
  function saveEdits() {
    const o = {};
    sites.forEach(s => { if (s.edited) o[s.key] = { lat: s.lat, lon: s.lon, confidence: s.confidence }; });
    try { localStorage.setItem(STORE, JSON.stringify(o)); } catch (e) { /* storage unavailable */ }
  }

  function geojson() {
    return { type: 'FeatureCollection', features: sites.filter(s => s.lat != null).map(s => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      properties: { key: s.key, site: s.site, exact: s.confidence === 'exact' } })) };
  }

  function renderList() {
    $('lc-list').innerHTML = sites.map(s => {
      const st = status(s);
      return '<button type="button" class="lc-item" data-key="' + esc(s.key) + '"' +
        (selected && selected.key === s.key ? ' aria-current="true"' : '') + '><span class="lc-st" title="' + st[1] + '">' + st[0] +
        '</span>' + esc(s.site) + ' <small>(' + s.dives.length + ')</small></button>';
    }).join('');
    const missing = sites.filter(s => s.lat == null).length;
    const approx = sites.filter(s => s.lat != null && s.confidence !== 'exact').length;
    $('lc-count').innerHTML = '<small>' + missing + ' missing &middot; ' + approx + ' approximate &middot; ' +
      (sites.length - missing - approx) + ' exact</small>';
    $('lc-out').value = C.sitesToCsv(sites);
  }

  function refresh() {
    if (map && map.getSource('sites')) map.getSource('sites').setData(geojson());
    renderList();
  }

  function setMarker() {
    if (marker) { marker.remove(); marker = null; }
    if (!selected || selected.lat == null) return;
    marker = new maplibregl.Marker({ draggable: true, color: '#e53935' }).setLngLat([selected.lon, selected.lat]).addTo(map);
    marker.on('dragend', () => { const p = marker.getLngLat(); setCoords(p.lat, p.lng, 'exact', true); });
  }

  function select(key) {
    selected = sites.find(s => s.key === key) || null;
    $('lc-sel').innerHTML = selected ? 'Selected: <b>' + esc(selected.site) + '</b>' +
      (selected.note ? '<br><small>' + esc(selected.note) + '</small>' : '') : '<b>Select a site below</b>';
    if (selected && selected.lat != null) map.flyTo({ center: [selected.lon, selected.lat], zoom: Math.max(map.getZoom(), 9), duration: 800 });
    setMarker();
    renderList();
  }

  function setCoords(lat, lon, conf, keepView) {
    if (!selected) { alert('Select a site in the list first.'); return; }
    selected.lat = lat; selected.lon = lon; selected.confidence = conf; selected.edited = true;
    if (!keepView) map.flyTo({ center: [lon, lat], duration: 600 });
    setMarker(); saveEdits(); refresh();
  }

  async function search(q) {
    const box = $('lc-results');
    box.innerHTML = '<small>Searching...</small>';
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=5&q=' + encodeURIComponent(q));
      const data = await r.json();
      box.innerHTML = data.length ? data.map((d, i) => '<button type="button" data-i="' + i + '">' + esc(d.display_name) + '</button>').join('') : '<small>No result.</small>';
      box.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        const d = data[+b.dataset.i];
        candidate = { lat: parseFloat(d.lat), lon: parseFloat(d.lon) };
        map.flyTo({ center: [candidate.lon, candidate.lat], zoom: 12 });
        box.innerHTML = '<button type="button" id="lc-use">Use this position for ' + esc(selected ? selected.site : '(select a site first)') + '</button>';
        $('lc-use').onclick = () => { setCoords(candidate.lat, candidate.lon, 'approx'); box.innerHTML = ''; };
      };
    } catch (e) { box.innerHTML = '<small>Search failed (' + esc(e.message) + ').</small>'; }
  }

  function init(model) {
    sites = model.sites.slice().sort((a, b) => (a.lat == null) - (b.lat == null) || a.site.localeCompare(b.site));
    const edits = loadEdits();
    sites.forEach(s => { const e = edits[s.key]; if (e) { s.lat = e.lat; s.lon = e.lon; s.confidence = e.confidence; s.edited = true; } });

    map = new maplibregl.Map({
      container: 'lc-map', center: [12, 38], zoom: 3,
      style: { version: 8, sources: {
        sat: { type: 'raster', tileSize: 256, maxzoom: 19, tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
               attribution: 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community' },
        labels: { type: 'raster', tileSize: 256, maxzoom: 19, tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
                  attribution: 'Boundaries &copy; OpenStreetMap contributors | Powered by Esri' } },
        layers: [{ id: 'sat', type: 'raster', source: 'sat' }, { id: 'labels', type: 'raster', source: 'labels' }] }
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('load', () => {
      map.addSource('sites', { type: 'geojson', data: geojson() });
      map.addLayer({ id: 'sites', type: 'circle', source: 'sites', paint: {
        'circle-radius': 6, 'circle-color': ['case', ['get', 'exact'], '#43a047', '#fb8c00'],
        'circle-stroke-width': 1.5, 'circle-stroke-color': '#fff' } });
      map.on('click', e => {
        const f = map.queryRenderedFeatures(e.point, { layers: ['sites'] });
        if (f.length) select(f[0].properties.key);
        else if (selected) setCoords(e.lngLat.lat, e.lngLat.lng, 'exact', true);
      });
    });

    $('lc-list').addEventListener('click', e => { const b = e.target.closest('.lc-item'); if (b) select(b.dataset.key); });
    $('lc-search').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.value.trim()) search(e.target.value.trim()); });
    $('lc-paste').addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const m = /(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/.exec(e.target.value);
      if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) { setCoords(+m[1], +m[2], 'exact'); e.target.value = ''; }
      else alert('Could not read the coordinates. Use the format: 27.8142, 33.9204');
    });
    $('lc-copy').onclick = () => { $('lc-out').select(); navigator.clipboard.writeText($('lc-out').value).catch(() => document.execCommand('copy')); };
    $('lc-dl').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([$('lc-out').value], { type: 'text/csv' }));
      a.download = 'sites.csv'; a.click(); URL.revokeObjectURL(a.href);
    };
    $('lc-reset').onclick = () => { if (confirm('Discard all unsaved edits made in this browser?')) { try { localStorage.removeItem(STORE); } catch (e) {} location.reload(); } };
    renderList();
  }

  C.load(root.dataset.base).then(init).catch(err => { root.innerHTML = '<p>Could not load data: ' + esc(err.message) + '</p>'; });
})();
