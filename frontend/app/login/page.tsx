import Link from "next/link";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { Logo } from "@/components/logo";
export default function LoginPage() {
  return <main className="login-page">
    <section className="login-art"><Illustration variant="login" className="login-illustration" /><h2>People, payroll, projects and chat — in one flow.</h2><p className="muted">Built for Orynez teams. Secure access, clear roles and audit-ready operations.</p></section>
    <section className="login-card"><Logo size={40} subtitle="by Orynez" /><h1>Welcome back</h1><p className="muted">Sign in with your Orynez workspace account.</p>
      <form className="login-form"><label className="field">Work email<input type="email" autoComplete="email" placeholder="you@orynez.com" required /></label><label className="field">Password<input type="password" autoComplete="current-password" placeholder="••••••••••" required /></label><Link className="button" href="/">Continue to workspace <Icon name="arrow-right" size={17} /></Link><p className="muted">No credentials are submitted or stored on this screen.</p></form>
    </section>
  </main>;
}
