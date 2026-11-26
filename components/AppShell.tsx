"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Brand } from "@/components/Brand";
import {
  ClockIcon,
  HistoryIcon,
  LogoutIcon,
  PlusIcon,
  ShieldIcon,
  SparkIcon,
  UsersIcon,
  VaultIcon,
} from "@/components/Icons";
import { useVault } from "@/components/VaultProvider";

const links = [
  { href: "/vaults", label: "Vaults", icon: VaultIcon },
  { href: "/invites", label: "Sharing", icon: UsersIcon },
  { href: "/activity", label: "Activity", icon: HistoryIcon },
  { href: "/generator", label: "Generator", icon: SparkIcon },
  { href: "/emergency", label: "Emergency", icon: ClockIcon },
  { href: "/settings", label: "Settings", icon: ShieldIcon },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, status, lock, logout } = useVault();

  return (
    <div className="flex min-h-screen flex-1 flex-col lg:flex-row">
      <aside className="hidden w-[238px] shrink-0 flex-col border-r border-line bg-surface px-4 py-5 lg:flex">
        <div className="px-2 pb-6">
          <Brand />
        </div>
        <nav aria-label="Main navigation" className="space-y-1">
          {links.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition ${
                  active
                    ? "bg-brand-soft text-brand-dark"
                    : "text-muted hover:bg-surface-alt hover:text-ink"
                }`}
              >
                <Icon className="h-[18px] w-[18px]" />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3">
          <div className="rounded-xl border border-line bg-surface-alt p-3">
            <p className="flex items-center gap-2 text-[12px] font-semibold text-ink">
              <span className={`h-2 w-2 rounded-full ${status === "unlocked" ? "bg-brand" : "bg-copper"}`} />
              {status === "unlocked" ? "Vault unlocked" : "Keys not in memory"}
            </p>
            <p className="mt-1 text-[11px] leading-4 text-muted">
              Items are decrypted only in this browser session.
            </p>
          </div>
          <div className="flex items-center gap-2 border-t border-line pt-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-white">
              {(user?.name ?? "?")
                .split(" ")
                .map((part) => part[0])
                .slice(0, 2)
                .join("")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold">{user?.name ?? "Account"}</span>
              <span className="block truncate text-[11px] text-muted">{user?.email ?? ""}</span>
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-2 text-muted hover:bg-surface-alt hover:text-ink"
            >
              <LogoutIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 lg:px-8">
          <div className="flex items-center gap-2 lg:hidden">
            <Brand compact />
            <span className="font-semibold tracking-tight">citadel</span>
          </div>
          <div className="hidden text-[13px] font-medium text-muted lg:block">
            {links.find((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))?.label ?? "Vault"}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={lock} className="btn-quiet px-3 py-1.5 text-[12px]">
              Lock
            </button>
            <Link href="/vaults" className="btn-primary px-3 py-1.5 text-[12px] lg:hidden">
              <PlusIcon className="h-4 w-4" />
              New
            </Link>
          </div>
        </header>
        <main className="flex-1 px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">{children}</main>
      </div>

      <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface px-2 py-1.5 lg:hidden">
        {links.slice(0, 5).map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium ${
                active ? "text-brand-dark" : "text-muted"
              }`}
            >
              <Icon className="h-[18px] w-[18px]" />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
