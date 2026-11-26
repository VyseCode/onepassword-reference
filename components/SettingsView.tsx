"use client";

import { useState } from "react";
import { AlertIcon, CheckIcon, KeyIcon, RefreshIcon, ShieldIcon } from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";
import {
  estimateStrength,
  rotateAccountCrypto,
  unwrapForAccount,
  wrapForAccount,
  wrapForPublicKey,
} from "@/lib/crypto/core";

type VaultSummary = { id: string; name: string; keyWrap: { iv: string; ciphertext: string } | null };

export function SettingsView() {
  const { session, applyRotation, logout } = useVault();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const strength = estimateStrength(newPassword);

  async function rotate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.accountKey || !session.privateKey) {
      setError("Unlock your vault before rotating the master password");
      return;
    }
    if (newPassword !== confirm) {
      setError("The new passwords do not match");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const rotated = await rotateAccountCrypto(newPassword, session.privateKey);
      const vaultsResponse = await fetch("/api/vaults?limit=100", { cache: "no-store" });
      const vaultsData = (await vaultsResponse.json()) as { vaults?: VaultSummary[]; error?: string };
      if (!vaultsResponse.ok) throw new Error(vaultsData.error ?? "Could not load vault keys");

      const wraps: Array<{ vaultId: string; iv: string; ciphertext: string }> = [];
      for (const vault of vaultsData.vaults ?? []) {
        if (!vault.keyWrap) continue;
        const bytes = await unwrapForAccount(
          session.accountKey,
          vault.keyWrap.iv,
          vault.keyWrap.ciphertext,
        );
        wraps.push({ vaultId: vault.id, ...(await wrapForAccount(rotated.accountKey, bytes)) });
      }

      let escrow: { iv: string; ciphertext: string; ephemeralPublic: string } | undefined;
      const contactResponse = await fetch("/api/emergency/contact", { cache: "no-store" });
      const contactData = (await contactResponse.json()) as {
        contact?: { id: string } | null;
      };
      if (contactResponse.ok && contactData.contact) {
        const lookup = await fetch(
          `/api/users/lookup?userId=${encodeURIComponent(contactData.contact.id)}`,
          { cache: "no-store" },
        );
        const lookupData = (await lookup.json()) as { user?: { publicKey: string } };
        if (lookup.ok && lookupData.user) {
          const accountKeyBytes = new Uint8Array(
            await crypto.subtle.exportKey("raw", rotated.accountKey),
          );
          const wrapped = await wrapForPublicKey(accountKeyBytes, lookupData.user.publicKey);
          escrow = { iv: wrapped.iv, ciphertext: wrapped.ciphertext, ephemeralPublic: wrapped.ephemeralPublic };
        }
      }

      const response = await fetch("/api/auth/rotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          keyMaterial: rotated.bundle,
          wraps,
          ...(escrow ? { escrow } : {}),
        }),
      });
      const data = (await response.json()) as { error?: string; rewrappedVaults?: number };
      if (!response.ok) throw new Error(data.error ?? "Could not rotate keys");

      applyRotation(rotated.bundle, rotated.accountKey);
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      setNotice(
        `Master password changed. ${data.rewrappedVaults ?? 0} vault key wraps were re-encrypted with a fresh account key.`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not rotate keys");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-4xl">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Settings</h1>
      <p className="mt-1 text-sm text-muted">Account details and master password management.</p>

      <div className="card mt-6 p-6">
        <h2 className="text-[15px] font-semibold">Account</h2>
        <dl className="mt-4 divide-y divide-line border-t border-line text-[13px]">
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Name</dt>
            <dd className="font-medium">{session?.user.name ?? ""}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Email</dt>
            <dd className="font-medium">{session?.user.email ?? ""}</dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Key derivation</dt>
            <dd className="font-mono text-[12px]">
              PBKDF2-SHA256 · {session?.keyMaterial.iterations.toLocaleString() ?? "—"} rounds
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-3">
            <dt className="text-muted">Encryption</dt>
            <dd className="font-mono text-[12px]">AES-256-GCM · ECDH P-256</dd>
          </div>
        </dl>
      </div>

      <div className="card mt-4 p-6">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <RefreshIcon className="h-4 w-4 text-brand-dark" /> Rotate master password
        </h2>
        <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-muted">
          A fresh account key is derived and every vault key wrap held by your account is
          re-encrypted for it. Item ciphertext does not change because vault keys stay the same.
        </p>

        {notice && (
          <p role="status" className="mt-4 flex items-start gap-2 rounded-lg bg-brand-soft px-3 py-2.5 text-[12px] leading-5 text-brand-dark">
            <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-4 flex items-start gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-[12px] leading-5 text-danger">
            <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
          </p>
        )}

        <form onSubmit={rotate} className="mt-5 max-w-md space-y-4">
          <div>
            <label htmlFor="current-password" className="mb-1.5 block text-[13px] font-medium">Current master password</label>
            <input id="current-password" type="password" required className="field" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </div>
          <div>
            <label htmlFor="new-password" className="mb-1.5 block text-[13px] font-medium">New master password</label>
            <input id="new-password" type="password" required minLength={8} className="field" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
            {newPassword && (
              <p className="mt-1.5 text-[11px] text-muted">
                {strength.label} · about {strength.bits} bits of entropy
              </p>
            )}
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-1.5 block text-[13px] font-medium">Confirm new password</label>
            <input id="confirm-password" type="password" required minLength={8} className="field" autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
          </div>
          <button type="submit" disabled={busy} className="btn-primary">
            <KeyIcon className="h-4 w-4" /> {busy ? "Re-encrypting keys…" : "Rotate password"}
          </button>
        </form>
      </div>

      <div className="card mt-4 flex flex-wrap items-center gap-4 p-6">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-alt text-muted">
          <ShieldIcon />
        </span>
        <div className="flex-1">
          <p className="text-[13px] font-semibold">End this session</p>
          <p className="text-[12px] text-muted">Locks your keys immediately and clears the sign-in cookie.</p>
        </div>
        <button type="button" onClick={() => void logout()} className="btn-quiet">Sign out</button>
      </div>
    </section>
  );
}
