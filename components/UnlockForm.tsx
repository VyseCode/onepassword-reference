"use client";

import Link from "next/link";
import { useState } from "react";
import { Brand } from "@/components/Brand";
import { AlertIcon, KeyIcon } from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";

export function UnlockForm({ embedded = false }: { embedded?: boolean }) {
  const { unlock, user } = useVault();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await unlock(password);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to unlock");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={embedded ? "mx-auto w-full max-w-md" : "flex min-h-screen flex-col bg-canvas"}>
      {!embedded && (
        <header className="flex items-center px-5 py-5 sm:px-9">
          <Brand />
        </header>
      )}
      <div className={embedded ? "" : "flex flex-1 items-center justify-center px-4 pb-16"}>
        <section className="card w-full p-7 shadow-[0_10px_40px_-24px_rgba(29,41,51,0.35)]">
          <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
            <KeyIcon />
          </span>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Unlock your vault</h1>
          <p className="mb-6 mt-1.5 text-sm leading-6 text-muted">
            Keys live in memory only. Re-enter the master password for{" "}
            <strong className="text-ink">{user?.email ?? "your account"}</strong> to derive them again.
          </p>
          <form onSubmit={submit} className="space-y-4">
            <div>
              <label htmlFor="unlock-password" className="mb-1.5 block text-[13px] font-medium">
                Master password
              </label>
              <input
                id="unlock-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="field"
              />
            </div>
            {error && (
              <p role="alert" className="flex gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
                <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </p>
            )}
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? "Deriving keys…" : "Unlock"}
            </button>
          </form>
          <p className="mt-5 text-center text-xs text-muted">
            Need help? <Link href="/emergency" className="font-semibold text-brand-dark hover:underline">Emergency access</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
