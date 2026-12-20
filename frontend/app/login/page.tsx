import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icons";
export default function LoginPage() {
  return <main className="login-page">
    <section className="login-art"><Image src="/illustration-style-sample.webp" alt="Professional team using the Unifloq dashboard" width={1200} height={900} priority /><h2>People, payroll, projects and chat — in one flow.</h2><p className="muted">Built for Orynez teams. Secure access, clear roles and audit-ready operations.</p></section>
    <section className="login-card"><Image src="/unifloq-logo.webp" alt="Unifloq" width={150} height={92} priority /><h1>Welcome back</h1><p className="muted">Sign in with your Orynez workspace account. Authentication connects to Supabase Auth in the next integration step.</p>
      <form className="login-form"><label className="field">Work email<input type="email" autoComplete="email" placeholder="you@orynez.com" required /></label><label className="field">Password<input type="password" autoComplete="current-password" placeholder="••••••••••" required /></label><Link className="button" href="/">Continue to demo workspace <Icon name="arrow-right" size={17} /></Link><p className="muted">Demo entry only — no credentials are submitted or stored.</p></form>
    </section>
  </main>;
}
