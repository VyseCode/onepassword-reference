import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Citadel — Encrypted Vault",
  description:
    "A reference implementation of a client-side encrypted password vault.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
