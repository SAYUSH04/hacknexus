"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { api } from "@/lib/client";

type Errors = Partial<Record<"name" | "email" | "password" | "form", string>>;

export function RegisterForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrors({});
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const body = {
      name: String(form.get("name") ?? ""),
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    };
    try {
      await api("/api/auth/register", { body });
      // Sign straight in so new users land on their dashboard.
      const res = await signIn("credentials", { ...body, redirect: false });
      if (res?.error) router.push("/login?registered=1");
      else {
        router.replace("/dashboard");
        router.refresh();
      }
    } catch (err) {
      const e = err as Error & { details?: Record<string, string[]> };
      const d = e.details ?? {};
      setErrors({ name: d.name?.[0], email: d.email?.[0], password: d.password?.[0], form: d.name || d.email || d.password ? undefined : e.message });
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {errors.form && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {errors.form}
        </p>
      )}
      <Field label="Full name" htmlFor="name" error={errors.name}>
        <Input id="name" name="name" autoComplete="name" required aria-invalid={!!errors.name} autoFocus />
      </Field>
      <Field label="Email" htmlFor="email" error={errors.email}>
        <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!errors.email} />
      </Field>
      <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with a letter and a number.">
        <Input id="password" name="password" type="password" autoComplete="new-password" required aria-invalid={!!errors.password} />
      </Field>
      <Button type="submit" size="lg" loading={loading} className="mt-2">
        Create account
      </Button>
    </form>
  );
}
