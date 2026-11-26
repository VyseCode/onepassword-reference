"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  createAccountCrypto,
  decryptPayload,
  encryptPayload,
  unlockAccount,
  unwrapForAccount,
  wrapForAccount,
  type CryptoBundle,
  type Encrypted,
  type ItemPayload,
} from "@/lib/crypto/core";

export type UserInfo = { id: string; name: string; email: string; createdAt?: string };
type Status = "loading" | "anonymous" | "locked" | "unlocked";

export type SessionState = {
  user: UserInfo;
  keyMaterial: CryptoBundle;
  accountKey: CryptoKey | null;
  privateKey: CryptoKey | null;
};

type VaultContextValue = {
  status: Status;
  user: UserInfo | null;
  session: SessionState | null;
  register: (name: string, email: string, password: string) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  unlock: (password: string) => Promise<void>;
  lock: () => void;
  logout: () => Promise<void>;
  applyRotation: (bundle: CryptoBundle, accountKey: CryptoKey) => void;
  encryptItem: (vaultKey: CryptoKey, payload: ItemPayload) => Promise<Encrypted>;
  decryptItem: (vaultKey: CryptoKey, encrypted: Encrypted) => Promise<ItemPayload>;
  unwrapVaultKey: (wrap: Encrypted) => Promise<{ key: CryptoKey; bytes: Uint8Array }>;
  wrapVaultKey: (bytes: Uint8Array<ArrayBuffer>) => Promise<Encrypted>;
};

const VaultContext = createContext<VaultContextValue | null>(null);

async function post<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "The request failed");
  return data;
}

function importRawKey(bytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    bytes as Uint8Array<ArrayBuffer>,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("loading");
  const [session, setSession] = useState<SessionState | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) {
          if (active) setStatus("anonymous");
          return;
        }
        const data = (await response.json()) as {
          user: UserInfo;
          keyMaterial: CryptoBundle;
        };
        if (active) {
          setSession({
            user: data.user,
            keyMaterial: data.keyMaterial,
            accountKey: null,
            privateKey: null,
          });
          setStatus("locked");
        }
      } catch {
        if (active) setStatus("anonymous");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const derived = await createAccountCrypto(password);
      const data = await post<{ user: UserInfo }>("/api/auth/register", {
        name,
        email,
        password,
        keyMaterial: derived.bundle,
      });
      setSession({
        user: data.user,
        keyMaterial: derived.bundle,
        accountKey: derived.accountKey,
        privateKey: derived.privateKey,
      });
      setStatus("unlocked");
      router.push("/vaults");
      router.refresh();
    },
    [router],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await post<{ user: UserInfo; keyMaterial: CryptoBundle }>(
        "/api/auth/login",
        { email, password },
      );
      const { accountKey, privateKey } = await unlockAccount(password, data.keyMaterial);
      setSession({
        user: data.user,
        keyMaterial: data.keyMaterial,
        accountKey,
        privateKey,
      });
      setStatus("unlocked");
      router.push("/vaults");
      router.refresh();
    },
    [router],
  );

  const unlock = useCallback(
    async (password: string) => {
      if (!session) throw new Error("Sign in first");
      const data = await post<{ keyMaterial: CryptoBundle }>("/api/auth/unlock", {
        password,
      });
      const { accountKey, privateKey } = await unlockAccount(password, data.keyMaterial);
      setSession({ ...session, keyMaterial: data.keyMaterial, accountKey, privateKey });
      setStatus("unlocked");
    },
    [session],
  );

  const lock = useCallback(() => {
    if (session) {
      setSession({ ...session, accountKey: null, privateKey: null });
    }
    setStatus("locked");
  }, [session]);

  const logout = useCallback(async () => {
    await post("/api/auth/logout", {});
    setSession(null);
    setStatus("anonymous");
    router.push("/login");
    router.refresh();
  }, [router]);

  const applyRotation = useCallback(
    (bundle: CryptoBundle, accountKey: CryptoKey) => {
      if (!session) return;
      setSession({ ...session, keyMaterial: bundle, accountKey });
    },
    [session],
  );

  const encryptItem = useCallback(
    async (vaultKey: CryptoKey, payload: ItemPayload) => encryptPayload(vaultKey, payload),
    [],
  );
  const decryptItem = useCallback(
    async (vaultKey: CryptoKey, encrypted: Encrypted) =>
      decryptPayload(vaultKey, encrypted.iv, encrypted.ciphertext),
    [],
  );
  const unwrapVaultKey = useCallback(
    async (wrap: Encrypted) => {
      if (!session?.accountKey) throw new Error("Unlock your vault first");
      const bytes = await unwrapForAccount(
        session.accountKey,
        wrap.iv,
        wrap.ciphertext,
      );
      return { bytes, key: await importRawKey(bytes) };
    },
    [session],
  );
  const wrapVaultKey = useCallback(
    async (bytes: Uint8Array<ArrayBuffer>) => {
      if (!session?.accountKey) throw new Error("Unlock your vault first");
      return wrapForAccount(session.accountKey, bytes);
    },
    [session],
  );

  const value = useMemo<VaultContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      session,
      register,
      login,
      unlock,
      lock,
      logout,
      applyRotation,
      encryptItem,
      decryptItem,
      unwrapVaultKey,
      wrapVaultKey,
    }),
    [
      status,
      session,
      register,
      login,
      unlock,
      lock,
      logout,
      applyRotation,
      encryptItem,
      decryptItem,
      unwrapVaultKey,
      wrapVaultKey,
    ],
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultContextValue {
  const value = useContext(VaultContext);
  if (!value) throw new Error("useVault must be used inside VaultProvider");
  return value;
}
