"use client";

import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { Brand, PhotoCredits } from "../../components/ui";
import { competition, imageCredits } from "../../lib/data";
import { AdminError, adminRequest } from "../../lib/api";

const subscribeToHydration = () => () => {};

export default function Login() {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; preview?: string }>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const details = new FormData(event.currentTarget);
    const email = String(details.get("email") ?? "").trim();
    const password = String(details.get("password") ?? "");
    const validation = {
      email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : "Enter a valid email address.",
      password: password ? undefined : "Enter your password.",
    };
    setErrors(validation);
    if (validation.email || validation.password) return;
    const form = event.currentTarget;
    setLoading(true);
    try {
      await adminRequest("/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }),
      });
      form.reset();
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      const status = error instanceof AdminError ? error.status : 503;
      setErrors({ preview: status === 401 ? "The email or password is incorrect."
        : status === 429 ? "Too many sign-in attempts. Try again later." : "Sign-in is unavailable. Try again later." });
    } finally { setLoading(false); }
  }

  return <main className="login">
    <section className="login-main">
      <div className="login-inner">
        <Brand size="large" />
        <h1>{competition}</h1>
        <div className="login-card">
          <h2>Admin login</h2>
          <p>Sign in with your authorized competition administrator account.</p>
          <form method="post" action="/api/admin/auth/login" noValidate onSubmit={submit}>
            <label htmlFor="email">Email address</label>
            <div className="field-icon"><Mail size={17} aria-hidden /><input name="email" id="email" type="email" autoComplete="username" required aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} /></div>
            {errors.email && <small className="field-error" id="email-error">{errors.email}</small>}
            <label htmlFor="password">Password</label>
            <div className="field-icon"><LockKeyhole size={17} aria-hidden /><input name="password" id="password" type={show ? "text" : "password"} autoComplete="current-password" required aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} />
              <button type="button" className="icon-button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div>
            {errors.password && <small className="field-error" id="password-error">{errors.password}</small>}
            {errors.preview && <p className="field-error" role="alert">{errors.preview}</p>}
            <button className="button button--primary" disabled={!hydrated || loading}>{loading ? "Signing in…" : "Sign in"}</button>
          </form>
        </div>
        <PhotoCredits />
      </div>
    </section>
    <div className="login-photo"><Image src={imageCredits[1].src} alt={imageCredits[1].alt} fill sizes="(max-width: 840px) 0vw, 45vw" priority /></div>
  </main>;
}
