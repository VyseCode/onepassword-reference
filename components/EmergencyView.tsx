"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  KeyIcon,
  ShieldIcon,
  UsersIcon,
} from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";
import {
  importRawKey,
  unwrapForAccount,
  unwrapFromEphemeral,
  wrapForPublicKey,
} from "@/lib/crypto/core";

type Contact = { id: string; name: string; email: string; createdAt: string };
type EmergencyRequest = {
  id: string;
  direction: "incoming" | "outgoing";
  status: "pending" | "available" | "cancelled" | "completed";
  holdUntil: string;
  createdAt: string;
  otherParty: { id: string; name: string; email: string };
};
type Claimed = {
  owner: { id: string; name: string; email: string };
  escrow: { userId: string; iv: string; wrappedKey: string; ephemeralPublic: string };
  vaults: Array<{ id: string; name: string; keyWrap: { iv: string; ciphertext: string } | null }>;
};

export function EmergencyView() {
  const { session } = useVault();
  const [contact, setContact] = useState<Contact | null>(null);
  const [requests, setRequests] = useState<EmergencyRequest[]>([]);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [now, setNow] = useState(0);
  const [recovered, setRecovered] = useState<string[] | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const kickoff = setTimeout(() => setNow(Date.now()), 0);
    return () => {
      clearInterval(timer);
      clearTimeout(kickoff);
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [contactResponse, requestsResponse] = await Promise.all([
        fetch("/api/emergency/contact", { cache: "no-store" }),
        fetch("/api/emergency/requests?limit=100", { cache: "no-store" }),
      ]);
      const contactData = (await contactResponse.json()) as { contact?: Contact | null; error?: string };
      const requestsData = (await requestsResponse.json()) as {
        requests?: EmergencyRequest[];
        error?: string;
      };
      if (!contactResponse.ok || !requestsResponse.ok) {
        throw new Error(contactData.error ?? requestsData.error ?? "Could not load emergency access");
      }
      setContact(contactData.contact ?? null);
      setRequests(requestsData.requests ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load emergency access");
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

  async function setContactAction(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.accountKey) {
      setError("Unlock your vault before setting an emergency contact");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const lookup = await fetch(`/api/users/lookup?email=${encodeURIComponent(email)}`, {
        cache: "no-store",
      });
      const found = (await lookup.json()) as { user?: { publicKey: string; email: string }; error?: string };
      if (!lookup.ok || !found.user) throw new Error(found.error ?? "No account was found");
      const accountKeyBytes = new Uint8Array(
        await crypto.subtle.exportKey("raw", session.accountKey),
      );
      const wrapped = await wrapForPublicKey(accountKeyBytes, found.user.publicKey);
      const response = await fetch("/api/emergency/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: found.user.email,
          iv: wrapped.iv,
          wrappedKey: wrapped.ciphertext,
          ephemeralPublic: wrapped.ephemeralPublic,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not set contact");
      setNotice("Emergency contact saved. Your account key is wrapped for their public key.");
      setEmail("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not set contact");
    } finally {
      setBusy(false);
    }
  }

  async function removeContact() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/emergency/contact", { method: "DELETE" });
      if (!response.ok) throw new Error("Could not remove contact");
      setNotice("Emergency contact removed and escrow discarded.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove contact");
    } finally {
      setBusy(false);
    }
  }

  async function requestAccess() {
    if (!contact) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/emergency/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: contact.email }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not request access");
      setNotice("Request created. Your contact can claim after the hold period.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not request access");
    } finally {
      setBusy(false);
    }
  }

  async function cancel(request: EmergencyRequest) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/emergency/requests/${request.id}/cancel`, {
        method: "POST",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not cancel request");
      setNotice("Emergency request cancelled.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel request");
    } finally {
      setBusy(false);
    }
  }

  async function claim(request: EmergencyRequest) {
    if (!session?.privateKey) {
      setError("Unlock your vault before claiming emergency access");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/emergency/requests/${request.id}/claim`, {
        method: "POST",
      });
      const data = (await response.json()) as Claimed & { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not claim access");
      const accountKey = await importRawKey(
        new Uint8Array(
          await unwrapFromEphemeral(
            session.privateKey,
            data.escrow.ephemeralPublic,
            data.escrow.iv,
            data.escrow.wrappedKey,
          ),
        ),
      );
      const names: string[] = [];
      for (const vault of data.vaults) {
        if (!vault.keyWrap) continue;
        try {
          await unwrapForAccount(accountKey, vault.keyWrap.iv, vault.keyWrap.ciphertext);
          names.push(vault.name);
        } catch {
          setError(`The escrow key could not unlock “${vault.name}”.`);
        }
      }
      setRecovered(names);
      setNotice(`Emergency access claimed for ${data.owner.name}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not claim access");
    } finally {
      setBusy(false);
    }
  }

  function remaining(iso: string): string {
    const seconds = Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 1000));
    if (seconds === 0) return "Available now";
    if (seconds < 60) return `${seconds}s remaining`;
    return `${Math.ceil(seconds / 60)}m remaining`;
  }

  return (
    <section className="mx-auto max-w-5xl">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Emergency access</h1>
      <p className="mt-1 text-sm text-muted">
        Choose a contact who can recover your vault keys if you cannot sign in.
      </p>
      <p className="mt-4 flex items-start gap-2 rounded-lg border border-line bg-copper-soft px-4 py-3 text-[12px] leading-5 text-copper">
        <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0" />
        Simulation boundary: escrow is a single locally stored wrapped key and the hold period is
        enforced by this app. No email, notary or third-party service is contacted.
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
        <div className="mt-5 space-y-3" aria-label="Loading emergency access">
          {[1, 2].map((value) => <div key={value} className="h-32 animate-pulse rounded-xl bg-line" />)}
        </div>
      ) : (
        <>
          <div className="card mt-6 p-6">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold">
              <UsersIcon className="h-4 w-4 text-brand-dark" /> Your contact
            </h2>
            {contact ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink text-[12px] font-semibold text-white">
                  {contact.name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold">{contact.name}</span>
                  <span className="block truncate text-[12px] text-muted">{contact.email}</span>
                </span>
                <button type="button" disabled={busy} onClick={() => void requestAccess()} className="btn-primary text-[12px]">
                  <ClockIcon className="h-4 w-4" /> Request access
                </button>
                <button type="button" disabled={busy} onClick={() => void removeContact()} className="btn-quiet text-[12px]">
                  Remove
                </button>
              </div>
            ) : (
              <form onSubmit={setContactAction} className="mt-4 flex flex-wrap items-end gap-2">
                <div className="min-w-[220px] flex-1">
                  <label htmlFor="emergency-email" className="mb-1 block text-[12px] font-medium">
                    Contact email
                  </label>
                  <input
                    id="emergency-email"
                    type="email"
                    required
                    className="field"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="trusted@example.com"
                  />
                </div>
                <button type="submit" disabled={busy} className="btn-primary">
                  <KeyIcon className="h-4 w-4" /> Save contact
                </button>
              </form>
            )}
          </div>

          <div className="mt-7">
            <h2 className="text-[13px] font-semibold uppercase tracking-[0.12em] text-muted">Requests</h2>
            <div className="mt-3 space-y-2">
              {requests.length === 0 ? (
                <div className="card px-5 py-10 text-center text-[13px] text-muted">
                  No emergency requests yet. Requests and their hold periods appear here.
                </div>
              ) : (
                requests.map((request) => (
                  <div key={request.id} className="card flex flex-wrap items-center gap-3 p-4">
                    <span className="flex-1">
                      <span className="block text-[13px] font-semibold">
                        {request.direction === "incoming" ? "From " : "To "}
                        {request.otherParty.name}
                      </span>
                      <span className="block text-[11px] text-muted">
                        {request.otherParty.email} · {new Date(request.createdAt).toLocaleDateString()}
                      </span>
                    </span>
                    <span className="rounded-full bg-surface-alt px-2.5 py-1 text-[11px] font-semibold capitalize text-muted">
                      {request.status}
                    </span>
                    {request.status === "pending" && (
                      <span className="text-[11px] text-copper">{remaining(request.holdUntil)}</span>
                    )}
                    {request.direction === "outgoing" && request.status === "pending" && (
                      <button type="button" disabled={busy} onClick={() => void cancel(request)} className="btn-quiet text-[12px]">
                        Cancel
                      </button>
                    )}
                    {request.direction === "incoming" &&
                      (request.status === "available" ||
                        (request.status === "pending" && now >= new Date(request.holdUntil).getTime())) && (
                        <button type="button" disabled={busy} onClick={() => void claim(request)} className="btn-primary text-[12px]">
                          Claim access
                        </button>
                      )}
                  </div>
                ))
              )}
            </div>
          </div>

          {recovered && (
            <div className="card mt-4 p-6">
              <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                <KeyIcon className="h-4 w-4 text-brand-dark" /> Recovered vault keys
              </h2>
              {recovered.length === 0 ? (
                <p className="mt-2 text-[13px] text-muted">No vault keys were available for this account.</p>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {recovered.map((name) => (
                    <li key={name} className="flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-[12px] text-brand-dark">
                      <CheckIcon className="h-3.5 w-3.5" /> {name} — key unwrapped in this browser
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
