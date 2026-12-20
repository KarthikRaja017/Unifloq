"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
const nav = [
  ["Dashboard", "/", "▦", "#2563eb"], ["Employees", "/employees", "◉", "#7c3aed"],
  ["Attendance", "/attendance", "◷", "#0d9488"], ["Leaves", "/leaves", "▤", "#db2777"],
  ["Departments", "/departments", "⬡", "#0891b2"], ["Payroll", "/payroll", "₹", "#d97706"],
  ["Projects", "/projects", "▣", "#ea580c"], ["Team Chat", "/chat", "◍", "#2563eb"],
] as const;
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(); const [open, setOpen] = useState(false);
  return <div className="app-shell">
    <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Primary">
      <Link className="brand" href="/" onClick={() => setOpen(false)}>
        <Image src="/unifloq-logo.webp" alt="Unifloq logo" width={86} height={52} priority />
        <span><strong>Unifloq</strong><small>by Orynez</small></span>
      </Link>
      <p className="nav-label">Workspace</p>
      <nav>{nav.map(([label, href, icon, color]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href);
        return <Link key={href} href={href} onClick={() => setOpen(false)} className={active ? "nav-link active" : "nav-link"} aria-current={active ? "page" : undefined}>
          <span className="nav-icon" style={{ background: `${color}1f`, color }}>{icon}</span>{label}
          {(label === "Payroll" || label === "Projects" || label === "Team Chat") && <em>Soon</em>}
        </Link>;
      })}</nav>
      <div className="sidebar-card"><strong>One company. One flow.</strong><p>People, payroll, projects and conversations — connected.</p><Link href="/employees/new">Add employee →</Link></div>
      <Link className="signout" href="/login">Sign out</Link>
    </aside>
    <div className="main-wrap">
      <header className="topbar">
        <button className="menu-button" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open}>☰</button>
        <div className="global-search"><span aria-hidden>⌕</span><input aria-label="Global search" placeholder="Search people, departments, requests…" /></div>
        <span className="demo-pill">Demo workspace</span>
        <button className="icon-button" aria-label="Notifications">♢<i>3</i></button>
        <div className="profile"><span>KR</span><div><strong>Karthik Raja</strong><small>CEO • Admin</small></div></div>
      </header>
      <main id="main-content">{children}</main>
    </div>
  </div>;
}
export function PageHeader({ eyebrow, title, text, action }: { eyebrow: string; title: string; text: string; action?: React.ReactNode }) {
  return <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{text}</p></div>{action}</div>;
}
export function StatCard({ label, value, note, color, icon }: { label: string; value: string; note: string; color: string; icon: string }) {
  return <article className="stat-card"><span className="stat-icon" style={{ background: `${color}1f`, color }}>{icon}</span><div><p>{label}</p><strong>{value}</strong><small>{note}</small></div></article>;
}
export function Avatar({ initials, color, size = "" }: { initials: string; color: string; size?: string }) {
  return <span className={`avatar ${size}`} style={{ background: color }} aria-hidden>{initials}</span>;
}
