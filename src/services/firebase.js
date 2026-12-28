import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
const firebaseConfig = {
  apiKey: "AIzaSyDonTljvZGgQ_l2SfKFMCwiAJfsRkaiIf4",
  authDomain: "digi-d4be4.firebaseapp.com",
  projectId: "digi-d4be4",
  storageBucket: "digi-d4be4.firebasestorage.app",
  messagingSenderId: "512427398691",
  appId: "1:512427398691:web:f410135bb47dc1e0970396",
  measurementId: "G-QB31ZHEEHL",
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export const OWNER_ADMIN_EMAILS = [
  "ossoss123w@gmail.com",
  "ohachlaf@inscamidemar.cat",
];
export const FREE_LIMIT_SECONDS = 600; // 10 minutos de reproducción gratuita
export const FREE_COOLDOWN_SECONDS = 60; // 1 minuto de espera tras corte
export const VIP_CODE_REGEX = /^[A-Z0-9_-]{4,64}$/;
export const USER_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const VIP_STORAGE_KEY = "bm_vip_code_v1";
const FREE_QUOTA_STORAGE_KEY = "bm_free_quota_v1";
const SYNTHETIC_EMAIL_DOMAIN = "users.bymontana.app";

export const OperationType = Object.freeze({
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
});

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();

export function isOwnerAdminUser(firebaseUser, profile = null) {
  const verifiedOwnerEmail =
    Boolean(firebaseUser?.email) &&
    OWNER_ADMIN_EMAILS.includes(firebaseUser.email.toLowerCase()) &&
    firebaseUser.emailVerified === true;
  return verifiedOwnerEmail || profile?.role === "admin";
}

export function normalizeVipCode(raw = "") {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-");
}

function sanitizeUsername(raw = "") {
  const cleaned = String(raw || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 40);
  if (cleaned.length >= 2) return cleaned;
  return "usuario";
}

function sanitizeDisplayName(raw = "", fallback = "Usuario") {
  const cleaned = String(raw || "")
    .trim()
    .slice(0, 80);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function buildAuthEmailFromUsername(username = "") {
  const slug = String(username || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9._-]+/g, "")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 40);
  if (slug.length < 2) {
    throw new Error(
      "El nombre de usuario debe tener al menos 2 letras o números válidos."
    );
  }
  return `${slug}@${SYNTHETIC_EMAIL_DOMAIN}`;
}

export function formatDisplayEmail(email = "") {
  if (!email) return "";
  if (email.endsWith(`@${SYNTHETIC_EMAIL_DOMAIN}`)) {
    return `@${email.split("@")[0]}`;
  }
  return email;
}

export function formatAuthErrorMessage(error) {
  const code = error?.code || "";
  switch (code) {
    case "auth/operation-not-allowed":
      return "Falta activar el acceso con Usuario/Correo y Contraseña en Firebase Console (Authentication → Sign-in method).";
    case "auth/unauthorized-domain":
      return "Este dominio aún no está autorizado en Firebase Console (Authentication → Settings → Dominios autorizados).";
    case "auth/email-already-in-use":
      return "Ese usuario o correo ya está registrado. Prueba a iniciar sesión.";
    case "auth/invalid-email":
      return "El usuario o correo no tiene un formato válido.";
    case "auth/weak-password":
      return "La contraseña debe tener al menos 6 caracteres.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Usuario/correo o contraseña incorrectos.";
    case "auth/too-many-requests":
      return "Demasiados intentos seguidos. Espera unos segundos y vuelve a probar.";
    case "auth/popup-closed-by-user":
      return "Se cerró la ventana de Google antes de completar el acceso.";
    case "auth/popup-blocked":
      return "El navegador bloqueó la ventana de Google. Permite ventanas emergentes e inténtalo de nuevo.";
    case "auth/network-request-failed":
      return "Error de conexión al contactar con Firebase.";
    default:
      return error instanceof Error && error.message
        ? error.message
        : "No se pudo completar la autenticación.";
  }
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  if (typeof window !== "undefined") {
    window.__bmAuthPopupPendingUntil = Date.now() + 15000;
  }
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } finally {
    if (typeof window !== "undefined") {
      window.__bmAuthPopupPendingUntil = 0;
    }
  }
}

export async function registerWithAccount({ username, email = "", password }) {
  const cleanUser = String(username || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (cleanUser.length < 2 && !cleanEmail.includes("@")) {
    throw new Error("Introduce un usuario de al menos 2 caracteres.");
  }
  const authEmail = cleanEmail.includes("@")
    ? cleanEmail
    : buildAuthEmailFromUsername(cleanUser);

  const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
  const displayName = sanitizeDisplayName(
    cleanUser || authEmail.split("@")[0],
    "Usuario"
  );
  try {
    await updateProfile(cred.user, { displayName });
  } catch {
    // Continuar aunque updateProfile tarde o falle en red lenta
  }
  await ensureUserProfile(cred.user, cleanUser || displayName);
  return cred.user;
}

export async function signInWithAccount({ identifier, password }) {
  const cleanId = String(identifier || "").trim();
  if (!cleanId) {
    throw new Error("Escribe tu usuario o correo.");
  }
  const authEmail = cleanId.includes("@")
    ? cleanId.toLowerCase()
    : buildAuthEmailFromUsername(cleanId);
  const cred = await signInWithEmailAndPassword(auth, authEmail, password);
  return cred.user;
}

export async function signOutAccount() {
  await signOut(auth);
}

export function readStoredVipCode() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(VIP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const code = normalizeVipCode(parsed?.code || "");
    if (!VIP_CODE_REGEX.test(code)) return null;
    return {
      code,
      label: String(parsed?.label || "Acceso Familiar VIP").slice(0, 60),
      verifiedAt: Number(parsed?.verifiedAt || 0),
    };
  } catch {
    return null;
  }
}

export function clearLocalVipCode() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(VIP_STORAGE_KEY);
  } catch {
    // ignorar
  }
}

export function readLocalFreeQuota() {
  if (typeof window === "undefined") {
    return { remainingSec: FREE_LIMIT_SECONDS, cooldownUntilMs: 0 };
  }
  try {
    const raw = window.localStorage.getItem(FREE_QUOTA_STORAGE_KEY);
    if (!raw) {
      return { remainingSec: FREE_LIMIT_SECONDS, cooldownUntilMs: 0 };
    }
    const parsed = JSON.parse(raw);
    const remainingSec = Number.isFinite(parsed?.remainingSec)
      ? Math.max(0, Math.min(FREE_LIMIT_SECONDS, Math.trunc(parsed.remainingSec)))
      : FREE_LIMIT_SECONDS;
    const cooldownUntilMs = Number.isFinite(parsed?.cooldownUntilMs)
      ? Math.max(0, Math.trunc(parsed.cooldownUntilMs))
      : 0;
    return { remainingSec, cooldownUntilMs };
  } catch {
    return { remainingSec: FREE_LIMIT_SECONDS, cooldownUntilMs: 0 };
  }
}

export function writeLocalFreeQuota(remainingSec, cooldownUntilMs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      FREE_QUOTA_STORAGE_KEY,
      JSON.stringify({
        remainingSec: Math.max(
          0,
          Math.min(FREE_LIMIT_SECONDS, Math.trunc(Number(remainingSec) || 0))
        ),
        cooldownUntilMs: Math.max(0, Math.trunc(Number(cooldownUntilMs) || 0)),
      })
    );
  } catch {
    // ignorar
  }
}

export async function ensureUserProfile(firebaseUser, preferredUsername = "") {
  if (!firebaseUser?.uid || !USER_ID_REGEX.test(firebaseUser.uid)) return null;
  const userPath = `users/${firebaseUser.uid}`;
  const userRef = doc(db, "users", firebaseUser.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (snap?.exists()) {
    return snap.data();
  }

  const email = String(
    firebaseUser.email || `${firebaseUser.uid.slice(0, 12)}@${SYNTHETIC_EMAIL_DOMAIN}`
  )
    .trim()
    .slice(0, 120);
  const rawName =
    preferredUsername ||
    firebaseUser.displayName ||
    email.split("@")[0] ||
    "Usuario";
  const username = sanitizeUsername(rawName);
  const displayName = sanitizeDisplayName(firebaseUser.displayName || rawName, username);
  const adminFlag =
    Boolean(firebaseUser.email) &&
    OWNER_ADMIN_EMAILS.includes(firebaseUser.email.toLowerCase()) &&
    firebaseUser.emailVerified === true;

  const localQuota = readLocalFreeQuota();
  const payload = {
    uid: firebaseUser.uid,
    username,
    displayName,
    email,
    plan: adminFlag ? "premium" : "free",
    role: adminFlag ? "admin" : "user",
    freeRemainingSec: localQuota.remainingSec,
    cooldownUntilMs: localQuota.cooldownUntilMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  // Si ya había un código VIP verificado en este dispositivo antes de crear la cuenta, aplicarlo
  const storedVip = readStoredVipCode();
  if (storedVip && !adminFlag) {
    try {
      await verifyAndRedeemVipCode(storedVip.code, firebaseUser);
    } catch {
      // Si el código ya fue desactivado, mantener plan free sin romper el login
    }
  }

  try {
    const fresh = await getDoc(userRef);
    return fresh.exists() ? fresh.data() : payload;
  } catch {
    return payload;
  }
}

export function subscribeUserProfile(uid, onData, onError) {
  if (!uid || !USER_ID_REGEX.test(uid)) return () => {};
  const userPath = `users/${uid}`;
  const userRef = doc(db, "users", uid);
  return onSnapshot(
    userRef,
    (snapshot) => {
      onData(snapshot.exists() ? snapshot.data() : null);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.GET, userPath);
    }
  );
}

export async function syncFreeTimerToProfile(uid, freeRemainingSec, cooldownUntilMs) {
  if (!uid || !USER_ID_REGEX.test(uid)) return;
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, "users", uid), {
      freeRemainingSec: Math.max(
        0,
        Math.min(FREE_LIMIT_SECONDS, Math.trunc(Number(freeRemainingSec) || 0))
      ),
      cooldownUntilMs: Math.max(0, Math.trunc(Number(cooldownUntilMs) || 0)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function verifyVipCodeDirect(rawCode) {
  const code = normalizeVipCode(rawCode);
  if (!VIP_CODE_REGEX.test(code)) {
    return {
      valid: false,
      reason:
        "El código debe tener entre 4 y 64 caracteres (solo letras, números, - o _).",
    };
  }
  const path = `vipCodes/${code}`;
  let snap;
  try {
    snap = await getDoc(doc(db, "vipCodes", code));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  if (!snap || !snap.exists()) {
    return { valid: false, reason: "Ese código exclusivo no existe." };
  }
  const data = snap.data();
  if (data?.active !== true) {
    return {
      valid: false,
      reason: "Ese código está desactivado por el propietario.",
    };
  }
  return {
    valid: true,
    code,
    label: String(data.label || "Acceso Familiar VIP"),
  };
}

export async function verifyAndRedeemVipCode(rawCode, firebaseUser = null) {
  const check = await verifyVipCodeDirect(rawCode);
  if (!check.valid) return check;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(
        VIP_STORAGE_KEY,
        JSON.stringify({
          code: check.code,
          label: check.label,
          verifiedAt: Date.now(),
        })
      );
    } catch {
      // ignorar
    }
  }

  if (firebaseUser?.uid && USER_ID_REGEX.test(firebaseUser.uid)) {
    const userPath = `users/${firebaseUser.uid}`;
    try {
      await updateDoc(doc(db, "users", firebaseUser.uid), {
        plan: "premium",
        vipCodeUsed: check.code,
        freeRemainingSec: FREE_LIMIT_SECONDS,
        cooldownUntilMs: 0,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  return check;
}

export async function listAllUsers() {
  const path = "users";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function setUserPlan(targetUid, nextPlan) {
  if (!targetUid || !USER_ID_REGEX.test(targetUid)) {
    throw new Error("ID de usuario no válido.");
  }
  if (nextPlan !== "free" && nextPlan !== "premium") {
    throw new Error("Plan no válido.");
  }
  const path = `users/${targetUid}`;
  const patch = {
    plan: nextPlan,
    updatedAt: serverTimestamp(),
  };
  if (nextPlan === "free") {
    patch.vipCodeUsed = deleteField();
    patch.freeRemainingSec = FREE_LIMIT_SECONDS;
    patch.cooldownUntilMs = 0;
  }
  try {
    await updateDoc(doc(db, "users", targetUid), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function listVipCodes() {
  const path = "vipCodes";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createVipCode(rawCode, rawLabel, creatorUid) {
  const code = normalizeVipCode(rawCode);
  const label = String(rawLabel || "").trim().slice(0, 60);
  if (!VIP_CODE_REGEX.test(code)) {
    throw new Error(
      "El código debe tener entre 4 y 64 caracteres (letras, números, - o _)."
    );
  }
  if (!label) {
    throw new Error("Añade un nombre corto para identificar el código (ej. Familia).");
  }
  if (!creatorUid || !USER_ID_REGEX.test(creatorUid)) {
    throw new Error("Sesión de propietario no válida.");
  }
  const path = `vipCodes/${code}`;
  try {
    await setDoc(doc(db, "vipCodes", code), {
      code,
      label,
      active: true,
      createdBy: creatorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return code;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleVipCodeActive(code, active) {
  const cleanCode = normalizeVipCode(code);
  if (!VIP_CODE_REGEX.test(cleanCode)) return;
  const path = `vipCodes/${cleanCode}`;
  try {
    await updateDoc(doc(db, "vipCodes", cleanCode), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVipCode(code) {
  const cleanCode = normalizeVipCode(code);
  if (!VIP_CODE_REGEX.test(cleanCode)) return;
  const path = `vipCodes/${cleanCode}`;
  try {
    await deleteDoc(doc(db, "vipCodes", cleanCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export const CHANNEL_PLAY_MODES = [
  "auto",
  "hls-direct",
  "hls-proxy",
  "iframe-direct",
  "iframe-proxy",
];

export function subscribeChannelOverrides(onData, onError) {
  const path = "channelOverrides";
  const q = query(collection(db, path), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      const map = {};
      snapshot.forEach((docSnap) => {
        const d = docSnap.data();
        if (d && typeof d.channelId === "string") {
          map[d.channelId] = d;
        }
      });
      onData(map);
    },
    (error) => {
      onError?.(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveChannelOverride(
  channelId,
  { paused = false, customUrl = "", playMode = "auto" } = {}
) {
  if (!channelId || !USER_ID_REGEX.test(channelId)) {
    throw new Error("ID de canal no válido.");
  }
  const cleanUrl = String(customUrl || "").trim().slice(0, 1024);
  if (cleanUrl && !/^https?:\/\/.+/i.test(cleanUrl)) {
    throw new Error("El enlace debe empezar por https:// o http://");
  }
  const safeMode = CHANNEL_PLAY_MODES.includes(playMode) ? playMode : "auto";
  const isPaused = Boolean(paused);
  const path = `channelOverrides/${channelId}`;

  if (!isPaused && !cleanUrl) {
    try {
      await deleteDoc(doc(db, "channelOverrides", channelId));
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }

  const payload = {
    channelId,
    paused: isPaused,
    customUrl: cleanUrl,
    playMode: safeMode,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "channelOverrides", channelId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetChannelOverride(channelId) {
  if (!channelId || !USER_ID_REGEX.test(channelId)) return;
  const path = `channelOverrides/${channelId}`;
  try {
    await deleteDoc(doc(db, "channelOverrides", channelId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

