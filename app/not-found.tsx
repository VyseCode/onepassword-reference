import Link from "next/link";
import { VaultIcon } from "@/components/Icons";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <section className="card w-full max-w-md p-8 text-center">
        <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand-dark">
          <VaultIcon />
        </span>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">404</p>
        <h1 className="mt-2 text-xl font-semibold">Nothing at this address</h1>
        <p className="mt-2 text-sm text-muted">
          The vault, item or page you asked for is not here.
        </p>
        <Link href="/vaults" className="btn-primary mt-5">Back to vaults</Link>
      </section>
    </main>
  );
}
