// ===== Seletores básicos =====
const el = {
  grid: document.getElementById("storeGrid"),
  chips: document.getElementById("categoryChips"),
  search: document.getElementById("searchInput"),
  clear: document.getElementById("clearFilters"),
  openToggle: document.getElementById("openNowToggle"),
  highlightToggle: document.getElementById("highlightToggle"),
  info: document.getElementById("resultsInfo"),
  modal: document.getElementById("detailsModal"),
  modalBody: document.getElementById("modalBody"),
  closeModal: document.getElementById("closeModal"),
  modalBackdrop: document.getElementById("modalBackdrop"),
};

const state = {
  selectedCategories: new Set(),
  searchQuery: "",
  openNow: false,
  highlightsOnly: false,
};

// ===== Utilitários =====
const digitsOnly = (str) => (str || "").replace(/\D/g, "");
const telHref = (tel) => {
  const d = digitsOnly(tel);
  if (!d) return null;
  return d.startsWith("55") ? `tel:+${d}` : `tel:+55${d}`;
};
const whatsappHref = (tel, msg = "Olá! Vi sua loja na plataforma.") => {
  const d = digitsOnly(tel);
  if (!d) return null;
  const full = d.startsWith("55") ? d : `55${d}`;
  return `https://wa.me/${full}?text=${encodeURIComponent(msg)}`;
};
const mapsHref = (addr) => addr ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}` : null;

function isOpenNow(hoursStr) {
  if (!hoursStr) return false;
  const hour = new Date().getHours();
  if (hoursStr.includes("Todos os dias") || hoursStr.includes("Diariamente")) {
    return hour >= 6 && hour <= 22;
  }
  if (hoursStr.match(/08:00–22:00|09:00–23:00|18:00–23:30|06:00–20:00/)) {
    return hour >= 8 && hour <= 22;
  }
  return false;
}
function escapeHTML(str) {
  const div = document.createElement("div");
  div.textContent = String(str || "");
  return div.innerHTML;
}

// ===== Persistência Local: fotos por loja =====
const LS_KEY = "userPhotosByStore";
function loadUserPhotos() {
  try { const raw = localStorage.getItem(LS_KEY); return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
function saveUserPhotos(map) { try { localStorage.setItem(LS_KEY, JSON.stringify(map)); } catch {} }
let userPhotosMap = loadUserPhotos();
function getUserPhotos(storeId) { return Array.isArray(userPhotosMap[storeId]) ? userPhotosMap[storeId] : []; }
function addUserPhoto(storeId, srcDataUrl, caption) {
  const arr = getUserPhotos(storeId);
  arr.push({ src: srcDataUrl, caption: caption || "", createdAt: Date.now() });
  userPhotosMap[storeId] = arr; saveUserPhotos(userPhotosMap);
}
function deleteUserPhoto(storeId, createdAt) {
  const arr = getUserPhotos(storeId).filter(p => p.createdAt !== createdAt);
  userPhotosMap[storeId] = arr; saveUserPhotos(userPhotosMap);
}
function fileToResizedDataURL(file, maxW = 1600, maxH = 1200, quality = 0.85) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) return reject(new Error("Arquivo inválido"));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const ratio = Math.min(maxW / width, maxH / height, 1);
        const w = Math.round(width * ratio), h = Math.round(height * ratio);
        const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d"); ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve(dataUrl);
      };
      img.onerror = reject; img.src = reader.result;
    };
    reader.onerror = reject; reader.readAsDataURL(file);
  });
}

// ===== Ler dados da loja direto do HTML =====
function parseCard(card) {
  const id = card.dataset.id;
  const categoria = card.dataset.category || card.querySelector(".badge")?.textContent?.trim();
  const destaque = card.dataset.highlight === "true";
  const nome = card.querySelector(".store-name")?.textContent?.trim() || "";
  const desc = card.querySelector(".store-desc")?.textContent?.trim() || "";
  const addressText = card.dataset.address || card.querySelector(".address")?.textContent?.trim() || "";
  const hoursText = card.dataset.hours || card.querySelector(".hours")?.textContent?.trim() || "";
  const phone = card.dataset.phone || "";
  const whatsapp = card.dataset.whatsapp || "";
  const uploadsEnabled = (card.dataset.uploads || "true") !== "false";

  const products = [...card.querySelectorAll(".products li")].map(li => li.textContent.trim());
  const photos = [...card.querySelectorAll(".photos img")].map(img => ({ src: img.src, caption: img.alt || "" }));
  const cover = card.querySelector(".cover")?.src || (photos[0]?.src || "");

  return { id, categoria, destaque, nome, desc, addressText, hoursText, phone, whatsapp, uploadsEnabled, products, photos, cover };
}

// ===== Categorias dinâmicas (com base nos cards do HTML) =====
function getAllCategories() {
  const set = new Set();
  [...document.querySelectorAll(".store-card")].forEach((card) => {
    if (card.dataset.category) set.add(card.dataset.category);
  });
  return [...set].sort();
}
function renderCategoryChips() {
  const cats = getAllCategories();
  el.chips.innerHTML = "";
  cats.forEach((cat) => {
    const chip = document.createElement("button");
    chip.className = "chip";
    chip.textContent = cat;
    chip.addEventListener("click", () => {
      if (state.selectedCategories.has(cat)) {
        state.selectedCategories.delete(cat); chip.classList.remove("active");
      } else {
        state.selectedCategories.add(cat); chip.classList.add("active");
      }
      renderGrid();
    });
    el.chips.appendChild(chip);
  });
}

// ===== Filtro e Busca (show/hide cards) =====
function matchQuery(card, query) {
  if (!query) return true;
  const text = [
    card.querySelector(".store-name")?.textContent || "",
    card.querySelector(".store-desc")?.textContent || "",
    card.querySelector(".address")?.textContent || "",
    card.querySelector(".hours")?.textContent || "",
    ...[...card.querySelectorAll(".products li")].map(li => li.textContent)
  ].join(" ").toLowerCase();
  return text.includes(query.toLowerCase());
}
function renderGrid() {
  const cards = [...document.querySelectorAll(".store-card")];
  let visibleCount = 0;
  cards.forEach((card) => {
    const data = parseCard(card);
    let show = true;

    if (state.selectedCategories.size && !state.selectedCategories.has(data.categoria)) show = false;
    if (state.highlightsOnly && !data.destaque) show = false;
    if (state.openNow && !isOpenNow(data.hoursText)) show = false;
    if (!matchQuery(card, state.searchQuery)) show = false;

    card.style.display = show ? "" : "none";
    if (show) visibleCount++;
  });
  el.info.textContent = `${visibleCount} resultado${visibleCount !== 1 ? "s" : ""}`;
}

// ===== Modal de detalhes + galeria + upload =====
function openModalByCard(card) {
  const s = parseCard(card);

  // Galeria: oficiais + usuário
  const userPhotos = getUserPhotos(s.id);
  const officialPhotos = s.photos;
  const allPhotos = [...officialPhotos, ...userPhotos];

  const galleryHTML = allPhotos.length
    ? allPhotos.map(ph => `
      <figure>
        <img src="${ph.src}" alt="${escapeHTML(ph.caption || s.nome)}" loading="lazy">
        ${ph.caption ? `<figcaption>${escapeHTML(ph.caption)}</figcaption>` : ""}
      </figure>
    `).join("")
    : `<p style="color:#94a3b8">Ainda não há fotos.</p>`;

  const allowUpload = s.uploadsEnabled;
  const uploadSectionHTML = allowUpload ? `
    <hr class="sep" />
    <h3>Envie sua foto do lugar</h3>
    <form id="userPhotoForm" class="upload-form" style="margin-top:10px">
      <div style="display:flex; gap:10px; flex-wrap:wrap">
        <input type="file" id="photoFileInput" accept="image/*" aria-label="Selecionar imagem" />
        <input type="text" id="photoCaptionInput" placeholder="Legenda (opcional)" aria-label="Legenda"
               style="flex:1; padding:8px; border-radius:8px; border:1px solid var(--border); background:var(--card); color:var(--text)" />
        <button type="submit" class="btn primary">Enviar</button>
      </div>
      <p style="color:#94a3b8; font-size:.85rem; margin-top:6px">
        As imagens são salvas no seu dispositivo (LocalStorage). Para publicar para todos, será necessário um servidor.
      </p>
      <div id="photoPreview" style="margin-top:8px"></div>
    </form>
  ` : "";

  const hrefTel = telHref(s.phone);
  const hrefWa = whatsappHref(s.whatsapp);
  const hrefMap = mapsHref(s.addressText);

  el.modalBody.innerHTML = `
    <div class="modal-inner">
      <section>
        <h2 id="modalTitle">${escapeHTML(s.nome)}</h2>
        <p style="color:#cdd6e0">${escapeHTML(s.desc)}</p>
        <div class="badges" style="margin-top:8px">
          <span class="badge">${escapeHTML(s.categoria)}</span>
          ${s.destaque ? '<span class="badge">★ Destaque</span>' : ""}
        </div>
        <hr class="sep" />
        <h3>Fotos</h3>
        <div class="gallery">${galleryHTML}</div>
        ${uploadSectionHTML}
        <hr class="sep" />
        <h3>Produtos / Serviços</h3>
        <ul class="products">
          ${s.products.map(p => `<li>• ${escapeHTML(p)}</li>`).join("")}
        </ul>
      </section>
      <aside>
        <h3>Contato</h3>
        <p class="meta"><strong>Endereço:</strong><br />${escapeHTML(s.addressText || "Não informado")}</p>
        <p class="meta"><strong>Horário:</strong><br />
          ${escapeHTML(s.hoursText || "Não informado")}
          ${isOpenNow(s.hoursText) ? " • <span style='color:#22c55e'>Aberto agora</span>" : ""}
        </p>
        <div class="contacts" style="display:flex; gap:8px; flex-wrap:wrap">
          ${hrefTel ? `<a class="btn" href="${hrefTel}">Ligar</a>` : ""}
          ${hrefWa ? `<a class="btn" href="${hrefWa}" target="_blank" rel="noopener">WhatsApp</a>` : ""}
          ${hrefMap ? `<a class="btn" href="${hrefMap}" target="_blank" rel="noopener">Ver no mapa</a>` : ""}
        </div>
      </aside>
    </div>
  `;

  el.modal.classList.add("show");
  el.modal.setAttribute("aria-hidden", "false");

  // Upload de foto
  if (allowUpload) {
    const fileInput = document.getElementById("photoFileInput");
    const captionInput = document.getElementById("photoCaptionInput");
    const form = document.getElementById("userPhotoForm");
    const preview = document.getElementById("photoPreview");
    const MAX_BYTES = 4 * 1024 * 1024;

    fileInput.addEventListener("change", () => {
      const file = fileInput.files?.[0];
      preview.innerHTML = "";
      if (!file) return;
      if (!file.type.startsWith("image/")) { preview.innerHTML = `<p style="color:#ef4444">Selecione uma imagem.</p>`; fileInput.value=""; return; }
      if (file.size > MAX_BYTES) { preview.innerHTML = `<p style="color:#ef4444">Imagem muito grande (máx. 4 MB).</p>`; return; }
      const reader = new FileReader();
      reader.onload = () => { preview.innerHTML = `<img src="${reader.result}" alt="Preview" style="max-width:100%; border-radius:10px">`; };
      reader.readAsDataURL(file);
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const file = fileInput.files?.[0];
      const caption = (captionInput.value || "").trim();
      if (!file) { preview.innerHTML = `<p style="color:#ef4444">Selecione uma imagem antes de enviar.</p>`; return; }
      try {
        const dataUrl = await fileToResizedDataURL(file, 1600, 1200, 0.85);
        addUserPhoto(s.id, dataUrl, caption);
        fileInput.value = ""; captionInput.value = "";
        preview.innerHTML = `<p style="color:#22c55e">Foto enviada! Atualizando a galeria...</p>`;
        setTimeout(() => openModalByCard(card), 450);
      } catch {
        preview.innerHTML = `<p style="color:#ef4444">Falha ao processar imagem.</p>`;
      }
    });
  }
}
function closeModal() {
  el.modal.classList.remove("show");
  el.modal.setAttribute("aria-hidden", "true");
}

// ===== Eventos =====
function bindEvents() {
  // Clique no nome ou botão "Ver detalhes"
  el.grid.addEventListener("click", (e) => {
    const h3 = e.target.closest(".store-name");
    const btn = e.target.closest(".open-details");
    const card = e.target.closest(".store-card");
    if ((h3 || btn) && card) openModalByCard(card);
  });

  el.search.addEventListener("input", (e) => { state.searchQuery = e.target.value; renderGrid(); });
  el.clear.addEventListener("click", () => {
    state.selectedCategories.clear(); state.searchQuery = ""; state.openNow = false; state.highlightsOnly = false;
    el.search.value = ""; el.openToggle.checked = false; el.highlightToggle.checked = false;
    document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    renderGrid();
  });
  el.openToggle.addEventListener("change", (e) => { state.openNow = e.target.checked; renderGrid(); });
  el.highlightToggle.addEventListener("change", (e) => { state.highlightsOnly = e.target.checked; renderGrid(); });

  el.closeModal.addEventListener("click", closeModal);
  el.modalBackdrop.addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
}

// ===== MODAL DE FILTROS MOBILE =====
const filtersModal = document.getElementById("filtersModal");
const openFiltersModalBtn = document.getElementById("openFiltersModal");
const closeFiltersModalBtn = document.getElementById("closeFiltersModal");
const filtersModalBackdrop = document.getElementById("filtersModalBackdrop");
const categoryChipsMobile = document.getElementById("categoryChipsMobile");
const openNowToggleMobile = document.getElementById("openNowToggleMobile");
const highlightToggleMobile = document.getElementById("highlightToggleMobile");
const clearFiltersMobileBtn = document.getElementById("clearFiltersMobile");

if (openFiltersModalBtn) {
  openFiltersModalBtn.addEventListener("click", () => {
    filtersModal.classList.add("active");
    filtersModal.setAttribute("aria-hidden", "false");
    // sincronizar estado atual
    openNowToggleMobile.checked = el.openToggle.checked;
    highlightToggleMobile.checked = el.highlightToggle.checked;
  });
}

if (closeFiltersModalBtn) {
  closeFiltersModalBtn.addEventListener("click", () => {
    filtersModal.classList.remove("active");
    filtersModal.setAttribute("aria-hidden", "true");
  });
}

if (filtersModalBackdrop) {
  filtersModalBackdrop.addEventListener("click", () => {
    filtersModal.classList.remove("active");
    filtersModal.setAttribute("aria-hidden", "true");
  });
}

// Sincronizar toggles mobile com desktop
if (openNowToggleMobile) {
  openNowToggleMobile.addEventListener("change", (e) => {
    el.openToggle.checked = e.target.checked;
    applyFilters();
  });
}

if (highlightToggleMobile) {
  highlightToggleMobile.addEventListener("change", (e) => {
    el.highlightToggle.checked = e.target.checked;
    applyFilters();
  });
}

if (clearFiltersMobileBtn) {
  clearFiltersMobileBtn.addEventListener("click", () => {
    state.selectedCategories.clear();
    openNowToggleMobile.checked = false;
    highlightToggleMobile.checked = false;
    el.openToggle.checked = false;
    el.highlightToggle.checked = false;
    el.search.value = "";
    state.searchQuery = "";
    renderCategoryChips();
    renderCategoryChipsMobile();
    applyFilters();
    filtersModal.classList.remove("active");
    filtersModal.setAttribute("aria-hidden", "true");
  });
}

// ===== RENDERIZAR CHIPS MOBILE =====
function renderCategoryChipsMobile() {
  const categoryChipsMobileEl = document.getElementById("categoryChipsMobile");
  if (!categoryChipsMobileEl) return;

  const categories = Array.from(state.categories).sort();
  categoryChipsMobileEl.innerHTML = categories
    .map(
      (cat) => `
    <button class="chip-mobile ${state.selectedCategories.has(cat) ? "active" : ""}" data-category="${cat}">
      ${cat}
    </button>
  `
    )
    .join("");

  // Adicionar event listeners
  categoryChipsMobileEl.querySelectorAll(".chip-mobile").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cat = btn.dataset.category;
      if (state.selectedCategories.has(cat)) {
        state.selectedCategories.delete(cat);
      } else {
        state.selectedCategories.add(cat);
      }
      renderCategoryChips();
      renderCategoryChipsMobile();
      applyFilters();
    });
  });
}

// Sincronizar categorias entre desktop e mobile
function syncCategoryChips() {
  const desktopChips = document.getElementById('categoryChips');
  const mobileChips = document.getElementById('categoryChipsMobile');
  
  // Copiar conteúdo do desktop para mobile
  mobileChips.innerHTML = desktopChips.innerHTML;
  
  // Adicionar listeners aos chips mobile
  const mobileChipsElements = mobileChips.querySelectorAll('.chip');
  mobileChipsElements.forEach(chip => {
    chip.addEventListener('click', function() {
      // Encontrar e clicar no chip correspondente no desktop
      const chipText = this.textContent.trim();
      const desktopChip = Array.from(desktopChips.querySelectorAll('.chip'))
        .find(c => c.textContent.trim() === chipText);
      
      if (desktopChip) {
        desktopChip.click();
        this.classList.toggle('active');
      }
    });
  });
}

// Chamar após gerar as categorias
document.addEventListener('DOMContentLoaded', function() {
  // ...existing initialization code...
  
  // Sincronizar chips após um pequeno delay
  setTimeout(syncCategoryChips, 100);
});

// Se você já tem um listener que gera as categorias, chame syncCategoryChips() depois
// Por exemplo, se houver uma função generateCategories():
function generateCategories() {
  // ...seu código existente...
  
  syncCategoryChips(); // Adicione isto ao final
}

// Chamar quando as categorias forem carregadas
function initializeApp() {
  extractCategories();
  renderCategoryChips();
  renderCategoryChipsMobile(); // Adicionar esta linha
  applyFilters();
}

// Executar na inicialização
document.addEventListener("DOMContentLoaded", initializeApp);

// ===== Inicialização =====
function init() {
  renderCategoryChips();
  bindEvents();
  renderGrid();
}
document.addEventListener("DOMContentLoaded", init);

// Esconder chips específicos em dispositivos móveis
(function manageChipsOnMobile(){
  const HIDE_ON_MOBILE = [
    "AÇOUGUE",
    "CAMPO DE FUTEBOL",
    "DEPÓSITO DE BEBIDAS",
    "LOTERICA",
    "PARQUE",
    "PISTA DE CORRIDA/ CAMINHADA",
    "PIZZARIA",
    "RESTAURANTE PETISCO GRILL",
    "SALÃO MASCULINO",
    "SUPERMERCADOS"
  ];

  function updateChipVisibility() {
    const isMobile = window.matchMedia("(max-width: 480px)").matches;
    document.querySelectorAll(".chip").forEach(chip => {
      const text = (chip.textContent || "").trim();
      if (HIDE_ON_MOBILE.includes(text)) {
        chip.classList.toggle("hidden-on-mobile", isMobile);
      } else {
        chip.classList.remove("hidden-on-mobile");
      }
    });
  }

  window.addEventListener("resize", updateChipVisibility);
  window.addEventListener("DOMContentLoaded", () => {
    // aguarda criação dos chips dinâmicos (se houver)
    setTimeout(updateChipVisibility, 100);
  });
})();
