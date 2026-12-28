"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/utils";
import { Button, Field, Input, Notice } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "setup" }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const setup = mode === "setup";

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (setup && f.get("password") !== f.get("repeat")) return setError("The passwords do not match.");
    setBusy(true);
    setError("");
    try {
      await api(`/auth/${mode}`, "POST", { username: f.get("username"), password: f.get("password") });
      router.replace(setup ? "/admin" : "/");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{setup ? "Create your administrator account" : "Sign in to MediaHub"}</h1>
        {setup && <p className="mt-2 text-sm text-muted">This is the first start. Next, you will connect Radarr and Sonarr.</p>}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Username"><Input name="username" autoComplete="username" required autoFocus autoCapitalize="none" /></Field>
        <Field label="Password" hint={setup ? "At least 10 characters." : undefined}>
          <Input name="password" type="password" autoComplete={setup ? "new-password" : "current-password"} required minLength={setup ? 10 : undefined} />
        </Field>
        {setup && <Field label="Repeat password"><Input name="repeat" type="password" autoComplete="new-password" required /></Field>}
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" className="w-full" disabled={busy}>{setup ? "Create account" : "Sign in"}</Button>
      </form>
    </main>
  );
}
