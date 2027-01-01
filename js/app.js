/* ==========================================================================
   WerkstattLabelGenerator v4.0 — JavaScript Engine mit Skalierungs-Reglern
   ========================================================================== */

// Schutz gegen Einbetten in fremde Seiten (Clickjacking). GitHub Pages kann keinen
// frame-ancestors-Header senden, und im meta-CSP wirkt er nicht. Darum hier: Ist die App
// in einem fremden Rahmen geöffnet, wird statt der App nur ein Link angezeigt.
if (window.top !== window.self) {
  document.body.textContent = "";
  const note = document.createElement("p");
  note.style.cssText = "font:16px system-ui,sans-serif;padding:24px;color:#000;background:#fdfdfd;margin:0;min-height:100vh;";
  const link = document.createElement("a");
  link.href = window.location.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.color = "#b93a18";
  link.textContent = "WerkstattLabel in eigenem Fenster öffnen";
  note.append("Diese App läuft nicht eingebettet in anderen Seiten. ", link);
  document.body.appendChild(note);
  throw new Error("WerkstattLabel: Einbettung in fremde Seite blockiert");
}

const APP_VERSION = "4.2";

// Obergrenzen für Dateien, damit große Dateien den Browser nicht lahmlegen
const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_CSV_ROWS = 1000;
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_SVG_BYTES = 500 * 1024;
const MAX_BACKUP_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 60 * 1000 * 1000; // Schutz vor "Dekompressionsbomben" (winzige Datei, riesiges Bild)

function formatMb(bytes) {
  return (bytes / (1024 * 1024)).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MB";
}

function isQuotaError(err) {
  return !!err && (err.name === "QuotaExceededError" || err.name === "NS_ERROR_DOM_QUOTA_REACHED" || err.code === 22 || err.code === 1014);
}

const STORAGE_KEY = "WerkstattLabelGenerator_v32_Settings_Pro";
const PROJECTS_KEY = "PROJECTS_DB_V32_Pro";

let uploadedImage = "";
let customBannerDataUrl = "";
let legacyImagePending = ""; // Data-URL aus v3.5 und früher, bis die Übernahme nach IndexedDB geklappt hat
let labelDB = [];
let importedLabels = [];
let isCsvMode = false;
let factsReady = false;

// DOM Referenzen
const manufacturer = document.getElementById("manufacturer");
const bannerTheme = document.getElementById("bannerTheme");
const optCustomBrand = document.getElementById("optCustomBrand");
const boxType = document.getElementById("boxType");
const customWidth = document.getElementById("customWidth");
const customHeight = document.getElementById("customHeight");
const sidebarMmBadge = document.getElementById("sidebarMmBadge");
const previewDimBadge = document.getElementById("previewDimBadge");
const previewModeInfo = document.getElementById("previewModeInfo");

const customBannerText = document.getElementById("customBannerText");
const customBannerSub = document.getElementById("customBannerSub");
const customBannerPalette = document.getElementById("customBannerPalette");
const customBannerStyle = document.getElementById("customBannerStyle");
const applyCustomBannerBtn = document.getElementById("applyCustomBannerBtn");

const bannerFitMode = document.getElementById("bannerFitMode");
const bannerHeightRange = document.getElementById("bannerHeightRange");
const bannerHeightVal = document.getElementById("bannerHeightVal");
const bannerPosYRange = document.getElementById("bannerPosYRange");
const bannerPosYVal = document.getElementById("bannerPosYVal");

const imageFitMode = document.getElementById("imageFitMode");
const imageAlign = document.getElementById("imageAlign");
const imageWidthRange = document.getElementById("imageWidthRange");
const imageWidthVal = document.getElementById("imageWidthVal");

const togglePhoto = document.getElementById("togglePhoto");
const toggleItems = document.getElementById("toggleItems");
const toggleQr = document.getElementById("toggleQr");
const toggleCutMarks = document.getElementById("toggleCutMarks");
const toggleDims = document.getElementById("toggleDims");
const printMode = document.getElementById("printMode");
const pageStyle = document.getElementById("pageStyle");

const title = document.getElementById("title");
const inventory = document.getElementById("inventory");
const category = document.getElementById("category");
const items = document.getElementById("items");
const qrText = document.getElementById("qrText");
const count = document.getElementById("count");

const photoUpload = document.getElementById("photoUpload");
const clearImageBtn = document.getElementById("clearImageBtn");

const csvImport = document.getElementById("csvImport");
const importCsvBtn = document.getElementById("importCsvBtn");
const sampleCsvBtn = document.getElementById("sampleCsvBtn");
const exitCsvModeBtn = document.getElementById("exitCsvModeBtn");
const csvBar = document.getElementById("csvBar");

const generateBtn = document.getElementById("generateBtn");
const saveBtn = document.getElementById("saveBtn");
const printBtn = document.getElementById("printBtn");
const exportBtn = document.getElementById("exportBtn");
const importBackupBtn = document.getElementById("importBackupBtn");
const backupFileInput = document.getElementById("backupFileInput");

const sheet = document.getElementById("sheet");
const inventoryBody = document.getElementById("inventoryBody");
const tableCount = document.getElementById("tableCount");
const searchInput = document.getElementById("searchInput");
const savedProjectsBody = document.getElementById("savedProjectsBody");
const savedProjectsCount = document.getElementById("savedProjectsCount");

/* ==========================================
   Toast Benachrichtigungen
========================================== */
function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 0.25s";
    setTimeout(() => toast.remove(), 260);
  }, 3000);
}

// Nur eigene Schlüssel zulassen: Werte wie "__proto__" oder "constructor" aus CSV/Backup
// würden sonst auf Object.prototype zeigen und das Rendern abstürzen lassen
function hasKey(obj, key) {
  return typeof key === "string" && Object.prototype.hasOwnProperty.call(obj, key);
}

function escapeHtml(str) {
  return (str === undefined || str === null ? "" : String(str))
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Nur lokale Bildquellen zulassen: Bild-Data-URLs (eingebaute Banner, Symbole) und blob: (Uploads).
// Externe Adressen (http/https) werden bewusst nicht mehr geladen, passend zur CSP (img-src 'self' data: blob:).
function safeImageUrl(value) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (/^data:image\//i.test(v)) return v;
  if (/^blob:/i.test(v)) return v;
  return "";
}

function isDataImage(value) {
  return typeof value === "string" && /^data:image\//i.test(value);
}

// Wert sicher in CSS url("...") einsetzen
function cssUrl(value) {
  return 'url("' + String(value).replace(/["\\\n\r]/g, (c) => encodeURIComponent(c)) + '")';
}

// Projektliste robust lesen: kaputter Speicher darf die App nicht lahmlegen
function readProjects() {
  try {
    const list = JSON.parse(localStorage.getItem(PROJECTS_KEY) || "[]");
    return Array.isArray(list) ? list.filter((p) => p && typeof p === "object" && !Array.isArray(p)) : [];
  } catch (e) {
    console.warn("Projektliste beschädigt, wird ignoriert:", e);
    return [];
  }
}

/* ==========================================
   Bildspeicher (IndexedDB)
   Hochgeladene Bilder liegen als Blob in IndexedDB statt als Data-URL in
   localStorage: spart ca. ein Drittel Platz und umgeht das 5-MB-Limit.
========================================== */
const IMAGE_DB_NAME = "WerkstattLabelGenerator_Images";
const IMAGE_STORE = "images";
const IMG_KEY_PHOTO = "uploadedImage";

let imageDbPromise = null;
function openImageDb() {
  if (imageDbPromise) return imageDbPromise;
  imageDbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) return reject(new Error("IndexedDB nicht verfügbar"));
    let req;
    try {
      req = indexedDB.open(IMAGE_DB_NAME, 1);
    } catch (e) {
      return reject(e);
    }
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IMAGE_STORE)) req.result.createObjectStore(IMAGE_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB-Fehler"));
    req.onblocked = () => reject(new Error("IndexedDB blockiert"));
  });
  // Fehlschlag nicht cachen: beim nächsten Versuch neu öffnen
  imageDbPromise.catch(() => {
    imageDbPromise = null;
  });
  return imageDbPromise;
}

function imageDbRequest(mode, fn) {
  return openImageDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(IMAGE_STORE, mode);
        const req = fn(tx.objectStore(IMAGE_STORE));
        let result;
        req.onsuccess = () => {
          result = req.result;
        };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || req.error);
        tx.onabort = () => reject(tx.error || new Error("Transaktion abgebrochen"));
      })
  );
}

const imageDb = {
  get: (key) => imageDbRequest("readonly", (st) => st.get(key)),
  put: (key, blob) => imageDbRequest("readwrite", (st) => st.put(blob, key)),
  del: (key) => imageDbRequest("readwrite", (st) => st.delete(key))
};

// Data-URL ohne fetch() in Blob umwandeln (connect-src erlaubt kein data:)
function dataUrlToBlob(dataUrl) {
  const m = /^data:(image\/[a-z0-9.+-]+)((?:;[^,]*)?),(.*)$/is.exec(String(dataUrl || ""));
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const isBase64 = /;base64/i.test(m[2]);
  try {
    if (isBase64) {
      const bin = atob(m[3]);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new Blob([bytes], { type: mime });
    }
    return new Blob([decodeURIComponent(m[3])], { type: mime });
  } catch (e) {
    return null;
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

function isImageBlob(value) {
  return value instanceof Blob && /^image\//i.test(value.type) && value.size > 0;
}

let uploadedImageBlob = null;
let imageVersion = 0; // verhindert, dass ein langsamer Ladevorgang ein neueres Bild überschreibt

// Aktuelles Werkzeugbild im Speicher setzen (Blob oder null); liefert blob:-URL für <img>
function setUploadedImageBlob(blob) {
  imageVersion++;
  if (uploadedImage && uploadedImage.startsWith("blob:")) URL.revokeObjectURL(uploadedImage);
  uploadedImageBlob = isImageBlob(blob) ? blob : null;
  uploadedImage = uploadedImageBlob ? URL.createObjectURL(uploadedImageBlob) : "";
}

let imageDbWarned = false;
function warnImageDb(err) {
  console.warn("Bildspeicher:", err);
  if (imageDbWarned) return;
  imageDbWarned = true;
  showToast("Bild kann in diesem Browser nicht dauerhaft gespeichert werden (z. B. privates Fenster). Es bleibt bis zum Neuladen erhalten.", "error");
}

// Bild dauerhaft speichern bzw. löschen
function persistUploadedImage() {
  const op = uploadedImageBlob ? imageDb.put(IMG_KEY_PHOTO, uploadedImageBlob) : imageDb.del(IMG_KEY_PHOTO);
  return op.then(() => true, (err) => {
    warnImageDb(err);
    return false;
  });
}

// Beim Start: Bild aus IndexedDB laden, alte Data-URL aus localStorage einmalig übernehmen
function loadStoredImages(legacyDataUrl) {
  const startVersion = imageVersion;
  const legacyBlob = legacyDataUrl ? dataUrlToBlob(legacyDataUrl) : null;

  if (legacyBlob) {
    // Migration: erst in IndexedDB schreiben, dann (nur bei Erfolg) aus localStorage entfernen
    setUploadedImageBlob(legacyBlob);
    return imageDb.put(IMG_KEY_PHOTO, legacyBlob).then(
      () => {
        legacyImagePending = "";
        stripLegacyImagesFromStorage();
        return true;
      },
      (err) => {
        warnImageDb(err);
        return true;
      }
    );
  }

  return imageDb.get(IMG_KEY_PHOTO).then(
    (blob) => {
      if (imageVersion !== startVersion || !isImageBlob(blob)) return false;
      setUploadedImageBlob(blob);
      return true;
    },
    (err) => {
      console.warn("Bildspeicher nicht lesbar:", err);
      return false;
    }
  );
}

// Alte Bildfelder (v3.5 und früher) aus den gespeicherten Einstellungen entfernen
function stripLegacyImagesFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return;
    if (!["uploadedImage", "customBannerDataUrl", "bannerUrl", "photoUrl"].some((k) => k in data)) return;
    delete data.uploadedImage;
    delete data.customBannerDataUrl;
    delete data.bannerUrl;
    delete data.photoUrl;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn("Alte Bilddaten konnten nicht entfernt werden:", e);
  }
}

function setCategory(value) {
  const v = String(value || "").trim();
  if (!v) return;
  if (![...category.options].some((o) => o.value === v)) {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    category.appendChild(opt);
  }
  category.value = v;
}

function downloadBlob(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ==========================================
   Live Banner-Designer
========================================== */
const palettes = {
  yellow: { bg: "#febd17", fg: "#111111", accent: "#111111" },
  blue:   { bg: "#005691", fg: "#ffffff", accent: "#e30613" },
  red:    { bg: "#db011c", fg: "#ffffff", accent: "#111111" },
  green:  { bg: "#2ab514", fg: "#ffffff", accent: "#001e3d" },
  teal:   { bg: "#008290", fg: "#ffffff", accent: "#e30613" },
  cyan:   { bg: "#009fe3", fg: "#ffffff", accent: "#1e293b" },
  mint:   { bg: "#0b1f1e", fg: "#00d6b9", accent: "#00d6b9" },
  carbon: { bg: "#1a1d21", fg: "#ffc107", accent: "#374151" },
  orange: { bg: "#ea6a00", fg: "#ffffff", accent: "#111111" },
  steel:  { bg: "#334155", fg: "#f8fafc", accent: "#ffc107" },
  purple: { bg: "#2e1065", fg: "#f3e8ff", accent: "#c084fc" },
  white:  { bg: "#ffffff", fg: "#0f172a", accent: "#334155" }
};

function fitBannerText(text, fontSize, spacing, charFactor, maxWidth, minScale) {
  const est = text.length * (charFactor * fontSize + spacing);
  if (est <= maxWidth) return { size: fontSize, attrs: "", width: est };
  const k = Math.max(minScale, maxWidth / est);
  const size = Math.round(fontSize * k);
  const width = Math.min(maxWidth, text.length * (charFactor * size + spacing));
  return { size: size, attrs: ` textLength="${Math.round(width)}" lengthAdjust="spacingAndGlyphs"`, width: width };
}

// Aktuelle Eingaben des Banner-Designers (klein, wird statt des fertigen SVG gespeichert)
function currentBannerSpec() {
  return {
    text: customBannerText.value,
    sub: customBannerSub.value,
    palette: customBannerPalette.value,
    style: customBannerStyle.value
  };
}

function cleanBannerSpec(spec) {
  if (!spec || typeof spec !== "object") return null;
  const str = (v) => (typeof v === "string" ? v.slice(0, 200) : "");
  return { text: str(spec.text), sub: str(spec.sub), palette: str(spec.palette), style: str(spec.style) };
}

let customBannerSpec = null;

// W = Breite der SVG-Zeichenfläche bei fester Höhe 220 (passend zum Seitenverhältnis des Banner-Streifens)
function generateCustomBannerSvg(spec, W) {
  W = Math.round(W || 1200);
  const sp = spec || currentBannerSpec();
  const tText = (sp.text || "MEINE WERKSTATT").trim();
  const sText = (sp.sub || "PROFI INVENTAR").trim();
  const pKey = hasKey(palettes, sp.palette) ? sp.palette : "yellow";
  const sStyle = sp.style || "industrial";
  const pal = palettes[pKey];

  let fontFamily = "Arial Black, Impact, sans-serif";
  let letterSpacing = 3;
  let charFactor = 0.78;
  if (sStyle === "classic") {
    fontFamily = "Segoe UI, Arial, sans-serif";
    letterSpacing = 2;
    charFactor = 0.64;
  } else if (sStyle === "minimal") {
    fontFamily = "Helvetica Neue, Arial, sans-serif";
    letterSpacing = 5;
    charFactor = 0.6;
  } else if (sStyle === "tech") {
    fontFamily = "Courier New, monospace";
    letterSpacing = 4;
    charFactor = 0.62;
  }

  // Untertitel zuerst, der Haupttext bekommt den Rest der Breite
  const L = layoutBannerTexts(W, W - 45 - 50,
    { text: tText, size: 124, spacing: letterSpacing, cf: charFactor },
    { text: sText, size: 44, spacing: 3, cf: 0.66, gap: 70 });
  const main = L.main;
  const sub = L.sub;
  const showSub = L.showSub;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 220" width="${W}" height="220">
    <rect width="${W}" height="220" fill="${pal.bg}"/>
    <polygon points="${W - 300},0 ${W},0 ${W},220 ${W - 390},220" fill="${pal.accent}" opacity="0.25"/>
    <rect x="0" y="198" width="${W}" height="22" fill="${pal.accent}"/>
    <text x="50" y="${Math.round(99 + main.size * 0.36)}" fill="${pal.fg}" font-family="${fontFamily}" font-weight="900" font-size="${main.size}" letter-spacing="${letterSpacing}"${main.attrs}>${escapeHtml(tText)}</text>
    ${showSub ? `<text x="${W - 45}" y="${Math.round(99 + sub.size * 0.36)}" fill="${pal.fg}" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${sub.size}" letter-spacing="3" text-anchor="end" opacity="0.9"${sub.attrs}>${escapeHtml(sText)}</text>` : ""}
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

applyCustomBannerBtn.addEventListener("click", function() {
  customBannerSpec = currentBannerSpec();
  customBannerDataUrl = generateCustomBannerSvg(customBannerSpec);
  manufacturer.value = "custom";
  saveSettings();
  refreshLabels();
  showToast("Eigenes Banner erfolgreich erstellt & aktiviert!", "success");
});

/* ==========================================
   Werkstatt-Banner (eigene, markenneutrale Designs)
   Herstellernamen erscheinen nur als schlichter Text,
   ohne Logos, Markenfarben oder Slogans.
========================================== */
const bannerThemes = {
  holz:      { name: "Holz (Werkbank Eiche)",      color: "#7a4a1f", css: "theme-holz" },
  anthrazit: { name: "Anthrazit",                 color: "#2b2f36", css: "theme-anthrazit" },
  marke:     { name: "Marken-Stil (Herstellerfarben)", color: "#334155", css: "theme-marke" },
  cw:        { name: "CW Manufaktur (Blau)",           color: "#1a83bd", css: "theme-cw",       cw: "manufaktur" },
  "cw-druck": { name: "CW 3D Druck Werkstatt (Orange)", color: "#c24c08", css: "theme-cw-druck", cw: "druck" },
  "cw-laser": { name: "CW Laser Werkstatt (Rot)",       color: "#bd211a", css: "theme-cw-laser", cw: "laser" }
};

function bannerSeed(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 97;
  return h + 1;
}

// Platz aufteilen: Untertitel nur zeigen, wenn der Titel dabei mindestens 80 % seiner Größe behält
function layoutBannerTexts(W, avail, title, sub) {
  const titleNat = fitBannerText(title.text, title.size, title.spacing, title.cf, Infinity, 1).width;
  const subFit = fitBannerText(sub.text, sub.size, sub.spacing, sub.cf, Math.max(160, W * 0.42), 0.6);
  const showSub = sub.text.length > 0 && avail - (subFit.width + sub.gap) >= titleNat * 0.8;
  const main = fitBannerText(title.text, title.size, title.spacing, title.cf, Math.max(160, avail - (showSub ? subFit.width + sub.gap : 0)), 0.45);
  return { main: main, sub: subFit, showSub: showSub };
}

function svgDataUrl(svg) {
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

// Entwurf A: Eichenholz mit eingebrannter Schrift, Sägeblatt und Stahllineal
function createWoodBannerSvg(titleText, subText, W) {
  W = Math.round(W || 1200);
  const seed = bannerSeed(titleText);
  const showSaw = W >= 900;
  const textEnd = showSaw ? W - 200 : W - 40;
  const L = layoutBannerTexts(W, textEnd - 56,
    { text: titleText, size: 120, spacing: 3, cf: 0.72 },
    { text: subText, size: 40, spacing: 4, cf: 0.68, gap: 60 });
  const main = L.main;
  const sub = L.sub;
  const showSub = L.showSub;
  const teeth = Array.from({ length: 18 }, (_, i) => {
    const a = (i * 20 * Math.PI) / 180;
    return `<path d="M${(54 * Math.cos(a)).toFixed(1)} ${(54 * Math.sin(a)).toFixed(1)} L${(68 * Math.cos(a + 0.2)).toFixed(1)} ${(68 * Math.sin(a + 0.2)).toFixed(1)}"/>`;
  }).join("");
  const ticks = Array.from({ length: Math.ceil(W / 10) }, (_, i) => {
    const h = i % 10 === 0 ? 16 : (i % 5 === 0 ? 11 : 6);
    return `<rect x="${10 + i * 10}" y="192" width="1.6" height="${h}" fill="#374151"/>`;
  }).join("");
  return svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 220" width="${W}" height="220">
  <defs>
    <filter id="g" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.09" numOctaves="3" seed="${seed}"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.25  0 0 0 0 0.11  0 0 0 1.6 -0.55"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9a86a"/><stop offset="0.5" stop-color="#c8904f"/><stop offset="1" stop-color="#b57b3f"/></linearGradient>
    <radialGradient id="v" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#2a1607" stop-opacity="0.45"/></radialGradient>
    <linearGradient id="st" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e5e7eb"/><stop offset="1" stop-color="#9ca3af"/></linearGradient>
  </defs>
  <rect width="${W}" height="190" fill="url(#w)"/>
  <rect width="${W}" height="190" fill="#000" filter="url(#g)"/>
  <ellipse cx="${Math.round(W * 0.58)}" cy="62" rx="26" ry="9" fill="#6b3f1a" opacity="0.35"/>
  <rect width="${W}" height="190" fill="url(#v)"/>
  <rect width="${W}" height="3" fill="#f0c98f" opacity="0.6"/>
  <text x="56" y="${Math.round(95 + main.size * 0.36)}" fill="#3b1f0b" opacity="0.95" font-family="Georgia, Times New Roman, serif" font-weight="700" font-size="${main.size}" letter-spacing="3"${main.attrs}>${escapeHtml(titleText)}</text>
  ${showSub ? `<text x="${textEnd}" y="${Math.round(95 + sub.size * 0.36)}" fill="#3b1f0b" opacity="0.88" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${sub.size}" letter-spacing="4" text-anchor="end"${sub.attrs}>${escapeHtml(subText)}</text>` : ""}
  ${showSaw ? `<g transform="translate(${W - 110},95)" fill="none" stroke="#3b1f0b" stroke-width="6" stroke-linecap="round" opacity="0.85">
    <circle r="54"/><circle r="9" fill="#3b1f0b"/>${teeth}
  </g>` : ""}
  <rect y="190" width="${W}" height="30" fill="url(#st)"/>
  <rect y="190" width="${W}" height="2" fill="#6b7280"/>
  ${ticks}
</svg>`);
}

// Entwurf B: komplett Anthrazit mit Bernstein-Akzent und Maßband-Skala
function createGraphiteBannerSvg(titleText, subText, W) {
  W = Math.round(W || 1200);
  const L = layoutBannerTexts(W, W - 40 - 70,
    { text: titleText, size: 128, spacing: 2, cf: 0.66 },
    { text: subText, size: 44, spacing: 4, cf: 0.68, gap: 150 });
  const main = L.main;
  const sub = L.sub;
  const showSub = L.showSub;
  const tickCount = showSub ? Math.min(60, Math.max(0, Math.floor((sub.width + 90) / 9))) : 0;
  const tickStart = W - 40 - tickCount * 9;
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const h = i % 10 === 0 ? 16 : (i % 5 === 0 ? 11 : 6);
    return `<rect x="${tickStart + i * 9}" y="${210 - h}" width="2" height="${h}" fill="#f0a830" opacity="0.5"/>`;
  }).join("");
  return svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 220" width="${W}" height="220">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b2f36"/><stop offset="1" stop-color="#1b1e23"/></linearGradient>
    <linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="2.2" fill="#fff" opacity="0.05"/></pattern>
  </defs>
  <rect width="${W}" height="220" fill="url(#bg)"/>
  <rect x="${Math.max(0, W - 500)}" width="${Math.min(W, 500)}" height="220" fill="url(#dots)"/>
  <rect width="${W}" height="110" fill="url(#sh)"/>
  <rect x="0" y="0" width="14" height="220" fill="#f0a830"/>
  <text x="70" y="${Math.round(108 + main.size * 0.36)}" fill="#f8fafc" font-family="Segoe UI, Arial, sans-serif" font-weight="800" font-size="${main.size}" letter-spacing="2"${main.attrs}>${escapeHtml(titleText)}</text>
  ${showSub ? `<rect x="${Math.round(W - 40 - sub.width - 110)}" y="${Math.round(108 - 4)}" width="80" height="8" rx="3" fill="#f0a830"/>
  <text x="${W - 40}" y="${Math.round(108 + sub.size * 0.36)}" fill="#f0a830" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="${sub.size}" letter-spacing="4" text-anchor="end"${sub.attrs}>${escapeHtml(subText)}</text>` : ""}
  ${ticks}
  <rect y="216" width="${W}" height="4" fill="#f0a830"/>
</svg>`);
}

// Marken-Stil: Herstellerfarben, Schriftcharakter und typische Gestaltung (nur Eigengebrauch)
const BRAND_FONTS = {
  heavy: { family: "'Arial Black', 'Helvetica Neue', Arial, sans-serif", weight: 900, cf: 0.84 },
  bold:  { family: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif", weight: 800, cf: 0.70 },
  wide:  { family: "Verdana, 'Segoe UI', Arial, sans-serif", weight: 700, cf: 0.80 },
  round: { family: "'Trebuchet MS', 'Segoe UI', Arial, sans-serif", weight: 800, cf: 0.64 }
};
const brandStyles = {
  dewalt:    { title: "DEWALT",    sub: "GUARANTEED TOUGH",    bg: "#febd17", fg: "#111111", accent: "#111111", subColor: "#111111", border: "#febd17", icon: "#111111", font: "heavy", italic: true,  deco: "hazard" },
  bosch:     { title: "BOSCH",     sub: "PROFESSIONAL",        bg: "#005691", fg: "#ffffff", accent: "#e30613", subColor: "#ffffff", border: "#005691", font: "bold",  italic: false, deco: "slash", badge: true },
  milwaukee: { title: "MILWAUKEE", sub: "HEAVY DUTY",          bg: "#db011c", fg: "#ffffff", accent: "#111111", subColor: "#ffffff", border: "#db011c", font: "heavy", italic: true,  deco: "slash", badge: true },
  makita:    { title: "MAKITA",    sub: "LXT / XGT SYSTEM",    bg: "#008290", fg: "#ffffff", accent: "#e30613", subColor: "#ffffff", border: "#008290", font: "wide",  italic: true,  deco: "bar" },
  festool:   { title: "FESTOOL",   sub: "SYSTAINER³ SYSTEM",   bg: "#25282c", fg: "#ffffff", accent: "#78be20", subColor: "#78be20", border: "#78be20", icon: "#4d8f12", font: "bold", italic: false, deco: "bar" },
  tanos:     { title: "TANOS",     sub: "SYSTAINER® SYSTEMS",  bg: "#2b2e34", fg: "#ffffff", accent: "#009fe3", subColor: "#009fe3", border: "#009fe3", font: "bold",  italic: false, deco: "bar" },
  bott:      { title: "bott",      sub: "VARIO3 WORKSPACE",    bg: "#005596", fg: "#ffffff", accent: "#e30613", subColor: "#ffffff", border: "#005596", font: "round", italic: false, deco: "bar", cf: 0.62 },
  sortimo:   { title: "SORTIMO",   sub: "L-BOXX / T-BOXX",     bg: "#004990", fg: "#ffffff", accent: "#ffd200", subColor: "#ffd200", border: "#004990", font: "heavy", italic: false, deco: "slash" },
  metabo:    { title: "METABO",    sub: "CAS CORDLESS SYSTEM", bg: "#127a43", fg: "#ffffff", accent: "#111111", subColor: "#ffffff", border: "#127a43", font: "heavy", italic: true,  deco: "slash" },
  wera:      { title: "Wera",      sub: "BE A TOOL REBEL",     bg: "#141414", fg: "#ffffff", accent: "#8cc63f", subColor: "#141414", border: "#8cc63f", icon: "#4f8a16", font: "heavy", italic: true, deco: "rebel", cf: 0.8 },
  knipex:    { title: "KNIPEX",    sub: "DIE ZANGENMARKE",     bg: "#e30613", fg: "#ffffff", accent: "#111111", subColor: "#ffffff", border: "#e30613", font: "heavy", italic: false, deco: "bar" },
  fischer:   { title: "fischer",   sub: "BEFESTIGUNGSSYSTEME", bg: "#f3f3f3", fg: "#ffffff", accent: "#e3000f", subColor: "#3c3c3c", border: "#e3000f", font: "heavy", italic: false, deco: "box", cf: 0.68, spacing: -2, boxFill: "#e3000f", boxText: "#ffffff", boxStroke: false, boxRx: 4 },
  bessey:    { title: "BESSEY",    sub: "SPANNTECHNIK",        bg: "#c8102e", fg: "#ffffff", accent: "#111111", subColor: "#ffffff", border: "#c8102e", font: "heavy", italic: true,  deco: "slash", badge: true },
  stanley:   { title: "STANLEY",   sub: "FATMAX PRO-STACK",    bg: "#fedb00", fg: "#111111", accent: "#111111", subColor: "#111111", border: "#111111", icon: "#111111", font: "heavy", italic: false, deco: "box" },
  neutral:   { title: "WERKSTATT", sub: "INVENTAR & LAGER",    bg: "#334155", fg: "#ffffff", accent: "#ffc107", subColor: "#ffc107", border: "#334155", font: "bold",  italic: false, deco: "bar" }
};

function createBrandBannerSvg(b, W) {
  W = Math.round(W || 1200);
  const F = BRAND_FONTS[b.font] || BRAND_FONTS.bold;
  const deco = b.deco;
  const cy = deco === "hazard" ? 92 : 104;
  const titleX = deco === "slash" ? 128 : (deco === "box" ? 40 : 56);
  const boxPad = deco === "box" ? 34 : 0;
  const badgePad = b.badge ? 26 : 0;
  const spacing = typeof b.spacing === "number" ? b.spacing : 2;
  const panelPad = deco === "rebel" ? 60 : 0;
  const L = layoutBannerTexts(W, W - 44 - titleX - boxPad * 2 - panelPad,
    { text: b.title, size: deco === "box" ? 112 : (deco === "rebel" ? 140 : 128), spacing: spacing, cf: b.cf || F.cf },
    { text: b.sub, size: 44, spacing: 3, cf: 0.68, gap: 70 + badgePad * 2 + panelPad });
  const sub = L.sub;
  // Ohne Slogan bleibt beim Rebel-Panel rechts ein schmaler Streifen: Titel endet davor
  const main = deco === "rebel" && !L.showSub
    ? fitBannerText(b.title, 140, spacing, b.cf || F.cf, Math.max(160, W - 200 - titleX), 0.45)
    : L.main;
  // Im Kasten muss der Schriftzug exakt passen, egal welche Schrift das Gerät hat
  if (deco === "box" && !main.attrs) main.attrs = ` textLength="${Math.round(main.width)}" lengthAdjust="spacingAndGlyphs"`;
  const italic = b.italic ? ` font-style="italic"` : "";
  const textAttrs = `font-family="${F.family}" font-weight="${F.weight}"${italic}`;
  const subX = W - 44 - badgePad;

  let decoBack = "";
  let decoFront = "";
  if (deco === "hazard") {
    decoBack = `<pattern id="hz" width="34" height="34" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="17" height="34" fill="${b.accent}"/></pattern>`;
    decoFront = `<rect y="0" width="${W}" height="8" fill="${b.accent}"/>
  <rect y="180" width="${W}" height="40" fill="url(#hz)"/>
  <rect y="176" width="${W}" height="5" fill="${b.accent}"/>`;
  } else if (deco === "slash") {
    decoFront = `<polygon points="0,0 82,0 36,220 0,220" fill="${b.accent}"/>
  <polygon points="96,0 112,0 66,220 50,220" fill="${b.accent}" opacity="0.65"/>
  <rect y="208" width="${W}" height="12" fill="${b.accent}"/>`;
  } else if (deco === "box") {
    const bw = Math.round(main.width + boxPad * 2);
    const bh = Math.round(main.size * 0.95 + 36);
    const by = Math.round(cy - bh / 2);
    decoFront = `<rect x="${titleX}" y="${by}" width="${bw}" height="${bh}" rx="${b.boxRx || 10}" fill="${b.boxFill || b.accent}"/>
  ${b.boxStroke === false ? "" : `<rect x="${titleX + 7}" y="${by + 7}" width="${bw - 14}" height="${bh - 14}" rx="6" fill="none" stroke="${b.bg}" stroke-width="3"/>`}
  <rect y="210" width="${W}" height="10" fill="${b.accent}"/>`;
  } else if (deco === "rebel") {
    // Wabenmuster (Bit-Sechskant), schräges Signal-Panel rechts mit dem Slogan
    const hex = (x, y) => `M${x} ${y - 26}L${x + 22.5} ${y - 13}L${x + 22.5} ${y + 13}L${x} ${y + 26}L${x - 22.5} ${y + 13}L${x - 22.5} ${y - 13}Z`;
    decoBack = `<pattern id="hx" width="45" height="78" patternUnits="userSpaceOnUse"><path d="${[[22.5, 26], [0, 65], [45, 65], [0, -13], [45, -13]].map((c) => hex(c[0], c[1])).join("")}" fill="none" stroke="${b.accent}" stroke-width="2" stroke-opacity="0.16"/></pattern>
    <linearGradient id="hf" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="0.6" stop-color="#000" stop-opacity="0"/></linearGradient>`;
    const x0 = Math.round(L.showSub ? subX - sub.width - 50 : W - 100);
    decoFront = `<rect width="${W}" height="220" fill="url(#hx)"/>
  <rect width="${W}" height="220" fill="url(#hf)"/>
  <polygon points="${x0 - 30},0 ${x0 - 16},0 ${x0 - 62},220 ${x0 - 76},220" fill="${b.accent}"/>
  <polygon points="${x0 + 6},0 ${W},0 ${W},220 ${x0 - 40},220" fill="${b.accent}"/>
  <rect x="0" y="0" width="12" height="220" fill="${b.accent}"/>
  <rect x="${titleX}" y="${Math.round(cy + main.size * 0.36 + 16)}" width="${Math.round(Math.min(main.width, x0 - 90 - titleX) * 0.55)}" height="8" fill="${b.accent}"/>`;
  } else {
    decoFront = `<rect x="0" y="0" width="16" height="220" fill="${b.accent}"/>
  <rect y="202" width="${W}" height="18" fill="${b.accent}"/>`;
  }

  const titleFill = deco === "box" ? (b.boxText || b.bg) : b.fg;
  let subSvg = "";
  if (L.showSub) {
    if (b.badge) {
      const bh = Math.round(sub.size + 26);
      subSvg += `<rect x="${Math.round(subX - sub.width - badgePad)}" y="${Math.round(cy - bh / 2)}" width="${Math.round(sub.width + badgePad * 2)}" height="${bh}" rx="8" fill="${b.accent}"/>`;
    }
    subSvg += `<text x="${Math.round(subX)}" y="${Math.round(cy + sub.size * 0.36)}" fill="${b.subColor}" font-family="'Segoe UI', Arial, sans-serif" font-weight="800" font-size="${sub.size}" letter-spacing="3" text-anchor="end"${sub.attrs}>${escapeHtml(b.sub)}</text>`;
  }

  return svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 220" width="${W}" height="220">
  <defs>
    <linearGradient id="sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="0.55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.12"/></linearGradient>
    ${decoBack}
  </defs>
  <rect width="${W}" height="220" fill="${b.bg}"/>
  <rect width="${W}" height="220" fill="url(#sh)"/>
  ${decoFront}
  <text x="${titleX + boxPad}" y="${Math.round(cy + main.size * 0.36)}" fill="${titleFill}" ${textAttrs} font-size="${main.size}" letter-spacing="${spacing}"${main.attrs}>${escapeHtml(b.title)}</text>
  ${subSvg}
</svg>`);
}

// CW-Look: dunkles Raster, CW-Logo und Leuchtlinie wie in den Apps der CW Manufaktur.
// Logos, Schrift und Buchstabenbreiten stehen in js/cw-marke.js. Das „CW“ vor „MANUFAKTUR“ liefert das Logo.
const cwStyles = {
  manufaktur: { title: "MANUFAKTUR",         sub: "3D-DRUCK · LASERN · HOLZBAU", acc: "#38b6ec", text: "#5cc6f2" },
  druck:      { title: "3D DRUCK WERKSTATT", sub: "INVENTAR & LAGER",            acc: "#ff7a1a", text: "#ff9d57" },
  laser:      { title: "LASER WERKSTATT",    sub: "INVENTAR & LAGER",            acc: "#ff3b30", text: "#ff8379" }
};
const cwCharWidth = new Map();
CW_MARKE.breiten.forEach(([w, chars]) => Array.from(chars).forEach((c) => cwCharWidth.set(c, w / 100)));

// Mittlere Zeichenbreite eines Textes in der Überschrift-Schrift
function cwCharFactor(text) {
  let sum = 0;
  for (let i = 0; i < text.length; i++) sum += cwCharWidth.get(text[i]) || 0.85;
  return text.length ? sum / text.length : 0.75;
}

// Ohne titleText entsteht das Banner der eigenen Werkstatt
function createCwBannerSvg(area, titleText, subText, W) {
  W = Math.round(W || 1200);
  const c = cwStyles[area];
  const own = !titleText;
  const logo = CW_MARKE.logos[area];
  const title = String(own ? c.title : titleText).trim().toUpperCase();
  const subline = String(own ? c.sub : subText).trim().toUpperCase();
  const cy = 103;
  const logoH = 176;
  const logoW = Math.round((logoH * logo.w) / logo.h);
  // Auf sehr schmalen Bannern ist nur für eines Platz: den Namen oder bei der eigenen Werkstatt das Logo
  const narrow = W < 760;
  const showLogo = own || !narrow;
  const logoX = narrow ? Math.round((W - logoW) / 2) : 36;
  const corners = W >= 1100;
  const titleX = narrow ? 36 : 36 + logoW + 44;
  const end = corners ? W - 92 : W - 36;
  const L = layoutBannerTexts(W, end - titleX,
    { text: title, size: 112, spacing: 1, cf: cwCharFactor(title) },
    { text: subline, size: 42, spacing: 4, cf: cwCharFactor(subline), gap: 80 });
  // Wie in der Titelkarte der Apps: bei mehreren Wörtern ist das erste farbig
  const cut = title.indexOf(" ");
  const titleSvg = cut > 0
    ? `<tspan fill="${c.text}">${escapeHtml(title.slice(0, cut))}</tspan>${escapeHtml(title.slice(cut))}`
    : escapeHtml(title);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 220" width="${W}" height="220">
  <defs>
    <style>@font-face{font-family:"CW";font-weight:800;src:url(${CW_MARKE.font}) format("woff2")}text{font-family:"CW","Arial Black",Arial,sans-serif;font-weight:800}</style>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2833"/><stop offset="1" stop-color="#10161c"/></linearGradient>
    <pattern id="gr" width="44" height="44" patternUnits="userSpaceOnUse"><path d="M44 0H0V44" fill="none" stroke="#fff" stroke-width="2" stroke-opacity="0.07"/></pattern>
    <radialGradient id="gl"><stop offset="0" stop-color="${c.acc}" stop-opacity="0.34"/><stop offset="1" stop-color="${c.acc}" stop-opacity="0"/></radialGradient>
    <linearGradient id="ln" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.acc}" stop-opacity="0"/><stop offset="1" stop-color="${c.acc}" stop-opacity="0.5"/></linearGradient>
  </defs>
  <rect width="${W}" height="220" fill="url(#bg)"/>
  <rect width="${W}" height="220" fill="url(#gr)"/>
  ${showLogo ? `<ellipse cx="${logoX + logoW / 2}" cy="${cy}" rx="${Math.round(logoW * 0.85)}" ry="150" fill="url(#gl)"/>
  <image x="${logoX}" y="${cy - logoH / 2}" width="${logoW}" height="${logoH}" href="${logo.src}"/>` : ""}
  ${narrow && own ? "" : `<text x="${titleX}" y="${Math.round(cy + L.main.size * 0.35)}" fill="#f4f8fb" font-size="${L.main.size}" letter-spacing="1"${L.main.attrs}>${titleSvg}</text>`}
  ${L.showSub && !narrow ? `<text x="${end}" y="${Math.round(cy + L.sub.size * 0.35)}" fill="${c.text}" font-size="${L.sub.size}" letter-spacing="4" text-anchor="end"${L.sub.attrs}>${escapeHtml(subline)}</text>` : ""}
  ${corners ? `<path d="M${W - 66} 24h42v42M${W - 24} 140v42h-42" fill="none" stroke="${c.acc}" stroke-width="8"/>` : ""}
  <rect y="178" width="${W}" height="32" fill="url(#ln)"/>
  <rect y="210" width="${W}" height="10" fill="${c.acc}"/>
</svg>`;
  // Kurze blob-Adresse statt Data-URL: Logo und Schrift würden sonst bei jedem Etikett als langer Text im Dokument stehen
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

const BRAND_SUB = "WERKZEUG & ZUBEHÖR";
const manufacturers = {
  dewalt:    { name: "DeWalt" },
  bosch:     { name: "Bosch" },
  milwaukee: { name: "Milwaukee" },
  makita:    { name: "Makita" },
  festool:   { name: "Festool" },
  tanos:     { name: "Tanos" },
  bott:      { name: "Bott" },
  sortimo:   { name: "Sortimo" },
  metabo:    { name: "Metabo" },
  wera:      { name: "Wera" },
  knipex:    { name: "Knipex" },
  fischer:   { name: "Fischer" },
  bessey:    { name: "Bessey" },
  stanley:   { name: "Stanley" },
  neutral:   { name: "Neutral", bannerTitle: "WERKSTATT", bannerSub: "INVENTAR & LAGER" },
  custom:    { name: "Eigenes Banner", color: "#ffc107", css: "template-custom", banner: "" }
};

const bannerCache = {};
function getThemeBanner(mKey, themeKey, W) {
  const m = hasKey(manufacturers, mKey) ? manufacturers[mKey] : manufacturers.neutral;
  const theme = hasKey(bannerThemes, themeKey) ? themeKey : "holz";
  const id = `${theme}|${mKey}|${W}`;
  if (!bannerCache[id]) {
    const t = m.bannerTitle || m.name;
    const sub = m.bannerSub || BRAND_SUB;
    const cw = bannerThemes[theme].cw;
    if (cw) bannerCache[id] = createCwBannerSvg(cw, m === manufacturers.neutral ? "" : t, sub, W);
    else if (theme === "marke") bannerCache[id] = createBrandBannerSvg(hasKey(brandStyles, mKey) ? brandStyles[mKey] : brandStyles.neutral, W);
    else bannerCache[id] = theme === "anthrazit" ? createGraphiteBannerSvg(t, sub, W) : createWoodBannerSvg(t, sub, W);
  }
  return bannerCache[id];
}

/* ==========================================
   Offline SVG Werkzeug-Icons
========================================== */
function createCategoryToolSvg(cat, accentColor = "#0f172a") {
  const c = (cat || "").toLowerCase();
  const A = /^#[0-9a-f]{3,8}$/i.test(accentColor) ? accentColor : "#0f172a";
  const DARK = "#1e293b";
  const STEEL = "#94a3b8";
  const STEEL_D = "#64748b";
  const SHADE = 'fill="#000" fill-opacity=".16"';
  const SHINE = 'fill="#fff" fill-opacity=".35"';
  let iconBody = "";

  if (c.includes("akku")) {
    // Werkzeug-Akku mit Schiene, Ladestandsanzeige und Blitz auf hellem Schild
    iconBody = `
      <rect x="62" y="24" width="76" height="26" rx="6" fill="#334155"/>
      <rect x="72" y="31" width="56" height="6" rx="3" fill="${DARK}"/>
      <rect x="34" y="44" width="132" height="78" rx="13" fill="${A}"/>
      <path d="M34 57 a13 13 0 0 1 13 -13 h106 a13 13 0 0 1 13 13 v4 h-132 z" ${SHADE}/>
      <rect x="34" y="112" width="132" height="10" rx="5" ${SHADE}/>
      <rect x="48" y="68" width="68" height="40" rx="7" fill="#ffffff"/>
      <polygon points="87,72 70,93 81,93 77,105 96,83 85,83 90,72" fill="${DARK}"/>
      <rect x="126" y="66" width="28" height="44" rx="6" fill="${DARK}"/>
      <rect x="131" y="71" width="18" height="6" rx="2" fill="#22c55e"/>
      <rect x="131" y="80" width="18" height="6" rx="2" fill="#22c55e"/>
      <rect x="131" y="89" width="18" height="6" rx="2" fill="#22c55e"/>
      <rect x="131" y="98" width="18" height="6" rx="2" fill="#475569"/>
    `;
  } else if (c.includes("holz")) {
    // Holzbrett mit Maserung und Jahresringen, darauf eine Handsäge
    iconBody = `
      <polygon points="26,84 46,68 176,68 156,84" fill="#e9c48f"/>
      <rect x="26" y="84" width="130" height="36" fill="#d4a373"/>
      <polygon points="156,84 176,68 176,104 156,120" fill="#b07a46"/>
      <ellipse cx="166" cy="94" rx="6" ry="12" fill="none" stroke="#8a5a2b" stroke-width="2"/>
      <ellipse cx="166" cy="94" rx="2.5" ry="5" fill="#8a5a2b"/>
      <path d="M32 94 q30 -6 60 0 t58 -2" fill="none" stroke="#b07a46" stroke-width="2.5"/>
      <path d="M32 106 q24 6 52 0 t66 2" fill="none" stroke="#b07a46" stroke-width="2.5"/>
      <path d="M60 113 q14 -4 28 0" fill="none" stroke="#b07a46" stroke-width="2"/>
      <g transform="translate(40 18) rotate(14)">
        <path d="M0 4 L100 0 L100 28 L100 33.0 L95 28.2 L90 33.4 L85 28.6 L80 33.8 L75 29.0 L70 34.2 L65 29.4 L60 34.6 L55 29.8 L50 35.0 L45 30.2 L40 35.4 L35 30.6 L30 35.8 L25 31.0 L20 36.2 L15 31.4 L10 36.6 L5 31.8 L0 37.0 Z" fill="#cbd5e1" stroke="${STEEL_D}" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M0 4 L100 0 L100 8 L0 12 Z" ${SHINE}/>
        <path d="M96 -8 h22 q14 0 14 14 v26 q0 12 -12 12 h-24 z M106 6 h12 q4 0 4 4 v14 q0 4 -4 4 h-12 z" fill="${A}" fill-rule="evenodd" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>
        <circle cx="100" cy="6" r="2.5" fill="${DARK}"/>
        <circle cx="100" cy="24" r="2.5" fill="${DARK}"/>
      </g>
    `;
  } else if (c.includes("metall")) {
    // Ring-Maulschlüssel mit Sechskantmutter
    iconBody = `
      <g transform="rotate(-28 100 70)">
        <rect x="46" y="63" width="102" height="14" rx="7" fill="${STEEL}"/>
        <rect x="52" y="65" width="90" height="4" rx="2" ${SHINE}/>
        <circle cx="40" cy="70" r="22" fill="${STEEL}"/>
        <path d="M14 62 h22 l6 8 l-6 8 h-22 z" fill="#f8fafc"/>
        <circle cx="158" cy="70" r="19" fill="${STEEL}"/>
        <polygon points="158,59 167.5,64.5 167.5,75.5 158,81 148.5,75.5 148.5,64.5" fill="#f8fafc"/>
        <rect x="80" y="66" width="34" height="8" rx="2" fill="${STEEL_D}" opacity=".45"/>
      </g>
      <polygon points="146,88 166,88 176,105 166,122 146,122 136,105" fill="${A}" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>
      <circle cx="156" cy="105" r="8" fill="#f8fafc" stroke="${DARK}" stroke-width="2.5"/>
    `;
  } else if (c.includes("mess")) {
    // Maßband mit herausgezogenem Band und Skala
    iconBody = `
      <rect x="80" y="24" width="20" height="10" rx="3" fill="${DARK}"/>
      <rect x="26" y="30" width="86" height="86" rx="20" fill="${A}" stroke="${DARK}" stroke-width="3"/>
      <rect x="26" y="96" width="86" height="20" rx="10" ${SHADE}/>
      <circle cx="69" cy="73" r="25" fill="${DARK}"/>
      <circle cx="69" cy="73" r="15" fill="#475569"/>
      <circle cx="69" cy="73" r="5" fill="${STEEL}"/>
      <rect x="106" y="94" width="66" height="16" fill="#fef3c7" stroke="${DARK}" stroke-width="2"/>
      <line x1="112" y1="97" x2="112" y2="105" stroke="#1e293b" stroke-width="1.6"/><line x1="118" y1="97" x2="118" y2="101" stroke="#1e293b" stroke-width="1.6"/><line x1="124" y1="97" x2="124" y2="105" stroke="#1e293b" stroke-width="1.6"/><line x1="130" y1="97" x2="130" y2="101" stroke="#1e293b" stroke-width="1.6"/><line x1="136" y1="97" x2="136" y2="105" stroke="#1e293b" stroke-width="1.6"/><line x1="142" y1="97" x2="142" y2="101" stroke="#1e293b" stroke-width="1.6"/><line x1="148" y1="97" x2="148" y2="105" stroke="#1e293b" stroke-width="1.6"/><line x1="154" y1="97" x2="154" y2="101" stroke="#1e293b" stroke-width="1.6"/><line x1="160" y1="97" x2="160" y2="105" stroke="#1e293b" stroke-width="1.6"/><line x1="166" y1="97" x2="166" y2="101" stroke="#1e293b" stroke-width="1.6"/>
      <rect x="170" y="88" width="6" height="26" rx="1.5" fill="${DARK}"/>
    `;
  } else if (c.includes("befestigung")) {
    // Schraube mit Kreuzschlitz und Spreizdübel
    iconBody = `
      <path d="M66 36 L84 36 L84 40 L89 46 L84 52 L89 58 L84 64 L89 70 L84 76 L89 82 L84 88 L89 94 L84 100 L84 104 L75 124 L66 104 L61 100 L66 94 L61 88 L66 82 L61 76 L66 70 L61 64 L66 58 L61 52 L66 46 L61 40 Z" fill="#cbd5e1" stroke="${STEEL_D}" stroke-width="1.5" stroke-linejoin="round"/>
      <line x1="66" y1="48" x2="84" y2="42" stroke="#64748b" stroke-width="2"/><line x1="66" y1="60" x2="84" y2="54" stroke="#64748b" stroke-width="2"/><line x1="66" y1="72" x2="84" y2="66" stroke="#64748b" stroke-width="2"/><line x1="66" y1="84" x2="84" y2="78" stroke="#64748b" stroke-width="2"/><line x1="66" y1="96" x2="84" y2="90" stroke="#64748b" stroke-width="2"/>
      <path d="M52 36 q0 -14 23 -14 q23 0 23 14 z" fill="${STEEL}" stroke="${STEEL_D}" stroke-width="1.5"/>
      <path d="M67 29 h16 M75 24 v10" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/>
      <rect x="112" y="30" width="36" height="9" rx="2" fill="${A}" stroke="${DARK}" stroke-width="2"/>
      <path d="M116 39 h28 v70 l-14 14 l-14 -14 z" fill="${A}" stroke="${DARK}" stroke-width="2" stroke-linejoin="round"/>
      <path d="M116 46 l14 6 l14 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/><path d="M116 58 l14 6 l14 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/><path d="M116 70 l14 6 l14 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/><path d="M116 82 l14 6 l14 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/><path d="M116 94 l14 6 l14 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/><path d="M116 106 l14 6 l14 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.5"/>
      <path d="M130 66 v52" stroke="${DARK}" stroke-width="2.5" stroke-linecap="round"/>
    `;
  } else if (c.includes("sanit")) {
    // Wasserhahn mit Griff und Wassertropfen
    iconBody = `
      <rect x="24" y="38" width="16" height="48" rx="3" fill="#475569"/>
      <rect x="40" y="52" width="54" height="18" fill="${STEEL}"/>
      <rect x="40" y="54" width="54" height="5" ${SHINE}/>
      <rect x="88" y="42" width="40" height="38" rx="8" fill="${STEEL_D}"/>
      <path d="M124 61 H144 Q156 61 156 73 V88" fill="none" stroke="${STEEL}" stroke-width="18"/>
      <rect x="145" y="86" width="22" height="7" rx="2" fill="${STEEL_D}"/>
      <rect x="103" y="28" width="10" height="16" fill="${DARK}"/>
      <rect x="82" y="18" width="52" height="12" rx="6" fill="${A}" stroke="${DARK}" stroke-width="2"/>
      <path d="M156 100 C156 100 146 112 146 118 a10 10 0 0 0 20 0 C166 112 156 100 156 100 Z" fill="#38bdf8"/>
      <ellipse cx="152" cy="118" rx="2.5" ry="4" fill="#fff" fill-opacity=".7"/>
    `;
  } else if (c.includes("elektro")) {
    // Akku-Bohrschrauber
    iconBody = `
      <rect x="152" y="46" width="34" height="8" rx="2" fill="${STEEL}"/>
      <path d="M158 46 l4 8 M166 46 l4 8 M174 46 l4 8" stroke="${STEEL_D}" stroke-width="2"/>
      <path d="M130 34 h14 l10 8 v16 l-10 8 h-14 z" fill="#334155"/>
      <path d="M136 36 v28 M142 37 v26" stroke="${DARK}" stroke-width="2"/>
      <path d="M44 34 q0 -12 12 -12 h64 q12 0 12 12 v32 q0 12 -12 12 h-64 q-12 0 -12 -12 z" fill="${A}" stroke="${DARK}" stroke-width="2.5"/>
      <path d="M56 22 h64 q12 0 12 12 v4 h-88 v-4 q0 -12 12 -12 z" ${SHINE}/>
      <path d="M58 44 v20 M66 44 v20 M74 44 v20" stroke="${DARK}" stroke-width="3.5" stroke-linecap="round" opacity=".6"/>
      <path d="M74 78 h36 l-9 34 h-36 z" fill="${DARK}"/>
      <path d="M79 84 h24 l-6 22 h-24 z" fill="#475569"/>
      <rect x="108" y="78" width="9" height="13" rx="3" fill="${DARK}"/>
      <rect x="50" y="110" width="68" height="18" rx="4" fill="${A}" stroke="${DARK}" stroke-width="2.5"/>
      <rect x="50" y="110" width="68" height="6" ${SHADE}/>
    `;
  } else {
    // Werkzeugkoffer (alle übrigen Kategorien)
    iconBody = `
      <path d="M78 56 V40 q0 -10 10 -10 h24 q10 0 10 10 v16" fill="none" stroke="${DARK}" stroke-width="8"/>
      <rect x="30" y="52" width="140" height="70" rx="9" fill="${A}" stroke="${DARK}" stroke-width="3"/>
      <rect x="30" y="52" width="140" height="20" rx="9" ${SHADE}/>
      <rect x="31.5" y="72" width="137" height="3" fill="${DARK}" opacity=".5"/>
      <rect x="52" y="64" width="16" height="18" rx="3" fill="${DARK}"/>
      <rect x="132" y="64" width="16" height="18" rx="3" fill="${DARK}"/>
      <rect x="84" y="90" width="32" height="12" rx="3" fill="#ffffff" fill-opacity=".85"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 155" width="200" height="155">
    <rect width="200" height="155" rx="12" fill="#f8fafc"/>
    ${iconBody}
    <text x="100" y="146" text-anchor="middle" fill="#475569" font-family="Segoe UI, Arial, sans-serif" font-weight="700" font-size="14">${escapeHtml(String(cat || "WERKZEUG").toUpperCase())}</text>
  </svg>`;
  return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
}

/* ==========================================
   25 Formate
========================================== */
const formats = {
  sysCard:        { label: "Systainer³ Einsteckkarte", widthMm: 78,  heightMm: 53 },
  sysMini:        { label: "Systainer³ S / Mini Front", widthMm: 130, heightMm: 40 },
  systainerM:     { label: "Systainer³ M Front",       widthMm: 210, heightMm: 74 },
  systainerL:     { label: "Systainer³ L Front",       widthMm: 297, heightMm: 74 },
  systainerXXL:   { label: "Systainer³ XXL Front",     widthMm: 420, heightMm: 74 },
  makpacCard:     { label: "Makita Makpac Karte",      widthMm: 100, heightMm: 50 },
  makpac:         { label: "Makita Makpac Front",      widthMm: 225, heightMm: 70 },
  lboxxCard:      { label: "Bosch L-BOXX Steckkarte",  widthMm: 105, heightMm: 45 },
  lboxx:          { label: "Bosch L-BOXX Front",       widthMm: 260, heightMm: 60 },
  metabox:        { label: "Metabo MetaBOX Front",     widthMm: 230, heightMm: 65 },
  packoutLarge:   { label: "Milwaukee PACKOUT Groß",   widthMm: 190, heightMm: 55 },
  packoutCompact: { label: "Milwaukee PACKOUT Kompakt", widthMm: 95,  heightMm: 38 },
  tstak:          { label: "DeWalt TSTAK / ToughSystem", widthMm: 160, heightMm: 50 },
  bin1:           { label: "Sichtlagerkasten Gr. 1",   widthMm: 50,  heightMm: 25 },
  bin2:           { label: "Sichtlagerkasten Gr. 2",   widthMm: 65,  heightMm: 32 },
  bin3:           { label: "Sichtlagerkasten Gr. 3",   widthMm: 90,  heightMm: 42 },
  bin4:           { label: "Sichtlagerkasten Gr. 4/5", widthMm: 110, heightMm: 50 },
  eurobox:        { label: "Eurobox / Einsatzbox",     widthMm: 70,  heightMm: 35 },
  square90:       { label: "Quadratisch XXL",          widthMm: 90,  heightMm: 90 },
  square60:       { label: "Quadratisch Mittel",       widthMm: 60,  heightMm: 60 },
  thermo62:       { label: "Endlos-Etikett 62 mm",     widthMm: 62,  heightMm: 100 },
  shelf:          { label: "Regalschiene",             widthMm: 150, heightMm: 35 },
  dina6:          { label: "DIN A6 Quer",              widthMm: 148, heightMm: 105 },
  dina7:          { label: "DIN A7 Quer",              widthMm: 105, heightMm: 74 },
  custom:         { label: "Freies Sondermaß",         widthMm: 120, heightMm: 60 }
};

function getActiveFormatDimensions() {
  const w = Math.min(500, Math.max(20, parseFloat(customWidth.value) || 210));
  const h = Math.min(350, Math.max(15, parseFloat(customHeight.value) || 74));
  const preset = hasKey(formats, boxType.value) ? formats[boxType.value] : formats.custom;
  return {
    key: boxType.value,
    label: boxType.value === "custom" ? "Freies Sondermaß" : preset.label,
    widthMm: w,
    heightMm: h,
    widthCss: `${w}mm`,
    heightCss: `${h}mm`
  };
}

/* ==========================================
   QR Code (offline)
========================================== */
/* ==========================================
   Offline-QR-Encoder (Byte-Modus, Korrekturstufe M, Version 1–10)
   Erzeugt echte, scannbare QR-Codes ohne Internet und ohne Fremdserver.
   Kapazität: bis zu 213 Zeichen (UTF-8-Bytes).
========================================== */
const QR = (function () {
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function () {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, degree) {
    const gen = rsGenerator(degree);
    const result = new Array(degree).fill(0);
    for (let k = 0; k < data.length; k++) {
      const factor = data[k] ^ result[0];
      result.shift();
      result.push(0);
      for (let i = 0; i < degree; i++) result[i] ^= gfMul(gen[i + 1], factor);
    }
    return result;
  }

  // Stufe M: EC-Codewörter pro Block und Blockanzahl, Index = Version (1–10)
  const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  const NUM_BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  const MAX_VERSION = 10;

  function rawModules(ver) {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  function dataCodewords(ver) {
    return Math.floor(rawModules(ver) / 8) - ECC_PER_BLOCK[ver] * NUM_BLOCKS[ver];
  }

  function utf8Bytes(text) {
    return Array.from(new TextEncoder().encode(String(text)));
  }

  function maxBytes(ver) {
    return Math.floor((dataCodewords(ver) * 8 - 4 - (ver <= 9 ? 8 : 16)) / 8);
  }

  function interleave(data, ver) {
    const numBlocks = NUM_BLOCKS[ver];
    const eccLen = ECC_PER_BLOCK[ver];
    const rawCw = Math.floor(rawModules(ver) / 8);
    const numShort = numBlocks - (rawCw % numBlocks);
    const shortLen = Math.floor(rawCw / numBlocks);
    const blocks = [];
    let k = 0;
    for (let i = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - eccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, eccLen);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const result = [];
    for (let i = 0; i < blocks[0].length; i++) {
      for (let j = 0; j < numBlocks; j++) {
        if (i !== shortLen - eccLen || j >= numShort) result.push(blocks[j][i]);
      }
    }
    return result;
  }

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0;
      default: return ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0;
    }
  }

  function penalty(mod, size) {
    let score = 0;
    const lines = [];
    for (let y = 0; y < size; y++) lines.push(mod[y].map((v) => (v ? "1" : "0")).join(""));
    for (let x = 0; x < size; x++) {
      let s = "";
      for (let y = 0; y < size; y++) s += mod[y][x] ? "1" : "0";
      lines.push(s);
    }
    lines.forEach((s) => {
      let run = 1;
      for (let i = 1; i <= s.length; i++) {
        if (i < s.length && s[i] === s[i - 1]) {
          run++;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      ["00001011101", "10111010000"].forEach((pat) => {
        let idx = s.indexOf(pat);
        while (idx !== -1) {
          score += 40;
          idx = s.indexOf(pat, idx + 1);
        }
      });
    });
    let dark = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (mod[y][x]) dark++;
        if (x < size - 1 && y < size - 1) {
          const v = mod[y][x];
          if (v === mod[y][x + 1] && v === mod[y + 1][x] && v === mod[y + 1][x + 1]) score += 3;
        }
      }
    }
    const total = size * size;
    score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return score;
  }

  function encode(text) {
    const bytes = utf8Bytes(text);
    let ver = 1;
    while (ver <= MAX_VERSION && bytes.length > maxBytes(ver)) ver++;
    if (ver > MAX_VERSION) {
      throw new Error("QR-Text zu lang (max. " + maxBytes(MAX_VERSION) + " Zeichen)");
    }

    // Bitstrom aufbauen
    const bits = [];
    const put = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    put(4, 4);
    put(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => put(b, 8));
    const capBits = dataCodewords(ver) * 8;
    put(0, Math.min(4, capBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      data.push(v);
    }
    const codewords = interleave(data, ver);

    // Matrix + Funktionsmuster
    const size = ver * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFn = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFn = (x, y, dark) => {
      mod[y][x] = dark;
      isFn[y][x] = true;
    };

    for (let i = 0; i < size; i++) {
      setFn(6, i, i % 2 === 0);
      setFn(i, 6, i % 2 === 0);
    }
    const finder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          const xx = cx + dx;
          const yy = cy + dy;
          if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFn(xx, yy, dist !== 2 && dist !== 4);
        }
      }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);

    if (ver > 1) {
      const numAlign = Math.floor(ver / 7) + 2;
      const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
      const pos = [6];
      for (let p = size - 7; pos.length < numAlign; p -= step) pos.splice(1, 0, p);
      for (let i = 0; i < numAlign; i++) {
        for (let j = 0; j < numAlign; j++) {
          if ((i === 0 && j === 0) || (i === 0 && j === numAlign - 1) || (i === numAlign - 1 && j === 0)) continue;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              setFn(pos[i] + dx, pos[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
            }
          }
        }
      }
    }

    const drawFormat = (mask) => {
      const fdata = (0 << 3) | mask; // Stufe M = 00
      let rem = fdata;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const fbits = ((fdata << 10) | rem) ^ 0x5412;
      const bit = (i) => ((fbits >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
      setFn(8, 7, bit(6));
      setFn(8, 8, bit(7));
      setFn(7, 8, bit(8));
      for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
      setFn(8, size - 8, true);
    };
    drawFormat(0);

    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const vbits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((vbits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFn(a, b, dark);
        setFn(b, a, dark);
      }
    }

    // Daten im Zickzack platzieren
    let bi = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFn[y][x] && bi < codewords.length * 8) {
            mod[y][x] = ((codewords[bi >>> 3] >>> (7 - (bi & 7))) & 1) !== 0;
            bi++;
          }
        }
      }
    }

    // Beste Maske wählen
    const applyMask = (mask) => {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!isFn[y][x] && maskBit(mask, x, y)) mod[y][x] = !mod[y][x];
        }
      }
    };
    let bestMask = 0;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      const score = penalty(mod, size);
      if (score < bestScore) {
        bestScore = score;
        bestMask = m;
      }
      applyMask(m); // rückgängig
    }
    applyMask(bestMask);
    drawFormat(bestMask);

    return { size: size, version: ver, modules: mod };
  }

  // SVG als Data-URI (Vektor, bleibt beim Drucken gestochen scharf). quiet = Ruhezone in Modulen.
  function toSvgDataUri(text, quiet) {
    const q = quiet == null ? 4 : quiet;
    const qr = encode(text);
    const total = qr.size + q * 2;
    let d = "";
    for (let y = 0; y < qr.size; y++) {
      let x = 0;
      while (x < qr.size) {
        if (qr.modules[y][x]) {
          let len = 1;
          while (x + len < qr.size && qr.modules[y][x + len]) len++;
          d += `M${x + q} ${y + q}h${len}v1h-${len}z`;
          x += len;
        } else {
          x++;
        }
      }
    }
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
      `<rect width="${total}" height="${total}" fill="#ffffff"/><path d="${d}" fill="#000000"/></svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }

  // Fehler-Platzhalter (rotes Kreuz) – absichtlich NICHT scannbar und klar erkennbar
  function errorSvgDataUri() {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#fff"/>' +
      '<rect x="6" y="6" width="88" height="88" fill="none" stroke="#dc2626" stroke-width="6"/>' +
      '<path d="M26 26L74 74M74 26L26 74" stroke="#dc2626" stroke-width="8"/></svg>';
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }

  return { encode: encode, toSvgDataUri: toSvgDataUri, errorSvgDataUri: errorSvgDataUri, maxBytes: maxBytes, MAX_VERSION: MAX_VERSION };
})();


const qrCache = new Map();
let qrErrorCount = 0;

// Liefert eine SVG-Data-URI oder null, wenn der Text nicht in einen QR-Code passt.
function createQR(text) {
  const payload = String(text || "SYS-001");
  if (qrCache.has(payload)) return qrCache.get(payload);
  let uri = null;
  try {
    uri = QR.toSvgDataUri(payload, 4);
  } catch (e) {
    uri = null;
  }
  if (qrCache.size > 600) qrCache.clear();
  qrCache.set(payload, uri);
  return uri;
}

/* ==========================================
   LocalStorage
========================================== */
// Alle Eingaben als einfaches Objekt (für Speichern, Backup und Rückgängig)
function collectSettings() {
  return {
    manufacturer: manufacturer.value,
    bannerTheme: bannerTheme.value,
    boxType: boxType.value,
    customWidth: customWidth.value,
    customHeight: customHeight.value,
    customBannerText: customBannerText.value,
    customBannerSub: customBannerSub.value,
    customBannerPalette: customBannerPalette.value,
    customBannerStyle: customBannerStyle.value,
    bannerFitMode: bannerFitMode.value,
    bannerHeightRange: bannerHeightRange.value,
    bannerPosYRange: bannerPosYRange.value,
    imageFitMode: imageFitMode.value,
    imageAlign: imageAlign.value,
    imageWidthRange: imageWidthRange.value,
    showPhoto: togglePhoto.checked,
    showItems: toggleItems.checked,
    showQr: toggleQr.checked,
    cutMarks: toggleCutMarks.checked,
    showDims: toggleDims.checked,
    printMode: printMode.value,
    title: title.value,
    inventory: inventory.value,
    category: category.value,
    items: items.value,
    qrText: qrText.value,
    count: count.value,
    // Bilder liegen in IndexedDB; das eigene Banner wird aus diesen Angaben neu erzeugt
    customBannerSpec: customBannerSpec
  };
}

function saveSettings() {
  try {
    const settings = collectSettings();
    // Altes Bild (v3.5 und früher) behalten, bis es sicher in IndexedDB liegt
    if (legacyImagePending) settings.uploadedImage = legacyImagePending;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn("LocalStorage error:", e);
    if (!window.__storageWarned) {
      window.__storageWarned = true;
      showToast("Einstellungen konnten nicht gespeichert werden: Browser-Speicher voll oder gesperrt.", "error");
    }
  }
}

// Auswahl nur setzen, wenn es den Wert als Option gibt (sonst bliebe die Liste leer)
function setSelect(el, value) {
  if (typeof value !== "string") return;
  if ([...el.options].some((o) => o.value === value)) el.value = value;
}
function setRange(el, out, value) {
  if (value === undefined || value === null || value === "") return;
  el.value = String(value);
  out.textContent = el.value; // vom Regler begrenzter Wert
}
function setText(el, value) {
  if (typeof value === "string") el.value = value;
}
// Text aus Projekt/Backup: Zahlen zulassen, alles andere (Objekte, Listen) verwerfen
function toText(value) {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
function setFormat(key, w, h) {
  if (key === "metabo") key = "metabox"; // Altlast aus v3.2
  if (!hasKey(formats, key)) return;
  boxType.value = key;
  const nw = parseFloat(w);
  const nh = parseFloat(h);
  customWidth.value = Number.isFinite(nw) && nw > 0 ? nw : formats[key].widthMm;
  customHeight.value = Number.isFinite(nh) && nh > 0 ? nh : formats[key].heightMm;
}

function applySettings(data) {
  if (!data || typeof data !== "object") return;
  setSelect(manufacturer, data.manufacturer);
  setSelect(bannerTheme, data.bannerTheme);
  setFormat(data.boxType, data.customWidth, data.customHeight);
  setText(customBannerText, data.customBannerText);
  setText(customBannerSub, data.customBannerSub);
  setSelect(customBannerPalette, data.customBannerPalette);
  setSelect(customBannerStyle, data.customBannerStyle);

  setSelect(bannerFitMode, data.bannerFitMode);
  setRange(bannerHeightRange, bannerHeightVal, data.bannerHeightRange);
  setRange(bannerPosYRange, bannerPosYVal, data.bannerPosYRange);
  setSelect(imageFitMode, data.imageFitMode);
  setSelect(imageAlign, data.imageAlign);
  setRange(imageWidthRange, imageWidthVal, data.imageWidthRange);

  if (typeof data.showPhoto === "boolean") togglePhoto.checked = data.showPhoto;
  if (typeof data.showItems === "boolean") toggleItems.checked = data.showItems;
  if (typeof data.showQr === "boolean") toggleQr.checked = data.showQr;
  if (typeof data.cutMarks === "boolean") toggleCutMarks.checked = data.cutMarks;
  if (typeof data.showDims === "boolean") toggleDims.checked = data.showDims;
  setSelect(printMode, data.printMode);

  setText(title, data.title);
  setText(inventory, data.inventory);
  if (typeof data.category === "string") setCategory(data.category);
  // bannerUrl/photoUrl aus älteren Versionen werden ignoriert: externe Bilder sind gesperrt
  setText(items, data.items);
  setText(qrText, data.qrText);
  if (data.count !== undefined && data.count !== null && data.count !== "") count.value = String(data.count);

  customBannerSpec = cleanBannerSpec(data.customBannerSpec);
  customBannerDataUrl = customBannerSpec ? generateCustomBannerSvg(customBannerSpec) : "";
  manufacturers.custom.banner = customBannerDataUrl;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return;
    applySettings(data);
    // Bild aus v3.5 und früher (Data-URL in localStorage) wird von loadStoredImages() nach IndexedDB übernommen
    legacyImagePending = isDataImage(data.uploadedImage) ? data.uploadedImage : "";
  } catch (e) {
    console.warn("Load settings error:", e);
  }
}

/* ==========================================
   Etikett rendern (inkl. Skalierungsreglern)
========================================== */
// Breite der Banner-Zeichenfläche (Höhe 220) passend zum Seitenverhältnis des Banner-Streifens,
// damit das Banner bei keinem Format abgeschnitten wird
function bannerCanvasWidth(dim, heightPct) {
  const borderMm = 1.85;
  const bw = Math.max(5, dim.widthMm - borderMm);
  const bh = Math.max(2, ((dim.heightMm - borderMm) * heightPct) / 100);
  const w = Math.round((220 * bw) / bh / 10) * 10;
  return Math.min(9000, Math.max(440, w));
}

const customBannerCache = new Map();
function getCustomBanner(W, cw) {
  const spec = customBannerSpec || currentBannerSpec();
  const key = JSON.stringify(spec) + "|" + W + "|" + (cw || "");
  if (!customBannerCache.has(key)) {
    if (customBannerCache.size > 50) customBannerCache.clear();
    customBannerCache.set(key, cw
      ? createCwBannerSvg(cw, spec.text.trim() || "MEINE WERKSTATT", spec.sub, W)
      : generateCustomBannerSvg(spec, W));
  }
  return customBannerCache.get(key);
}

function buildLabelElement(itemData) {
  const dim = getActiveFormatDimensions();
  const bannerW = bannerCanvasWidth(dim, parseInt(bannerHeightRange.value, 10) || 22);
  const mKey = String(itemData.manufacturer || "neutral").toLowerCase().trim();
  const themeKey = hasKey(bannerThemes, bannerTheme.value) ? bannerTheme.value : "holz";
  const theme = bannerThemes[themeKey];
  const isCustom = mKey === "custom";
  const brandKey = hasKey(manufacturers, mKey) ? mKey : "neutral";
  const brand = themeKey === "marke" ? (hasKey(brandStyles, brandKey) ? brandStyles[brandKey] : brandStyles.neutral) : null;
  // Im CW-Look folgt auch das eigene Banner dem Banner-Stil, sonst seiner Farbpalette
  const config = isCustom && !theme.cw ? manufacturers.custom : {
    name: manufacturers[brandKey].name,
    color: brand ? brand.bg : theme.color,
    icon: brand ? (brand.icon || brand.border) : theme.color,
    css: brand ? `${theme.css} brand-${hasKey(brandStyles, brandKey) ? brandKey : "neutral"}` : theme.css,
    banner: getThemeBanner(brandKey, themeKey, bannerW)
  };

  let sizeClass = "size-wide";
  const ratio = dim.widthMm / dim.heightMm;
  if (dim.heightMm <= 30 || dim.widthMm <= 56) sizeClass = "size-micro size-nano";
  else if (dim.heightMm <= 42 || dim.widthMm <= 72) sizeClass = "size-micro";
  else if (ratio <= 1.45 && dim.heightMm >= 55) sizeClass = "size-tall";
  else if (dim.widthMm >= 120 && dim.heightMm <= 45) sizeClass = "size-strip";
  else if (dim.widthMm <= 125) sizeClass = "size-card";

  const isMicro = sizeClass.includes("size-micro");
  const isNano = sizeClass.includes("size-nano");
  const cutClass = toggleCutMarks.checked ? "cut-marks" : "";

  const label = document.createElement("div");
  label.className = `label ${config.css} ${sizeClass} ${cutClass}`.trim();
  label.style.width = dim.widthCss;
  label.style.height = dim.heightCss;

  // ---- Skalierung: Schrift und Abstände folgen der Etikettengröße (v3.3)
  const s = Math.min(1, Math.max(0.72, Math.min(dim.heightMm / 60, dim.widthMm / 130)));
  label.style.setProperty("--s", s.toFixed(3));

  const bHeightPct = parseInt(bannerHeightRange.value, 10) || 22;
  const bPosY = parseInt(bannerPosYRange.value, 10);
  const bPosYSafe = isNaN(bPosY) ? 35 : bPosY;
  const bFit = bannerFitMode.value || "cover";

  const borderMm = 1.85; // 2 × 3,5 px Rahmen
  const innerH = Math.max(4, dim.heightMm - borderMm - (dim.heightMm * bHeightPct) / 100 - 2 * 2.5 * s);
  const innerW = Math.max(10, dim.widthMm - borderMm - 2 * 3.5 * s);

  // 1. Banner mit Skalierung & Y-Fokus
  const banner = document.createElement("div");
  banner.className = "banner";
  let activeBanner = config.banner;
  if (isCustom) activeBanner = getCustomBanner(bannerW, theme.cw);

  if (activeBanner) banner.style.backgroundImage = cssUrl(activeBanner);
  banner.style.height = `${bHeightPct}%`;
  banner.style.backgroundPosition = `center ${bPosYSafe}%`;
  if (bFit === "contain") {
    banner.style.backgroundSize = "contain";
    banner.style.backgroundColor = config.color || "#111";
  } else if (bFit === "stretch") {
    banner.style.backgroundSize = "100% 100%";
  } else {
    banner.style.backgroundSize = "cover";
  }

  // 2. Content
  const content = document.createElement("div");
  content.className = "content";

  const showPhoto = togglePhoto.checked && !isMicro;
  const showQr = toggleQr.checked;

  const imgWidthPct = parseInt(imageWidthRange.value, 10) || 25;
  const qrWidthPct = isNano ? 36 : (isMicro ? 30 : 26);
  const middleWidthPct = Math.max(20, 100 - (showPhoto ? imgWidthPct : 0) - (showQr ? qrWidthPct : 0));

  // fr-Einheiten statt Prozent: Spaltenlücken laufen sonst über den Rand hinaus
  const cols = [];
  if (showPhoto) cols.push(imgWidthPct);
  cols.push(middleWidthPct);
  if (showQr) cols.push(qrWidthPct);
  content.style.gridTemplateColumns = cols.map((c) => `minmax(0, ${c}fr)`).join(" ");
  const colSum = cols.reduce((a, b) => a + b, 0);
  const usableW = innerW - (cols.length - 1) * 3 * s;
  const colMm = (pct) => (usableW * pct) / colSum;

  // QR-Größe aus dem verfügbaren Platz berechnen
  let qrMm = 0;
  let showCaption = false;
  if (showQr) {
    const capW = colMm(qrWidthPct) - 2.4;
    const full = Math.min(innerH, capW, 28);
    const withCap = Math.min(innerH - 3.2 * s, capW, 28);
    if (withCap >= 9 && withCap >= 0.8 * full) {
      qrMm = withCap;
      showCaption = true;
    } else {
      qrMm = Math.max(6, full);
    }
  }

  // Wie viele Zeilen der Inhaltsliste passen wirklich?
  const middleMm = colMm(middleWidthPct);
  const metaRows = middleMm < 44 && !isNano ? 2 : 1;
  const reservedMm = (5.24 + 1.2 + metaRows * 4.6 + 1.5) * s;
  const itemLines = Math.max(0, Math.min(14, Math.floor((innerH - reservedMm) / (3.62 * s))));
  const hasItemText = String(itemData.items || "").trim().length > 0;
  const showItems = toggleItems.checked && itemLines >= 1 && hasItemText;

  // Spalte 1: Bild & Ausrichtung
  if (showPhoto) {
    const photoWrap = document.createElement("div");
    photoWrap.className = "photo-wrap";
    const alignVal = imageAlign.value || "center";
    photoWrap.style.justifyContent = alignVal === "left" ? "flex-start" : (alignVal === "right" ? "flex-end" : "center");

    const img = document.createElement("img");
    img.className = "photo";
    img.alt = itemData.title || "Werkzeug";
    const fallbackSvg = createCategoryToolSvg(itemData.category, config.icon || config.color);
    img.src = safeImageUrl(itemData.photoSrc) || fallbackSvg;
    img.onerror = function () {
      this.onerror = null;
      this.src = fallbackSvg;
    };
    const iFit = imageFitMode.value || "contain";
    img.style.objectFit = iFit;

    photoWrap.appendChild(img);
    content.appendChild(photoWrap);
  }

  // Spalte 2: Info Col
  const infoCol = document.createElement("div");
  infoCol.className = "info-col";

  const titleDiv = document.createElement("div");
  titleDiv.className = "title";
  titleDiv.textContent = itemData.title || "UNBENANNT";

  const metaRow = document.createElement("div");
  metaRow.className = "meta-row";

  const invSpan = document.createElement("span");
  invSpan.className = "inventory";
  invSpan.textContent = "INV: " + (itemData.inventory || "---");

  const catSpan = document.createElement("span");
  catSpan.className = "category";
  catSpan.textContent = itemData.category || "Allgemein";

  metaRow.appendChild(invSpan);
  metaRow.appendChild(catSpan);

  if (toggleDims.checked) {
    const boxSpan = document.createElement("span");
    boxSpan.className = "box-badge";
    boxSpan.textContent = `${dim.widthMm}×${dim.heightMm} mm`;
    metaRow.appendChild(boxSpan);
  }

  infoCol.appendChild(titleDiv);
  infoCol.appendChild(metaRow);

  if (showItems) {
    const itemsDiv = document.createElement("div");
    itemsDiv.className = "items";
    itemsDiv.style.webkitLineClamp = String(itemLines);
    itemsDiv.style.lineClamp = String(itemLines);
    itemsDiv.textContent = String(itemData.items || "").replace(/\\n/g, "\n");
    infoCol.appendChild(itemsDiv);
  }

  content.appendChild(infoCol);

  // Spalte 3: QR Code (echt, offline erzeugt)
  if (showQr) {
    const qrWrap = document.createElement("div");
    qrWrap.className = "qr-wrap";

    const qrValue = itemData.qrText || itemData.inventory || "SYS-001";
    const qrImg = document.createElement("img");
    qrImg.className = "qr";
    qrImg.alt = "QR " + qrValue;
    qrImg.style.setProperty("--qr", qrMm.toFixed(2) + "mm");

    const uri = createQR(qrValue);
    if (uri) {
      qrImg.src = uri;
    } else {
      qrImg.src = QR.errorSvgDataUri();
      qrImg.title = "QR-Text zu lang";
      qrErrorCount++;
    }
    qrWrap.appendChild(qrImg);

    if (showCaption) {
      const qrCaption = document.createElement("div");
      qrCaption.className = "qr-caption";
      qrCaption.textContent = qrValue;
      qrWrap.appendChild(qrCaption);
    }
    content.appendChild(qrWrap);
  }

  label.appendChild(banner);
  label.appendChild(content);

  return label;
}

// Zu lange Titel verkleinern (bis 60 %), erst danach wird mit „…“ gekürzt
function fitTitles() {
  sheet.querySelectorAll(".title").forEach((el) => {
    el.style.fontSize = "";
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const k = Math.max(0.6, (el.clientWidth / el.scrollWidth) * 0.97);
      el.style.fontSize = (fs * k).toFixed(2) + "px";
    }
  });
}

/* ==========================================
   Vorschau & Tabelle
========================================== */
function searchInventory(query, sourceArray) {
  const q = query.toLowerCase();
  return sourceArray.filter((item) =>
    (item.inventory || "").toLowerCase().includes(q) ||
    (item.title || "").toLowerCase().includes(q) ||
    (item.category || "").toLowerCase().includes(q) ||
    (item.items || "").toLowerCase().includes(q) ||
    (item.manufacturer || "").toLowerCase().includes(q)
  );
}

function renderLabelsAndTable(sourceList) {
  sheet.innerHTML = "";
  inventoryBody.innerHTML = "";
  qrErrorCount = 0;

  const dim = getActiveFormatDimensions();
  sidebarMmBadge.textContent = `${dim.widthMm} × ${dim.heightMm} mm`;
  previewDimBadge.textContent = `${dim.label} • ${dim.widthMm} × ${dim.heightMm} mm`;

  const query = (searchInput.value || "").trim();
  const filtered = query ? searchInventory(query, sourceList) : sourceList;
  tableCount.textContent = filtered.length;

  filtered.forEach((itemData) => {
    const labelEl = buildLabelElement(itemData);
    sheet.appendChild(labelEl);

    const mKeyRow = String(itemData.manufacturer || "neutral").toLowerCase();
    const mConfig = hasKey(manufacturers, mKeyRow) ? manufacturers[mKeyRow] : manufacturers.neutral;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="mono">${escapeHtml(itemData.inventory)}</td>
      <td>${escapeHtml(itemData.title)}</td>
      <td>${escapeHtml(itemData.category)}</td>
      <td>${escapeHtml(mConfig.name)}</td>
      <td class="dim">${dim.widthMm}×${dim.heightMm} mm</td>
    `;
    inventoryBody.appendChild(tr);
  });

  fitTitles();
  applyZoom();
  updateFacts();
  if (qrErrorCount > 0) {
    showToast(`${qrErrorCount} QR-Code(s) zu lang (max. ${QR.maxBytes(QR.MAX_VERSION)} Zeichen) – rotes Kreuz statt Code.`, "error");
  }
}

function generateLabels() {
  isCsvMode = false;
  csvBar.hidden = true;
  previewModeInfo.textContent = "Einzel-Editor";

  const amount = Math.min(200, Math.max(1, parseInt(count.value, 10) || 1));
  const baseInv = inventory.value || "SYS-001";
  labelDB = [];

  for (let i = 0; i < amount; i++) {
    let currentInv = baseInv;
    if (amount > 1) {
      const match = baseInv.match(/^(.*?)(\d+)$/);
      if (match) {
        const prefix = match[1];
        const startNum = parseInt(match[2], 10);
        const padLen = match[2].length;
        currentInv = prefix + String(startNum + i).padStart(padLen, "0");
      } else {
        currentInv = `${baseInv}-${i + 1}`;
      }
    }

    labelDB.push({
      title: title.value,
      inventory: currentInv,
      category: category.value,
      items: items.value,
      manufacturer: manufacturer.value,
      photoSrc: uploadedImage,
      qrText: amount > 1 ? currentInv : (qrText.value || currentInv)
    });
  }

  renderLabelsAndTable(labelDB);
  saveSettings();
}

/* ==========================================
   CSV Import
========================================== */
function generateImportedLabels() {
  if (!importedLabels.length) return;
  isCsvMode = true;
  csvHintShown = false;
  csvBar.hidden = false;
  previewModeInfo.textContent = `CSV-Stapel (${importedLabels.length} Datensätze)`;
  labelDB = importedLabels.slice();
  renderLabelsAndTable(labelDB);
}

/* RFC-4180-nahes CSV-Parsen: Anführungszeichen, Kommas/Semikolons in Feldern, Zeilenumbrüche */
function parseCsv(text) {
  text = String(text).replace(/^\uFEFF/, "");

  // Trennzeichen anhand der ersten Zeile (außerhalb von Anführungszeichen) bestimmen
  const counts = { ";": 0, ",": 0, "\t": 0 };
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') q = !q;
    else if (!q && (ch === "\n" || ch === "\r")) break;
    else if (!q && counts[ch] !== undefined) counts[ch]++;
  }
  let delim = ";";
  if (counts[";"] >= counts[","] && counts[";"] >= counts["\t"]) delim = ";";
  else if (counts[","] >= counts["\t"]) delim = ",";
  else delim = "\t";
  if (counts[";"] === 0 && counts[","] === 0 && counts["\t"] === 0) delim = ";";

  const rows = [];
  let row = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQ = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.length === 0) {
      inQ = true;
    } else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows
    .map((r) => r.map((c) => c.trim()))
    .filter((r) => r.some((c) => c.length > 0));
}

function findManufacturerKey(value) {
  const v = String(value || "").toLowerCase().trim();
  if (!v) return "";
  if (hasKey(manufacturers, v)) return v;
  return Object.keys(manufacturers).find((k) => String(manufacturers[k].name || "").toLowerCase() === v)
  || Object.keys(manufacturers).find((k) => k !== "custom" && v.startsWith(String(manufacturers[k].name).toLowerCase() + " ")) || "";
}

function importCSV(text) {
  const rows = parseCsv(text);
  if (rows.length === 0) {
    showToast("CSV ist leer.", "error");
    return;
  }

  // Kopfzeile erkennen und Spalten nach Namen zuordnen (sonst feste Reihenfolge)
  const names = {
    title: ["titel", "title", "bezeichnung", "name"],
    inv: ["inventar", "inventarnummer", "inv", "nr", "id"],
    cat: ["kategorie", "category"],
    items: ["inhalt", "items", "inhaltsliste"],
    manuf: ["hersteller", "manufacturer", "marke"],
    qr: ["qr", "qr-text", "qrtext"]
  };
  const head = rows[0].map((c) => c.toLowerCase());
  const looksLikeHeader = head.some((h) => Object.values(names).some((list) => list.includes(h)));
  const col = { title: 0, inv: 1, cat: 2, items: 3, manuf: 4, qr: -1 };
  let startIdx = 0;
  if (looksLikeHeader) {
    startIdx = 1;
    Object.keys(names).forEach((k) => {
      const idx = head.findIndex((h) => names[k].includes(h));
      if (idx >= 0) col[k] = idx;
    });
  }
  const get = (cols, k) => (col[k] >= 0 && col[k] < cols.length ? cols[col[k]] : "");

  importedLabels = [];
  let skipped = 0;
  const dataRows = rows.length - startIdx;
  const endIdx = Math.min(rows.length, startIdx + MAX_CSV_ROWS);
  for (let i = startIdx; i < endIdx; i++) {
    const cols = rows[i];
    if (cols.length < 2 && !get(cols, "title")) {
      skipped++;
      continue;
    }
    const itemInv = get(cols, "inv") || `CSV-${i + 1 - startIdx}`;
    const mKey = findManufacturerKey(get(cols, "manuf"));

    importedLabels.push({
      title: get(cols, "title") || "Unbenannt",
      inventory: itemInv,
      category: get(cols, "cat") || category.value,
      items: get(cols, "items").replace(/\|/g, "\n"),
      manufacturer: mKey || manufacturer.value,
      photoSrc: uploadedImage,
      qrText: get(cols, "qr") || itemInv
    });
  }

  if (importedLabels.length === 0) {
    showToast("Keine gültigen Datensätze.", "error");
    return;
  }

  if (dataRows > MAX_CSV_ROWS) {
    showToast(`CSV hat ${dataRows} Zeilen – nur die ersten ${MAX_CSV_ROWS} wurden importiert.`, "error");
  } else {
    showToast(`${importedLabels.length} Etiketten aus CSV importiert!` + (skipped ? ` (${skipped} Zeilen übersprungen)` : ""), "success");
  }
  generateImportedLabels();
}

// Datei lesen: erst UTF-8 (strikt), bei Umlaut-Fehlern Windows-1252 (typisch für Excel)
function readCsvFile(file) {
  if (file.size > MAX_CSV_BYTES) {
    showToast(`CSV-Datei ist zu groß (${formatMb(file.size)}, max. ${formatMb(MAX_CSV_BYTES)}).`, "error");
    csvImport.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = function (ev) {
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(ev.target.result);
    } catch (err) {
      text = new TextDecoder("windows-1252").decode(ev.target.result);
    }
    importCSV(text);
  };
  reader.readAsArrayBuffer(file);
}

csvImport.addEventListener("change", function (e) {
  if (e.target.files && e.target.files[0]) readCsvFile(e.target.files[0]);
});

importCsvBtn.addEventListener("click", function () {
  if (csvImport.files && csvImport.files[0]) {
    readCsvFile(csvImport.files[0]);
  } else {
    showToast("Bitte zuerst eine CSV-Datei wählen.", "error");
  }
});

sampleCsvBtn.addEventListener("click", function () {
  const sample = [
    "Titel;Inventar;Kategorie;Inhalt;Hersteller",
    "AKKU BOHRSCHRAUBER 18V;SYS-101;Elektro;2x 5.0Ah Akku|Schnellladegerät|Bit-Kassette;dewalt",
    "STICHSÄGE PENDELHUB;SYS-102;Holz;Stichsäge GST 18V|Sägeblätter-Set|Absaugadapter;bosch",
    "SCHLAGSCHRAUBER 1/2 ZOLL;SYS-103;Metall;M18 FUEL Schlagschrauber|Kraftnuss-Satz;milwaukee",
    "TAUCHSÄGE TS 55 FEQ;SYS-104;Holz;Tauchsäge TS 55|2x Sägeblatt|Splitterschutz;festool",
    "ZANGEN-SET 5-TLG;SYS-105;Sanitär;Cobra Wasserpumpenzange|Seitenschneider;knipex",
    '"KABELTROMMEL 25 m, 3x1,5";SYS-106;Elektro;"Trommel 25 m|Verlängerung; 16 A";neutral'
  ].join("\r\n");

  // BOM, damit Excel die Umlaute direkt richtig anzeigt
  const blob = new Blob(["\uFEFF" + sample], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, "Werkstatt_Muster_Import.csv");
  showToast("Muster-CSV heruntergeladen.", "info");
});

exitCsvModeBtn.addEventListener("click", function () {
  csvImport.value = "";
  document.getElementById("csvFileName").textContent = "";
  importCsvBtn.hidden = true;
  importedLabels = [];
  generateLabels();
  showToast("Zurück zum Einzel-Editor.", "info");
});

/* ==========================================
   Gespeicherte Projekte & Backup
========================================== */
function renderSavedProjects() {
  const projects = readProjects();
  savedProjectsCount.textContent = projects.length;
  if (typeof updateFacts === "function" && factsReady) updateFacts();
  savedProjectsBody.innerHTML = "";

  if (projects.length === 0) {
    savedProjectsBody.innerHTML = `<tr><td colspan="4" class="empty">Noch keine Projekte gespeichert. Oben auf „Speichern“ tippen, um das aktuelle Etikett abzulegen.</td></tr>`;
    return;
  }

  projects.forEach((p, idx) => {
    const tr = document.createElement("tr");
    const dimText = p.customWidth && p.customHeight ? `${p.customWidth}×${p.customHeight} mm` : (p.boxType || "systainerM");
    tr.innerHTML = `
      <td class="mono">${escapeHtml(p.inventory)}</td>
      <td>${escapeHtml(p.title)}</td>
      <td class="dim">${escapeHtml(dimText)}</td>
      <td class="r">
        <button type="button" data-load="${idx}">Laden</button>
        <button type="button" class="del" data-del="${idx}" aria-label="Projekt löschen">✕</button>
      </td>
    `;
    savedProjectsBody.appendChild(tr);
  });

  savedProjectsBody.querySelectorAll("[data-load]").forEach((btn) => {
    btn.addEventListener("click", function () {
      const idx = parseInt(this.getAttribute("data-load"), 10);
      const list = readProjects();
      const p = list[idx];
      if (!p) return;

      title.value = toText(p.title);
      inventory.value = toText(p.inventory);
      setCategory(toText(p.category) || "Elektro");
      if (hasKey(manufacturers, p.manufacturer)) manufacturer.value = p.manufacturer;
      if (hasKey(bannerThemes, p.bannerTheme)) bannerTheme.value = p.bannerTheme;
      setFormat(p.boxType, p.customWidth, p.customHeight);
      items.value = toText(p.items);
      qrText.value = toText(p.qrText) || toText(p.inventory);

      generateLabels();
      recordHistory();
      projDlg.close();
      showToast(`Projekt „${toText(p.title) || "Unbenannt"}“ geladen.`, "success");
    });
  });

  savedProjectsBody.querySelectorAll("[data-del]").forEach((btn) => {
    btn.addEventListener("click", function () {
      const idx = parseInt(this.getAttribute("data-del"), 10);
      const list = readProjects();
      if (!list[idx]) return;
      if (!confirm(`Projekt „${toText(list[idx].title) || "Unbenannt"}“ wirklich löschen?`)) return;
      const removed = list.splice(idx, 1);
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(list));
      renderSavedProjects();
      if (removed[0]) showToast(`Projekt „${toText(removed[0].title) || "Unbenannt"}“ gelöscht.`, "info");
    });
  });
}

saveBtn.addEventListener("click", function () {
  const project = {
    date: new Date().toISOString(),
    title: title.value,
    inventory: inventory.value,
    category: category.value,
    manufacturer: manufacturer.value,
    bannerTheme: bannerTheme.value,
    boxType: boxType.value,
    customWidth: customWidth.value,
    customHeight: customHeight.value,
    items: items.value,
    qrText: qrText.value
  };

  const projects = readProjects();
  const dupIdx = projects.findIndex(
    (p) => p.inventory === project.inventory && p.title === project.title && p.boxType === project.boxType
  );
  if (dupIdx >= 0) projects.splice(dupIdx, 1);
  projects.unshift(project);
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch (e) {
    showToast("Speichern fehlgeschlagen: Browser-Speicher voll.", "error");
    return;
  }
  renderSavedProjects();
  showToast(`Projekt „${project.title}“ ${dupIdx >= 0 ? "aktualisiert" : "gespeichert"}!`, "success");
  if (isCsvMode) {
    showToast("Hinweis: Gespeichert wurde das Etikett aus dem Editor, nicht die CSV-Liste. Die CSV-Datei selbst ist deine Sicherung.", "info");
  }
});

exportBtn.addEventListener("click", async function () {
  saveSettings();
  let settings = {};
  try {
    settings = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch (e) {
    settings = {};
  }
  if (!settings || typeof settings !== "object") settings = {};
  // Bild aus IndexedDB als Data-URL einbetten, damit das Backup eine einzige Datei bleibt
  delete settings.uploadedImage;
  if (uploadedImageBlob) {
    try {
      settings.uploadedImage = await blobToDataUrl(uploadedImageBlob);
    } catch (e) {
      showToast("Bild konnte nicht ins Backup übernommen werden.", "error");
    }
  } else if (legacyImagePending) {
    settings.uploadedImage = legacyImagePending;
  }
  const backup = {
    version: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: settings,
    projects: readProjects()
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  downloadBlob(blob, "WerkstattBackup.json");
  showToast("JSON-Backup exportiert.", "success");
});

importBackupBtn.addEventListener("click", () => backupFileInput.click());

backupFileInput.addEventListener("change", function (e) {
  const file = e.target.files[0];
  backupFileInput.value = ""; // gleiche Datei erneut wählbar
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) {
    showToast(`Backup-Datei ist zu groß (${formatMb(file.size)}, max. ${formatMb(MAX_BACKUP_BYTES)}).`, "error");
    return;
  }
  const reader = new FileReader();
  reader.onload = async function (ev) {
    // 1. Prüfen, ohne etwas zu verändern
    let data;
    try {
      data = JSON.parse(ev.target.result);
    } catch (err) {
      data = null;
    }
    const hasSettings = !!data && typeof data.settings === "object" && data.settings !== null && !Array.isArray(data.settings);
    const hasProjects = !!data && Array.isArray(data.projects);
    if (!data || typeof data !== "object" || (!hasSettings && !hasProjects)) {
      showToast("Ungültige Backup-Datei.", "error");
      return;
    }
    const newProjects = hasProjects ? data.projects.filter((p) => p && typeof p === "object" && !Array.isArray(p)) : null;
    let newSettings = null;
    let backupImage = "";
    if (hasSettings) {
      newSettings = Object.assign({}, data.settings);
      backupImage = isDataImage(newSettings.uploadedImage) ? newSettings.uploadedImage : "";
      // Bilder nicht in localStorage ablegen, sondern in IndexedDB
      delete newSettings.uploadedImage;
      delete newSettings.customBannerDataUrl;
      // Externe Bild-Adressen aus alten Backups verwerfen
      delete newSettings.bannerUrl;
      delete newSettings.photoUrl;
    }

    // 2. Nachfragen: Ein Import ersetzt die vorhandenen Daten vollständig
    const currentCount = readProjects().length;
    const parts = [];
    if (hasProjects) parts.push(`${currentCount} gespeicherte Projekt(e) werden durch ${newProjects.length} Projekt(e) aus dem Backup ersetzt.`);
    if (hasSettings) parts.push("Die aktuellen Einstellungen, das Bild und das Etikett im Editor werden überschrieben.");
    if (!confirm("Backup wiederherstellen?\n\n" + parts.join("\n") + "\n\nTipp: Vorher mit „Backup speichern“ sichern.")) return;

    // 3. Alles oder nichts schreiben: bei vollem Speicher den alten Stand zurückholen
    const oldSettings = localStorage.getItem(STORAGE_KEY);
    const oldProjects = localStorage.getItem(PROJECTS_KEY);
    try {
      if (hasProjects) localStorage.setItem(PROJECTS_KEY, JSON.stringify(newProjects));
      if (hasSettings) localStorage.setItem(STORAGE_KEY, JSON.stringify(newSettings));
    } catch (err) {
      try {
        if (oldProjects === null) localStorage.removeItem(PROJECTS_KEY);
        else localStorage.setItem(PROJECTS_KEY, oldProjects);
        if (oldSettings === null) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, oldSettings);
      } catch (e2) {
        console.warn("Alter Stand konnte nicht vollständig zurückgeschrieben werden:", e2);
      }
      showToast(
        isQuotaError(err)
          ? "Backup ist zu groß für den Browser-Speicher – nichts wurde geändert."
          : "Backup konnte nicht gespeichert werden – nichts wurde geändert.",
        "error"
      );
      return;
    }

    try {
      loadSettings();
      if (hasSettings) {
        // Das Bild im Backup ersetzt das aktuelle (oder entfernt es, wenn das Backup keins enthält)
        legacyImagePending = "";
        const rawBlob = backupImage ? dataUrlToBlob(backupImage) : null;
        setUploadedImageBlob(rawBlob ? await downscaleImage(rawBlob, 900) : null);
        if (backupImage && !uploadedImageBlob) showToast("Bild im Backup ist beschädigt und wurde übersprungen.", "error");
        await persistUploadedImage();
      }
      renderSavedProjects();
      generateLabels();
      recordHistory();
      showToast("Backup wiederhergestellt!", "success");
    } catch (err) {
      console.warn("Backup-Import:", err);
      showToast("Backup wurde gespeichert, das Bild konnte aber nicht übernommen werden.", "error");
    }
  };
  reader.readAsText(file, "UTF-8");
});

/* ==========================================
   Bilder Upload
========================================== */
// Bild verkleinern und als Blob liefern (null, wenn die Datei kein lesbares Bild ist).
// SVG wird immer in PNG umgewandelt: SVG kann Skripte enthalten und soll nicht gespeichert werden.
function downscaleImage(file, maxPx) {
  return new Promise((resolve) => {
    const isSvg = /^image\/svg\+xml/i.test(file.type);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth || img.width;
      let h = img.naturalHeight || img.height;
      if (isSvg && (!w || !h)) {
        w = maxPx;
        h = maxPx;
      }
      if (!w || !h || w * h > MAX_IMAGE_PIXELS) return resolve(null);
      const k = isSvg ? maxPx / Math.max(w, h) : Math.min(1, maxPx / Math.max(w, h));
      if (!isSvg && k === 1 && file.size < 300000) return resolve(file);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const ctx = c.getContext("2d");
      const keepAlpha = isSvg || file.type === "image/png" || file.type === "image/webp" || file.type === "image/gif";
      if (!keepAlpha) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, c.width, c.height);
      }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((blob) => resolve(blob || file), keepAlpha ? "image/png" : "image/jpeg", 0.88);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

photoUpload.addEventListener("change", async function (e) {
  const file = e.target.files[0];
  if (!file) return;
  if (!/^image\//i.test(file.type)) {
    showToast("Bitte eine Bilddatei wählen (JPG, PNG, WebP, SVG).", "error");
    photoUpload.value = "";
    return;
  }
  const isSvg = file.type.toLowerCase() === "image/svg+xml";
  const limit = isSvg ? MAX_SVG_BYTES : MAX_IMAGE_BYTES;
  if (file.size > limit) {
    // SVG wird nicht verkleinert, darum eine eigene, kleinere Grenze
    showToast(`Bild ist zu groß (${formatMb(file.size)}, max. ${formatMb(limit)}${isSvg ? " für SVG" : ""}).`, "error");
    photoUpload.value = "";
    return;
  }
  const blob = await downscaleImage(file, 900);
  if (!blob) {
    showToast("Bild konnte nicht gelesen werden oder ist zu groß (max. 60 Megapixel).", "error");
    photoUpload.value = "";
    return;
  }
  legacyImagePending = "";
  setUploadedImageBlob(blob);
  saveSettings();
  syncCsvImages();
  refreshLabels();
  const stored = await persistUploadedImage();
  showToast(stored ? "Werkzeugbild geladen und gespeichert." : "Werkzeugbild geladen (nur bis zum Neuladen).", stored ? "success" : "info");
});

clearImageBtn.addEventListener("click", function () {
  legacyImagePending = "";
  setUploadedImageBlob(null);
  persistUploadedImage();
  customBannerSpec = null;
  customBannerDataUrl = "";
  photoUpload.value = "";
  manufacturers.custom.banner = "";
  saveSettings();
  syncCsvImages();
  refreshLabels();
  showToast("Bilder & Banner zurückgesetzt.", "info");
});

/* ==========================================
   Event Listener für Skalierungsregler & Felder
========================================== */
/* Hilfsfunktionen: Neuzeichnen ohne den CSV-Modus zu verlassen */
function debounce(fn, ms) {
  let t;
  return function () {
    const args = arguments;
    const ctx = this;
    clearTimeout(t);
    t = setTimeout(function () {
      fn.apply(ctx, args);
    }, ms);
  };
}

function refreshLabels() {
  if (isCsvMode) {
    renderLabelsAndTable(labelDB);
    saveSettings();
  } else {
    generateLabels();
  }
}

function syncCsvImages() {
  if (!isCsvMode) return;
  const src = uploadedImage;
  importedLabels.forEach((it) => {
    it.photoSrc = src;
  });
  labelDB = importedLabels.slice();
}

let csvHintShown = false;
function csvFieldHint() {
  if (!isCsvMode) return false;
  if (!csvHintShown) {
    csvHintShown = true;
    showToast("CSV-Modus aktiv: Felder gelten erst nach „Zurück zum Einzel-Editor“.", "info");
  }
  return true;
}

const refreshLabelsSoon = debounce(refreshLabels, 120);

bannerHeightRange.addEventListener("input", function () {
  bannerHeightVal.textContent = this.value;
  refreshLabelsSoon();
});

bannerPosYRange.addEventListener("input", function () {
  bannerPosYVal.textContent = this.value;
  refreshLabelsSoon();
});

imageWidthRange.addEventListener("input", function () {
  imageWidthVal.textContent = this.value;
  refreshLabelsSoon();
});

[bannerTheme, bannerFitMode, imageFitMode, imageAlign].forEach((el) => {
  el.addEventListener("change", refreshLabels);
});

boxType.addEventListener("change", function () {
  const preset = hasKey(formats, boxType.value) ? formats[boxType.value] : null;
  if (preset && boxType.value !== "custom") {
    customWidth.value = preset.widthMm;
    customHeight.value = preset.heightMm;
  }
  if (isCsvMode) renderLabelsAndTable(labelDB);
  else generateLabels();
});

document.querySelectorAll(".quick-size-btn").forEach((btn) => {
  btn.addEventListener("click", function () {
    const presetKey = this.getAttribute("data-preset");
    if (hasKey(formats, presetKey)) {
      boxType.value = presetKey;
      customWidth.value = formats[presetKey].widthMm;
      customHeight.value = formats[presetKey].heightMm;
      if (isCsvMode) renderLabelsAndTable(labelDB);
      else generateLabels();
    }
  });
});

[customWidth, customHeight].forEach((inputEl) => {
  inputEl.addEventListener("input", function () {
    const w = parseInt(customWidth.value, 10);
    const h = parseInt(customHeight.value, 10);
    const matchingKey = Object.keys(formats).find(
      (k) => k !== "custom" && formats[k].widthMm === w && formats[k].heightMm === h
    );
    boxType.value = matchingKey || "custom";
    if (isCsvMode) renderLabelsAndTable(labelDB);
    else generateLabels();
  });
});

[togglePhoto, toggleItems, toggleQr, toggleCutMarks, toggleDims].forEach((chk) => {
  chk.addEventListener("change", function () {
    saveSettings();
    if (isCsvMode) renderLabelsAndTable(labelDB);
    else generateLabels();
  });
});

// QR-Inhalt folgt der Inventarnummer, solange er gleich war (oder leer ist)
let inventoryAtFocus = null;
inventory.addEventListener("focus", () => { inventoryAtFocus = inventory.value; });
inventory.addEventListener("input", () => {
  const before = inventoryAtFocus === null ? qrText.value : inventoryAtFocus;
  if (qrText.value === "" || qrText.value === before) {
    qrText.value = inventory.value;
    inventoryAtFocus = inventory.value;
  }
});

const generateLabelsSoon = debounce(function () {
  if (!isCsvMode) generateLabels();
}, 150);

[manufacturer, title, inventory, category, items, qrText, count].forEach((el) => {
  const handler = function () {
    if (csvFieldHint()) return;
    generateLabelsSoon();
  };
  el.addEventListener("input", handler);
  el.addEventListener("change", handler);
});

generateBtn.addEventListener("click", () => {
  generateLabels();
  showToast("Schilder aktualisiert.", "success");
});

/* ==========================================
   Druck-Seite passend zur Etikettengröße
========================================== */
function applyPrintPage(showWarnings) {
  const dim = getActiveFormatDimensions();
  const w = dim.widthMm;
  const h = dim.heightMm;
  const margin = 8;
  const usable = { a4p: 210 - 2 * margin, a4l: 297 - 2 * margin, a3l: 420 - 2 * margin };

  let mode = printMode.value;
  if (mode === "auto") {
    // Breite und Höhe müssen auf die Seite passen
    if (w <= usable.a4p && h <= 297 - 2 * margin) mode = "a4p";
    else if (w <= usable.a4l && h <= 210 - 2 * margin) mode = "a4l";
    else if (w <= usable.a3l && h <= 297 - 2 * margin) mode = "a3l";
    else mode = "label";
  } else if (showWarnings && mode !== "label") {
    const limit = mode === "a4p" ? usable.a4p : usable.a4l;
    const limitH = mode === "a4p" ? 297 - 2 * margin : 210 - 2 * margin;
    if (w > limit) {
      showToast(`Etikett (${w} mm) ist breiter als die druckbare Fläche (${limit} mm) und würde abgeschnitten. Wähle „A4 quer“ oder „Seitengröße = Etikettengröße“.`, "error");
    } else if (h > limitH) {
      showToast(`Etikett (${h} mm) ist höher als die druckbare Fläche (${limitH} mm) und würde abgeschnitten. Wähle „Seitengröße = Etikettengröße“.`, "error");
    }
  }

  let css = "";
  if (mode === "label") {
    css = `@page { size: ${w}mm ${h}mm; margin: 0; }`;
    if (showWarnings && printMode.value === "auto") {
      showToast(`Etikett (${w} × ${h} mm) passt auf kein A4/A3-Blatt: Druckseite wird so groß wie das Etikett.`, "info");
    }
  } else if (mode === "a4p") {
    css = `@page { size: A4 portrait; margin: ${margin}mm; }`;
  } else if (mode === "a4l") {
    css = `@page { size: A4 landscape; margin: ${margin}mm; }`;
  } else {
    css = `@page { size: A3 landscape; margin: ${margin}mm; }`;
  }
  pageStyle.textContent = css;
  document.body.classList.toggle("print-label-size", mode === "label");
}

printBtn.addEventListener("click", () => {
  applyPrintPage(true);
  window.print();
});
window.addEventListener("beforeprint", () => applyPrintPage(false));
printMode.addEventListener("change", () => {
  saveSettings();
  applyPrintPage(true);
});
searchInput.addEventListener("input", () => renderLabelsAndTable(labelDB));

/* ==========================================
   Init
========================================== */
window.addEventListener("load", function () {
  loadSettings();
  renderSavedProjects();
  generateLabels();
  recordHistory(); // Ausgangspunkt für Rückgängig
  // Bild kommt asynchron aus IndexedDB (bzw. wird aus v3.4 übernommen), danach neu zeichnen
  loadStoredImages(legacyImagePending).then((changed) => {
    if (!changed) return;
    syncCsvImages();
    refreshLabels();
  });
});

/* ==========================================
   Oberfläche: Schritte, Projekte, Rückgängig & Vorschau-Zoom
========================================== */
const UI_KEY = "WerkstattLabel_UI";
function readUiState() {
  try {
    const v = JSON.parse(localStorage.getItem(UI_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch (e) {
    return {};
  }
}
function writeUiState(patch) {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(Object.assign(readUiState(), patch)));
  } catch (e) {
    /* nicht kritisch */
  }
}

const sheetViewport = document.getElementById("sheetViewport");
const zoomInfo = document.getElementById("zoomInfo");
const zoomBtns = document.querySelectorAll(".zoom-btn");
let zoomMode = readUiState().zoom === "1" ? "1" : "fit";

// Etiketten bei "Einpassen" so verkleinern, dass sie in die Vorschau passen (Druck bleibt 1:1)
function applyZoom() {
  if (!sheetViewport) return;
  zoomBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.zoom === zoomMode)));
  sheet.style.transform = "";
  sheet.style.width = "";
  sheetViewport.style.height = "";
  sheetViewport.classList.toggle("fit", zoomMode === "fit");
  const first = sheet.querySelector(".label");
  const pad = getComputedStyle(sheetViewport);
  const avail = sheetViewport.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight);
  let z = 1;
  if (zoomMode === "fit" && first) {
    z = Math.min(1, avail / first.offsetWidth);
  }
  if (z < 0.999) {
    sheet.style.width = avail / z + 1 + "px"; // 1 px gegen Rundungsfehler, sonst bricht das erste Etikett um
    sheet.style.transform = `scale(${z.toFixed(4)})`;
    sheetViewport.style.height = Math.ceil(sheet.offsetHeight * z) + 16 + "px";
  }
  zoomInfo.textContent = Math.round(z * 100) + " %";
  zoomInfo.hidden = zoomMode !== "fit";
}

zoomBtns.forEach((b) =>
  b.addEventListener("click", () => {
    zoomMode = b.dataset.zoom === "1" ? "1" : "fit";
    writeUiState({ zoom: zoomMode });
    applyZoom();
  })
);
window.addEventListener("resize", debounce(applyZoom, 100));
window.addEventListener("afterprint", applyZoom);

/* ---------- Schritte (Reiter + Zurück/Weiter) ---------- */
const stepTabs = [...document.querySelectorAll("#tabs [data-step]")];
const stepPanels = [...document.querySelectorAll("#panel section[data-step]")];
const STEP_COUNT = stepPanels.length;
const prevBtn = document.getElementById("prev");
const nextBtn = document.getElementById("next");
const stepInfo = document.getElementById("stepinfo");
const panelEl = document.getElementById("panel");
let currentStep = 1;

function showStep(n, focusTab) {
  n = Math.min(STEP_COUNT, Math.max(1, parseInt(n, 10) || 1));
  currentStep = n;
  stepPanels.forEach((sec) => { sec.hidden = Number(sec.dataset.step) !== n; });
  stepTabs.forEach((t) => {
    if (Number(t.dataset.step) === n) t.setAttribute("aria-current", "step");
    else t.removeAttribute("aria-current");
  });
  prevBtn.disabled = n === 1;
  nextBtn.hidden = n === STEP_COUNT;
  const nextName = n < STEP_COUNT ? stepTabs[n].textContent.trim() : "";
  nextBtn.textContent = nextName ? `Weiter: ${nextName} ›` : "Weiter ›";
  stepInfo.textContent = `Schritt ${n} von ${STEP_COUNT}`;
  panelEl.scrollTop = 0;
  if (focusTab) stepTabs[n - 1].focus();
  writeUiState({ step: n });
}
stepTabs.forEach((t) => t.addEventListener("click", () => showStep(t.dataset.step)));
prevBtn.addEventListener("click", () => showStep(currentStep - 1));
nextBtn.addEventListener("click", () => showStep(currentStep + 1));
// Pfeiltasten in der Reiterleiste
document.getElementById("tabs").addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
  e.preventDefault();
  showStep(currentStep + (e.key === "ArrowRight" ? 1 : -1), true);
});
showStep(readUiState().step || 1);

/* ---------- Menü: Anleitung, Projekte ---------- */
document.getElementById("helpBtn").addEventListener("click", () => {
  document.getElementById("more-info").scrollIntoView({ behavior: "smooth" });
});
const projDlg = document.getElementById("projDlg");
document.getElementById("projectsBtn").addEventListener("click", () => {
  renderSavedProjects();
  if (typeof projDlg.showModal === "function") projDlg.showModal();
  else projDlg.setAttribute("open", "");
});
document.getElementById("projClose").addEventListener("click", () => projDlg.close());
// Klick neben den Dialog schließt ihn
projDlg.addEventListener("click", (e) => {
  if (e.target === projDlg) projDlg.close();
});

/* ---------- Angezeigter Dateiname der CSV ---------- */
const csvFileName = document.getElementById("csvFileName");
csvImport.addEventListener("change", () => {
  const f = csvImport.files && csvImport.files[0];
  csvFileName.textContent = f ? `Gewählt: ${f.name}` : "";
  importCsvBtn.hidden = !f;
});

/* ---------- Infos unter der Anleitung ---------- */
const factsEl = document.getElementById("facts");
factsReady = true;
function updateFacts() {
  if (!factsEl) return;
  const dim = getActiveFormatDimensions();
  const mKey = hasKey(manufacturers, manufacturer.value) ? manufacturer.value : "neutral";
  const themeKey = hasKey(bannerThemes, bannerTheme.value) ? bannerTheme.value : "holz";
  const rows = [
    ["Format", dim.label],
    ["Größe", `${dim.widthMm} × ${dim.heightMm} mm`],
    ["Etiketten", String(labelDB.length)],
    ["Hersteller", manufacturers[mKey].name],
    ["Banner", mKey === "custom" ? "Eigenes Banner" : bannerThemes[themeKey].name],
    ["Gespeicherte Projekte", String(readProjects().length)],
    ["Version", APP_VERSION]
  ];
  factsEl.replaceChildren(...rows.flatMap(([k, v]) => {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    return [dt, dd];
  }));
}

/* ---------- Rückgängig / Wiederholen ---------- */
const HISTORY_MAX = 80;
const undoStack = [];
const redoStack = [];
let historyCurrent = null;
const undoBtn = document.getElementById("undo");
const redoBtn = document.getElementById("redo");

function historySnapshot() {
  return JSON.stringify(collectSettings());
}
function updateHistButtons() {
  undoBtn.disabled = undoStack.length === 0;
  redoBtn.disabled = redoStack.length === 0;
}
function recordHistory() {
  const snap = historySnapshot();
  if (snap === historyCurrent) return;
  if (historyCurrent !== null) {
    undoStack.push(historyCurrent);
    if (undoStack.length > HISTORY_MAX) undoStack.shift();
  }
  redoStack.length = 0;
  historyCurrent = snap;
  updateHistButtons();
}
function restoreHistory(snap) {
  applySettings(JSON.parse(snap));
  historyCurrent = snap;
  if (isCsvMode) renderLabelsAndTable(labelDB);
  else generateLabels();
  saveSettings();
  updateHistButtons();
}
function undoHistory() {
  recordHistoryNow();
  if (!undoStack.length) return;
  redoStack.push(historyCurrent);
  restoreHistory(undoStack.pop());
}
function redoHistory() {
  if (!redoStack.length) return;
  undoStack.push(historyCurrent);
  restoreHistory(redoStack.pop());
}
// Tippen wird zu einem Schritt zusammengefasst, Klicks und Auswahl zählen sofort
const recordHistorySoon = debounce(recordHistory, 700);
function recordHistoryNow() {
  recordHistory();
}
panelEl.addEventListener("input", (e) => {
  if (e.target.type !== "file") recordHistorySoon();
});
panelEl.addEventListener("change", (e) => {
  if (e.target.type !== "file") recordHistory();
});
// Buttons (Schnellwahl, eigenes Banner, Bild entfernen) ändern Werte per Skript
panelEl.addEventListener("click", (e) => {
  if (e.target.closest("button")) setTimeout(recordHistory, 0);
});
undoBtn.addEventListener("click", undoHistory);
redoBtn.addEventListener("click", redoHistory);
document.addEventListener("keydown", (e) => {
  // In Textfeldern bleibt das normale Rückgängig des Browsers
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const t = e.target;
  if (t && (t.matches("input[type=text], input[type=number], textarea") || t.isContentEditable)) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) {
    e.preventDefault();
    undoHistory();
  } else if (k === "y" || (k === "z" && e.shiftKey)) {
    e.preventDefault();
    redoHistory();
  }
});

/* ---------- Zurücksetzen (lässt sich rückgängig machen) ---------- */
// Grundeinstellung = Werte aus dem HTML, bevor gespeicherte Einstellungen geladen werden
const DEFAULT_SETTINGS = historySnapshot();
document.getElementById("reset").addEventListener("click", () => {
  recordHistory();
  applySettings(JSON.parse(DEFAULT_SETTINGS));
  if (isCsvMode) {
    csvImport.value = "";
    csvFileName.textContent = "";
    importedLabels = [];
  }
  generateLabels();
  recordHistory();
  showToast("Eingaben zurückgesetzt. Mit ↶ holst du sie zurück.", "info");
});

/* ==========================================
   App-Funktionen: Drucken-Button, Installation, Offline (Service Worker)
========================================== */
document.getElementById("headerPrintBtn").addEventListener("click", () => {
  applyPrintPage(true);
  window.print();
});

let deferredInstallPrompt = null;
const installBtn = document.getElementById("installBtn");
// Läuft die Seite schon als installierte App, wird der Button nie gezeigt
function isInstalledApp() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    window.navigator.standalone === true;
}
installBtn.hidden = true;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  if (isInstalledApp()) return;
  deferredInstallPrompt = e;
  installBtn.hidden = false;
});
installBtn.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  installBtn.hidden = true;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
});
window.addEventListener("appinstalled", () => {
  installBtn.hidden = true;
  showToast("App installiert – läuft jetzt auch offline.", "success");
});

// Hinweisleiste mit Button: neue Version sofort laden (statt App schließen zu müssen)
let updateRequested = false;
function showUpdateBar(worker) {
  if (document.getElementById("updateBar")) return;
  const bar = document.createElement("div");
  bar.id = "updateBar";
  bar.className = "update-bar";
  const text = document.createElement("span");
  text.textContent = "Eine neue Version ist verfügbar.";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Jetzt aktualisieren";
  btn.addEventListener("click", () => {
    saveSettings();
    btn.disabled = true;
    updateRequested = true;
    worker.postMessage({ type: "SKIP_WAITING" });
  });
  bar.append(text, btn);
  document.body.appendChild(bar);
}

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  window.addEventListener("load", () => {
    let reloading = false;
    // Nur nach Klick auf „Jetzt aktualisieren“ neu laden (nicht beim ersten Einrichten des Offline-Speichers)
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading || !updateRequested) return;
      reloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("sw.js").then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) showUpdateBar(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => {
          if (sw.state === "installed" && navigator.serviceWorker.controller) showUpdateBar(sw);
        });
      });
    }).catch((err) => console.warn("Service Worker nicht registriert:", err));
  });
}
