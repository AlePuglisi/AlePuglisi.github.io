/* dives.js - interactive dive map (MapLibre GL JS) for the /dives/ page */
(function () {
  'use strict';
  const C = window.DivesCore;
  const app = document.getElementById('dives-app');
  if (!app || !C) return;

  const BASE = app.dataset.base;
  const COLORS = { scuba: '#1e88e5', robot: '#e53935', both: '#8e24aa', photo: '#228b22' };
  // scuba / robot filter the dives; photo only HIGHLIGHTS photogrammetry sites on top of the others
  const state = { scuba: true, robot: true, photo: true };
  const $ = sel => app.querySelector(sel);
  let model = null, map = null, hoverPopup = null, fallback = false;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => (/^\s*(javascript|data|vbscript):/i.test(u) ? '#' : u);
  const fmtDepth = v => (v == null ? '-' : v + ' m');
  const fmtDur = v => (v == null ? '-' : v + ' min');

  const isVisible = d => (d.type === 'robot' ? state.robot : state.scuba);
  const visibleDives = s => s.dives.filter(isVisible);

  function links(d) {
    const out = [];
    if (d.report) out.push('<a href="' + esc(safeUrl(d.report)) + '">Report &rarr;</a>');
    return out.join(' &middot; ');
  }

  function popupHtml(s) {
    const v = visibleDives(s);
    const rows = v.map(d => {
      const icons = (d.type === 'robot' ? '<span title="Robot dive">&#129302;</span>'
                                        : '<span title="Scuba dive">&#129343;</span>') +
                    (d.photo ? '<span title="Photogrammetry">&#128247;</span>' : '');
      return '<tr><td>' + esc(C.fmtDate(d.date)) + '</td><td>' + esc(fmtDepth(d.depth)) + '</td><td>' +
             esc(fmtDur(d.duration)) + '</td><td>' + icons + '</td><td>' + links(d) + '</td></tr>';
    }).join('');
    const sum = C.summarize(v);
    return '<div class="dv-popup"><h4>' + esc(s.site) + '</h4>' +
           '<div class="dv-sub">' + esc(s.country || '') + (s.country ? ' &middot; ' : '') +
           sum.dives + ' dive' + (sum.dives > 1 ? 's' : '') +
           (sum.maxDepth != null ? ' &middot; max ' + sum.maxDepth + ' m' : '') + '</div>' +
           '<div class="dv-scroll"><table>' + rows + '</table></div></div>';
  }

  function features() {
    const out = [];
    model.sites.forEach(s => {
      if (s.lat == null) return;
      const v = visibleDives(s);
      if (!v.length) return;
      const types = new Set(v.map(d => d.type));
      out.push({
        type: 'Feature', geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: { key: s.key, site: s.site, n: v.length, kind: types.size > 1 ? 'both' : v[0].type, photo: v.some(d => d.photo) }
      });
    });
    return out;
  }

  function fit() {
    const f = features();
    if (!f.length || !map) return;
    if (f.length === 1) { map.flyTo({ center: f[0].geometry.coordinates, zoom: 10, duration: 900 }); return; }
    const b = new maplibregl.LngLatBounds();
    f.forEach(x => b.extend(x.geometry.coordinates));
    map.fitBounds(b, { padding: { top: 70, bottom: 50, left: 50, right: 50 }, maxZoom: 9, duration: 900 });
  }

  function renderStats() {
    const vis = model.dives.filter(isVisible);
    const s = C.summarize(vis);
    $('#dv-stats').innerHTML = '<b>' + s.dives + '</b> dives &middot; <b>' + s.sites + '</b> sites' +
      (s.maxDepth != null ? ' &middot; deepest <b>' + s.maxDepth + ' m</b>' : '') +
      ' &middot; <b>' + s.hours.toFixed(1) + ' h</b> underwater';
  }

  function render(refit) {
    if (fallback) { renderFallback(); renderStats(); return; }
    if (map && map.getSource('dives')) {
      map.getSource('dives').setData({ type: 'FeatureCollection', features: features() });
      if (refit) fit();
    }
    renderStats();
  }

  // ---- no WebGL (hardware acceleration off, blocked GPU, some embedded browsers): show a list instead of the map
  function webglOk() {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  function renderFallback() {
    const rows = model.sites.map(s => ({ s, v: visibleDives(s) })).filter(x => x.v.length)
      .sort((a, b) => b.v.length - a.v.length || a.s.site.localeCompare(b.s.site));
    const body = rows.map(({ s, v }) => {
      const sum = C.summarize(v);
      const icons = (v.some(d => d.type !== 'robot') ? '&#129343;' : '') + (v.some(d => d.type === 'robot') ? '&#129302;' : '') +
                    (v.some(d => d.photo) ? '&#128247;' : '');
      const reps = v.filter(d => d.report).map(d => '<a href="' + esc(safeUrl(d.report)) + '">' + esc(C.fmtDate(d.date)) + ' &rarr;</a>').join('<br>');
      return '<tr><td>' + esc(s.site) + '</td><td>' + esc(s.country || '') + '</td><td>' + sum.dives + '</td><td>' +
             (sum.maxDepth != null ? sum.maxDepth + ' m' : '-') + '</td><td>' + icons + '</td><td>' + reps + '</td></tr>';
    }).join('');
    $('#dv-panel-map').innerHTML = '<div class="dv-list-wrap"><table class="dv-list"><thead><tr><th>Site</th><th>Country</th>' +
      '<th>Dives</th><th>Max depth</th><th></th><th>Reports</th></tr></thead><tbody>' + body + '</tbody></table></div>';
  }

  function enableFallback(err) {
    if (err) console.error('[dives] map could not start:', err);
    fallback = true;
    map = null;
    const el = $('#dv-notice');
    el.hidden = false;
    el.textContent = 'The interactive map needs WebGL, which is disabled in this browser, so a list is shown instead. ' +
      'To get the map: turn on hardware acceleration (Chrome/Edge: Settings > System > "Use graphics acceleration when available"; ' +
      'Firefox: Settings > General > Performance), restart the browser and reload.';
    renderFallback();
    renderStats();
  }

  function warnMissing() {
    if (model.missing.length) {
      console.warn('[dives] sites without coordinates (not shown on the map):',
                   model.missing.map(x => x.site).join(' | '));
    }
  }

  function renderCards() {
    const list = model.dives.filter(d => d.photo);
    const box = $('#dv-cards');
    if (!list.length) {
      box.innerHTML = '<p class="dv-empty">No photogrammetry dives yet. Set <code>photogrammetry=yes</code> for a dive in ' +
                      '<code>extras.csv</code> and it will appear here.</p>';
      return;
    }
    box.innerHTML = list.map(d => {
      const s = model.sites.find(x => x.key === C.normSite(d.site));
      const thumb = d.thumb ? '<img loading="lazy" src="' + esc(safeUrl(d.thumb)) + '" alt="">' : '<div class="dv-nothumb">&#128247;</div>';
      const locate = s && s.lat != null ? '<button type="button" data-key="' + esc(s.key) + '">&#128205; Show on map</button>' : '';
      return '<article class="dv-card"><div class="dv-thumb">' + thumb + '</div><div class="dv-card-body"><h3>' +
        esc(d.title || d.site) + '</h3><p>' + esc(d.site) + ' &middot; ' + esc(C.fmtDate(d.date)) + ' &middot; ' +
        esc(fmtDepth(d.depth)) + '</p><p class="dv-links">' + links(d) + ' ' + locate + '</p></div></article>';
    }).join('');
  }

  function showTab(name) {
    app.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    $('#dv-panel-map').hidden = name !== 'map';
    $('#dv-panel-photo').hidden = name !== 'photo';
    $('#dv-legend').hidden = name !== 'map';
    if (name === 'map' && map) setTimeout(() => map.resize(), 0);
  }

  function initMap() {
    map = new maplibregl.Map({
      container: 'dv-map', center: [12, 38], zoom: 3, pitch: 35, maxPitch: 80,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          sat: { type: 'raster', tileSize: 256, maxzoom: 19,
                 tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
                 attribution: 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community' },
          labels: { type: 'raster', tileSize: 256, maxzoom: 19,
                    tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}'],
                    attribution: 'Boundaries &copy; OpenStreetMap contributors | Powered by Esri' },
          dem: { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 15,
                 tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
                 attribution: 'Elevation: <a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles</a> on AWS' }
        },
        layers: [{ id: 'sat', type: 'raster', source: 'sat' }, { id: 'labels', type: 'raster', source: 'labels' }],
        terrain: { source: 'dem', exaggeration: 1.5 }
      }
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.FullscreenControl(), 'top-right');
    map.addControl(new maplibregl.TerrainControl({ source: 'dem', exaggeration: 1.5 }), 'top-right');
    map.addControl(new maplibregl.ScaleControl(), 'bottom-left');

    map.on('load', () => {
      map.addSource('dives', { type: 'geojson', data: { type: 'FeatureCollection', features: features() } });
      map.addLayer({
        id: 'dives', type: 'circle', source: 'dives',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 1, 7, 10, 14],
          'circle-color': ['match', ['get', 'kind'], 'robot', COLORS.robot, 'both', COLORS.both, COLORS.scuba],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
          'circle-opacity': 0.92
        }
      });
      const base = ['interpolate', ['linear'], ['get', 'n'], 1, 7, 10, 14];
      const vis = state.photo ? 'visible' : 'none';
      map.addLayer({
        id: 'photo-ring', type: 'circle', source: 'dives', filter: ['==', ['get', 'photo'], true],
        layout: { visibility: vis },
        paint: { 'circle-radius': ['+', base, 5], 'circle-color': COLORS.photo, 'circle-opacity': 0.28,
                 'circle-stroke-width': 3.5, 'circle-stroke-color': COLORS.photo }
      });
      map.addLayer({
        id: 'photo-ring-outer', type: 'circle', source: 'dives', filter: ['==', ['get', 'photo'], true],
        layout: { visibility: vis },
        paint: { 'circle-radius': ['+', base, 8.5], 'circle-opacity': 0, 'circle-stroke-width': 1.5,
                 'circle-stroke-color': '#ffffff', 'circle-stroke-opacity': 0.9 }
      });
      map.moveLayer('dives');   // dots stay on top of the highlight rings
      fit();

      hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'dv-hover' });
      map.on('mousemove', 'dives', e => {
        map.getCanvas().style.cursor = 'pointer';
        const p = e.features[0].properties;
        hoverPopup.setLngLat(e.features[0].geometry.coordinates)
          .setHTML('<b>' + esc(p.site) + '</b> &middot; ' + p.n + ' dive' + (p.n > 1 ? 's' : '')).addTo(map);
      });
      map.on('mouseleave', 'dives', () => { map.getCanvas().style.cursor = ''; hoverPopup.remove(); });
      map.on('click', 'dives', e => {
        const s = model.sites.find(x => x.key === e.features[0].properties.key);
        if (!s) return;
        hoverPopup.remove();
        new maplibregl.Popup({ maxWidth: '360px', offset: 12 }).setLngLat([s.lon, s.lat]).setHTML(popupHtml(s)).addTo(map);
      });
    });
  }

  function flyToSite(key) {
    const s = model.sites.find(x => x.key === key);
    if (!s || s.lat == null) return;
    showTab('map');
    if (!map) return;
    map.flyTo({ center: [s.lon, s.lat], zoom: 12, pitch: 55, duration: 1600 });
  }

  function bind() {
    app.querySelectorAll('#dv-legend [data-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.filter;
        state[k] = !state[k];
        btn.setAttribute('aria-pressed', String(state[k]));
        if (k === 'photo') {
          ['photo-ring', 'photo-ring-outer'].forEach(id => map && map.getLayer(id) &&
            map.setLayoutProperty(id, 'visibility', state.photo ? 'visible' : 'none'));
        } else {
          render(true);
        }
      });
    });
    app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
    $('#dv-cards').addEventListener('click', e => {
      const b = e.target.closest('button[data-key]');
      if (b) flyToSite(b.dataset.key);
    });
  }

  C.load(BASE).then(m => {
    model = m;
    bind();
    warnMissing();
    renderCards();
    renderStats();
    if (!webglOk()) { enableFallback(); return; }
    try { initMap(); } catch (e) { enableFallback(e); }
  }).catch(err => {
    console.error(err);
    const el = $('#dv-notice');
    el.hidden = false;
    el.textContent = 'Could not load the dive data: ' + err.message;
  });
})();