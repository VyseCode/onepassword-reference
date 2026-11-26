"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AlertIcon, ChevronIcon, PlusIcon, ShieldIcon, UsersIcon, VaultIcon } from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";
import { generateVaultKey } from "@/lib/crypto/core";

type VaultDTO = {
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
  itemCount: number;
  memberCount: number;
  keyWrap: { iv: string; ciphertext: string } | null;
  createdAt: string;
  updatedAt: string;
};

export function VaultDashboard() {
  const { wrapVaultKey } = useVault();
  const [vaults, setVaults] = useState<VaultDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/vaults?limit=100", { cache: "no-store" });
      const data = (await response.json()) as { vaults?: VaultDTO[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load vaults");
      setVaults(data.vaults ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load vaults");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { bytes } = await generateVaultKey();
      const wrappedKey = await wrapVaultKey(bytes);
      const response = await fetch("/api/vaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, wrappedKey }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not create vault");
      setShowCreate(false);
      setName("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create vault");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-dark">Your workspace</p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-[-0.03em]">Vaults</h1>
          <p className="mt-1 text-sm text-muted">
            Every item is encrypted in this browser before it reaches the server.
          </p>
        </div>
        <button type="button" onClick={() => setShowCreate((value) => !value)} className="btn-primary">
          <PlusIcon className="h-4 w-4" /> New vault
        </button>
      </div>

      {showCreate && (
        <form onSubmit={create} className="card mt-6 flex flex-wrap items-end gap-3 p-5">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="vault-name" className="mb-1.5 block text-[13px] font-medium">Vault name</label>
            <input
              id="vault-name"
              className="field"
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
              placeholder="e.g. Family, Product, Finance"
              autoFocus
            />
          </div>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? "Generating key…" : "Create"}
          </button>
          <button type="button" onClick={() => setShowCreate(false)} className="btn-quiet">Cancel</button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-5 flex items-center gap-2 rounded-lg bg-danger-soft px-4 py-3 text-[13px] text-danger">
          <AlertIcon className="h-4 w-4 shrink-0" /> {error}
          <button type="button" onClick={() => void load()} className="ml-auto font-semibold underline">Retry</button>
        </p>
      )}

      {loading ? (
        <div className="mt-6 grid animate-pulse gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Loading vaults">
          {[1, 2, 3, 4].map((value) => <div key={value} className="h-36 rounded-xl bg-line" />)}
        </div>
      ) : vaults.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center px-6 py-14 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
            <VaultIcon />
          </span>
          <h2 className="mt-4 text-lg font-semibold">No vaults yet</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
            Create a vault to hold your first encrypted item. Its key is generated here and
            wrapped with your account key before the vault is stored.
          </p>
          <button type="button" onClick={() => setShowCreate(true)} className="btn-primary mt-5">
            <PlusIcon className="h-4 w-4" /> Create your first vault
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {vaults.map((vault) => (
            <Link
              key={vault.id}
              href={`/vaults/${vault.id}`}
              className="card group p-5 transition hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
                  {vault.memberCount > 1 ? <UsersIcon /> : <ShieldIcon />}
                </span>
                <span className="rounded-full border border-line bg-surface-alt px-2.5 py-1 text-[11px] font-semibold capitalize text-muted">
                  {vault.role}
                </span>
              </div>
              <h2 className="mt-4 text-[16px] font-semibold tracking-[-0.01em]">{vault.name}</h2>
              <p className="mt-1 text-[12px] text-muted">
                {vault.itemCount} {vault.itemCount === 1 ? "item" : "items"} · {vault.memberCount}{" "}
                {vault.memberCount === 1 ? "member" : "members"}
              </p>
              <p className="mt-5 flex items-center gap-1 text-[12px] font-semibold text-brand-dark">
                Open vault <ChevronIcon className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
              </p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
