import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { LockGate } from "@/components/LockGate";

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  if (!(await getSession())) redirect("/login");
  return (
    <AppShell>
      <LockGate>{children}</LockGate>
    </AppShell>
  );
}
