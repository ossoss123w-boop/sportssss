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
const ZAP_REPEAT_THROTTLE_MS = 180;
const FOCUS_SELECTOR = '[data-focusable], button, a[href], select, input, textarea, [tabindex]:not([tabindex="-1"])';

let tvModeActive = false;
let initialized = false;
let lastArrowAt = 0;
let lastZapAt = 0;
let lastFocusedBeforeModal = null;
let hasModalHistoryEntry = false;
let ignoreNextPopstate = false;
let activeModal = null;
let modalObserver = null;
let gamepadRafId = 0;
let gamepadProbeTimer = 0;
const prevGamepadBtns = new Map();
const prevGamepadAxes = new Map();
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
  const fsEl = typeof document !== "undefined" ? document.fullscreenElement : null;
  const effectiveRoot = fsEl && root.contains(fsEl) ? fsEl : root;
  const primary = Array.from(effectiveRoot.querySelectorAll("[data-focusable]")).filter(
    isVisibleFocusable
  );
  if (strictDataFocusable && primary.length > 0) return primary;
  const all = Array.from(effectiveRoot.querySelectorAll(FOCUS_SELECTOR)).filter(isVisibleFocusable);
  return primary.length > 0 ? primary : all;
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
      el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" });
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 720;
      if (rect.top < 72 || rect.bottom > vh - 40) {
        el.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
      }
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

function pickBestSpatialCandidate(candidates, current, curRect, direction, relaxed = false) {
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
      valid = relaxed ? dx > 4 : dx > 4 && r.right > curRect.right - 2;
      primary = Math.max(0, r.left - curRect.right) + Math.abs(dx) * 0.25;
      secondary = Math.abs(dy);
      if (r.top < curRect.bottom && r.bottom > curRect.top) alignedBonus = -140;
    } else if (direction === "left") {
      valid = relaxed ? dx < -4 : dx < -4 && r.left < curRect.left + 2;
      primary = Math.max(0, curRect.left - r.right) + Math.abs(dx) * 0.25;
      secondary = Math.abs(dy);
      if (r.top < curRect.bottom && r.bottom > curRect.top) alignedBonus = -140;
    } else if (direction === "down") {
      valid = relaxed ? dy > 4 : dy > 4 && r.bottom > curRect.bottom - 2;
      primary = Math.max(0, r.top - curRect.bottom) + Math.abs(dy) * 0.25;
      secondary = Math.abs(dx);
      if (r.left < curRect.right && r.right > curRect.left) alignedBonus = -140;
    } else if (direction === "up") {
      valid = relaxed ? dy < -4 : dy < -4 && r.top < curRect.top + 2;
      primary = Math.max(0, curRect.top - r.bottom) + Math.abs(dy) * 0.25;
      secondary = Math.abs(dx);
      if (r.left < curRect.right && r.right > curRect.left) alignedBonus = -140;
    }

    if (!valid) continue;
    const secWeight = relaxed ? 0.65 : 2.2;
    const score = primary + secondary * secWeight + alignedBonus;
    if (score < bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }
  return bestEl;
}

function moveSpatialFocus(direction) {
  const modalRoot = getActiveModalContent();
  const candidates = getFocusableInScope(modalRoot || document.body, true);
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
  let bestEl = pickBestSpatialCandidate(candidates, current, curRect, direction, false);
  if (!bestEl) {
    bestEl = pickBestSpatialCandidate(candidates, current, curRect, direction, true);
  }

  if (bestEl) {
    focusElement(bestEl, { scroll: true });
  }
}

function getArrowDirection(e) {
  const code = e.keyCode || e.which || 0;
  if (e.key === "ArrowLeft" || e.key === "Left" || code === 37) return "left";
  if (e.key === "ArrowUp" || e.key === "Up" || code === 38) return "up";
  if (e.key === "ArrowRight" || e.key === "Right" || code === 39) return "right";
  if (e.key === "ArrowDown" || e.key === "Down" || code === 40) return "down";
  return null;
}

function isEnterOkKey(e) {
  const code = e.keyCode || e.which || 0;
  return (
    e.key === "Enter" ||
    e.key === "Select" ||
    e.key === "Accept" ||
    e.key === "OK" ||
    code === 13 ||
    code === 23
  );
}

function isBackKey(e) {
  const code = e.keyCode || e.which || 0;
  return (
    e.key === "Escape" ||
    e.key === "Backspace" ||
    e.key === "BrowserBack" ||
    e.key === "GoBack" ||
    e.key === "XF86Back" ||
    code === 27 ||
    code === 8 ||
    code === 461 || // webOS / VIDAA legacy Back
    code === 10009 || // Tizen / VIDAA Return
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

function isMuteKey(e) {
  const code = e.keyCode || e.which || 0;
  return e.key === "AudioVolumeMute" || e.key === "VolumeMute" || code === 173 || code === 449;
}

function isServerPrevKey(e) {
  const code = e.keyCode || e.which || 0;
  return (
    e.key === "PageUp" ||
    e.key === "ChannelUp" ||
    e.key === "MediaTrackPrevious" ||
    code === 33 ||
    code === 427 ||
    code === 412
  );
}

function isServerNextKey(e) {
  const code = e.keyCode || e.which || 0;
  return (
    e.key === "PageDown" ||
    e.key === "ChannelDown" ||
    e.key === "MediaTrackNext" ||
    code === 34 ||
    code === 428 ||
    code === 417
  );
}

function handleKeyDown(e) {
  const target = e.target;
  const editable = isEditableElement(target);
  const arrow = getArrowDirection(e);
  const isZapping = Boolean(activeModal?.zappingMode);

  if (activeModal && typeof activeModal.onRemoteActivity === "function") {
    activeModal.onRemoteActivity();
  }
  if (activeModal && typeof activeModal.onUserGesture === "function") {
    activeModal.onUserGesture();
  }

  // Flechas (37–40): preventDefault() SOLO fuera de input/textarea/select/contentEditable
  if (arrow) {
    if (editable && !isZapping) {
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
    if (isZapping) {
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === "function") {
        e.stopImmediatePropagation();
      }
    }

    const now = Date.now();
    if (
      isZapping &&
      (arrow === "up" || arrow === "down") &&
      (activeModal.onPrevChannel || activeModal.onNextChannel)
    ) {
      if (e.repeat && now - lastZapAt < ZAP_REPEAT_THROTTLE_MS) {
        return;
      }
      lastZapAt = now;
      if (arrow === "down") {
        activeModal.onNextChannel?.();
      } else {
        activeModal.onPrevChannel?.();
      }
      return;
    }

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

  // Enter / OK / DPAD_CENTER (13, 23) sobre elementos focusables o botones
  if (isEnterOkKey(e)) {
    const active = document.activeElement;
    if (
      active &&
      active.nodeType === 1 &&
      !["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)
    ) {
      e.preventDefault();
      if (activeModal && typeof activeModal.onPlayPause === "function" && active.hasAttribute("data-zapping-stage")) {
        activeModal.onPlayPause();
      } else {
        active.click();
      }
    } else if (
      activeModal &&
      typeof activeModal.onRemoteActivity === "function" &&
      (!active || active === document.body || active.tagName === "VIDEO")
    ) {
      e.preventDefault();
      activeModal.onPlayPause?.();
    }
    return;
  }

  // Atrás (Escape, Backspace, 27, 8, 166, 461, 10009, GoBack)
  if (isBackKey(e)) {
    const isBackspace = e.key === "Backspace" || (e.keyCode || e.which) === 8;
    if (isBackspace && editable && !isZapping) {
      return;
    }
    e.preventDefault();
    if (isZapping) {
      e.stopPropagation();
    }
    if (activeModal?.zappingMode && typeof activeModal.onBack === "function") {
      activeModal.onBack();
      return;
    }
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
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
  if (activeModal && (isPlayPauseKey(e) || (!editable && e.key === " "))) {
    e.preventDefault();
    activeModal.onPlayPause?.();
    return;
  }

  // Silencio rápido del mando
  if (activeModal && isMuteKey(e)) {
    e.preventDefault();
    activeModal.onToggleMute?.();
    return;
  }

  // Teclas de color VIDAA/TV (Rojo=403 Pausa, Verde=404 Siguiente, Amarillo=405 Idioma/OSD, Azul=406 Pantalla completa)
  const code = e.keyCode || e.which || 0;
  if (activeModal && code === 403) {
    e.preventDefault();
    activeModal.onPlayPause?.();
    return;
  }
  if (activeModal && code === 404) {
    e.preventDefault();
    activeModal.onNextServer?.();
    return;
  }
  if (activeModal && code === 406) {
    e.preventDefault();
    activeModal.onToggleFullscreen?.();
    return;
  }

  // Cambio rápido de servidor / canal (PageUp/Down 33/34, CH+/CH- 427/428)
  if (activeModal && isServerPrevKey(e)) {
    e.preventDefault();
    if (isZapping) {
      e.stopPropagation();
    }
    if (activeModal.zappingMode && activeModal.onNextChannel) {
      activeModal.onNextChannel();
    } else {
      activeModal.onPrevServer?.();
    }
    return;
  }
  if (activeModal && isServerNextKey(e)) {
    e.preventDefault();
    if (isZapping) {
      e.stopPropagation();
    }
    if (activeModal.zappingMode && activeModal.onPrevChannel) {
      activeModal.onPrevChannel();
    } else {
      activeModal.onNextServer?.();
    }
  }
}

function handleKeyUp(e) {
  if (!activeModal?.zappingMode) return;
  const arrow = getArrowDirection(e);
  if (arrow === "up" || arrow === "down" || isServerPrevKey(e) || isServerNextKey(e)) {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === "function") {
      e.stopImmediatePropagation();
    }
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
  if (!modalRoot.contains(e.target)) {
    if (activeModal.zappingMode) {
      const stage = modalRoot.querySelector('[data-zapping-stage="true"]');
      if (stage) {
        focusElement(stage, { scroll: false });
        return;
      }
    }
    const items = getFocusableInScope(modalRoot, true);
    if (items.length > 0) {
      focusElement(items[0], { scroll: false });
    }
  }
}

function triggerDirectionalAction(direction) {
  const isZapping = Boolean(activeModal?.zappingMode);
  if (activeModal && typeof activeModal.onRemoteActivity === "function") {
    activeModal.onRemoteActivity();
  }
  if (activeModal && typeof activeModal.onUserGesture === "function") {
    activeModal.onUserGesture();
  }
  if (
    isZapping &&
    (direction === "up" || direction === "down") &&
    (activeModal.onPrevChannel || activeModal.onNextChannel)
  ) {
    const now = Date.now();
    if (now - lastZapAt < ZAP_REPEAT_THROTTLE_MS) return;
    lastZapAt = now;
    if (direction === "down") {
      activeModal.onNextChannel?.();
    } else {
      activeModal.onPrevChannel?.();
    }
    return;
  }
  if (!tvModeActive && readStoredTvMode() !== false) {
    setTvMode(true, { persist: false });
  }
  moveSpatialFocus(direction);
}

function triggerOkAction() {
  if (activeModal && typeof activeModal.onRemoteActivity === "function") {
    activeModal.onRemoteActivity();
  }
  if (activeModal && typeof activeModal.onUserGesture === "function") {
    activeModal.onUserGesture();
  }
  const active = document.activeElement;
  if (
    active &&
    active.nodeType === 1 &&
    !["BUTTON", "A", "INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)
  ) {
    if (activeModal && typeof activeModal.onPlayPause === "function" && active.hasAttribute("data-zapping-stage")) {
      activeModal.onPlayPause();
    } else {
      active.click();
    }
  } else if (active && active.tagName === "BUTTON") {
    active.click();
  } else if (activeModal && typeof activeModal.onPlayPause === "function") {
    activeModal.onPlayPause();
  }
}

function hasAnyConnectedGamepad() {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return false;
  try {
    const pads = navigator.getGamepads();
    if (!pads) return false;
    for (let i = 0; i < pads.length; i += 1) {
      if (pads[i] && pads[i].connected) return true;
    }
  } catch {
    // ignorar
  }
  return false;
}

function pollGamepads() {
  gamepadRafId = 0;
  if (!initialized || typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") {
    return;
  }
  let pads = null;
  try {
    pads = navigator.getGamepads();
  } catch {
    pads = null;
  }
  let anyConnected = false;
  if (pads) {
    for (let p = 0; p < pads.length; p += 1) {
      const pad = pads[p];
      if (!pad || !pad.connected) {
        prevGamepadBtns.delete(p);
        prevGamepadAxes.delete(p);
        continue;
      }
      anyConnected = true;
      const buttons = pad.buttons || [];
      const prevBtns = prevGamepadBtns.get(p) || [];
      const curBtns = [];
      const isPressed = (idx) => Boolean(buttons[idx] && (buttons[idx].pressed || buttons[idx].value > 0.55));
      const justPressed = (idx) => curBtns[idx] && !prevBtns[idx];

      for (let b = 0; b < Math.min(buttons.length, 18); b += 1) {
        curBtns[b] = isPressed(b);
      }

      if (curBtns.some(Boolean) && activeModal?.onUserGesture) {
        activeModal.onUserGesture();
      }

      // PS4 DualShock 4 / W3C Standard Gamepad mapping:
      // 12=Up, 13=Down, 14=Left, 15=Right, 4=L1, 5=R1, 6=L2, 7=R2, 0=Cross(X), 1=Circle(O), 2=Square, 3=Triangle
      if (justPressed(12)) triggerDirectionalAction("up");
      else if (justPressed(13)) triggerDirectionalAction("down");
      else if (justPressed(14)) triggerDirectionalAction("left");
      else if (justPressed(15)) triggerDirectionalAction("right");

      if (justPressed(4) || justPressed(6)) {
        activeModal?.onRemoteActivity?.();
        if (activeModal?.zappingMode && activeModal.onPrevChannel) {
          activeModal.onPrevChannel();
        } else {
          activeModal?.onPrevServer?.();
        }
      }
      if (justPressed(5) || justPressed(7)) {
        activeModal?.onRemoteActivity?.();
        if (activeModal?.zappingMode && activeModal.onNextChannel) {
          activeModal.onNextChannel();
        } else {
          activeModal?.onNextServer?.();
        }
      }
      if (justPressed(0)) {
        triggerOkAction();
      }
      if (justPressed(1)) {
        activeModal?.onRemoteActivity?.();
        activeModal?.onBack?.();
      }
      if (justPressed(2)) {
        activeModal?.onRemoteActivity?.();
        activeModal?.onToggleMute?.();
      }
      if (justPressed(3)) {
        activeModal?.onRemoteActivity?.();
        activeModal?.onToggleFullscreen?.();
      }

      // Joystick izquierdo con zona muerta para no disparar en bucle
      const axX = Number(pad.axes?.[0] || 0);
      const axY = Number(pad.axes?.[1] || 0);
      const prevAxis = prevGamepadAxes.get(p) || { x: 0, y: 0 };
      let nextY = prevAxis.y;
      if (axY < -0.75) nextY = -1;
      else if (axY > 0.75) nextY = 1;
      else if (Math.abs(axY) < 0.35) nextY = 0;

      if (nextY !== prevAxis.y) {
        if (nextY === -1) triggerDirectionalAction("up");
        else if (nextY === 1) triggerDirectionalAction("down");
      }

      let nextX = prevAxis.x;
      if (axX < -0.75) nextX = -1;
      else if (axX > 0.75) nextX = 1;
      else if (Math.abs(axX) < 0.35) nextX = 0;

      if (nextX !== prevAxis.x) {
        if (nextX === -1) triggerDirectionalAction("left");
        else if (nextX === 1) triggerDirectionalAction("right");
      }

      prevGamepadBtns.set(p, curBtns);
      prevGamepadAxes.set(p, { x: nextX, y: nextY });
    }
  }
  if (anyConnected && typeof requestAnimationFrame === "function") {
    gamepadRafId = requestAnimationFrame(pollGamepads);
  }
}

function startGamepadLoopIfPresent() {
  if (!gamepadRafId && hasAnyConnectedGamepad() && typeof requestAnimationFrame === "function") {
    gamepadRafId = requestAnimationFrame(pollGamepads);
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

  if (tvModeActive) {
    requestAnimationFrame(() => {
      if (!activeModal && document.activeElement === document.body) {
        const items = getFocusableInScope(document.body, true);
        if (items.length > 0) {
          focusElement(items[0], { scroll: false });
        }
      }
    });
  }

  window.addEventListener("keydown", handleKeyDown, { capture: true, passive: false });
  window.addEventListener("keyup", handleKeyUp, { capture: true, passive: false });
  window.addEventListener("popstate", handlePopState);
  window.addEventListener("gamepadconnected", startGamepadLoopIfPresent);
  document.addEventListener("focusin", handleFocusIn, true);
  startGamepadLoopIfPresent();
  gamepadProbeTimer = window.setInterval(() => {
    if (!gamepadRafId && (activeModal || tvModeActive)) {
      startGamepadLoopIfPresent();
    }
  }, 1000);

  return () => {
    window.removeEventListener("keydown", handleKeyDown, { capture: true });
    window.removeEventListener("keyup", handleKeyUp, { capture: true });
    window.removeEventListener("popstate", handlePopState);
    window.removeEventListener("gamepadconnected", startGamepadLoopIfPresent);
    document.removeEventListener("focusin", handleFocusIn, true);
    if (gamepadRafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(gamepadRafId);
      gamepadRafId = 0;
    }
    if (gamepadProbeTimer) {
      clearInterval(gamepadProbeTimer);
      gamepadProbeTimer = 0;
    }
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

  // Añadir UNA sola entrada en el historial (con ruta /canales si aplica)
  if (!hasModalHistoryEntry && !config.fromPopstate) {
    try {
      const targetUrl = config.historyUrl || "";
      if (targetUrl) {
        const curNorm = window.location.pathname.replace(/\/+$/, "") || "/";
        const targetNorm = targetUrl.replace(/\/+$/, "") || "/";
        if (curNorm !== targetNorm) {
          window.history.pushState({ bmModal: true, bmRoute: targetUrl }, "", targetUrl);
          hasModalHistoryEntry = true;
        } else {
          window.history.replaceState({ bmModal: true, bmRoute: targetUrl }, "", targetUrl);
        }
      } else {
        window.history.pushState({ bmModal: true }, "");
        hasModalHistoryEntry = true;
      }
    } catch {
      // ignorar si el entorno restringe history
    }
  }

  const focusFirstInRealModal = () => {
    const modalRoot = getActiveModalContent();
    if (!modalRoot) return false;
    if (config.zappingMode) {
      const stage = modalRoot.querySelector('[data-zapping-stage="true"]');
      if (stage) {
        if (!modalRoot.contains(document.activeElement) || document.activeElement === document.body) {
          focusElement(stage, { scroll: false });
        }
        return true;
      }
    }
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

export function closeModalFocusTrap({ fromPopstate = false, exitUrl = "" } = {}) {
  if (modalObserver) {
    modalObserver.disconnect();
    modalObserver = null;
  }
  activeModal = null;

  if (typeof document !== "undefined" && document.pointerLockElement && document.exitPointerLock) {
    try {
      document.exitPointerLock();
    } catch {
      // ignorar
    }
  }

  if (!fromPopstate && hasModalHistoryEntry && typeof window !== "undefined") {
    hasModalHistoryEntry = false;
    ignoreNextPopstate = true;
    try {
      window.history.back();
    } catch {
      ignoreNextPopstate = false;
    }
  } else {
    if (!fromPopstate && !hasModalHistoryEntry && exitUrl && typeof window !== "undefined") {
      try {
        window.history.replaceState(null, "", exitUrl);
      } catch {
        // ignorar
      }
    }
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
