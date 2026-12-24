/**
 * BYMONTANA — Navegación espacial con mando de Smart TV (tv-nav.js)
 *
 * Características:
 * - Detección por User-Agent (VIDAA, Tizen, webOS, Android TV, Hisense, BRAVIA,
 *   Fire TV, Roku, NetCast, Viera). NUNCA usa pointer: coarse.
 * - Activación automática al pulsar la primera flecha (37–40) y conmutador manual
 *   persistido en localStorage ("bm:tv-mode").
 * - Navegación geométrica entre elementos visibles [data-focusable] (ignorando
 *   ocultos, disabled o tamaño 0).
 * - Soporta flechas (37–40), Enter (13), Atrás (Escape, Backspace, 27, 8, 461
 *   webOS, 10009 Tizen), Play/Pause (415, 19, 10252, MediaPlayPause) y cambio de
 *   servidor/canal (33/34 y 427/428).
 * - preventDefault() en flechas y Backspace SOLO fuera de input/textarea/select/contentEditable.
 * - Throttle (~120 ms) ante teclas mantenidas (e.repeat) y scrollIntoView con behavior: "auto".
 * - Focus trap compatible con React.lazy / Suspense: espera a [data-modal-content="true"].
 * - Una sola entrada history.pushState al abrir el modal y restauración exacta del foco al cerrar.
 */

const TV_MODE_KEY = "bm:tv-mode";
const TV_UA_RE =
  /(VIDAA|Tizen|web0S|WebOS|Android TV|SmartTV|SMART-TV|Hisense|BRAVIA|AFT[A-Z0-9]*|FireTV|Fire TV|Roku|NetCast|Viera|GoogleTV|CrKey)/i;

const KEY_REPEAT_THROTTLE_MS = 120;
const FOCUS_SELECTOR = '[data-focusable], button, a[href], select, input, textarea, [tabindex]:not([tabindex="-1"])';

let tvModeActive = false;
let initialized = false;
let lastArrowAt = 0;
let lastFocusedBeforeModal = null;
let hasModalHistoryEntry = false;
let ignoreNextPopstate = false;
let activeModal = null;
let modalObserver = null;
const modeSubscribers = new Set();

export function detectTvUserAgent() {
  if (typeof navigator === "undefined") return false;
  return TV_UA_RE.test(navigator.userAgent || "");
}

function readStoredTvMode() {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(TV_MODE_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
    return null;
  } catch {
    return null;
  }
}

function writeStoredTvMode(enabled) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(TV_MODE_KEY, enabled ? "1" : "0");
  } catch {
    // ignorar en modo privado o sin almacenamiento
  }
}

function applyTvModeClasses(active) {
  if (typeof document === "undefined") return;
  const html = document.documentElement;
  const body = document.body;
  if (html) {
    html.classList.toggle("tv-mode", active);
    html.classList.toggle("lite-mode", active);
  }
  if (body) {
    body.classList.toggle("tv-mode", active);
    body.classList.toggle("lite-mode", active);
  }
}

function notifySubscribers() {
  for (const cb of modeSubscribers) {
    try {
      cb(tvModeActive);
    } catch {
      // ignorar
    }
  }
}

export function isTvModeActive() {
  return tvModeActive;
}

export function setTvMode(enabled, { persist = true } = {}) {
  tvModeActive = Boolean(enabled);
  if (persist) writeStoredTvMode(tvModeActive);
  applyTvModeClasses(tvModeActive);
  notifySubscribers();
  return tvModeActive;
}

export function toggleTvMode() {
  return setTvMode(!tvModeActive, { persist: true });
}

export function subscribeTvMode(cb) {
  modeSubscribers.add(cb);
  return () => modeSubscribers.delete(cb);
}

function isEditableElement(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = (el.tagName || "").toUpperCase();
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (el.getAttribute("type") || "text").toLowerCase();
    return !["button", "submit", "reset", "checkbox", "radio"].includes(type);
  }
  if (el.isContentEditable) return true;
  return false;
}

function isVisibleFocusable(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.disabled) return false;
  if (el.getAttribute("aria-disabled") === "true") return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (el.closest("[hidden], [aria-hidden='true']")) return false;

  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
    return false;
  }
  return true;
}

function getFocusableInScope(scopeEl, strictDataFocusable = true) {
  const root = scopeEl || document.body;
  if (!root) return [];
  const primary = Array.from(root.querySelectorAll("[data-focusable]")).filter(isVisibleFocusable);
  if (strictDataFocusable && primary.length > 0) return primary;
  return Array.from(root.querySelectorAll(FOCUS_SELECTOR)).filter(isVisibleFocusable);
}

function focusElement(el, { scroll = true } = {}) {
  if (!el || typeof el.focus !== "function") return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
  if (scroll) {
    try {
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
    } catch {
      el.scrollIntoView(false);
    }
  }
}

function getActiveModalContent() {
  if (!activeModal || typeof activeModal.getContainer !== "function") return null;
  const container = activeModal.getContainer();
  if (!container) return null;
  return container;
}

function moveSpatialFocus(direction) {
  const modalRoot = getActiveModalContent();
  const candidates = getFocusableInScope(modalRoot || document.body, !modalRoot);
  if (candidates.length === 0) return;

  const current = document.activeElement;
  const currentInside =
    current &&
    candidates.includes(current) &&
    isVisibleFocusable(current);

  if (!currentInside) {
    focusElement(candidates[0], { scroll: true });
    return;
  }

  const curRect = current.getBoundingClientRect();
  const cx = curRect.left + curRect.width / 2;
  const cy = curRect.top + curRect.height / 2;

  let bestEl = null;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i += 1) {
    const el = candidates[i];
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const ox = r.left + r.width / 2;
    const oy = r.top + r.height / 2;
    const dx = ox - cx;
    const dy = oy - cy;

    let valid = false;
    let primary = 0;
    let secondary = 0;
    let alignedBonus = 0;

    if (direction === "right") {
      valid = dx > 4 && r.right > curRect.right - 2;
      primary = Math.max(0, r.left - curRect.right) + Math.abs(dx) * 0.25;
      secondary = Math.abs(dy);
      if (r.top < curRect.bottom && r.bottom > curRect.top) alignedBonus = -120;
    } else if (direction === "left") {
      valid = dx < -4 && r.left < curRect.left + 2;
      primary = Math.max(0, curRect.left - r.right) + Math.abs(dx) * 0.25;
      secondary = Math.abs(dy);
      if (r.top < curRect.bottom && r.bottom > curRect.top) alignedBonus = -120;
    } else if (direction === "down") {
      valid = dy > 4 && r.bottom > curRect.bottom - 2;
      primary = Math.max(0, r.top - curRect.bottom) + Math.abs(dy) * 0.25;
      secondary = Math.abs(dx);
      if (r.left < curRect.right && r.right > curRect.left) alignedBonus = -120;
    } else if (direction === "up") {
      valid = dy < -4 && r.top < curRect.top + 2;
      primary = Math.max(0, curRect.top - r.bottom) + Math.abs(dy) * 0.25;
      secondary = Math.abs(dx);
      if (r.left < curRect.right && r.right > curRect.left) alignedBonus = -120;
    }

    if (!valid) continue;
    const score = primary + secondary * 2.5 + alignedBonus;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (bestEl) {
    focusElement(bestEl, { scroll: true });
  }
}

function getArrowDirection(e) {
  const code = e.keyCode || e.which || 0;
  if (e.key === "ArrowLeft" || code === 37) return "left";
  if (e.key === "ArrowUp" || code === 38) return "up";
  if (e.key === "ArrowRight" || code === 39) return "right";
  if (e.key === "ArrowDown" || code === 40) return "down";
  return null;
}

function isBackKey(e) {
  const code = e.keyCode || e.which || 0;
  return (
    e.key === "Escape" ||
    e.key === "Backspace" ||
    e.key === "BrowserBack" ||
    code === 27 ||
    code === 8 ||
    code === 461 || // webOS Back
    code === 10009 || // Tizen Return/Back
    code === 166
  );
}

function isPlayPauseKey(e) {
  const code = e.keyCode || e.which || 0;
  return (
    e.key === "MediaPlayPause" ||
    e.key === "MediaPlay" ||
    e.key === "MediaPause" ||
    code === 415 || // Play
    code === 19 || // Pause
    code === 10252 || // Tizen Play/Pause
    code === 179
  );
}

function isServerPrevKey(e) {
  const code = e.keyCode || e.which || 0;
  return e.key === "PageUp" || e.key === "ChannelUp" || code === 33 || code === 427;
}

function isServerNextKey(e) {
  const code = e.keyCode || e.which || 0;
  return e.key === "PageDown" || e.key === "ChannelDown" || code === 34 || code === 428;
}

function handleKeyDown(e) {
  const target = e.target;
  const editable = isEditableElement(target);
  const arrow = getArrowDirection(e);

  // Flechas (37–40): preventDefault() SOLO fuera de input/textarea/select/contentEditable
  if (arrow) {
    if (editable) {
      // Permitir flechas izq/der dentro de inputs; arriba/abajo salen del input para no atrapar el mando
      if (arrow === "up" || arrow === "down") {
        e.preventDefault();
        if (!tvModeActive && readStoredTvMode() !== false) {
          setTvMode(true, { persist: false });
        }
        moveSpatialFocus(arrow);
      }
      return;
    }

    e.preventDefault();

    // Throttle ante teclas mantenidas (e.repeat) para TVs con poca CPU
    const now = Date.now();
    if (e.repeat && now - lastArrowAt < KEY_REPEAT_THROTTLE_MS) {
      return;
    }
    lastArrowAt = now;

    if (!tvModeActive && readStoredTvMode() !== false) {
      setTvMode(true, { persist: false });
    }
    moveSpatialFocus(arrow);
    return;
  }

  // Enter (13) sobre un elemento focusable no nativo
  if (e.key === "Enter" || (e.keyCode || e.which) === 13) {
    const active = document.activeElement;
    if (
      active &&
      active.nodeType === 1 &&
      active.hasAttribute("data-focusable") &&
      !["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)
    ) {
      e.preventDefault();
      active.click();
    }
    return;
  }

  // Atrás (Escape, Backspace, 27, 8, 461 webOS, 10009 Tizen)
  if (isBackKey(e)) {
    const isBackspace = e.key === "Backspace" || (e.keyCode || e.which) === 8;
    // Dejar que Backspace borre texto normalmente dentro de buscador/inputs
    if (isBackspace && editable) {
      return;
    }
    e.preventDefault();
    if (activeModal && typeof activeModal.onBack === "function") {
      activeModal.onBack();
      return;
    }
    if (editable && typeof target.blur === "function") {
      target.blur();
    }
    return;
  }

  // Play / Pause del mando dentro del modal
  if (activeModal && isPlayPauseKey(e)) {
    e.preventDefault();
    activeModal.onPlayPause?.();
    return;
  }

  // Cambio rápido de servidor / canal (PageUp/Down 33/34, CH+/CH- 427/428)
  if (activeModal && isServerPrevKey(e)) {
    e.preventDefault();
    activeModal.onPrevServer?.();
    return;
  }
  if (activeModal && isServerNextKey(e)) {
    e.preventDefault();
    activeModal.onNextServer?.();
  }
}

function handlePopState() {
  if (ignoreNextPopstate) {
    ignoreNextPopstate = false;
    return;
  }
  if (hasModalHistoryEntry) {
    hasModalHistoryEntry = false;
    if (activeModal && typeof activeModal.onBack === "function") {
      activeModal.onBack({ fromPopstate: true });
    }
  }
}

function handleFocusIn(e) {
  if (!activeModal) return;
  const modalRoot = getActiveModalContent();
  if (!modalRoot) return;
  // Si el foco se escapa fuera del modal real montado, devolverlo al interior
  if (!modalRoot.contains(e.target)) {
    const items = getFocusableInScope(modalRoot, false);
    if (items.length > 0) {
      focusElement(items[0], { scroll: false });
    }
  }
}

export function initTvMode() {
  if (initialized || typeof window === "undefined") return () => {};
  initialized = true;

  const stored = readStoredTvMode();
  if (stored !== null) {
    tvModeActive = stored;
  } else {
    tvModeActive = detectTvUserAgent();
  }
  applyTvModeClasses(tvModeActive);

  window.addEventListener("keydown", handleKeyDown, { passive: false });
  window.addEventListener("popstate", handlePopState);
  document.addEventListener("focusin", handleFocusIn, true);

  return () => {
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("popstate", handlePopState);
    document.removeEventListener("focusin", handleFocusIn, true);
    initialized = false;
  };
}

/**
 * Registra el ciclo de vida del modal para focus trap compatible con React.lazy/Suspense
 * y una sola entrada de historial para el botón Atrás del mando.
 */
export function openModalFocusTrap(config) {
  if (typeof window === "undefined") return () => {};

  if (!lastFocusedBeforeModal) {
    const active = document.activeElement;
    lastFocusedBeforeModal =
      config.triggerEl || (active && active !== document.body ? active : null);
  }

  activeModal = config;

  // Añadir UNA sola entrada en el historial (no apilar al cambiar de partido dentro)
  if (!hasModalHistoryEntry) {
    try {
      window.history.pushState({ bmModal: true }, "");
      hasModalHistoryEntry = true;
    } catch {
      // ignorar si el entorno restringe history
    }
  }

  const focusFirstInRealModal = () => {
    const modalRoot = getActiveModalContent();
    if (!modalRoot) return false;
    const items = getFocusableInScope(modalRoot, false);
    if (items.length === 0) return false;
    if (!modalRoot.contains(document.activeElement)) {
      const preferred =
        modalRoot.querySelector("[data-autofocus]") ||
        modalRoot.querySelector('[aria-label="Cerrar reproductor"]') ||
        items[0];
      if (preferred) {
        focusElement(preferred, { scroll: false });
      }
    }
    return true;
  };

  if (modalObserver) {
    modalObserver.disconnect();
    modalObserver = null;
  }

  // Esperar a que el contenido real del modal (no el fallback Suspense) esté montado
  if (!focusFirstInRealModal() && typeof MutationObserver !== "undefined") {
    modalObserver = new MutationObserver(() => {
      if (focusFirstInRealModal() && modalObserver) {
        modalObserver.disconnect();
        modalObserver = null;
      }
    });
    modalObserver.observe(document.body, { childList: true, subtree: true });
  }

  return () => {
    if (modalObserver) {
      modalObserver.disconnect();
      modalObserver = null;
    }
  };
}

export function updateModalHandlers(handlers) {
  if (activeModal) {
    activeModal = { ...activeModal, ...handlers };
  }
}

export function closeModalFocusTrap({ fromPopstate = false } = {}) {
  if (modalObserver) {
    modalObserver.disconnect();
    modalObserver = null;
  }
  activeModal = null;

  if (!fromPopstate && hasModalHistoryEntry && typeof window !== "undefined") {
    hasModalHistoryEntry = false;
    ignoreNextPopstate = true;
    try {
      window.history.back();
    } catch {
      ignoreNextPopstate = false;
    }
  } else if (fromPopstate) {
    hasModalHistoryEntry = false;
  }

  const restoreTarget = lastFocusedBeforeModal;
  lastFocusedBeforeModal = null;

  if (restoreTarget && typeof restoreTarget.focus === "function" && document.body.contains(restoreTarget)) {
    requestAnimationFrame(() => {
      focusElement(restoreTarget, { scroll: true });
    });
  }
}
