"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertIcon,
  CardIcon,
  CheckIcon,
  ChevronIcon,
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  HistoryIcon,
  KeyIcon,
  NoteIcon,
  PlusIcon,
  SearchIcon,
  ShieldIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";
import { SharingPanel } from "@/components/SharingPanel";
import {
  MAX_NOTE_CHARS,
  type ItemPayload,
} from "@/lib/crypto/core";

type ItemType = "login" | "note" | "card";
type Wrapped = { iv: string; ciphertext: string };
type ItemDTO = {
  id: string;
  type: ItemType;
  iv: string;
  ciphertext: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};
type DecryptedItem = ItemDTO & { payload: ItemPayload | null; decryptError?: string };
type VaultDTO = {
  id: string;
  name: string;
  role: "owner" | "editor" | "viewer";
  members: Array<{ id: string; name: string; email: string; role: string }>;
  keyWrap: Wrapped | null;
};
type Draft = { id?: string; version?: number; type: ItemType; title: string; fields: Record<string, string> };
type VersionDTO = {
  id: string;
  version: number;
  iv: string;
  ciphertext: string;
  changedBy: string;
  createdAt: string;
};

const fieldDefs: Record<ItemType, Array<{ key: string; label: string; secret?: boolean; textarea?: boolean }>> = {
  login: [
    { key: "username", label: "Username" },
    { key: "password", label: "Password", secret: true },
    { key: "url", label: "Website" },
    { key: "notes", label: "Notes", textarea: true },
  ],
  note: [{ key: "notes", label: "Note", textarea: true }],
  card: [
    { key: "cardholder", label: "Cardholder" },
    { key: "number", label: "Card number", secret: true },
    { key: "expiry", label: "Expiry" },
    { key: "cvv", label: "CVV", secret: true },
    { key: "notes", label: "Notes", textarea: true },
  ],
};

const typeIcons = { login: KeyIcon, note: NoteIcon, card: CardIcon };

function emptyFields(type: ItemType): Record<string, string> {
  return Object.fromEntries(fieldDefs[type].map((field) => [field.key, ""]));
}

export function VaultView({ vaultId }: { vaultId: string }) {
  const { unwrapVaultKey, encryptItem, decryptItem } = useVault();
  const vaultKey = useRef<CryptoKey | null>(null);
  const [vaultKeyBytes, setVaultKeyBytes] = useState<Uint8Array<ArrayBuffer> | null>(null);
  const [vault, setVault] = useState<VaultDTO | null>(null);
  const [items, setItems] = useState<DecryptedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<ItemType | "all">("all");
  const [selected, setSelected] = useState<DecryptedItem | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [versions, setVersions] = useState<VersionDTO[]>([]);
  const [showVersions, setShowVersions] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  const canWrite = vault?.role === "owner" || vault?.role === "editor";

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const vaultResponse = await fetch(`/api/vaults/${vaultId}`, { cache: "no-store" });
      const vaultData = (await vaultResponse.json()) as { vault?: VaultDTO; error?: string };
      if (!vaultResponse.ok) throw new Error(vaultData.error ?? "Could not open vault");
      if (!vaultData.vault) throw new Error("Vault not found");
      setVault(vaultData.vault);

      if (!vaultData.vault.keyWrap) throw new Error("No encrypted key is available for you in this vault");
      try {
        const unwrapped = await unwrapVaultKey(vaultData.vault.keyWrap);
        vaultKey.current = unwrapped.key;
        setVaultKeyBytes(unwrapped.bytes as Uint8Array<ArrayBuffer>);
      } catch {
        throw new Error("This vault key could not be unwrapped. It may belong to a different account or be damaged.");
      }

      const itemsResponse = await fetch(`/api/vaults/${vaultId}/items?limit=100`, {
        cache: "no-store",
      });
      const itemsData = (await itemsResponse.json()) as { items?: ItemDTO[]; error?: string };
      if (!itemsResponse.ok) throw new Error(itemsData.error ?? "Could not load items");

      const decrypted = await Promise.all(
        (itemsData.items ?? []).map(async (item): Promise<DecryptedItem> => {
          try {
            const payload = await decryptItem(vaultKey.current as CryptoKey, {
              iv: item.iv,
              ciphertext: item.ciphertext,
            });
            return { ...item, payload };
          } catch {
            return { ...item, payload: null, decryptError: "Integrity check failed — this item could not be decrypted" };
          }
        }),
      );
      setItems(decrypted);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open vault");
    } finally {
      setLoading(false);
    }
  }, [vaultId, unwrapVaultKey, decryptItem]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== "all" && item.type !== typeFilter) return false;
      if (!term) return true;
      if (item.payload?.title.toLowerCase().includes(term)) return true;
      return Object.values(item.payload?.fields ?? {}).some((value) =>
        value.toLowerCase().includes(term),
      );
    });
  }, [items, query, typeFilter]);

  function openNew(type: ItemType = "login") {
    setDraft({ type, title: "", fields: emptyFields(type) });
    setSelected(null);
    setShowVersions(false);
    setNotice("");
  }

  function openEdit(item: DecryptedItem) {
    if (!item.payload) return;
    setDraft({
      id: item.id,
      version: item.version,
      type: item.type,
      title: item.payload.title,
      fields: { ...item.payload.fields },
    });
    setShowVersions(false);
    setNotice("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!vaultKey.current || !draft) return;
    setSaving(true);
    setError("");
    try {
      if (draft.fields.notes && draft.fields.notes.length > MAX_NOTE_CHARS) {
        throw new Error(`Notes are limited to ${MAX_NOTE_CHARS.toLocaleString()} characters`);
      }
      const encrypted = await encryptItem(vaultKey.current, {
        title: draft.title,
        fields: draft.fields,
      });
      const editing = Boolean(draft.id);
      const response = await fetch(
        editing ? `/api/items/${draft.id}` : `/api/vaults/${vaultId}/items`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            editing
              ? { ...encrypted, expectedVersion: draft.version }
              : { type: draft.type, ...encrypted },
          ),
        },
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Could not save item");
      setDraft(null);
      setNotice(editing ? "Item updated with a new version." : "Item encrypted and saved.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save item");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: DecryptedItem) {
    if (!window.confirm(`Delete “${item.payload?.title ?? "this item"}”? This cannot be undone.`)) return;
    setError("");
    const response = await fetch(`/api/items/${item.id}`, { method: "DELETE" });
    if (!response.ok) {
      const data = (await response.json()) as { error?: string };
      setError(data.error ?? "Could not delete item");
      return;
    }
    setSelected(null);
    setNotice("Item deleted.");
    await load();
  }

  async function showHistory(item: DecryptedItem) {
    setShowVersions(true);
    setError("");
    const response = await fetch(`/api/items/${item.id}/versions?limit=50`);
    const data = (await response.json()) as { versions?: VersionDTO[]; error?: string };
    if (!response.ok) {
      setError(data.error ?? "Could not load history");
      return;
    }
    setVersions(data.versions ?? []);
  }

  async function restore(version: number, item: DecryptedItem) {
    setError("");
    const response = await fetch(`/api/items/${item.id}/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error ?? "Could not restore version");
      return;
    }
    setNotice(`Version ${version} restored as the new current version.`);
    setShowVersions(false);
    setSelected(null);
    await load();
  }

  async function copy(value: string, key: string) {
    await navigator.clipboard.writeText(value);
    setRevealed((current) => new Set(current).add(key));
    setNotice("Copied to clipboard.");
    setTimeout(() => setNotice(""), 2500);
  }

  function toggleReveal(key: string) {
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <section className="mx-auto max-w-6xl">
      <Link href="/vaults" className="mb-3 inline-flex items-center gap-1 text-[12px] font-medium text-muted hover:text-ink">
        <ChevronIcon className="h-3.5 w-3.5 rotate-180" /> All vaults
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{vault?.name ?? "Vault"}</h1>
          <p className="mt-1 text-sm text-muted">
            {vault?.members.length ?? 0} members · items decrypt only in this browser
          </p>
        </div>
        <div className="flex gap-2">
          {vault?.role === "owner" && (
            <button
              type="button"
              onClick={() => setShowShare((value) => !value)}
              className="btn-quiet"
            >
              <UsersIcon className="h-4 w-4" /> Share
            </button>
          )}
          {canWrite && (
            <button type="button" onClick={() => openNew()} className="btn-primary">
              <PlusIcon className="h-4 w-4" /> New item
            </button>
          )}
        </div>
      </div>

      {showShare && vault && vaultKeyBytes && (
        <SharingPanel
          vaultId={vaultId}
          vaultKeyBytes={vaultKeyBytes}
          members={vault.members}
          onClose={() => setShowShare(false)}
          onChanged={() => void load()}
        />
      )}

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
        <div className="mt-6 grid animate-pulse gap-4 lg:grid-cols-[300px_1fr]" aria-label="Loading vault">
          <div className="h-80 rounded-xl bg-line" />
          <div className="h-80 rounded-xl bg-line" />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-[320px_1fr]">
          <div className="card overflow-hidden">
            <div className="border-b border-line p-3">
              <label htmlFor="item-search" className="sr-only">Search decrypted items</label>
              <div className="flex items-center gap-2 rounded-lg bg-surface-alt px-3">
                <SearchIcon className="h-4 w-4 text-muted" />
                <input
                  id="item-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search items…"
                  className="w-full bg-transparent py-2.5 text-[13px] outline-none"
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Filter by item type">
                {(["all", "login", "note", "card"] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setTypeFilter(type)}
                    aria-pressed={typeFilter === type}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${
                      typeFilter === type ? "bg-brand text-white" : "bg-surface-alt text-muted"
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[560px] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-surface-alt text-muted">
                    <SearchIcon />
                  </span>
                  <p className="mt-3 text-[13px] font-semibold">
                    {items.length === 0 ? "This vault is empty" : "No matching items"}
                  </p>
                  <p className="mt-1 text-[12px] leading-5 text-muted">
                    {items.length === 0
                      ? "Add a login, note or card to start filling this vault."
                      : "Try a different word or clear the type filter."}
                  </p>
                  {items.length === 0 && canWrite && (
                    <button type="button" onClick={() => openNew()} className="btn-quiet mt-4 text-[12px]">
                      <PlusIcon className="h-3.5 w-3.5" /> Add first item
                    </button>
                  )}
                </div>
              ) : (
                filtered.map((item) => {
                  const Icon = typeIcons[item.type];
                  const active = selected?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelected(item);
                        setDraft(null);
                        setShowVersions(false);
                        setRevealed(new Set());
                      }}
                      className={`mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                        active ? "bg-brand-soft" : "hover:bg-surface-alt"
                      }`}
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-alt text-brand-dark">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">
                          {item.payload?.title ?? "Unreadable item"}
                        </span>
                        <span className="block truncate text-[11px] capitalize text-muted">
                          {item.type} · v{item.version}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="card min-h-[420px] p-6">
            {draft ? (
              <form onSubmit={save} className="max-w-xl">
                <h2 className="text-lg font-semibold">{draft.id ? "Edit item" : "New item"}</h2>
                <p className="mb-5 mt-1 text-[13px] text-muted">
                  The contents are encrypted with this vault&apos;s key before saving.
                </p>
                {!draft.id && (
                  <div className="mb-4">
                    <label htmlFor="item-type" className="mb-1.5 block text-[13px] font-medium">Item type</label>
                    <select
                      id="item-type"
                      className="field"
                      value={draft.type}
                      onChange={(event) => {
                        const type = event.target.value as ItemType;
                        setDraft({ type, title: draft.title, fields: emptyFields(type) });
                      }}
                    >
                      <option value="login">Login</option>
                      <option value="note">Secure note</option>
                      <option value="card">Credit card</option>
                    </select>
                  </div>
                )}
                <div className="mb-4">
                  <label htmlFor="item-title" className="mb-1.5 block text-[13px] font-medium">Title</label>
                  <input
                    id="item-title"
                    className="field"
                    value={draft.title}
                    maxLength={120}
                    required
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                    placeholder="e.g. GitHub account"
                  />
                </div>
                {fieldDefs[draft.type].map((field) => (
                  <div key={field.key} className="mb-4">
                    <label htmlFor={`field-${field.key}`} className="mb-1.5 block text-[13px] font-medium">
                      {field.label}
                    </label>
                    {field.textarea ? (
                      <textarea
                        id={`field-${field.key}`}
                        className="field min-h-28 resize-y"
                        maxLength={MAX_NOTE_CHARS}
                        value={draft.fields[field.key] ?? ""}
                        onChange={(event) =>
                          setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })
                        }
                      />
                    ) : (
                      <input
                        id={`field-${field.key}`}
                        className={`field ${field.secret ? "font-mono text-[13px]" : ""}`}
                        value={draft.fields[field.key] ?? ""}
                        maxLength={200}
                        onChange={(event) =>
                          setDraft({ ...draft, fields: { ...draft.fields, [field.key]: event.target.value } })
                        }
                      />
                    )}
                    {field.key === "notes" && (
                      <p className="mt-1 text-[11px] text-muted">
                        {(draft.fields.notes ?? "").length.toLocaleString()} / {MAX_NOTE_CHARS.toLocaleString()} characters
                      </p>
                    )}
                  </div>
                ))}
                <div className="flex gap-2">
                  <button type="submit" disabled={saving} className="btn-primary">
                    {saving ? "Encrypting…" : "Save item"}
                  </button>
                  <button type="button" onClick={() => setDraft(null)} className="btn-quiet">Cancel</button>
                </div>
              </form>
            ) : selected ? (
              <div>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold capitalize text-brand-dark">
                      {selected.type}
                    </span>
                    <h2 className="mt-3 text-xl font-semibold tracking-[-0.02em]">
                      {selected.payload?.title ?? "Unreadable item"}
                    </h2>
                    <p className="mt-1 text-[12px] text-muted">
                      Version {selected.version} · updated {new Date(selected.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  {canWrite && (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => openEdit(selected)} className="btn-quiet px-3 py-1.5 text-[12px]">Edit</button>
                      <button type="button" onClick={() => void remove(selected)} className="btn-quiet px-3 py-1.5 text-[12px] text-danger">
                        <TrashIcon className="h-4 w-4" /> Delete
                      </button>
                    </div>
                  )}
                </div>

                {selected.payload ? (
                  <dl className="mt-6 divide-y divide-line border-t border-line">
                    {fieldDefs[selected.type].map((field) => {
                      const value = selected.payload?.fields[field.key] ?? "";
                      if (!value) return null;
                      const key = `${selected.id}-${field.key}`;
                      const visible = revealed.has(key);
                      return (
                        <div key={field.key} className="grid gap-2 py-3 sm:grid-cols-[150px_1fr]">
                          <dt className="text-[12px] font-semibold text-muted">{field.label}</dt>
                          <dd className="flex items-start gap-2">
                            <span className={`min-w-0 flex-1 break-all text-[13px] ${field.secret && !visible ? "font-mono tracking-widest" : ""}`}>
                              {field.secret && !visible ? "••••••••••••" : value}
                            </span>
                            {field.secret && (
                              <button
                                type="button"
                                onClick={() => toggleReveal(key)}
                                aria-label={visible ? `Hide ${field.label}` : `Reveal ${field.label}`}
                                className="rounded-lg p-1.5 text-muted hover:bg-surface-alt"
                              >
                                {visible ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void copy(value, key)}
                              aria-label={`Copy ${field.label}`}
                              className="rounded-lg p-1.5 text-muted hover:bg-surface-alt"
                            >
                              <CopyIcon className="h-4 w-4" />
                            </button>
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : (
                  <p role="alert" className="mt-6 rounded-lg bg-danger-soft px-4 py-3 text-[13px] text-danger">
                    <AlertIcon className="mr-2 inline h-4 w-4" />
                    {selected.decryptError}
                  </p>
                )}

                <div className="mt-6 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={() => void showHistory(selected)}
                    className="btn-quiet text-[12px]"
                  >
                    <HistoryIcon className="h-4 w-4" /> Version history
                  </button>
                  {showVersions && (
                    <div className="mt-3 space-y-2">
                      {versions.length === 0 ? (
                        <p className="text-[12px] text-muted">No earlier versions have been recorded.</p>
                      ) : (
                        versions.map((version) => (
                          <div key={version.id} className="flex items-center gap-3 rounded-lg bg-surface-alt px-3 py-2">
                            <span className="text-[12px] font-semibold">v{version.version}</span>
                            <span className="flex-1 text-[11px] text-muted">
                              {new Date(version.createdAt).toLocaleString()}
                            </span>
                            {canWrite && (
                              <button
                                type="button"
                                onClick={() => void restore(version.version, selected)}
                                className="text-[11px] font-semibold text-brand-dark hover:underline"
                              >
                                Restore
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
                  <ShieldIcon />
                </span>
                <h2 className="mt-4 text-lg font-semibold">Select an item</h2>
                <p className="mt-2 max-w-sm text-[13px] leading-6 text-muted">
                  Choose an item on the left to reveal it here. Nothing is decrypted until
                  you open this vault with your master password.
                </p>
                {vault && vault.members.length > 1 && (
                  <p className="mt-4 flex items-center gap-2 text-[12px] text-muted">
                    <UsersIcon className="h-4 w-4" /> Shared with {vault.members.length - 1} other member(s)
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
