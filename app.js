/* global L */

const CATEGORY_COLORS = {
  'تعليمي': '#285eb9',
  'صحي': '#c34a8c',
  'سكني': '#648b59',
  'فيلات': '#9c6b32',
  'تجاري': '#7756a8',
  'صناعي': '#3a8585',
  'مكاتب': '#424c5c',
  'ثقافي': '#bd6f2c',
  'رياضي': '#5373b9',
  'منتجعات': '#2586a9',
  'قصور': '#8e3e4d',
  'ترفيهي': '#d03f4b',
  'حضري': '#59656f',
};

const FALLBACK_COLOR = '#182335';
const els = {
  search: document.querySelector('#project-search'),
  classification: document.querySelector('#classification-filter'),
  year: document.querySelector('#year-filter'),
  reset: document.querySelector('#reset-filters'),
  resultCount: document.querySelector('#result-count'),
  classificationCount: document.querySelector('#classification-count'),
  placeCount: document.querySelector('#place-count'),
  status: document.querySelector('#archive-status'),
  legend: document.querySelector('#category-legend'),
  results: document.querySelector('#project-list'),
  summary: document.querySelector('#results-summary'),
  selected: document.querySelector('#selected-project'),
};

const state = { projects: [], selectedId: null, classification: 'all', year: 'all', query: '' };
const map = L.map('map', { zoomControl: false, minZoom: 4, maxBounds: [[19, 21], [35, 57]] }).setView([29.95, 31.68], 8);
L.control.zoom({ position: 'topleft' }).addTo(map);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19,
}).addTo(map);
const markers = L.layerGroup().addTo(map);
const projectMarkers = new Map();

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[character]);
}

function formatNumber(value) {
  return new Intl.NumberFormat('ar-EG').format(value);
}

function getFilteredProjects() {
  const query = state.query.trim().toLocaleLowerCase('ar-EG');
  return state.projects.filter((project) => {
    const haystack = `${project.title} ${project.original_folder_code} ${project.place} ${project.classification} ${project.archive_year}`.toLocaleLowerCase('ar-EG');
    return (state.classification === 'all' || project.classification === state.classification)
      && (state.year === 'all' || project.archive_year === Number(state.year))
      && (!query || haystack.includes(query));
  }).sort((a, b) => b.archive_year - a.archive_year || b.original_folder_code.localeCompare(a.original_folder_code));
}

function selectProject(id, centerMap = true) {
  state.selectedId = id;
  const project = state.projects.find((item) => item.id === id);
  if (project && centerMap && Number.isFinite(project.latitude) && Number.isFinite(project.longitude)) {
    map.invalidateSize(true);
    map.flyTo([project.latitude, project.longitude], 14, { duration: .7 });
  }
  render();
  requestAnimationFrame(() => document.querySelector(`[data-project-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}

function renderFilters() {
  const categories = [...new Set(state.projects.map((project) => project.classification))].sort((a, b) => a.localeCompare(b, 'ar'));
  const years = [...new Set(state.projects.map((project) => project.archive_year))].sort((a, b) => b - a);
  els.classification.innerHTML = `<option value="all">كل التصنيفات</option>${categories.map((category) => `<option value="${escapeHtml(category)}">${escapeHtml(category)}</option>`).join('')}`;
  els.year.innerHTML = `<option value="all">كل السنوات</option>${years.map((year) => `<option value="${year}">${year}</option>`).join('')}`;
  els.classification.value = state.classification;
  els.year.value = state.year;
}

function renderLegend() {
  const counts = new Map(state.projects.map((project) => [project.classification, 0]));
  state.projects.forEach((project) => counts.set(project.classification, counts.get(project.classification) + 1));
  els.legend.innerHTML = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b, 'ar')).map(([category, count]) => `
    <li><span class="category-dot" style="background:${CATEGORY_COLORS[category] || FALLBACK_COLOR}"></span><span>${escapeHtml(category)}</span><span class="count">${formatNumber(count)}</span></li>`).join('');
}

function renderStats(filtered) {
  els.resultCount.textContent = formatNumber(filtered.length);
  els.classificationCount.textContent = formatNumber(new Set(filtered.map((project) => project.classification)).size);
  els.placeCount.textContent = formatNumber(filtered.filter((project) => Number.isFinite(project.latitude) && Number.isFinite(project.longitude)).length);
  els.summary.textContent = `${formatNumber(filtered.length)} نتيجة`;
  const verifiedLocations = state.projects.filter((project) => Number.isFinite(project.latitude) && Number.isFinite(project.longitude)).length;
  els.status.textContent = `${formatNumber(state.projects.length)} مشروعًا في الأرشيف · ${formatNumber(verifiedLocations)} موقع مؤكد`;
}

function getDirectionsUrl(project) {
  if (!project || !Number.isFinite(project.latitude) || !Number.isFinite(project.longitude)) return '';
  const destination = encodeURIComponent(`${project.latitude},${project.longitude}`);
  return `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=driving`;
}

function showProjectOnMap(id) {
  const project = state.projects.find((item) => item.id === Number(id));
  if (!project || !Number.isFinite(project.latitude) || !Number.isFinite(project.longitude)) return;

  state.selectedId = project.id;
  render();

  const target = L.latLng(project.latitude, project.longitude);
  const marker = projectMarkers.get(project.id);

  const focusLocation = () => {
    map.stop();
    map.invalidateSize({ pan: false });

    // Fit a small area around the exact project coordinates so the pin
    // remains comfortably inside the visible map frame.
    const bounds = L.latLngBounds(
      [project.latitude - 0.0025, project.longitude - 0.0025],
      [project.latitude + 0.0025, project.longitude + 0.0025]
    );
    map.fitBounds(bounds, { padding: [90, 90], maxZoom: 16, animate: false });

    if (marker) {
      marker.setStyle({ radius: 17, color: '#ffffff', weight: 5, fillColor: '#e85229', fillOpacity: 1 });
      marker.bringToFront();
      marker.openPopup();
    }
  };

  requestAnimationFrame(() => requestAnimationFrame(focusLocation));
  window.setTimeout(focusLocation, 500);
}

function renderMarkers(filtered) {
  markers.clearLayers();
  projectMarkers.clear();
  filtered.filter((project) => Number.isFinite(project.latitude) && Number.isFinite(project.longitude)).forEach((project) => {
    const selected = project.id === state.selectedId;
    const markerColor = CATEGORY_COLORS[project.classification] || FALLBACK_COLOR;
    const marker = L.circleMarker([project.latitude, project.longitude], {
      radius: selected ? 11 : 8,
      color: '#fffdf9',
      weight: selected ? 4 : 3,
      fillColor: markerColor,
      fillOpacity: 1,
      opacity: 1,
    }).bindPopup(`<span class="map-popup-code">${escapeHtml(project.original_folder_code)}</span><h3 class="map-popup-title">${escapeHtml(project.title)}</h3><p class="map-popup-place">${escapeHtml(project.place)} · ${project.archive_year}</p>${project.project_status ? `<p class="map-popup-stage">${escapeHtml(project.project_status)}</p>` : ''}<a class="directions-link" href="${getDirectionsUrl(project)}" target="_blank" rel="noopener noreferrer">احصل على الاتجاهات ↗</a>`);
    marker.projectId = project.id;
    marker.on('click', () => selectProject(project.id, false));
    marker.addTo(markers);
    projectMarkers.set(project.id, marker);
  });
}

function renderSelectedProject(filtered) {
  let project = filtered.find((item) => item.id === state.selectedId);
  if (!project && filtered.length) project = filtered[0];
  if (!project) {
    state.selectedId = null;
    els.selected.innerHTML = '<p class="selection-placeholder">اختر مشروعًا من القائمة أو من الخريطة لعرض بياناته.</p>';
    return;
  }
  state.selectedId = project.id;
  const hasVerifiedCoordinates = Number.isFinite(project.latitude) && Number.isFinite(project.longitude);
  const locationLabel = hasVerifiedCoordinates ? 'موقع المشروع مؤكد' : 'الموقع المرشح (بحاجة للتحقق)';
  const locationNote = hasVerifiedCoordinates
    ? 'تم اعتماد إحداثيات موقع المشروع، ويظهر دبوسه على الخريطة.'
    : 'لن يظهر دبوس على الخريطة قبل اعتماد الإحداثيات.';
  els.selected.innerHTML = `
    <article class="selection-card">
      <span class="selection-code">${escapeHtml(project.original_folder_code)}</span>
      <h3>${escapeHtml(project.title)}</h3>
      ${project.project_status ? `<span class="project-stage-badge">${escapeHtml(project.project_status)}</span>` : ''}
      <dl class="project-meta">
        <div><dt>التصنيف</dt><dd>${escapeHtml(project.classification)}</dd></div>
        <div><dt>سنة الأرشيف</dt><dd>${project.archive_year}</dd></div>
        <div class="wide"><dt>${locationLabel}</dt><dd>${escapeHtml(project.place || "غير محدد")}</dd></div>
        <div><dt>تاريخ التصميم</dt><dd>${escapeHtml(project.design_date)}</dd></div>
      </dl>
      <small class="precision-note">${escapeHtml(project.location_precision)}. ${locationNote}</small>
      ${hasVerifiedCoordinates ? `<div class="location-actions"><button class="show-map-button" type="button" data-show-map="${project.id}">اعرض الموقع على الخريطة</button><a class="directions-button" href="${getDirectionsUrl(project)}" target="_blank" rel="noopener noreferrer">احصل على الاتجاهات عبر Google Maps ↗</a></div>` : ''}
    </article>`;
  els.selected.querySelector('[data-show-map]')?.addEventListener('click', () => showProjectOnMap(project.id));
}

function renderProjectList(filtered) {
  if (!filtered.length) {
    const emptyState = document.querySelector('#empty-state-template').content.cloneNode(true);
    els.results.replaceChildren(emptyState);
    els.results.querySelector('[data-reset]').addEventListener('click', resetFilters);
    return;
  }
  els.results.innerHTML = filtered.map((project) => `
    <li>
      <button class="project-row ${project.id === state.selectedId ? 'is-selected' : ''}" type="button" data-project-id="${project.id}">
        <span class="project-row-content">
          <span>
            <span class="project-code">${escapeHtml(project.original_folder_code)}</span>
            <h3>${escapeHtml(project.title)}</h3>
            <p>${escapeHtml(project.place)}</p>
            <span class="classification-label">${escapeHtml(project.classification)}</span>
            ${project.project_status ? `<span class="project-stage-badge project-stage-badge--small">${escapeHtml(project.project_status)}</span>` : ''}
          </span>
          <span class="year-badge">${project.archive_year}</span>
        </span>
      </button>
      ${Number.isFinite(project.latitude) && Number.isFinite(project.longitude) ? `<span class="list-location-actions"><button class="list-show-map" type="button" data-show-map="${project.id}">عرض على الخريطة</button><a class="list-directions-link" href="${getDirectionsUrl(project)}" target="_blank" rel="noopener noreferrer">الاتجاهات ↗</a></span>` : ''}
    </li>`).join('');
  els.results.querySelectorAll('[data-project-id]').forEach((button) => button.addEventListener('click', () => selectProject(Number(button.dataset.projectId))));
  els.results.querySelectorAll('[data-show-map]').forEach((button) => button.addEventListener('click', () => showProjectOnMap(Number(button.dataset.showMap))));
}

function render() {
  const filtered = getFilteredProjects();
  if (state.selectedId && !filtered.some((project) => project.id === state.selectedId)) state.selectedId = filtered[0]?.id || null;
  renderStats(filtered);
  renderSelectedProject(filtered);
  renderMarkers(filtered);
  renderProjectList(filtered);
}

function resetFilters() {
  state.query = '';
  state.classification = 'all';
  state.year = 'all';
  els.search.value = '';
  els.classification.value = 'all';
  els.year.value = 'all';
  render();
  map.flyTo([29.95, 31.68], 8, { duration: .55 });
}

function bindEvents() {
  els.search.addEventListener('input', (event) => { state.query = event.target.value; render(); });
  els.classification.addEventListener('change', (event) => { state.classification = event.target.value; render(); });
  els.year.addEventListener('change', (event) => { state.year = event.target.value; render(); });
  els.reset.addEventListener('click', resetFilters);
}

async function loadProjects() {
  try {
    const response = await fetch('./data/projects.json');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.projects = await response.json();
    state.selectedId = state.projects[0]?.id || null;
    renderFilters();
    renderLegend();
    bindEvents();
    render();
    const initialProject = state.projects.find((project) => project.id === state.selectedId);
    const refreshMap = () => {
      map.invalidateSize({ pan: false });
      if (initialProject && Number.isFinite(initialProject.latitude) && Number.isFinite(initialProject.longitude)) {
        map.setView([initialProject.latitude, initialProject.longitude], 14);
      }
    };
    const refreshMapSize = () => requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    const mapResizeObserver = new ResizeObserver(refreshMapSize);
    mapResizeObserver.observe(document.querySelector('.map-panel'));
    mapResizeObserver.observe(document.querySelector('#map'));
    requestAnimationFrame(() => requestAnimationFrame(refreshMap));
    window.addEventListener('load', refreshMapSize, { once: true });
    window.addEventListener('resize', refreshMapSize);
    setTimeout(refreshMapSize, 300);
    setTimeout(refreshMapSize, 1000);
  } catch (error) {
    els.status.textContent = 'تعذر تحميل قاعدة بيانات المشاريع.';
    els.selected.innerHTML = '<p class="selection-placeholder">شغّل الموقع من خادم محلي وفق تعليمات README.</p>';
    console.error(error);
  }
}

loadProjects();

