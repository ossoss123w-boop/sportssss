import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Crown,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Trash2,
  Tv,
  User,
  Users,
  X,
} from "lucide-react";
import {
  FIREBASE_PROJECT_ID,
  clearLocalVipCode,
  createVipCode,
  deleteVipCode,
  formatAuthErrorMessage,
  formatDisplayEmail,
  listAllUsers,
  listVipCodes,
  normalizeVipCode,
  registerWithAccount,
  resetChannelOverride,
  saveChannelOverride,
  setUserPlan,
  signInWithAccount,
  signInWithGoogle,
  signOutAccount,
  toggleVipCodeActive,
  verifyAndRedeemVipCode,
} from "../services/firebase.js";
import {
  TV_CHANNELS_24_7,
  getChannelDefaultRefUrl,
} from "../services/tvChannels.js";

function formatMmSs(totalSeconds) {
  const sec = Math.max(0, Math.trunc(Number(totalSeconds) || 0));
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function AccountModal({
  open,
  initialTab = "cuenta",
  firebaseUser,
  userProfile,
  vipSession,
  isOwnerAdmin,
  hasUnlimitedAccess,
  tierLabel,
  freeRemainingSec,
  freeCooldownLeftSec,
  channelOverrides = {},
  onVipSessionChange,
  onClose,
}) {
  const [tab, setTab] = useState(initialTab);
  const [authMode, setAuthMode] = useState("login"); // "login" | "register"
  const [identifier, setIdentifier] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");

  const [vipInput, setVipInput] = useState("");
  const [vipLoading, setVipLoading] = useState(false);
  const [vipFeedback, setVipFeedback] = useState({ type: "", text: "" });

  const [adminUsers, setAdminUsers] = useState([]);
  const [adminCodes, setAdminCodes] = useState([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [newCode, setNewCode] = useState("");
  const [newCodeLabel, setNewCodeLabel] = useState("");
  const [busyUid, setBusyUid] = useState("");
  const [busyCode, setBusyCode] = useState("");

  const [adminSubTab, setAdminSubTab] = useState("accesos"); // "accesos" | "canales"
  const [channelSearch, setChannelSearch] = useState("");
  const [channelFilter, setChannelFilter] = useState("ALL"); // "ALL" | "AR" | "ES" | "EN" | "EDITED"
  const [editingChannelId, setEditingChannelId] = useState("");
  const [editChannelUrl, setEditChannelUrl] = useState("");
  const [editChannelMode, setEditChannelMode] = useState("auto");
  const [busyChannelId, setBusyChannelId] = useState("");
  const [channelFeedback, setChannelFeedback] = useState({ type: "", text: "" });

  useEffect(() => {
    if (!open) return;
    setTab(initialTab === "admin" && !isOwnerAdmin ? "cuenta" : initialTab);
    setAuthError("");
    setAuthNotice("");
    setVipFeedback({ type: "", text: "" });
    setChannelFeedback({ type: "", text: "" });
    setEditingChannelId("");
  }, [open, initialTab, isOwnerAdmin]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose?.();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  const cargarDatosAdmin = useCallback(async () => {
    if (!isOwnerAdmin) return;
    setAdminLoading(true);
    setAdminError("");
    try {
      const [users, codes] = await Promise.all([listAllUsers(), listVipCodes()]);
      setAdminUsers(users);
      setAdminCodes(codes);
    } catch (err) {
      setAdminError(
        err instanceof Error
          ? "No se pudo cargar el panel de propietario."
          : "Error de permisos al cargar datos."
      );
    } finally {
      setAdminLoading(false);
    }
  }, [isOwnerAdmin]);

  useEffect(() => {
    if (open && tab === "admin" && isOwnerAdmin) {
      cargarDatosAdmin();
    }
  }, [open, tab, isOwnerAdmin, cargarDatosAdmin]);

  const filteredAdminUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return adminUsers;
    return adminUsers.filter((u) => {
      const text = `${u.username || ""} ${u.displayName || ""} ${
        u.email || ""
      }`.toLowerCase();
      return text.includes(q);
    });
  }, [adminUsers, userSearch]);

  const channelStats = useMemo(() => {
    let paused = 0;
    let custom = 0;
    for (const c of TV_CHANNELS_24_7) {
      const ov = channelOverrides?.[c.id];
      if (ov?.paused) paused += 1;
      if (ov?.customUrl || ov?.playMode === "relay") custom += 1;
    }
    return {
      total: TV_CHANNELS_24_7.length,
      active: TV_CHANNELS_24_7.length - paused,
      paused,
      custom,
    };
  }, [channelOverrides]);

  const filteredAdminChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    return TV_CHANNELS_24_7.filter((canal) => {
      const ov = channelOverrides?.[canal.id];
      if (channelFilter === "EDITED") {
        if (!ov?.paused && !ov?.customUrl && ov?.playMode !== "relay") return false;
      } else if (channelFilter !== "ALL" && canal.idioma !== channelFilter) {
        return false;
      }
      if (!q) return true;
      const text = `${canal.nombre || ""} ${canal.categoria || ""} ${
        canal.idioma || ""
      } ${ov?.customUrl || ""}`.toLowerCase();
      return text.includes(q);
    });
  }, [channelOverrides, channelFilter, channelSearch]);

  if (!open) return null;

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError("");
    setAuthNotice("");
    try {
      await signInWithGoogle();
      setAuthNotice("Sesión iniciada correctamente con Google.");
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError("");
    setAuthNotice("");
    try {
      if (authMode === "register") {
        await registerWithAccount({
          username: regUsername,
          email: regEmail,
          password,
        });
        setAuthNotice("Cuenta creada en Firebase correctamente.");
      } else {
        await signInWithAccount({
          identifier,
          password,
        });
        setAuthNotice("Sesión iniciada correctamente.");
      }
      setPassword("");
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setAuthLoading(true);
    setAuthError("");
    setAuthNotice("");
    try {
      await signOutAccount();
      setAuthNotice("Sesión cerrada.");
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRedeemVip = async (e) => {
    e.preventDefault();
    setVipLoading(true);
    setVipFeedback({ type: "", text: "" });
    try {
      const res = await verifyAndRedeemVipCode(vipInput, firebaseUser);
      if (!res.valid) {
        setVipFeedback({ type: "error", text: res.reason || "Código no válido." });
      } else {
        onVipSessionChange?.({
          code: res.code,
          label: res.label,
          verifiedAt: Date.now(),
        });
        setVipInput("");
        setVipFeedback({
          type: "ok",
          text: `Código ${res.code} activado (${res.label}). Ya tienes acceso ilimitado sin cortes.`,
        });
      }
    } catch (err) {
      setVipFeedback({
        type: "error",
        text:
          err instanceof Error && err.message
            ? "No se pudo validar el código en este momento."
            : "Error al comprobar el código.",
      });
    } finally {
      setVipLoading(false);
    }
  };

  const handleClearVip = () => {
    clearLocalVipCode();
    onVipSessionChange?.(null);
    setVipFeedback({
      type: "ok",
      text: "Código familiar desactivado en este dispositivo.",
    });
  };

  const handleToggleUserPlan = async (userRow) => {
    if (!userRow?.id || userRow.role === "admin") return;
    const nextPlan = userRow.plan === "premium" ? "free" : "premium";
    setBusyUid(userRow.id);
    setAdminError("");
    try {
      await setUserPlan(userRow.id, nextPlan);
      setAdminUsers((prev) =>
        prev.map((u) => (u.id === userRow.id ? { ...u, plan: nextPlan } : u))
      );
    } catch {
      setAdminError("No se pudo cambiar el plan del usuario.");
    } finally {
      setBusyUid("");
    }
  };

  const handleCreateVipCode = async (e) => {
    e.preventDefault();
    if (!firebaseUser?.uid) return;
    setBusyCode("__creating__");
    setAdminError("");
    try {
      const created = await createVipCode(
        newCode,
        newCodeLabel || "Familia",
        firebaseUser.uid
      );
      setNewCode("");
      setNewCodeLabel("");
      await cargarDatosAdmin();
      setVipFeedback({
        type: "ok",
        text: `Código ${created} creado y activo.`,
      });
    } catch (err) {
      setAdminError(
        err instanceof Error ? err.message : "No se pudo crear el código."
      );
    } finally {
      setBusyCode("");
    }
  };

  const handleToggleVipCode = async (codeRow) => {
    if (!codeRow?.code) return;
    setBusyCode(codeRow.code);
    setAdminError("");
    try {
      const nextActive = !codeRow.active;
      await toggleVipCodeActive(codeRow.code, nextActive);
      setAdminCodes((prev) =>
        prev.map((c) =>
          c.code === codeRow.code ? { ...c, active: nextActive } : c
        )
      );
    } catch {
      setAdminError("No se pudo actualizar el estado del código.");
    } finally {
      setBusyCode("");
    }
  };

  const handleDeleteVipCode = async (codeRow) => {
    if (!codeRow?.code) return;
    setBusyCode(codeRow.code);
    setAdminError("");
    try {
      await deleteVipCode(codeRow.code);
      setAdminCodes((prev) => prev.filter((c) => c.code !== codeRow.code));
    } catch {
      setAdminError("No se pudo eliminar el código.");
    } finally {
      setBusyCode("");
    }
  };

  const generarCodigoRapido = () => {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    setNewCode(`HACHLAF-${suffix}`);
    if (!newCodeLabel.trim()) setNewCodeLabel("Familia");
  };

  const formatChannelError = (err) => {
    const msg = err instanceof Error ? err.message : "";
    if (/permission|insufficient/i.test(msg)) {
      return `Sin permisos en Firestore. Publica el archivo firestore.rules en Firebase Console (proyecto ${FIREBASE_PROJECT_ID} -> Firestore -> Reglas).`;
    }
    return msg || "No se pudo guardar el cambio del canal.";
  };

  const handleToggleChannelPause = async (canal) => {
    const ov = channelOverrides?.[canal.id];
    const nextPaused = !ov?.paused;
    setBusyChannelId(canal.id);
    setChannelFeedback({ type: "", text: "" });
    try {
      await saveChannelOverride(canal.id, {
        paused: nextPaused,
        customUrl: ov?.customUrl || "",
        playMode: ov?.playMode || "auto",
      });
      setChannelFeedback({
        type: "ok",
        text: nextPaused
          ? `${canal.nombre} parado para todos los usuarios.`
          : `${canal.nombre} reactivado.`,
      });
    } catch (err) {
      setChannelFeedback({ type: "error", text: formatChannelError(err) });
    } finally {
      setBusyChannelId("");
    }
  };

  const openChannelEditor = (canal) => {
    const ov = channelOverrides?.[canal.id];
    setEditingChannelId(canal.id);
    setEditChannelUrl(ov?.customUrl || "");
    setEditChannelMode(ov?.playMode || "auto");
    setChannelFeedback({ type: "", text: "" });
  };

  const cancelChannelEditor = () => {
    setEditingChannelId("");
    setEditChannelUrl("");
    setEditChannelMode("auto");
  };

  const handleSaveChannelLink = async (e, canal) => {
    e.preventDefault();
    const ov = channelOverrides?.[canal.id];
    const trimmed = editChannelUrl.trim();
    if (!trimmed && editChannelMode !== "relay") {
      setChannelFeedback({
        type: "error",
        text: "Introduce un enlace válido o pulsa «Restaurar original».",
      });
      return;
    }
    setBusyChannelId(canal.id);
    setChannelFeedback({ type: "", text: "" });
    try {
      await saveChannelOverride(canal.id, {
        paused: Boolean(ov?.paused),
        customUrl: trimmed,
        playMode: editChannelMode || "auto",
      });
      setEditingChannelId("");
      setChannelFeedback({
        type: "ok",
        text:
          editChannelMode === "relay"
            ? `Relay externo configurado para ${canal.nombre}.`
            : `Enlace de ${canal.nombre} actualizado en directo.`,
      });
    } catch (err) {
      setChannelFeedback({ type: "error", text: formatChannelError(err) });
    } finally {
      setBusyChannelId("");
    }
  };

  const handleResetChannel = async (canal) => {
    setBusyChannelId(canal.id);
    setChannelFeedback({ type: "", text: "" });
    try {
      await resetChannelOverride(canal.id);
      if (editingChannelId === canal.id) {
        setEditingChannelId("");
      }
      setChannelFeedback({
        type: "ok",
        text: `${canal.nombre} restaurado a su enlace original.`,
      });
    } catch (err) {
      setChannelFeedback({ type: "error", text: formatChannelError(err) });
    } finally {
      setBusyChannelId("");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        data-modal-content="true"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0B0F17] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/8 px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                hasUnlimitedAccess
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                  : "border-white/12 bg-[#141A24] text-zinc-200"
              }`}
            >
              {hasUnlimitedAccess ? (
                <Crown className="h-5 w-5" />
              ) : (
                <User className="h-5 w-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="account-modal-title"
                  className="font-display text-lg font-bold text-white sm:text-xl"
                >
                  Cuenta y Acceso
                </h2>
                <span
                  className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
                    isOwnerAdmin
                      ? "bg-amber-400 text-zinc-950"
                      : hasUnlimitedAccess
                      ? "bg-emerald-400 text-zinc-950"
                      : "border border-white/15 bg-[#141A24] text-zinc-300"
                  }`}
                >
                  {tierLabel}
                </span>
              </div>
              <p className="truncate text-xs text-zinc-400">
                {hasUnlimitedAccess
                  ? "Reproducción ilimitada sin cortes en partidos y Canales TV"
                  : freeCooldownLeftSec > 0
                  ? `Espera de 1 minuto activa (${formatMmSs(freeCooldownLeftSec)})`
                  : `Plan gratuito: ${formatMmSs(freeRemainingSec)} restantes antes del corte de 1 min`}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-focusable="true"
            onClick={onClose}
            aria-label="Cerrar ventana de cuenta"
            className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#141A24] text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/8 bg-[#0E131C] px-5 py-2.5">
          <button
            type="button"
            data-focusable="true"
            onClick={() => setTab("cuenta")}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              tab === "cuenta"
                ? "bg-white text-zinc-950"
                : "border border-white/10 bg-[#141A24] text-zinc-300 hover:text-white"
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Mi cuenta
          </button>

          <button
            type="button"
            data-focusable="true"
            onClick={() => setTab("vip")}
            className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              tab === "vip"
                ? "bg-emerald-400 text-zinc-950"
                : "border border-white/10 bg-[#141A24] text-zinc-300 hover:text-white"
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            Código familiar
          </button>

          {isOwnerAdmin && (
            <button
              type="button"
              data-focusable="true"
              onClick={() => setTab("admin")}
              className={`inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
                tab === "admin"
                  ? "bg-amber-400 text-zinc-950"
                  : "border border-amber-400/30 bg-amber-400/10 text-amber-300 hover:bg-amber-400/20"
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Panel Propietario
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === "cuenta" && (
            <div className="space-y-5">
              {firebaseUser ? (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-[#10151E] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-400">
                          Sesión conectada
                        </p>
                        <h3 className="mt-0.5 truncate font-display text-lg font-bold text-white">
                          {userProfile?.displayName ||
                            firebaseUser.displayName ||
                            userProfile?.username ||
                            "Usuario"}
                        </h3>
                        <p className="mt-0.5 truncate text-xs text-zinc-400">
                          {formatDisplayEmail(
                            userProfile?.email || firebaseUser.email || ""
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold uppercase ${
                            isOwnerAdmin
                              ? "bg-amber-400 text-zinc-950"
                              : userProfile?.plan === "premium" || vipSession
                              ? "bg-emerald-400 text-zinc-950"
                              : "border border-white/15 bg-[#161D29] text-zinc-200"
                          }`}
                        >
                          {(isOwnerAdmin ||
                            userProfile?.plan === "premium" ||
                            vipSession) && <Crown className="h-3.5 w-3.5" />}
                          {isOwnerAdmin
                            ? "Propietario"
                            : userProfile?.plan === "premium"
                            ? "Premium"
                            : vipSession
                            ? "VIP Familiar"
                            : "Gratis"}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 border-t border-white/8 pt-3 text-xs text-zinc-300">
                      {hasUnlimitedAccess ? (
                        <p className="flex items-center gap-2 text-emerald-300">
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>
                            Tu cuenta tiene acceso completo ilimitado en partidos y
                            Canales TV.
                            {userProfile?.vipCodeUsed
                              ? ` (Código: ${userProfile.vipCodeUsed})`
                              : ""}
                          </span>
                        </p>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-zinc-300">
                            Tu cuenta está en modo <strong>Gratis</strong>:
                            tienes <strong>10 minutos</strong> seguidos de
                            emisión en partidos y Canales TV, seguidos de{" "}
                            <strong>1 minuto</strong> de pausa.
                          </p>
                          <p className="text-zinc-400">
                            Cuando el propietario marque tu cuenta como{" "}
                            <strong className="text-emerald-300">Premium</strong>{" "}
                            o introduzcas un código familiar, el estado cambiará
                            automáticamente aquí a{" "}
                            <strong className="text-emerald-300">PREMIUM</strong>.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    {!hasUnlimitedAccess && (
                      <button
                        type="button"
                        data-focusable="true"
                        onClick={() => setTab("vip")}
                        className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <KeyRound className="h-4 w-4" />
                        Tengo un código familiar
                      </button>
                    )}

                    <button
                      type="button"
                      data-focusable="true"
                      onClick={handleLogout}
                      disabled={authLoading}
                      className="ml-auto inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-white/15 bg-[#141A24] px-4 py-2 text-xs font-bold text-zinc-200 hover:border-white/30 hover:text-white disabled:opacity-50"
                    >
                      <LogOut className="h-4 w-4" />
                      Cerrar sesión
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={handleGoogleLogin}
                    disabled={authLoading}
                    className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-zinc-200 disabled:opacity-60"
                  >
                    {authLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                        />
                      </svg>
                    )}
                    Continuar con Google
                  </button>

                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-white/10" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      o con usuario y contraseña
                    </span>
                    <div className="h-px flex-1 bg-white/10" />
                  </div>

                  <div className="flex rounded-xl border border-white/10 bg-[#10151E] p-1">
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setAuthMode("login");
                        setAuthError("");
                      }}
                      className={`min-h-[40px] flex-1 cursor-pointer rounded-lg text-xs font-bold transition-colors ${
                        authMode === "login"
                          ? "bg-white text-zinc-950"
                          : "text-zinc-300 hover:text-white"
                      }`}
                    >
                      Iniciar sesión
                    </button>
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={() => {
                        setAuthMode("register");
                        setAuthError("");
                      }}
                      className={`min-h-[40px] flex-1 cursor-pointer rounded-lg text-xs font-bold transition-colors ${
                        authMode === "register"
                          ? "bg-white text-zinc-950"
                          : "text-zinc-300 hover:text-white"
                      }`}
                    >
                      Crear cuenta
                    </button>
                  </div>

                  <form onSubmit={handlePasswordSubmit} className="space-y-3">
                    {authMode === "register" ? (
                      <>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-zinc-300">
                            Nombre de usuario
                          </label>
                          <input
                            type="text"
                            data-focusable="true"
                            required
                            minLength={2}
                            maxLength={40}
                            value={regUsername}
                            onChange={(e) => setRegUsername(e.target.value)}
                            placeholder="Ej. carlos99"
                            className="h-11 w-full rounded-lg border border-white/12 bg-[#10151E] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-white/35 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-semibold text-zinc-300">
                            Correo electrónico (opcional)
                          </label>
                          <input
                            type="email"
                            data-focusable="true"
                            maxLength={120}
                            value={regEmail}
                            onChange={(e) => setRegEmail(e.target.value)}
                            placeholder="Si lo dejas vacío entras solo con usuario"
                            className="h-11 w-full rounded-lg border border-white/12 bg-[#10151E] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-white/35 focus:outline-none"
                          />
                        </div>
                      </>
                    ) : (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-zinc-300">
                          Usuario o correo electrónico
                        </label>
                        <input
                          type="text"
                          data-focusable="true"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="Tu usuario o correo"
                          className="h-11 w-full rounded-lg border border-white/12 bg-[#10151E] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-white/35 focus:outline-none"
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-zinc-300">
                        Contraseña
                      </label>
                      <input
                        type="password"
                        data-focusable="true"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="h-11 w-full rounded-lg border border-white/12 bg-[#10151E] px-3.5 text-sm text-white placeholder-zinc-500 focus:border-white/35 focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      data-focusable="true"
                      disabled={authLoading}
                      className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-extrabold text-zinc-950 transition-colors hover:bg-emerald-300 disabled:opacity-60"
                    >
                      {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                      {authMode === "register"
                        ? "Crear mi cuenta"
                        : "Entrar en mi cuenta"}
                    </button>
                  </form>
                </div>
              )}

              {authError && (
                <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                  {authError}
                </div>
              )}
              {authNotice && (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
                  {authNotice}
                </div>
              )}
            </div>
          )}

          {tab === "vip" && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#10151E] p-4">
                <h3 className="font-display text-base font-bold text-white">
                  Código exclusivo del propietario y familiares
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Introduce el código VIP para desbloquear al instante partidos y
                  Canales TV sin límite de tiempo ni cortes (funciona también en
                  Smart TV sin necesidad de crear cuenta).
                </p>

                {vipSession ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3">
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wide text-emerald-300">
                        Código activo: {vipSession.code}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-300">
                        {vipSession.label} · Acceso ilimitado activado
                      </p>
                    </div>
                    <button
                      type="button"
                      data-focusable="true"
                      onClick={handleClearVip}
                      className="min-h-[40px] cursor-pointer rounded-lg border border-white/15 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-white/30 hover:text-white"
                    >
                      Quitar código
                    </button>
                  </div>
                ) : null}

                <form onSubmit={handleRedeemVip} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <input
                    type="text"
                    data-focusable="true"
                    required
                    value={vipInput}
                    onChange={(e) => setVipInput(normalizeVipCode(e.target.value))}
                    placeholder="Ej. HACHLAF-VIP"
                    className="h-11 flex-1 rounded-lg border border-white/15 bg-[#0B0F17] px-3.5 font-mono text-sm uppercase tracking-wider text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-focusable="true"
                    disabled={vipLoading}
                    className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-emerald-400 px-5 py-2.5 text-xs font-extrabold text-zinc-950 transition-colors hover:bg-emerald-300 disabled:opacity-60"
                  >
                    {vipLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-4 w-4" />
                    )}
                    Activar código
                  </button>
                </form>

                {vipFeedback.text && (
                  <div
                    className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                      vipFeedback.type === "error"
                        ? "border-red-400/30 bg-red-500/10 text-red-200"
                        : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                    }`}
                  >
                    {vipFeedback.text}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "admin" && isOwnerAdmin && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Panel de Propietario
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Control total de canales TV, códigos familiares y usuarios ({OWNER_LABEL})
                  </p>
                </div>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={cargarDatosAdmin}
                  disabled={adminLoading}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#141A24] px-3 py-1.5 text-xs font-semibold text-white hover:border-white/30 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${adminLoading ? "animate-spin" : ""}`}
                  />
                  Actualizar
                </button>
              </div>

              <div className="flex flex-wrap gap-2 rounded-xl border border-white/10 bg-[#10151E] p-1">
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setAdminSubTab("accesos")}
                  className={`inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                    adminSubTab === "accesos"
                      ? "bg-amber-400 text-zinc-950"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Códigos y Usuarios
                </button>
                <button
                  type="button"
                  data-focusable="true"
                  onClick={() => setAdminSubTab("canales")}
                  className={`inline-flex min-h-[38px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                    adminSubTab === "canales"
                      ? "bg-amber-400 text-zinc-950"
                      : "text-zinc-300 hover:text-white"
                  }`}
                >
                  <Tv className="h-3.5 w-3.5" />
                  Canales TV ({channelStats.total})
                </button>
              </div>

              {adminError && (
                <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
                  {adminError}
                </div>
              )}

              {adminSubTab === "accesos" && (
                <div className="space-y-6">
              {/* Create & Manage VIP Codes */}
              <div className="rounded-xl border border-white/10 bg-[#10151E] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Códigos exclusivos ({adminCodes.length})
                  </p>
                  <button
                    type="button"
                    data-focusable="true"
                    onClick={generarCodigoRapido}
                    className="cursor-pointer text-xs font-semibold text-emerald-300 hover:underline"
                  >
                    Generar código automático
                  </button>
                </div>

                <form
                  onSubmit={handleCreateVipCode}
                  className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  <input
                    type="text"
                    data-focusable="true"
                    required
                    value={newCode}
                    onChange={(e) => setNewCode(normalizeVipCode(e.target.value))}
                    placeholder="Código (ej. HACHLAF-VIP)"
                    className="h-11 rounded-lg border border-white/15 bg-[#0B0F17] px-3 font-mono text-xs uppercase text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    data-focusable="true"
                    required
                    maxLength={60}
                    value={newCodeLabel}
                    onChange={(e) => setNewCodeLabel(e.target.value)}
                    placeholder="Para quién (ej. Casa / Tío)"
                    className="h-11 rounded-lg border border-white/15 bg-[#0B0F17] px-3 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-focusable="true"
                    disabled={busyCode === "__creating__"}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-400 px-4 text-xs font-extrabold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    Crear código
                  </button>
                </form>

                <div className="mt-3 space-y-2">
                  {adminCodes.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Todavía no has creado códigos familiares. Crea uno arriba
                      para ti y tu familia.
                    </p>
                  ) : (
                    adminCodes.map((c) => (
                      <div
                        key={c.code}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0B0F17] px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono text-xs font-bold text-white">
                            {c.code}{" "}
                            <span
                              className={`ml-1.5 rounded px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase ${
                                c.active
                                  ? "bg-emerald-400/20 text-emerald-300"
                                  : "bg-zinc-700/40 text-zinc-400"
                              }`}
                            >
                              {c.active ? "Activo" : "Pausado"}
                            </span>
                          </p>
                          <p className="text-[11px] text-zinc-400">{c.label}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            data-focusable="true"
                            disabled={busyCode === c.code}
                            onClick={() => handleToggleVipCode(c)}
                            className="min-h-[36px] cursor-pointer rounded-md border border-white/15 bg-[#141A24] px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-white/30 disabled:opacity-50"
                          >
                            {c.active ? "Pausar" : "Activar"}
                          </button>
                          <button
                            type="button"
                            data-focusable="true"
                            disabled={busyCode === c.code}
                            onClick={() => handleDeleteVipCode(c)}
                            aria-label={`Eliminar código ${c.code}`}
                            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md border border-red-400/25 bg-red-500/10 text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Manage Users */}
              <div className="rounded-xl border border-white/10 bg-[#10151E] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-200">
                    <Users className="h-3.5 w-3.5 text-emerald-400" />
                    Cuentas registradas ({adminUsers.length})
                  </p>
                  <input
                    type="search"
                    data-focusable="true"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Buscar usuario o correo..."
                    className="h-9 w-full rounded-lg border border-white/12 bg-[#0B0F17] px-3 text-xs text-white placeholder-zinc-500 focus:border-white/30 focus:outline-none sm:w-56"
                  />
                </div>

                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                  {filteredAdminUsers.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      No hay cuentas que coincidan.
                    </p>
                  ) : (
                    filteredAdminUsers.map((u) => {
                      const isRowAdmin = u.role === "admin";
                      const isRowPremium = u.plan === "premium";
                      return (
                        <div
                          key={u.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/8 bg-[#0B0F17] px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="truncate text-xs font-bold text-white">
                                {u.displayName || u.username}
                              </p>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                  isRowAdmin
                                    ? "bg-amber-400 text-zinc-950"
                                    : isRowPremium
                                    ? "bg-emerald-400 text-zinc-950"
                                    : "bg-zinc-800 text-zinc-300"
                                }`}
                              >
                                {isRowAdmin
                                  ? "Propietario"
                                  : isRowPremium
                                  ? "Premium"
                                  : "Gratis"}
                              </span>
                            </div>
                            <p className="truncate text-[11px] text-zinc-400">
                              {formatDisplayEmail(u.email)}
                              {u.vipCodeUsed ? ` · Código ${u.vipCodeUsed}` : ""}
                            </p>
                          </div>

                          {!isRowAdmin && (
                            <button
                              type="button"
                              data-focusable="true"
                              disabled={busyUid === u.id}
                              onClick={() => handleToggleUserPlan(u)}
                              className={`min-h-[38px] cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                                isRowPremium
                                  ? "border border-white/15 bg-[#141A24] text-zinc-200 hover:border-red-400/40 hover:text-red-200"
                                  : "bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
                              }`}
                            >
                              {busyUid === u.id
                                ? "Guardando..."
                                : isRowPremium
                                ? "Pasar a Gratis"
                                : "Activar Premium"}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
                </div>
              )}

              {adminSubTab === "canales" && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-white/10 bg-[#10151E] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                          Gestión de enlaces y estado ({channelStats.active} activos · {channelStats.paused} pausados · {channelStats.custom} editados)
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          Pausa cualquier canal caído para ocultarlo o cámbiale el enlace (.m3u8 o web) al instante para todos los usuarios.
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="search"
                        data-focusable="true"
                        value={channelSearch}
                        onChange={(e) => setChannelSearch(e.target.value)}
                        placeholder="Buscar canal (ej. Tele Maroc, Al Aoula, beIN 1...)"
                        className="h-10 flex-1 rounded-lg border border-white/12 bg-[#0B0F17] px-3 text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { key: "ALL", label: "Todos" },
                          { key: "AR", label: "AR" },
                          { key: "ES", label: "ES" },
                          { key: "EN", label: "EN" },
                          { key: "EDITED", label: "Editados/Pausados" },
                        ].map((f) => (
                          <button
                            key={f.key}
                            type="button"
                            data-focusable="true"
                            onClick={() => setChannelFilter(f.key)}
                            className={`min-h-[36px] cursor-pointer rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
                              channelFilter === f.key
                                ? "bg-amber-400 text-zinc-950"
                                : "border border-white/12 bg-[#141A24] text-zinc-300 hover:text-white"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {channelFeedback.text && (
                      <div
                        className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
                          channelFeedback.type === "error"
                            ? "border-red-400/30 bg-red-500/10 text-red-200"
                            : "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
                        }`}
                      >
                        {channelFeedback.text}
                      </div>
                    )}

                    <div className="mt-3 max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                      {filteredAdminChannels.length === 0 ? (
                        <p className="py-6 text-center text-xs text-zinc-500">
                          No hay canales que coincidan con el filtro.
                        </p>
                      ) : (
                        filteredAdminChannels.map((canal) => {
                          const ov = channelOverrides?.[canal.id];
                          const isPaused = Boolean(ov?.paused);
                          const hasCustomUrl = Boolean(ov?.customUrl) || ov?.playMode === "relay";
                          const isEditing = editingChannelId === canal.id;
                          const isBusy = busyChannelId === canal.id;
                          const activeUrl = ov?.customUrl || getChannelDefaultRefUrl(canal);

                          return (
                            <div
                              key={canal.id}
                              className={`rounded-xl border p-3 transition-colors ${
                                isPaused
                                  ? "border-red-400/25 bg-red-950/15"
                                  : hasCustomUrl
                                  ? "border-amber-400/30 bg-[#0B0F17]"
                                  : "border-white/8 bg-[#0B0F17]"
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="truncate text-xs font-bold text-white">
                                      {canal.nombre}
                                    </p>
                                    <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-300">
                                      {canal.idioma} · {canal.calidad || "HD"}
                                    </span>
                                    {isPaused ? (
                                      <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-300">
                                        Pausado
                                      </span>
                                    ) : ov?.playMode === "relay" ? (
                                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                                        Relay externo
                                      </span>
                                    ) : hasCustomUrl ? (
                                      <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                                        Enlace propio
                                      </span>
                                    ) : (
                                      <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                                        Activo
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-zinc-400">
                                    {canal.categoria}
                                  </p>
                                  {activeUrl && (
                                    <p className="mt-1 flex items-center gap-1 truncate font-mono text-[10px] text-zinc-500">
                                      <Link2 className="h-3 w-3 shrink-0" />
                                      <span className="truncate">{activeUrl}</span>
                                    </p>
                                  )}
                                </div>

                                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    data-focusable="true"
                                    disabled={isBusy}
                                    onClick={() => handleToggleChannelPause(canal)}
                                    className={`inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-md px-2.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
                                      isPaused
                                        ? "bg-emerald-400 text-zinc-950 hover:bg-emerald-300"
                                        : "border border-red-400/30 bg-red-500/10 text-red-200 hover:bg-red-500/20"
                                    }`}
                                  >
                                    {isPaused ? (
                                      <>
                                        <Play className="h-3 w-3" />
                                        Activar
                                      </>
                                    ) : (
                                      <>
                                        <Pause className="h-3 w-3" />
                                        Parar
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    data-focusable="true"
                                    disabled={isBusy}
                                    onClick={() =>
                                      isEditing ? cancelChannelEditor() : openChannelEditor(canal)
                                    }
                                    className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#141A24] px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-amber-400/45 hover:text-white disabled:opacity-50"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    {isEditing ? "Cerrar" : "Cambiar enlace"}
                                  </button>
                                </div>
                              </div>

                              {isEditing && (
                                <form
                                  onSubmit={(e) => handleSaveChannelLink(e, canal)}
                                  className="mt-3 space-y-2.5 border-t border-white/8 pt-3"
                                >
                                  <div>
                                    <label className="mb-1 block text-[11px] font-semibold text-zinc-300">
                                      {editChannelMode === "relay"
                                        ? "URL base del relay externo (ej. https://relay.tudominio.com)"
                                        : "Nuevo enlace del canal (https://... o http://...)"}
                                    </label>
                                    <input
                                      type="url"
                                      data-focusable="true"
                                      required={editChannelMode !== "relay"}
                                      value={editChannelUrl}
                                      onChange={(e) => setEditChannelUrl(e.target.value)}
                                      placeholder={
                                        editChannelMode === "relay"
                                          ? "https://relay.tudominio.com (vacío = usar VITE_RELAY_BASE)"
                                          : "https://ejemplo.com/live/index.m3u8 o iframe web"
                                      }
                                      className="h-10 w-full rounded-lg border border-white/15 bg-[#10151E] px-3 font-mono text-xs text-white placeholder-zinc-500 focus:border-amber-400 focus:outline-none"
                                    />
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <select
                                      data-focusable="true"
                                      value={editChannelMode}
                                      onChange={(e) => setEditChannelMode(e.target.value)}
                                      className="h-9 rounded-lg border border-white/15 bg-[#10151E] px-2.5 text-xs text-zinc-200 focus:border-amber-400 focus:outline-none"
                                    >
                                      <option value="auto">Modo automático (recomendado)</option>
                                      <option value="relay">Relay externo (/c/id/master.m3u8)</option>
                                      <option value="hls-direct">HLS Directo (sin proxy)</option>
                                      <option value="hls-proxy">HLS vía Proxy (/api/hls)</option>
                                      <option value="iframe-direct">Iframe Directo (sin proxy)</option>
                                      <option value="iframe-proxy">Iframe vía Túnel Proxy</option>
                                    </select>

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {(hasCustomUrl || isPaused) && (
                                        <button
                                          type="button"
                                          data-focusable="true"
                                          disabled={isBusy}
                                          onClick={() => handleResetChannel(canal)}
                                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-[#141A24] px-3 text-xs font-semibold text-zinc-300 hover:border-white/30 hover:text-white disabled:opacity-50"
                                        >
                                          <RotateCcw className="h-3.5 w-3.5" />
                                          Restaurar original
                                        </button>
                                      )}
                                      <button
                                        type="submit"
                                        data-focusable="true"
                                        disabled={isBusy}
                                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 text-xs font-extrabold text-zinc-950 hover:bg-amber-300 disabled:opacity-60"
                                      >
                                        {isBusy ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : null}
                                        Guardar enlace
                                      </button>
                                    </div>
                                  </div>
                                </form>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const OWNER_LABEL = "Propietario";
