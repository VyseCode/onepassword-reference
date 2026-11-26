"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { UnlockForm } from "@/components/UnlockForm";
import { useVault } from "@/components/VaultProvider";

export function LockGate({ children }: { children: ReactNode }) {
  const { status } = useVault();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
  }, [status, router]);

  if (status === "unlocked") return <>{children}</>;
  if (status === "loading") {
    return (
      <div className="mx-auto max-w-5xl animate-pulse space-y-4" aria-label="Loading">
        <div className="h-8 w-56 rounded bg-line" />
        <div className="h-32 rounded-xl bg-line" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((value) => (
            <div key={value} className="h-24 rounded-xl bg-line" />
          ))}
        </div>
      </div>
    );
  }
  if (status === "locked") {
    return (
      <div className="flex justify-center py-10">
        <UnlockForm embedded />
      </div>
    );
  }
  return null;
}
