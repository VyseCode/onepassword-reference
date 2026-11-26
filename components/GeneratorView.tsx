"use client";

import { useState } from "react";
import { AlertIcon, CheckIcon, CopyIcon, RefreshIcon, SparkIcon } from "@/components/Icons";
import {
  estimateStrength,
  generatePassword,
  type GeneratorOptions,
} from "@/lib/crypto/core";

const options: Array<{ key: keyof Omit<GeneratorOptions, "length">; label: string; hint: string }> = [
  { key: "lower", label: "Lowercase", hint: "a–z" },
  { key: "upper", label: "Uppercase", hint: "A–Z" },
  { key: "digits", label: "Digits", hint: "0–9" },
  { key: "symbols", label: "Symbols", hint: "!@#$…" },
  { key: "excludeAmbiguous", label: "Avoid ambiguous", hint: "0/O, 1/l" },
];

export function GeneratorView() {
  const [settings, setSettings] = useState<GeneratorOptions>({
    length: 20,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
    excludeAmbiguous: true,
  });
  const [password, setPassword] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const strength = estimateStrength(password);

  function generate() {
    try {
      setError("");
      const value = generatePassword(settings);
      setPassword(value);
      setHistory((current) => [value, ...current].slice(0, 5));
      setCopied(false);
    } catch {
      setError("The browser's secure random source is unavailable.");
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was denied. Select the password and copy it manually.");
    }
  }

  return (
    <section className="mx-auto max-w-4xl">
      <h1 className="text-[28px] font-semibold tracking-[-0.03em]">Password generator</h1>
      <p className="mt-1 text-sm text-muted">
        Passwords are created with the browser&apos;s cryptographic random source and never sent to the server.
      </p>

      <div className="card mt-6 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <output
            aria-label="Generated password"
            className="min-w-0 flex-1 truncate rounded-lg border border-line bg-surface-alt px-4 py-3 font-mono text-[15px] tracking-wide"
          >
            {password || <span className="text-muted">Your password will appear here</span>}
          </output>
          <button type="button" onClick={generate} className="btn-primary">
            <RefreshIcon className="h-4 w-4" /> Generate
          </button>
          <button
            type="button"
            disabled={!password}
            onClick={() => void copy(password)}
            className="btn-quiet"
          >
            {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        {password && (
          <div className="mt-4">
            <div className="flex gap-1" aria-hidden="true">
              {[1, 2, 3, 4].map((step) => (
                <span
                  key={step}
                  className={`h-1.5 flex-1 rounded-full ${
                    step <= strength.score
                      ? strength.score <= 1 ? "bg-danger" : strength.score === 2 ? "bg-copper" : "bg-brand"
                      : "bg-line"
                  }`}
                />
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-muted">
              {strength.label} · about {strength.bits} bits of entropy
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="mt-3 flex items-center gap-2 rounded-lg bg-danger-soft px-3 py-2 text-[12px] text-danger">
            <AlertIcon className="h-3.5 w-3.5" /> {error}
          </p>
        )}
      </div>

      <div className="card mt-4 p-6">
        <label htmlFor="password-length" className="flex items-center justify-between text-[13px] font-medium">
          <span>Length</span>
          <span className="font-mono text-brand-dark">{settings.length}</span>
        </label>
        <input
          id="password-length"
          type="range"
          min={8}
          max={64}
          value={settings.length}
          onChange={(event) => setSettings({ ...settings, length: Number(event.target.value) })}
          className="mt-3 w-full accent-[var(--brand)]"
        />
        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          {options.map((option) => (
            <label key={option.key} className="flex items-center gap-3 rounded-lg bg-surface-alt px-3 py-2.5">
              <input
                type="checkbox"
                checked={settings[option.key]}
                onChange={(event) => setSettings({ ...settings, [option.key]: event.target.checked })}
                className="h-4 w-4 accent-[var(--brand)]"
              />
              <span className="flex-1 text-[13px] font-medium">{option.label}</span>
              <span className="font-mono text-[11px] text-muted">{option.hint}</span>
            </label>
          ))}
        </div>
        <p className="mt-4 text-[12px] text-muted">
          At least one character from every enabled group is included; selection uses rejection sampling so no character is favoured.
        </p>
      </div>

      {history.length > 0 && (
        <div className="card mt-4 p-6">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold">
            <SparkIcon className="h-4 w-4 text-brand-dark" /> Recent passwords
          </h2>
          <div className="mt-3 space-y-2">
            {history.map((value, index) => (
              <button
                key={`${value}-${index}`}
                type="button"
                onClick={() => void copy(value)}
                className="flex w-full items-center gap-3 rounded-lg bg-surface-alt px-3 py-2 text-left hover:bg-brand-soft"
              >
                <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{value}</span>
                <CopyIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
