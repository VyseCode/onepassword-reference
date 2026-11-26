import Link from "next/link";
import { getSession } from "@/lib/auth";
import { Brand } from "@/components/Brand";
import { CheckIcon, KeyIcon, ShieldIcon, VaultIcon } from "@/components/Icons";

export default async function Home() {
  const session = await getSession();
  return (
    <main className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between px-5 py-5 sm:px-9">
        <Brand />
        <nav className="flex items-center gap-2" aria-label="Account">
          {session ? (
            <Link href="/vaults" className="btn-primary text-[13px]">
              <VaultIcon className="h-4 w-4" /> Open vault
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn-quiet text-[13px]">Sign in</Link>
              <Link href="/register" className="btn-primary text-[13px]">Create vault</Link>
            </>
          )}
        </nav>
      </header>

      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-14 sm:px-9">
        <p className="mb-5 inline-flex w-fit items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-brand-dark">
          <ShieldIcon className="h-4 w-4" /> Reference implementation · real Web Crypto
        </p>
        <h1 className="max-w-3xl text-[40px] font-semibold leading-[1.08] tracking-[-0.04em] text-ink sm:text-[56px]">
          A vault that cannot read your secrets.
        </h1>
        <p className="mt-6 max-w-2xl text-[16px] leading-8 text-muted">
          Citadel derives your vault key in the browser, encrypts every login, note and
          card with AES-GCM before transmission, and keeps only ciphertext on the
          server. Sharing, history and audit are built around the same key model.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link href={session ? "/vaults" : "/register"} className="btn-primary px-5 py-3 text-sm">
            <KeyIcon className="h-4 w-4" />
            {session ? "Go to your vaults" : "Start a free vault"}
          </Link>
          <Link href="/login" className="btn-quiet px-5 py-3 text-sm">
            Explore the demo account
          </Link>
        </div>
        <div className="mt-14 grid gap-3 border-t border-line pt-8 sm:grid-cols-3">
          {[
            ["PBKDF2 + AES-GCM", "Key derivation and authenticated encryption run in your browser."],
            ["Per-member key wraps", "Shared vault keys are wrapped for each member, never sent in plaintext."],
            ["Plaintext-free audit", "Events record actions and ids, never item contents."],
          ].map(([title, body]) => (
            <div key={title} className="card p-5">
              <p className="flex items-center gap-2 text-[14px] font-semibold">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft text-brand-dark">
                  <CheckIcon className="h-3.5 w-3.5" />
                </span>
                {title}
              </p>
              <p className="mt-2 text-[13px] leading-6 text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>
      <footer className="px-5 py-6 text-xs text-muted sm:px-9">
        Citadel is a reference implementation. Emergency escrow and invite delivery are local simulations.
      </footer>
    </main>
  );
}
