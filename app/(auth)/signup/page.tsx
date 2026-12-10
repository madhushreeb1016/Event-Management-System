"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ProfileRole } from "@/lib/types";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Extract<ProfileRole, "organizer" | "attendee">>("attendee");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    const supabase = createClient();
    const { data, error: authError } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName, role } },
    });
    setLoading(false);
    if (authError) return setError(authError.message);
    if (data.session) {
      router.replace(role === "organizer" ? "/organizer" : "/");
      router.refresh();
    } else {
      setMessage("Account created. Check your email to confirm your address, then sign in.");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <section className="w-full max-w-md rounded-2xl border bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <Link href="/" className="text-sm font-semibold text-indigo-600">Gatherly</Link>
        <h1 className="mt-6 text-2xl font-bold">Create your account</h1>
        <p className="mt-2 text-sm text-slate-500">Join events or start organizing them.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          <label className="block text-sm font-medium">Full name
            <input required autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2.5 dark:bg-slate-950" />
          </label>
          <label className="block text-sm font-medium">Email
            <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2.5 dark:bg-slate-950" />
          </label>
          <label className="block text-sm font-medium">Password
            <input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2.5 dark:bg-slate-950" />
          </label>
          <label className="block text-sm font-medium">I want to
            <select value={role} onChange={e => setRole(e.target.value as typeof role)} className="mt-1 w-full rounded-xl border px-3 py-2.5 dark:bg-slate-950">
              <option value="attendee">Attend events</option>
              <option value="organizer">Organize events</option>
            </select>
          </label>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
          <button disabled={loading} className="w-full rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white disabled:opacity-60">{loading ? "Creating account…" : "Create account"}</button>
        </form>
        <p className="mt-6 text-center text-sm text-slate-500">Already registered? <Link className="font-semibold text-indigo-600" href="/login">Sign in</Link></p>
      </section>
    </main>
  );
}
