"use client";

import { useEffect } from "react";
import { AlertIcon } from "@/components/Icons";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <section className="card w-full max-w-md p-7 text-center">
        <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-danger-soft text-danger">
          <AlertIcon />
        </span>
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted">
          The page could not be rendered. Your vault keys are still in this browser session.
        </p>
        <button type="button" onClick={reset} className="btn-primary mt-5">
          Try again
        </button>
      </section>
    </main>
  );
}
