"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertIcon,
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  UsersIcon,
} from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";
import { unwrapFromEphemeral } from "@/lib/crypto/core";

type InviteDTO = {
  id: string;
  vaultId: string;
  vaultName: string;
  role: "editor" | "viewer";
  status: "pending" | "accepted" | "declined" | "revoked";
  direction: "incoming" | "outgoing";
  wrappedKey: { iv: string; ciphertext: string; ephemeralPublic: string } | null;
  createdAt: string;
};

export function InvitesView() {
  const { session, wrapVaultKey } = useVault();
  const [invites, setInvites] = useState<InviteDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/invites?limit=100", { cache: "no-store" });
      const data = (await response.json()) as { invites?: InviteDTO[]; error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not load invitations");
      setInvites(data.invites ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load invitations");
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

  async function respond(invite: InviteDTO, action: "accept" | "decline") {
    setBusyId(invite.id);
    setError("");
    try {
      let body: Record<string, string> = {};
      if (action === "accept") {
        if (!session?.privateKey || !invite.wrappedKey) {
          throw new Error("Unlock your vault before accepting an invitation");
        }
        const bytes = await unwrapFromEphemeral(
          session.privateKey,
          invite.wrappedKey.ephemeralPublic,
          invite.wrappedKey.iv,
          invite.wrappedKey.ciphertext,
        );
        const wrap = await wrapVaultKey(bytes);
        body = { iv: wrap.iv, ciphertext: wrap.ciphertext };
      }
      const response = await fetch(`/api/invites/${invite.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json()) as { error?: string; vaultId?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not update invitation");
      setNotice(
        action === "accept"
          ? `You now have ${invite.role} access to ${invite.vaultName}.`
          : `Declined the invitation to ${invite.vaultName}.`,
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update invitation");
    } finally {
      setBusyId("");
    }
  }

  const incoming = invites.filter((invite) => invite.direction === "incoming");
  const outgoing = invites.filter((invite) => invite.direction === "outgoing");
  const pending = incoming.filter((invite) => invite.status === "pending");

  return (
    <section className="mx-auto max-w-5xl">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Sharing</h1>
      <p className="mt-1 text-sm text-muted">
        Vault keys are wrapped for each member. The server stores only wrapped ciphertext.
      </p>

      {notice && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-lg bg-brand-soft px-4 py-2.5 text-[13px] text-brand-dark">
          <CheckIcon className="h-4 w-4" /> {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-lg bg-danger-soft px-4 py-3 text-[13px] text-danger">
          <AlertIcon className="h-4 w-4 shrink-0" /> {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 space-y-3" aria-label="Loading invitations">
          {[1, 2, 3].map((value) => <div key={value} className="h-20 animate-pulse rounded-xl bg-line" />)}
        </div>
      ) : (
        <>
          <div className="mt-7">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">
              Invitations for you {pending.length > 0 && `(${pending.length} pending)`}
            </h2>
            <div className="mt-3 space-y-2">
              {incoming.length === 0 ? (
                <div className="card flex flex-col items-center px-6 py-10 text-center">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
                    <UsersIcon />
                  </span>
                  <p className="mt-3 text-[13px] font-semibold">No invitations right now</p>
                  <p className="mt-1 max-w-sm text-[12px] leading-5 text-muted">
                    When someone shares a vault with you, it appears here. Accepting wraps
                    the vault key with your own account key in this browser.
                  </p>
                </div>
              ) : (
                incoming.map((invite) => (
                  <div key={invite.id} className="card flex flex-wrap items-center gap-3 p-4">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-alt text-brand-dark">
                      <UsersIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-[180px] flex-1">
                      <p className="text-[13px] font-semibold">{invite.vaultName}</p>
                      <p className="text-[11px] text-muted">
                        {invite.role} access · {new Date(invite.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <span className="rounded-full bg-surface-alt px-2.5 py-1 text-[11px] font-semibold capitalize text-muted">
                      {invite.status}
                    </span>
                    {invite.status === "pending" && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === invite.id}
                          onClick={() => void respond(invite, "accept")}
                          className="btn-primary px-3 py-1.5 text-[12px]"
                        >
                          <CheckIcon className="h-3.5 w-3.5" /> Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyId === invite.id}
                          onClick={() => void respond(invite, "decline")}
                          className="btn-quiet px-3 py-1.5 text-[12px]"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-8">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Sent by you</h2>
            <div className="mt-3 space-y-2">
              {outgoing.length === 0 ? (
                <div className="card px-5 py-8 text-center text-[13px] text-muted">
                  Open a vault you own and choose Share to invite someone.
                  <Link href="/vaults" className="ml-1 inline-flex items-center font-semibold text-brand-dark hover:underline">
                    Go to vaults <ChevronIcon className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ) : (
                outgoing.map((invite) => (
                  <div key={invite.id} className="card flex items-center gap-3 p-4">
                    <ClockIcon className="h-4 w-4 text-muted" />
                    <span className="flex-1 text-[13px] font-medium">{invite.vaultName}</span>
                    <span className="text-[11px] capitalize text-muted">{invite.role}</span>
                    <span className="rounded-full bg-surface-alt px-2.5 py-1 text-[11px] font-semibold capitalize text-muted">
                      {invite.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
