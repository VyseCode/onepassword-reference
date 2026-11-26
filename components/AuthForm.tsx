"use client";

import Link from "next/link";
import { useState } from "react";
import { Brand } from "@/components/Brand";
import { AlertIcon, CheckIcon, KeyIcon, ShieldIcon } from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";
import { estimateStrength } from "@/lib/crypto/core";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { login, register } = useVault();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const isRegister = mode === "register";
  const strength = estimateStrength(password);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const secret = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");

    if (isRegister && secret !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      if (isRegister) {
        await register(String(form.get("name") ?? ""), email, secret);
      } else {
        await login(email, secret);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to continue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between px-5 py-5 sm:px-9">
        <Brand />
        <span className="hidden text-xs font-medium uppercase tracking-[0.14em] text-muted sm:block">
          Client-side encrypted
        </span>
      </header>

      <div className="flex flex-1 items-start justify-center px-4 pb-12 pt-6 sm:items-center sm:pt-0">
        <div className="grid w-full max-w-5xl gap-10 lg:grid-cols-[1fr_420px] lg:items-center">
          <section className="hidden max-w-lg lg:block">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-brand-dark">
              <ShieldIcon className="h-4 w-4" />
              Zero-knowledge reference design
            </div>
            <h1 className="text-[36px] font-semibold leading-[1.15] tracking-[-0.035em] text-ink">
              Your secrets stay yours.
            </h1>
            <p className="mt-4 text-[15px] leading-7 text-muted">
              Citadel derives a vault key in your browser with PBKDF2, encrypts every
              item with AES-GCM before it is sent, and stores only ciphertext. The
              server never holds your key or your item contents.
            </p>
            <ul className="mt-8 space-y-3 text-sm text-ink">
              {[
                "Private and shared vaults with viewer and editor roles",
                "Encrypted item history and a plaintext-free audit trail",
                "Password generator, emergency escrow, and key rotation",
              ].map((line) => (
                <li key={line} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
                    <CheckIcon className="h-3.5 w-3.5" />
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </section>

          <section className="card p-6 shadow-[0_10px_40px_-24px_rgba(29,41,51,0.35)] sm:p-7">
            <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">
              {isRegister ? "Create your vault" : "Welcome back"}
            </h2>
            <p className="mb-6 mt-1 text-sm text-muted">
              {isRegister
                ? "Your master password never leaves this browser unencrypted."
                : "Unlock with your master password to derive your vault key."}
            </p>

            <form onSubmit={submit} className="space-y-4" noValidate>
              {isRegister && (
                <div>
                  <label htmlFor="name" className="mb-1.5 block text-[13px] font-medium">
                    Full name
                  </label>
                  <input id="name" name="name" required minLength={2} maxLength={80} autoComplete="name" className="field" placeholder="Alex Morgan" />
                </div>
              )}

              <div>
                <label htmlFor="email" className="mb-1.5 block text-[13px] font-medium">
                  Email address
                </label>
                <input id="email" name="email" type="email" required autoComplete="email" className="field" placeholder="you@example.com" />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-[13px] font-medium">
                  Master password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  minLength={isRegister ? 8 : 1}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="field"
                  placeholder={isRegister ? "At least 8 characters" : "Your master password"}
                />
                {isRegister && password.length > 0 && (
                  <div className="mt-2">
                    <div className="flex gap-1" aria-hidden="true">
                      {[1, 2, 3, 4].map((step) => (
                        <span
                          key={step}
                          className={`h-1.5 flex-1 rounded-full ${
                            step <= strength.score
                              ? strength.score <= 1
                                ? "bg-danger"
                                : strength.score === 2
                                  ? "bg-copper"
                                  : "bg-brand"
                              : "bg-line"
                          }`}
                        />
                      ))}
                    </div>
                    <p className="mt-1.5 text-xs text-muted">
                      {strength.label} · about {strength.bits} bits of entropy
                    </p>
                  </div>
                )}
              </div>

              {isRegister && (
                <div>
                  <label htmlFor="confirm" className="mb-1.5 block text-[13px] font-medium">
                    Confirm master password
                  </label>
                  <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" className="field" />
                </div>
              )}

              {error && (
                <p role="alert" className="flex gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
                  <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </p>
              )}

              <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
                {busy ? (
                  <><KeyIcon className="h-4 w-4 animate-pulse" /> Deriving your keys…</>
                ) : isRegister ? (
                  "Create vault"
                ) : (
                  "Sign in"
                )}
              </button>
            </form>

            <p className="mt-5 text-center text-[13px] text-muted">
              {isRegister ? "Already have a vault? " : "New to Citadel? "}
              <Link href={isRegister ? "/login" : "/register"} className="font-semibold text-brand-dark hover:underline">
                {isRegister ? "Sign in" : "Create one"}
              </Link>
            </p>

            {!isRegister && (
              <div className="mt-5 rounded-lg border border-line bg-surface-alt px-3.5 py-3 text-xs leading-6 text-muted">
                Demo: <strong className="text-ink">alex@example.com</strong> /{" "}
                <strong className="text-ink">password123</strong>. Six seeded accounts use the same password.
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
