"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertIcon, ClockIcon, HistoryIcon } from "@/components/Icons";

type EventDTO = {
  id: string;
  action: string;
  actor: string;
  vaultId: string | null;
  vaultName: string | null;
  itemId: string | null;
  meta: Record<string, string | number>;
  createdAt: string;
};

const labels: Record<string, string> = {
  "auth.register": "Account created",
  "auth.login": "Signed in",
  "auth.password_rotated": "Master password rotated",
  "vault.created": "Vault created",
  "vault.renamed": "Vault renamed",
  "vault.deleted": "Vault deleted",
  "vault.shared": "Invitation sent",
  "vault.member_revoked": "Access revoked",
  "vault.left": "Left a vault",
  "item.created": "Item added",
  "item.updated": "Item updated",
  "item.deleted": "Item deleted",
  "item.restored": "Version restored",
  "invite.accepted": "Invitation accepted",
  "invite.declined": "Invitation declined",
  "emergency.contact_set": "Emergency contact set",
  "emergency.contact_removed": "Emergency contact removed",
  "emergency.requested": "Emergency access requested",
  "emergency.cancelled": "Emergency request cancelled",
  "emergency.access_claimed": "Emergency access claimed",
};

function tone(action: string): string {
  if (action.includes("deleted") || action.includes("revoked")) return "bg-danger-soft text-danger";
  if (action.includes("shared") || action.includes("emergency")) return "bg-copper-soft text-copper";
  return "bg-brand-soft text-brand-dark";
}

export function ActivityView() {
  const [events, setEvents] = useState<EventDTO[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [action, setAction] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (nextCursor: string | null = null, append = false) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "20" });
      if (nextCursor) params.set("cursor", nextCursor);
      if (action) params.set("action", action);
      const response = await fetch(`/api/activity?${params.toString()}`, { cache: "no-store" });
      const data = (await response.json()) as {
        events?: EventDTO[];
        nextCursor?: string | null;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Could not load activity");
      setEvents((current) => append ? [...current, ...(data.events ?? [])] : (data.events ?? []));
      setCursor(data.nextCursor ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load activity");
    } finally {
      setLoading(false);
    }
  }, [action]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <section className="mx-auto max-w-5xl">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Activity</h1>
      <p className="mt-1 text-sm text-muted">
        Events record actions and identifiers only — never item contents or secrets.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label htmlFor="activity-action" className="text-[12px] font-medium text-muted">Filter</label>
        <select
          id="activity-action"
          className="field max-w-xs"
          value={action}
          onChange={(event) => setAction(event.target.value)}
        >
          <option value="">All events</option>
          {Object.entries(labels).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      {error && (
        <p role="alert" className="mt-4 flex items-center gap-2 rounded-lg bg-danger-soft px-4 py-3 text-[13px] text-danger">
          <AlertIcon className="h-4 w-4" /> {error}
        </p>
      )}

      {loading && events.length === 0 ? (
        <div className="mt-5 space-y-2" aria-label="Loading activity">
          {[1, 2, 3, 4].map((value) => <div key={value} className="h-14 animate-pulse rounded-xl bg-line" />)}
        </div>
      ) : events.length === 0 ? (
        <div className="card mt-5 flex flex-col items-center px-6 py-14 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
            <HistoryIcon />
          </span>
          <h2 className="mt-3 text-[15px] font-semibold">No matching events</h2>
          <p className="mt-1 max-w-sm text-[12px] leading-5 text-muted">
            Try a different filter. New vault and item actions appear here automatically.
          </p>
        </div>
      ) : (
        <div className="card mt-5 divide-y divide-line overflow-hidden">
          {events.map((event) => (
            <div key={event.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${tone(event.action)}`}>
                {labels[event.action] ?? event.action}
              </span>
              <span className="min-w-0 flex-1 text-[12px] text-muted">
                <strong className="text-ink">{event.actor}</strong>
                {event.vaultName ? ` · ${event.vaultName}` : ""}
                {event.meta.role ? ` · ${String(event.meta.role)}` : ""}
                {event.meta.version ? ` · v${String(event.meta.version)}` : ""}
              </span>
              <span className="flex items-center gap-1 text-[11px] text-muted">
                <ClockIcon className="h-3.5 w-3.5" />
                {new Date(event.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}

      {cursor && (
        <div className="mt-4 text-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load(cursor, true)}
            className="btn-quiet"
          >
            {loading ? "Loading…" : "Load older events"}
          </button>
        </div>
      )}
    </section>
  );
}
