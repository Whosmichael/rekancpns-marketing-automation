"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { PlatformBadge } from "@/components/Badges";
import { PLATFORMS, type Platform } from "@/db/schema";
import { formatWibDateTime } from "@/lib/format";
import { PLATFORM_META } from "@/lib/publishers/types";
import type { SafeSocialAccount } from "@/lib/queries";

export function AccountsClient({
  accounts,
  platformConfig,
  dryRunMode,
  flashConnected,
  flashError,
}: {
  accounts: SafeSocialAccount[];
  platformConfig: Record<Platform, boolean>;
  dryRunMode: boolean;
  flashConnected?: string;
  flashError?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(flashError || null);
  const [successMsg, setSuccessMsg] = useState<string | null>(
    flashConnected ? `Akun ${flashConnected} berhasil dihubungkan via OAuth!` : null
  );

  // Manual token connection form state
  const [showManual, setShowManual] = useState(false);
  const [manualPlatform, setManualPlatform] = useState<Platform>("instagram");
  const [manualName, setManualName] = useState("RekanCPNS");
  const [manualHandle, setManualHandle] = useState("@rekancpns");
  const [manualUserId, setManualUserId] = useState("");
  const [manualAccessToken, setManualAccessToken] = useState("");
  const [manualRefreshToken, setManualRefreshToken] = useState("");

  async function handleSeedDemo() {
    setBusy("seed_demo");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "seed_demo" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat akun demo");
      setSuccessMsg(
        data.created > 0
          ? `${data.created} akun demo berhasil dibuat untuk testing Dry-Run.`
          : "Semua akun demo sudah tersedia."
      );
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusy(null);
    }
  }

  async function handleManualConnect(e: React.FormEvent) {
    e.preventDefault();
    setBusy("manual");
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "manual",
          platform: manualPlatform,
          accountName: manualName,
          handle: manualHandle,
          platformUserId: manualUserId,
          accessToken: manualAccessToken,
          refreshToken: manualRefreshToken || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan token manual");
      setSuccessMsg(`Akun ${manualPlatform} (${manualHandle}) berhasil disimpan.`);
      setManualAccessToken("");
      setManualRefreshToken("");
      setManualUserId("");
      setShowManual(false);
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setBusy(null);
    }
  }

  async function handleRefresh(id: string) {
    setBusy(`refresh-${id}`);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/accounts/${id}/refresh`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal refresh token");
      setSuccessMsg("Token berhasil diperbarui.");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal refresh token");
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect(id: string, handle: string) {
    if (!window.confirm(`Putuskan koneksi akun ${handle}?`)) return;
    setBusy(`del-${id}`);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/accounts/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Gagal memutus koneksi");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus akun");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Dry-run helper */}
      {dryRunMode && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-indigo-950">
            <div className="font-semibold">Quick Start Testing (Dry-Run Mode)</div>
            <p className="text-xs text-indigo-800 mt-0.5">
              Belum selesai daftar Meta/X/TikTok Developer App? Buat 4 akun demo dulu biar langsung
              bisa uji alur upload, approval, penjadwalan, dan worker.
            </p>
          </div>
          <button
            type="button"
            disabled={busy === "seed_demo"}
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 shrink-0 self-start sm:self-auto"
          >
            {busy === "seed_demo" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Buat 4 Akun Demo
          </button>
        </div>
      )}

      {/* 4 Platform Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PLATFORMS.map((platform) => {
          const meta = PLATFORM_META[platform];
          const configured = platformConfig[platform];
          const connectedList = accounts.filter((a) => a.platform === platform);

          return (
            <div
              key={platform}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <PlatformBadge platform={platform} />
                  <span
                    className={`text-[11px] font-medium rounded-full px-2 py-0.5 ${
                      configured
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {configured ? "OAuth Siap (.env)" : "Env OAuth Belum Diisi"}
                  </span>
                </div>

                {connectedList.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Belum ada akun {meta.label} terhubung.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {connectedList.map((acc) => (
                      <div
                        key={acc.id}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                            <span className="truncate">{acc.accountName}</span>
                            {acc.isDemoAccount && (
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                                DEMO
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600">{acc.handle}</div>
                          <div className="text-[11px] text-slate-400 mt-1">
                            Token expired: {formatWibDateTime(acc.tokenExpiresAt)}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy === `refresh-${acc.id}`}
                            onClick={() => handleRefresh(acc.id)}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                            title="Refresh Token"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${
                                busy === `refresh-${acc.id}` ? "animate-spin" : ""
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            disabled={busy === `del-${acc.id}`}
                            onClick={() => handleDisconnect(acc.id, acc.handle)}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Putuskan Akun"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-400">
                  Limit: {meta.captionMaxLength} char •{" "}
                  {meta.supportsCarousel ? `Max ${meta.maxImages} gambar` : "Single"}
                </span>
                <a
                  href={`/api/oauth/${platform}/start`}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    configured
                      ? "bg-slate-900 text-white hover:bg-slate-800"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  }`}
                >
                  Hubungkan OAuth <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          );
        })}
      </div>

      {/* Manual Token Entry Section */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-slate-500" />
              Koneksi Token Manual (Opsional / Testing Graph API Explorer)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Semua token akan dienkripsi AES-256-GCM sebelum disimpan ke database lokal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowManual((v) => !v)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {showManual ? "Tutup Form" : "Input Token Manual"}
          </button>
        </div>

        {showManual && (
          <form onSubmit={handleManualConnect} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Platform</label>
              <select
                value={manualPlatform}
                onChange={(e) => setManualPlatform(e.target.value as Platform)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {PLATFORM_META[p].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Platform User / IG Business ID
              </label>
              <input
                required
                type="text"
                value={manualUserId}
                onChange={(e) => setManualUserId(e.target.value)}
                placeholder="Contoh: 17841400000000000"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nama Akun</label>
              <input
                required
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Handle</label>
              <input
                required
                type="text"
                value={manualHandle}
                onChange={(e) => setManualHandle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Access Token</label>
              <input
                required
                type="password"
                value={manualAccessToken}
                onChange={(e) => setManualAccessToken(e.target.value)}
                placeholder="Paste OAuth access token..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Refresh Token (opsional — untuk X & TikTok)
              </label>
              <input
                type="password"
                value={manualRefreshToken}
                onChange={(e) => setManualRefreshToken(e.target.value)}
                placeholder="Paste refresh token jika ada..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy === "manual"}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy === "manual" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan Koneksi Manual
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
