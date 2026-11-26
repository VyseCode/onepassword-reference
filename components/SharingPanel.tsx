"use client";

import { useState } from "react";
import { AlertIcon, CheckIcon, CloseIcon, TrashIcon, UsersIcon } from "@/components/Icons";
import { wrapForPublicKey } from "@/lib/crypto/core";

type Member = { id: string; name: string; email: string; role: string };

export function SharingPanel({
  vaultId,
  vaultKeyBytes,
  members,
  onClose,
  onChanged,
}: {
  vaultId: string;
  vaultKeyBytes: Uint8Array<ArrayBuffer>;
  members: Member[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("viewer");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const lookup = await fetch(
        `/api/users/lookup?email=${encodeURIComponent(email)}`,
        { cache: "no-store" },
      );
      const lookupData = (await lookup.json()) as {
        user?: { email: string; publicKey: string };
        error?: string;
      };
      if (!lookup.ok) throw new Error(lookupData.error ?? "Could not find that account");
      if (!lookupData.user) throw new Error("Could not find that account");

      const wrapped = await wrapForPublicKey(vaultKeyBytes, lookupData.user.publicKey);
      const response = await fetch(`/api/vaults/${vaultId}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: lookupData.user.email,
          role,
          iv: wrapped.iv,
          wrappedKey: wrapped.ciphertext,
          ephemeralPublic: wrapped.ephemeralPublic,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not send invitation");
      setNotice(`Invitation sent to ${lookupData.user.email}.`);
      setEmail("");
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send invitation");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(member: Member) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/vaults/${vaultId}/members/${member.id}/revoke`,
        { method: "POST" },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not revoke access");
      setNotice(`${member.name} no longer has access to this vault.`);
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not revoke access");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-line bg-surface-alt p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <UsersIcon className="h-4 w-4 text-brand-dark" /> Share this vault
          </h2>
          <p className="mt-1 text-[12px] leading-5 text-muted">
            The vault key is wrapped for the recipient&apos;s public key. They unwrap it in
            their browser and re-wrap it with their own account key.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close sharing panel" className="rounded-lg p-1.5 text-muted hover:bg-surface">
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>

      {notice && (
        <p role="status" className="mt-3 flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-[12px] text-brand-dark">
          <CheckIcon className="h-3.5 w-3.5" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger">
          <AlertIcon className="h-3.5 w-3.5" /> {error}
        </p>
      )}

      <form onSubmit={invite} className="mt-4 flex flex-wrap items-end gap-2">
        <div className="min-w-[200px] flex-1">
          <label htmlFor="invite-email" className="mb-1 block text-[12px] font-medium">Email address</label>
          <input
            id="invite-email"
            type="email"
            required
            className="field"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="teammate@example.com"
          />
        </div>
        <div>
          <label htmlFor="invite-role" className="mb-1 block text-[12px] font-medium">Role</label>
          <select id="invite-role" className="field" value={role} onChange={(event) => setRole(event.target.value as "editor" | "viewer")}>
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
          </select>
        </div>
        <button type="submit" disabled={busy} className="btn-primary">
          {busy ? "Wrapping key…" : "Invite"}
        </button>
      </form>

      <div className="mt-5 border-t border-line pt-3">
        <p className="text-[12px] font-semibold text-muted">Members</p>
        <div className="mt-2 space-y-1.5">
          {members.map((member) => (
            <div key={member.id} className="flex items-center gap-3 rounded-lg bg-surface px-3 py-2">
              <span className="flex-1 truncate text-[12px]">
                <strong>{member.name}</strong>
                <span className="ml-1.5 text-muted">{member.email}</span>
              </span>
              <span className="text-[11px] font-semibold capitalize text-muted">{member.role}</span>
              {member.role !== "owner" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revoke(member)}
                  aria-label={`Revoke ${member.name}`}
                  className="rounded-lg p-1.5 text-danger hover:bg-danger-soft"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
