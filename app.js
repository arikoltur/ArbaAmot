/* ===================================================
   ארבע אמותיי — Map Application
   Roles: farmer (mark fields) | buyer (purchase cells)
   =================================================== */

const PEA_METERS     = 2.306;
const CELL_LAT       = PEA_METERS / 111320;
const GRID_MIN_ZOOM  = 17;
const PRICE_ISRAEL   = 300;   // ₪ לתושבי ישראל
const PRICE_DIASPORA = 500;   // ₪ לתפוצות

// חלוקת הכנסות לפי מחיר
const PRICE_BREAKDOWN = {
  300: { farmer: 50, entrepreneur: 10, poorFund: 150, operations: 90  },
  500: { farmer: 50, entrepreneur: 10, poorFund: 300, operations: 140 },
};

function getPricePerCell() {
  const geo = currentUser?.geoLocation;
  return (geo && geo.countryCode === "IL") ? PRICE_ISRAEL : PRICE_DIASPORA;
}

/* ── Demo seed data ── */
const DEMO_FIELDS = [
  {
    id: "yasmin",
    name: "שכונת היסמין — קרית גת",
    description: "שדה חיטה בשולי שכונת היסמין. בעלים: משפחת לוי",
    ownerName: "דוד לוי",
    lat: 31.6073, lng: 34.7726,
    southWest: [31.6040, 34.7690],
    northEast:  [31.6110, 34.7760],
    published: true,
  },
  {
    id: "emek",
    name: "עמק יזרעאל — מגדל העמק",
    description: "שדה שעורה בעמק יזרעאל. בעלים: קיבוץ גבת",
    ownerName: "קיבוץ גבת",
    lat: 32.6784, lng: 35.2399,
    southWest: [32.6750, 35.2360],
    northEast:  [32.6820, 35.2440],
    published: true,
  },
  {
    id: "negev",
    name: "נגב הצפוני — ליד לקיה",
    description: "שדה עגבניות בנגב הצפוני. בעלים: מושב להבים",
    ownerName: "יוסי כהן",
    lat: 31.3680, lng: 34.8680,
    southWest: [31.3640, 34.8640],
    northEast:  [31.3720, 34.8720],
    published: true,
  },
];

/* ── Runtime state ── */
let map;
let currentUser   = null;
let currentMode   = "view";
let activeField   = null;   // { field, cells[], layers[] }
let activeFieldId = null;   // tracks which card is highlighted
let selectedCells = new Set();
let userFields    = [];

/* Drawing state */
let isDrawing = false, drawStart = null, drawRect = null;

/* ══════════════════════════════════════════
   BOOT
══════════════════════════════════════════ */
window.addEventListener("DOMContentLoaded", () => {
  const stored = sessionStorage.getItem("arba_user");
  currentUser = stored
    ? JSON.parse(stored)
    : { name: "אורח", email: "", role: "buyer" };

  applyRole();
  initMap();
  initSearch();
  initPaymentModal();
  initFab();

  // בקש מיקום GPS מיד עם כניסה לדף המפה (לכל המשתמשים)
  if (!currentUser.geoLocation) {
    resolveUserLocation();
  }

  setTimeout(() => {
    const loc = currentUser.location;
    if (loc) {
      map.flyTo([loc.lat, loc.lng], 16, { duration: 1.4 });
    } else if (currentUser.role === "buyer") {
      openField(DEMO_FIELDS[0]);
    }
  }, 800);
});

/* ══════════════════════════════════════════
   ROLE SETUP
══════════════════════════════════════════ */
function applyRole() {
  const { name, role } = currentUser;
  const isFarmer = role === "farmer";

  document.getElementById("header-subtitle").textContent =
    isFarmer ? "ממשק חקלאי" : "מפת שדות";

  // Header nav
  const nav = document.getElementById("header-nav");
  nav.innerHTML = isFarmer
    ? `<button class="btn-nav active" onclick="setMode('view')">שדות שלי</button>
       <button class="btn-nav" onclick="setMode('draw')">סמן שדה חדש</button>`
    : `<button class="btn-nav active">מפת שדות</button>
       <button class="btn-nav" onclick="showMyPurchases()">הרכישות שלי</button>`;

  // User chip
  document.getElementById("header-user").innerHTML = `
    <div class="user-chip ${role}">
      <i class="fa-solid fa-${isFarmer ? 'tractor' : 'seedling'}"></i>
      <span>${name}</span>
      <span class="chip-role">${isFarmer ? 'חקלאי' : 'קונה'}</span>
      <button onclick="logout()" title="יציאה"
        style="background:none;border:none;color:rgba(255,255,255,.7);cursor:pointer;margin-right:4px">
        <i class="fa-solid fa-right-from-bracket"></i>
      </button>
    </div>`;

  // Show correct sidebar sections
  document.getElementById("farmer-tools").style.display   = isFarmer ? "block" : "none";
  document.getElementById("buyer-fields-section").style.display = isFarmer ? "none" : "block";

  if (!isFarmer) renderBuyerFieldsList();
}

/* ══════════════════════════════════════════
   BUYER: FIELDS LIST
══════════════════════════════════════════ */
function allPublishedFields() {
  return [...DEMO_FIELDS, ...userFields].filter(f => f.published);
}

function fieldCellStats(field) {
  // Quick estimate before grid is built (uses same hash logic as buildGrid)
  const [swLat, swLng] = field.southWest;
  const [neLat, neLng] = field.northEast;
  const rows = Math.ceil((neLat - swLat) / CELL_LAT);
  let total = 0, taken = 0;
  for (let r = 0; r < rows; r++) {
    const lat1 = swLat + r * CELL_LAT, lat2 = lat1 + CELL_LAT;
    const cellLng = PEA_METERS / (111320 * Math.cos(((lat1+lat2)/2) * Math.PI/180));
    const cols = Math.ceil((neLng - swLng) / cellLng);
    for (let c = 0; c < cols; c++) {
      total++;
      const hash = (r * 31 + c * 17 + field.id.charCodeAt(0)) % 7;
      if (hash < 2) taken++;
    }
  }
  return { total, taken, available: total - taken };
}

function renderBuyerFieldsList() {
  const list = document.getElementById("fields-list");
  if (!list) return;
  list.innerHTML = "";

  const fields = allPublishedFields();
  if (!fields.length) {
    list.innerHTML = `<p style="font-size:.8rem;color:#aab7c4;text-align:center;padding:10px">
      אין שדות זמינים כרגע</p>`;
    return;
  }

  fields.forEach(field => {
    const stats = fieldCellStats(field);
    const pct   = stats.total ? Math.round((stats.taken / stats.total) * 100) : 0;
    const nearFull = pct > 70;

    const card = document.createElement("div");
    card.className = "field-card" + (field.id === activeFieldId ? " active-card" : "");
    card.dataset.fieldId = field.id;
    card.innerHTML = `
      <div class="fc-top">
        <span class="fc-name">${field.name}</span>
        <span class="fc-price">₪${PRICE_ISRAEL}/יח׳</span>
      </div>
      <div class="fc-owner">
        <i class="fa-solid fa-tractor" style="font-size:.7rem"></i>
        ${field.ownerName}
      </div>
      <div class="fc-bar-wrap">
        <div class="fc-bar ${nearFull ? 'near-full' : ''}" style="width:${pct}%"></div>
      </div>
      <div class="fc-stats">
        <span class="fc-avail">${stats.available} פנויות</span>
        <span>${pct}% נמכר</span>
      </div>`;

    card.addEventListener("click", () => {
      // Remove active from all cards
      document.querySelectorAll(".field-card").forEach(c => c.classList.remove("active-card"));
      card.classList.add("active-card");
      activeFieldId = field.id;
      openField(field);
    });

    list.appendChild(card);
  });
}

/* ══════════════════════════════════════════
   MAP INIT
══════════════════════════════════════════ */
function initMap() {
  map = L.map("map", { center: [31.6073, 34.7726], zoom: 13 });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap", maxZoom: 21,
  }).addTo(map);

  injectStyles();
  [...DEMO_FIELDS, ...userFields].forEach(renderFieldMarker);

  map.on("zoomend moveend", onMapMove);
  map.on("mousedown",  onMapMouseDown);
  map.on("mousemove",  onMapMouseMove);
  map.on("mouseup",    onMapMouseUp);

  onMapMove();
}

function injectStyles() {
  if (document.getElementById("fm-style")) return;
  const s = document.createElement("style");
  s.id = "fm-style";
  s.textContent = `
    .field-marker{display:flex;flex-direction:column;align-items:center;cursor:pointer;filter:drop-shadow(0 2px 4px rgba(0,0,0,.4))}
    .field-marker span:first-child{font-size:24px}
    .fm-label{background:rgba(30,92,48,.92);color:#fff;font-size:10px;padding:2px 8px;border-radius:10px;
      white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis;margin-top:2px}
    .fm-label.mine{background:rgba(201,162,39,.95);color:#1a1a2e}
    .user-chip{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.15);
      border-radius:20px;padding:5px 12px;color:#fff;font-size:.82rem}
    .user-chip .chip-role{font-size:.7rem;background:rgba(255,255,255,.2);padding:1px 7px;border-radius:10px}
    .field-owner{display:flex;align-items:center;gap:6px;font-size:.8rem;color:#566573;margin-bottom:8px}
    .field-desc-text{font-size:.82rem;color:#566573;margin-top:4px;line-height:1.5}
    .btn-action{width:100%;padding:9px;border:none;border-radius:8px;cursor:pointer;
      font-size:.85rem;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px}
    .green-btn{background:#2d7a45;color:#fff}
    .stat-value.green{color:#2d7a45}
    .stat-value.red{color:#c0392b}
  `;
  document.head.appendChild(s);
}

/* ══════════════════════════════════════════
   FIELD MARKERS
══════════════════════════════════════════ */
function renderFieldMarker(field) {
  const isMine = currentUser.role === "farmer" && field.ownerName === currentUser.name;
  const icon = L.divIcon({
    className: "",
    html: `<div class="field-marker"><span>🌾</span>
           <span class="fm-label ${isMine ? 'mine' : ''}">${field.name}</span></div>`,
    iconSize: [170, 44], iconAnchor: [85, 44],
  });
  const marker = L.marker([field.lat, field.lng], { icon }).addTo(map);
  marker.on("click", () => {
    if (currentUser.role === "buyer" && !field.published) return;
    // Sync sidebar card selection
    activeFieldId = field.id;
    document.querySelectorAll(".field-card").forEach(c => {
      c.classList.toggle("active-card", c.dataset.fieldId === field.id);
    });
    openField(field);
  });
}

/* ══════════════════════════════════════════
   OPEN FIELD
══════════════════════════════════════════ */
function openField(field) {
  if (activeField) activeField.layers.forEach(l => map.removeLayer(l));
  selectedCells.clear();
  document.getElementById("selection-panel").style.display = "none";

  activeField = { field, cells: buildGrid(field), layers: [] };
  showFieldPanel(field);

  // Fly to field center at zoom 18 so grid cells are always visible
  map.flyTo([field.lat, field.lng], 18, { duration: 1.3 });

  if (currentUser.role === "buyer") setMode("select");
}

/* ══════════════════════════════════════════
   GRID
══════════════════════════════════════════ */
function buildGrid(field) {
  const [swLat, swLng] = field.southWest;
  const [neLat, neLng] = field.northEast;
  const rows = Math.ceil((neLat - swLat) / CELL_LAT);
  const cells = [];

  for (let r = 0; r < rows; r++) {
    const lat1 = swLat + r * CELL_LAT, lat2 = lat1 + CELL_LAT;
    const cellLng = PEA_METERS / (111320 * Math.cos(((lat1+lat2)/2) * Math.PI/180));
    const cols = Math.ceil((neLng - swLng) / cellLng);

    for (let c = 0; c < cols; c++) {
      const lng1 = swLng + c * cellLng;
      const hash = (r * 31 + c * 17 + field.id.charCodeAt(0)) % 7;
      cells.push({
        key: `${r}_${c}`, row: r, col: c,
        bounds: [[lat1, lng1], [lat2, lng1 + cellLng]],
        status: hash < 2 ? "taken" : "available",
      });
    }
  }
  return cells;
}

function renderGrid() {
  if (!activeField) return;
  activeField.layers.forEach(l => map.removeLayer(l));
  activeField.layers = [];
  if (map.getZoom() < GRID_MIN_ZOOM) return;

  activeField.cells.forEach(cell => {
    const sty = cellStyle(cell);
    const rect = L.rectangle(cell.bounds, { ...sty, weight: 0.5, color: "rgba(0,0,0,.2)" }).addTo(map);

    rect.on("click", () => onCellClick(cell, rect));
    if (currentUser.role === "buyer" && cell.status === "available") {
      rect.on("mouseover", () => { if (!selectedCells.has(cell.key)) rect.setStyle({ fillOpacity: .6 }); });
      rect.on("mouseout",  () => rect.setStyle(cellStyle(cell)));
    }

    cell.layer = rect;
    activeField.layers.push(rect);
  });

  updateFieldStats();
}

function cellStyle(cell) {
  if (selectedCells.has(cell.key))  return { fillColor: "#c9a227", fillOpacity: .8 };
  if (cell.status === "taken")       return { fillColor: "#c0392b", fillOpacity: .5 };
  return { fillColor: "#2d7a45", fillOpacity: .35 };
}

/* ══════════════════════════════════════════
   CELL CLICK (buyer only)
══════════════════════════════════════════ */
function onCellClick(cell, rect) {
  if (currentUser.role !== "buyer") return;
  if (cell.status === "taken") return;

  if (selectedCells.has(cell.key)) selectedCells.delete(cell.key);
  else selectedCells.add(cell.key);

  rect.setStyle(cellStyle(cell));
  updateSelectionPanel();
}

/* ══════════════════════════════════════════
   DRAWING (farmer only)
══════════════════════════════════════════ */
function onMapMouseDown(e) {
  if (currentMode !== "draw" || currentUser.role !== "farmer") return;
  L.DomEvent.stopPropagation(e.originalEvent);
  isDrawing = true;
  drawStart = e.latlng;
  if (drawRect) { map.removeLayer(drawRect); drawRect = null; }
}
function onMapMouseMove(e) {
  if (!isDrawing) return;
  const b = L.latLngBounds(drawStart, e.latlng);
  if (drawRect) drawRect.setBounds(b);
  else drawRect = L.rectangle(b, {
    fillColor: "rgba(45,122,69,.15)", color: "#2d7a45", weight: 2,
    dashArray: "6 3", interactive: false,
  }).addTo(map);
}
function onMapMouseUp(e) {
  if (!isDrawing) return;
  isDrawing = false;

  const bounds = L.latLngBounds(drawStart, e.latlng);
  const sw = bounds.getSouthWest(), ne = bounds.getNorthEast();
  const wM = ne.distanceTo(L.latLng(sw.lat, ne.lng));
  const hM = ne.distanceTo(L.latLng(ne.lat, sw.lng));

  if (wM < PEA_METERS || hM < PEA_METERS) {
    alert("השטח קטן מדי. נדרש לפחות 2.306 × 2.306 מטר.");
    if (drawRect) { map.removeLayer(drawRect); drawRect = null; }
    return;
  }

  const name = prompt("שם השדה:", "השדה שלי") || "השדה שלי";
  const field = {
    id: "u_" + Date.now(), name,
    description: `שדה שנוסף על ידי ${currentUser.name}`,
    ownerName: currentUser.name,
    lat: (sw.lat + ne.lat) / 2, lng: (sw.lng + ne.lng) / 2,
    southWest: [sw.lat, sw.lng], northEast: [ne.lat, ne.lng],
    published: false,
  };

  if (drawRect) { map.removeLayer(drawRect); drawRect = null; }
  userFields.push(field);
  renderFieldMarker(field);
  openField(field);
  setMode("view");
}

/* ══════════════════════════════════════════
   MODE
══════════════════════════════════════════ */
function setMode(mode) {
  currentMode = mode;

  document.querySelectorAll(".mode-btn").forEach(b => b.classList.remove("active"));
  document.getElementById("mode-" + mode)?.classList.add("active");

  document.querySelectorAll(".btn-nav").forEach(b => b.classList.remove("active"));
  document.querySelectorAll(".btn-nav")[mode === "draw" ? 1 : 0]?.classList.add("active");

  const mapEl = document.getElementById("map");
  const hint  = document.getElementById("draw-hint");

  if (mode === "draw") {
    map.dragging.disable();
    map.doubleClickZoom.disable();
    mapEl.style.cursor = "crosshair";
    if (hint) hint.style.display = "flex";
    if (activeField) { activeField.layers.forEach(l => map.removeLayer(l)); activeField = null; }
    document.getElementById("field-panel").style.display    = "none";
    document.getElementById("selection-panel").style.display = "none";
  } else {
    map.dragging.enable();
    map.doubleClickZoom.enable();
    mapEl.style.cursor = "";
    if (hint) hint.style.display = "none";
  }
}

/* ══════════════════════════════════════════
   PANELS
══════════════════════════════════════════ */
function showFieldPanel(field) {
  const isFarmer = currentUser.role === "farmer";
  const isMine   = isFarmer && field.ownerName === currentUser.name;

  document.getElementById("field-panel").style.display       = "block";
  document.getElementById("field-name").textContent          = field.name;
  document.getElementById("field-desc-text").textContent     = field.description;

  const badge = document.getElementById("field-badge");
  badge.textContent       = field.published ? "פורסם" : "טיוטה";
  badge.style.background  = field.published ? "#2d7a45" : "#c9a227";
  badge.style.color       = field.published ? "#fff"    : "#1a1a2e";

  const ownerRow = document.getElementById("field-owner-row");
  if (!isFarmer && field.ownerName) {
    ownerRow.style.display = "flex";
    document.getElementById("field-owner-name").textContent = field.ownerName;
  } else {
    ownerRow.style.display = "none";
  }

  const farmerActions = document.getElementById("farmer-field-actions");
  if (isMine && !field.published) {
    farmerActions.style.display = "block";
    document.getElementById("btn-publish").onclick = () => publishField(field);
  } else {
    farmerActions.style.display = "none";
  }

  renderFieldPhotos(field, isMine);
  updateFieldStats();
}

/* ══════════════════════════════════════════
   FIELD PHOTOS
══════════════════════════════════════════ */
function renderFieldPhotos(field, isMine) {
  const section = document.getElementById("field-photos-section");
  const strip   = document.getElementById("photos-strip");
  const addBtn  = document.getElementById("btn-add-photo");
  if (!section) return;

  section.style.display = "block";
  addBtn.style.display  = isMine ? "flex" : "none";

  const photos = getFieldPhotos(field.id);

  if (!photos.length) {
    strip.innerHTML = `<div class="photos-empty">${isMine ? "לחץ + כדי להוסיף תמונות מהשדה" : "אין תמונות עדיין"}</div>`;
    return;
  }

  strip.innerHTML = photos.map(p => `
    <div class="photo-thumb" onclick="openPhotoLightbox('${p.id}','${field.id}')">
      <img src="${p.dataUrl}" alt="${p.caption || "תמונת שדה"}" loading="lazy" />
      ${isMine ? `<button class="photo-delete" onclick="event.stopPropagation();doDeletePhoto('${field.id}','${p.id}')" title="מחק">✕</button>` : ""}
    </div>`).join("");
}

function handlePhotoUpload(input) {
  const field = activeField?.field;
  if (!field) return;
  const isMine = currentUser.role === "farmer" && field.ownerName === currentUser.name;
  Array.from(input.files).forEach(file => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = e => {
      addFieldPhoto(field.id, e.target.result, "");
      renderFieldPhotos(field, isMine);
    };
    reader.readAsDataURL(file);
  });
  input.value = "";
}

function doDeletePhoto(fieldId, photoId) {
  deleteFieldPhoto(fieldId, photoId);
  const field = activeField?.field;
  if (field) {
    const isMine = currentUser.role === "farmer" && field.ownerName === currentUser.name;
    renderFieldPhotos(field, isMine);
  }
}

function openPhotoLightbox(photoId, fieldId) {
  const photo = getFieldPhotos(fieldId).find(p => p.id === photoId);
  if (!photo) return;

  let lb = document.getElementById("photo-lightbox");
  if (!lb) {
    lb = document.createElement("div");
    lb.id = "photo-lightbox";
    lb.className = "photo-lightbox";
    lb.onclick = e => { if (e.target === lb) lb.style.display = "none"; };
    lb.innerHTML = `
      <button class="lb-close" onclick="document.getElementById('photo-lightbox').style.display='none'">✕</button>
      <img id="lb-img" src="" alt="" />
      <p id="lb-caption"></p>`;
    document.body.appendChild(lb);
  }

  document.getElementById("lb-img").src             = photo.dataUrl;
  document.getElementById("lb-caption").textContent = photo.caption || "";
  lb.style.display = "flex";
}

function updateFieldStats() {
  if (!activeField) return;
  const { cells } = activeField;
  const taken = cells.filter(c => c.status === "taken").length;
  document.getElementById("stat-total").textContent     = cells.length;
  document.getElementById("stat-available").textContent = cells.length - taken;
  document.getElementById("stat-taken").textContent     = taken;
}

function updateSelectionPanel() {
  const panel = document.getElementById("selection-panel");
  if (selectedCells.size === 0) { panel.style.display = "none"; return; }
  panel.style.display = "block";

  const list = document.getElementById("selected-list");
  list.innerHTML = "";
  let i = 1;
  selectedCells.forEach(key => {
    const div = document.createElement("div");
    div.className = "selected-item";
    div.innerHTML = `<span>חלקה ${i++}</span>
      <button onclick="removeCell('${key}')"><i class="fa-solid fa-xmark"></i></button>`;
    list.appendChild(div);
  });

  const area = (selectedCells.size * PEA_METERS * PEA_METERS).toFixed(1);
  document.getElementById("sel-count").textContent = selectedCells.size;
  document.getElementById("sel-area").textContent  = `${area} מ"ר`;
  document.getElementById("sel-price").textContent = `₪${selectedCells.size * PRICE_ISRAEL}`;
}

function removeCell(key) {
  selectedCells.delete(key);
  const cell = activeField?.cells.find(c => c.key === key);
  if (cell?.layer) cell.layer.setStyle(cellStyle(cell));
  updateSelectionPanel();
}

function publishField(field) {
  field.published = true;
  showFieldPanel(field);
  renderBuyerFieldsList();
  alert(`השדה "${field.name}" פורסם! קונים יוכלו לראות ולרכוש חלקות.`);
}

/* ══════════════════════════════════════════
   MAP EVENTS
══════════════════════════════════════════ */
function onMapMove() {
  const z = map.getZoom();
  const hint = document.getElementById("zoom-hint");
  if (z >= GRID_MIN_ZOOM) {
    hint.classList.add("hidden");
    if (activeField) renderGrid();
  } else {
    hint.classList.remove("hidden");
    if (activeField) { activeField.layers.forEach(l => map.removeLayer(l)); activeField.layers = []; }
  }
}

/* ══════════════════════════════════════════
   SEARCH
══════════════════════════════════════════ */
function initSearch() {
  const input   = document.getElementById("search-input");
  const results = document.getElementById("search-results");

  input.addEventListener("input", () => {
    const q = input.value.trim();
    if (!q) { results.style.display = "none"; return; }

    const matches = [...DEMO_FIELDS, ...userFields].filter(f =>
      (f.name + f.description).includes(q) &&
      (currentUser.role === "farmer" || f.published)
    );

    results.innerHTML = "";
    if (matches.length) {
      matches.forEach(f => {
        const d = document.createElement("div");
        d.className = "search-result-item";
        d.textContent = f.name;
        d.onclick = () => { openField(f); results.style.display = "none"; input.value = f.name; };
        results.appendChild(d);
      });
      results.style.display = "block";
    } else {
      fetchNominatim(q, results);
    }
  });

  document.addEventListener("click", e => {
    if (!e.target.closest(".search-box")) results.style.display = "none";
  });
}

function fetchNominatim(q, results) {
  fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&countrycodes=il&limit=5`)
    .then(r => r.json())
    .then(data => {
      results.innerHTML = "";
      (data.length ? data : [{ display_name: "לא נמצאו תוצאות", lat: null }]).forEach(item => {
        const d = document.createElement("div");
        d.className = "search-result-item";
        d.textContent = item.display_name.split(",").slice(0, 2).join(", ");
        if (item.lat) d.onclick = () => {
          map.flyTo([+item.lat, +item.lon], 16, { duration: 1.2 });
          results.style.display = "none";
        };
        results.appendChild(d);
      });
      results.style.display = "block";
    }).catch(() => {});
}

/* ══════════════════════════════════════════
   PAYMENT MODAL — Multi-step
══════════════════════════════════════════ */
function initPaymentModal() {
  // Open modal
  document.getElementById("btn-checkout")?.addEventListener("click", openPaymentModal);

  // Clear selection button
  document.getElementById("btn-clear-sel")?.addEventListener("click", () => {
    selectedCells.forEach(key => {
      const cell = activeField?.cells.find(c => c.key === key);
      if (cell?.layer) cell.layer.setStyle(cellStyle(cell));
    });
    selectedCells.clear();
    updateSelectionPanel();
  });

  // Close
  document.getElementById("pay-close")?.addEventListener("click", closePaymentModal);
  document.getElementById("modal-payment")?.addEventListener("click", e => {
    if (e.target.id === "modal-payment") closePaymentModal();
  });

  // Step 1 → 2
  document.getElementById("btn-to-payment")?.addEventListener("click", () => goToStep(2));

  // Payment form submit
  document.getElementById("payment-form")?.addEventListener("submit", processPayment);

  // Success close
  document.getElementById("btn-success-close")?.addEventListener("click", () => {
    closePaymentModal();
    renderGrid();
    updateFieldStats();
    renderBuyerFieldsList();
  });

  // Card number formatting
  document.getElementById("pf-card")?.addEventListener("input", function () {
    let v = this.value.replace(/\D/g, "").slice(0, 16);
    this.value = v.match(/.{1,4}/g)?.join(" ") || v;
  });

  // Expiry formatting
  document.getElementById("pf-expiry")?.addEventListener("input", function () {
    let v = this.value.replace(/\D/g, "").slice(0, 4);
    if (v.length >= 3) v = v.slice(0, 2) + "/" + v.slice(2);
    this.value = v;
  });
}

function openPaymentModal() {
  const count = selectedCells.size;
  const area  = (count * PEA_METERS * PEA_METERS).toFixed(1);
  const price = getPricePerCell();
  const total = count * price;
  const fname = activeField?.field.name || "";
  const yearSuffix = (typeof t === "function") ? t("pay_year_suffix") : "/ שנה";

  document.getElementById("pay-field-name").textContent  = fname;
  document.getElementById("os-cells").textContent        = count;
  document.getElementById("os-area").textContent         = `${area} מ"ר`;
  document.getElementById("os-total").textContent        = `₪${total}`;
  document.getElementById("btn-pay-label").textContent   = `שלם ₪${total}`;
  const priceEl = document.getElementById("os-price-per-cell");
  if (priceEl) {
    const geo = currentUser?.geoLocation;
    const locTag = geo?.country ? ` · ${geo.country}` : "";
    priceEl.textContent = `₪${price} ${yearSuffix}${locTag}`;
  }

  // עדכון הודעת קרן עניים לפי מחיר
  const breakdown = PRICE_BREAKDOWN[getPricePerCell()];
  const fundEl = document.getElementById("poor-fund-breakdown");
  if (fundEl && breakdown) {
    const pct = Math.round((breakdown.poorFund / getPricePerCell()) * 100);
    fundEl.textContent = `₪${breakdown.poorFund} מכל רכישה (${pct}%) מועברים ישירות לקרן ארבע אמותיי לחלוקה לעניים`;
  }

  // Pre-fill personal details
  document.getElementById("pf-name").value  = currentUser.name  || "";
  document.getElementById("pf-email").value = currentUser.email || "";

  goToStep(1);
  document.getElementById("modal-payment").style.display = "flex";
}

function closePaymentModal() {
  document.getElementById("modal-payment").style.display = "none";
}

function goToStep(n) {
  [1, 2, 3].forEach(i => {
    document.getElementById(`pay-screen-${i}`).style.display = i === n ? "block" : "none";
    const step = document.getElementById(`pstep-${i}`);
    step.classList.toggle("active", i === n);
    step.classList.toggle("done",   i < n);
  });
  // Color the lines
  document.querySelectorAll(".pay-step-line").forEach((line, idx) => {
    line.classList.toggle("done", idx < n - 1);
  });
}

function processPayment(e) {
  e.preventDefault();

  const btn = document.getElementById("btn-pay-submit");
  btn.disabled = true;
  btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> מעבד...`;

  // Collect coordinates of purchased cells before clearing
  const purchasedCells = [];
  selectedCells.forEach(key => {
    const cell = activeField?.cells.find(c => c.key === key);
    if (cell) {
      const [[lat1, lng1], [lat2, lng2]] = cell.bounds;
      const centerLat = ((lat1 + lat2) / 2).toFixed(6);
      const centerLng = ((lng1 + lng2) / 2).toFixed(6);
      purchasedCells.push({ key, centerLat, centerLng });
    }
  });

  setTimeout(() => {
    const count = purchasedCells.length;
    const area  = (count * PEA_METERS * PEA_METERS).toFixed(1);
    const total = count * getPricePerCell();
    const buyer = document.getElementById("pf-name").value;
    const dedication = document.getElementById("pf-dedication").value;

    document.getElementById("sd-field").textContent = activeField?.field.name || "";
    document.getElementById("sd-cells").textContent = `${count} חלקות | ${area} מ"ר`;
    document.getElementById("sd-total").textContent = `₪${total}`;
    document.getElementById("sd-buyer").textContent = buyer;

    // Build coordinates table
    const tbody = document.getElementById("coord-tbody");
    tbody.innerHTML = "";
    purchasedCells.forEach((c, i) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `<td>חלקה ${i + 1}</td>
        <td dir="ltr">${c.centerLat}°N</td>
        <td dir="ltr">${c.centerLng}°E</td>`;
      tbody.appendChild(tr);
    });

    // Dedication row
    const dedRow = document.getElementById("sd-dedication-row");
    if (dedication) {
      dedRow.style.display = "flex";
      document.getElementById("sd-dedication").textContent = dedication;
    } else {
      dedRow.style.display = "none";
    }

    // Mark cells as sold
    selectedCells.forEach(key => {
      const cell = activeField?.cells.find(c => c.key === key);
      if (cell) cell.status = "taken";
    });
    selectedCells.clear();
    document.getElementById("selection-panel").style.display = "none";

    // Persist purchase to registry
    const email = document.getElementById("pf-email").value;
    if (email && typeof addUserPurchase === "function") {
      addUserPurchase(email, {
        fieldId:    activeField?.field.id   || "",
        fieldName:  activeField?.field.name || "",
        cells:      purchasedCells,
        cellCount:  count,
        areaSqm:    parseFloat(area),
        totalPrice: total,
        dedication: dedication || null,
      });
    }

    btn.disabled = false;
    btn.innerHTML = `<i class="fa-solid fa-lock"></i> <span>שלם</span>`;

    goToStep(3);
  }, 1500);
}

/* ══════════════════════════════════════════
   SHARE
══════════════════════════════════════════ */
function sharePurchase(channel) {
  const field   = activeField?.field.name || "שדה בארץ ישראל";
  const cells   = document.getElementById("sd-cells")?.textContent || "";
  const siteUrl = "https://arba-amotai.co.il"; // לשנות לדומיין האמיתי

  const messages = {
    he: `🌾 זכיתי לקיים מצוות פאה בארץ ישראל!\nרכשתי חלקה ב${field} — ${cells}.\nהצטרף גם אתה: ${siteUrl}`,
    en: `🌾 I just fulfilled the Mitzvah of Pe'ah in the Land of Israel!\nI purchased a plot in ${field} — ${cells}.\nJoin me: ${siteUrl}`,
    fr: `🌾 Je viens d'accomplir la Mitsva de Péa en Terre d'Israël !\nJ'ai acquis une parcelle à ${field}.\nRejoingnez-moi : ${siteUrl}`,
    ru: `🌾 Я выполнил заповедь Пеа в Земле Израиля!\nПриобрёл участок в ${field}.\nПрисоединяйтесь: ${siteUrl}`,
    es: `🌾 ¡Acabo de cumplir la Mitzvá de Peá en la Tierra de Israel!\nAdquirí una parcela en ${field}.\nÚnete: ${siteUrl}`,
  };

  const lang = (typeof currentLang !== "undefined" && messages[currentLang])
    ? currentLang : "he";
  const text = messages[lang];

  const encodedText = encodeURIComponent(text);
  const encodedUrl  = encodeURIComponent(siteUrl);

  const urls = {
    whatsapp: `https://wa.me/?text=${encodedText}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`,
    twitter:  `https://twitter.com/intent/tweet?text=${encodedText}`,
  };

  if (channel === "copy") {
    navigator.clipboard.writeText(text).then(() => {
      const btn = document.getElementById("btn-share-copy");
      if (btn) { btn.innerHTML = '<i class="fa-solid fa-check"></i>'; setTimeout(() => { btn.innerHTML = '<i class="fa-solid fa-link"></i>'; }, 2000); }
    });
    return;
  }

  if (urls[channel]) window.open(urls[channel], "_blank", "width=600,height=500");
}

/* ══════════════════════════════════════════
   MISC
══════════════════════════════════════════ */
function initFab() {
  document.getElementById("fab-sidebar")?.addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
  });
}

function logout() {
  sessionStorage.removeItem("arba_user");
  window.location.href = "index.html";
}

/* ══════════════════════════════════════════
   LOCATION RESOLUTION
══════════════════════════════════════════ */
function fetchWithTimeout(url, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(url)
      .then(r => { clearTimeout(timer); resolve(r); })
      .catch(e => { clearTimeout(timer); reject(e); });
  });
}

async function resolveUserLocation() {
  let geo = null;

  // Try GPS (requires HTTPS or localhost)
  if (navigator.geolocation) {
    try {
      const pos = await new Promise((res, rej) =>
        navigator.geolocation.getCurrentPosition(res, rej, { timeout: 10000, enableHighAccuracy: false, maximumAge: 60000 })
      );
      try {
        const r = await fetchWithTimeout(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`, 6000
        );
        const json = await r.json();
        const code = json.address?.country_code?.toUpperCase();
        if (code) {
          geo = { lat: pos.coords.latitude, lng: pos.coords.longitude, countryCode: code,
                  country: json.address?.country || code, city: json.address?.city || json.address?.town || "" };
        }
      } catch {
        // GPS worked but reverse-geocode failed — store coords only with fallback code
        geo = { lat: pos.coords.latitude, lng: pos.coords.longitude, countryCode: "IL", country: "", city: "" };
      }
    } catch { /* GPS denied or unavailable — try IP */ }
  }

  // Fallback: IP detection
  if (!geo) {
    try {
      const r = await fetchWithTimeout("https://ipapi.co/json/", 6000);
      const json = await r.json();
      if (json.country_code) geo = { countryCode: json.country_code, country: json.country_name || "", city: json.city || "" };
    } catch { /* fallthrough */ }
  }
  if (!geo) {
    try {
      const r = await fetchWithTimeout("https://api.country.is/", 5000);
      const json = await r.json();
      if (json.country) geo = { countryCode: json.country, country: json.country, city: "" };
    } catch { /* location unknown — defaults to diaspora price */ }
  }

  if (geo) {
    currentUser.geoLocation = geo;
    sessionStorage.setItem("arba_user", JSON.stringify(currentUser));
    if (currentUser.email && typeof upsertUser === "function") {
      upsertUser({ ...currentUser });
    }
  }
}

function showMyPurchases() {
  const email = currentUser?.email;
  const user  = email ? findUserByEmail(email) : null;
  const purchases = user?.purchases || [];

  const list = document.getElementById("mp-list");
  document.getElementById("mp-subtitle").textContent =
    email ? email : currentUser?.name || "";

  if (!purchases.length) {
    list.innerHTML = `
      <div class="mp-empty">
        <div class="mp-empty-icon">🌾</div>
        <strong>עדיין אין רכישות</strong>
        <p>לאחר שתרכוש חלקה בשדה, הפרטים יופיעו כאן.</p>
      </div>`;
  } else {
    const sorted = [...purchases].sort((a, b) =>
      new Date(b.purchasedAt) - new Date(a.purchasedAt));

    list.innerHTML = `<div class="mp-list">${sorted.map((p, idx) => {
      const date = p.purchasedAt
        ? new Date(p.purchasedAt).toLocaleDateString("he-IL", { day:"2-digit", month:"2-digit", year:"numeric" })
        : "";
      const coords = (p.cells || []).map((c, i) => `
        <tr>
          <td>חלקה ${i + 1}</td>
          <td dir="ltr">${c.centerLat}°N</td>
          <td dir="ltr">${c.centerLng}°E</td>
        </tr>`).join("");
      const hasCoords = p.cells && p.cells.length > 0;

      return `
        <div class="mp-card">
          <div class="mp-card-head">
            <div class="mp-field-name">
              <i class="fa-solid fa-wheat-awn" style="font-size:.8em;margin-left:5px"></i>
              ${p.fieldName || "שדה"}
            </div>
            <div class="mp-date">${date}</div>
          </div>
          <div class="mp-body">
            <div class="mp-meta">
              <div class="mp-meta-item">
                <span class="mp-meta-val">${p.cellCount || 0}</span>
                <span class="mp-meta-lbl">חלקות</span>
              </div>
              <div class="mp-meta-item">
                <span class="mp-meta-val">${p.areaSqm ? p.areaSqm.toFixed(1) : "0"}</span>
                <span class="mp-meta-lbl">מ"ר</span>
              </div>
              <div class="mp-meta-item price">
                <span class="mp-meta-val">₪${p.totalPrice || 0}</span>
                <span class="mp-meta-lbl">שולם</span>
              </div>
            </div>
            ${p.dedication ? `
            <div class="mp-dedication">
              <i class="fa-solid fa-heart"></i>
              <span>${p.dedication}</span>
            </div>` : ""}
            ${hasCoords ? `
            <button class="mp-coords-toggle" id="mp-toggle-${idx}" onclick="toggleMpCoords(${idx})">
              <i class="fa-solid fa-chevron-left"></i>
              קואורדינטות החלקות
            </button>
            <div class="mp-coords-wrap" id="mp-coords-${idx}">
              <div class="mp-coords-inner">
                <table class="coord-table" style="width:100%">
                  <thead>
                    <tr><th>חלקה</th><th>קו רוחב (N)</th><th>קו אורך (E)</th></tr>
                  </thead>
                  <tbody>${coords}</tbody>
                </table>
              </div>
            </div>` : ""}
          </div>
        </div>`;
    }).join("")}</div>`;
  }

  document.getElementById("modal-my-purchases").style.display = "flex";
}

function closeMyPurchases() {
  document.getElementById("modal-my-purchases").style.display = "none";
}

function toggleMpCoords(idx) {
  const wrap   = document.getElementById(`mp-coords-${idx}`);
  const toggle = document.getElementById(`mp-toggle-${idx}`);
  const isOpen = wrap.classList.toggle("open");
  toggle.classList.toggle("open", isOpen);
}
