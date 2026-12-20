"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { PAGES, firstAllowedPage, pageForPath } from "@/lib/rbac";
import { AccessDenied, useAccess } from "./access";
import { useMaster } from "@/lib/master-store";
import { Icon, type IconName } from "./icons";

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { role, isViewAs, ready, roles, can, setViewAs } = useAccess();
  const { state: masterState } = useMaster();
  const showProducts = !ready || role.isSuperAdmin || can("master", "edit")
    || masterState.connectors.some((c) => c.id !== "unifloq" && c.allowedRoleIds.includes(role.id));
  // Before the store hydrates, show everything (default = Super Admin)
  // rather than flashing a denied page or a shrunken nav.
  const visibleNav = PAGES.filter((p) => !ready || can(p.id, "view"));
  const page = pageForPath(path);
  const denied = ready && page !== null && !can(page.id, "view");
  const home = (ready ? firstAllowedPage(role)?.href : "/") ?? "/";
  const canAddEmployee = !ready || can("employees", "create") || can("employees", "edit");

  return <div className="app-shell">
    <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Primary">
      <Link className="brand" href={home} onClick={() => setOpen(false)}>
        <Image src="/unifloq-logo.webp" alt="Unifloq logo" width={86} height={52} priority />
        <span><strong>Unifloq</strong><small>by Orynez</small></span>
      </Link>
      <p className="nav-label">Workspace</p>
      <nav>{visibleNav.map((p) => {
        const active = p.href === "/" ? path === "/" : path.startsWith(p.href);
        return <Link key={p.id} href={p.href} onClick={() => setOpen(false)} className={active ? "nav-link active" : "nav-link"} aria-current={active ? "page" : undefined}>
          <span className="nav-icon" style={{ background: `${p.color}1f`, color: p.color }}><Icon name={p.icon} size={19} /></span>{p.label}
          {(p.id === "projects" || p.id === "chat") && <em>Soon</em>}
        </Link>;
      })}
        {showProducts && (
          <Link href="/products" onClick={() => setOpen(false)}
            className={path.startsWith("/products") ? "nav-link active" : "nav-link"}
            data-testid="nav-products">
            <span className="nav-icon" style={{ background: "#0891b21f", color: "#0891b2" }}>
              <Icon name="layers" size={19} />
            </span>Connected Apps
          </Link>
        )}
      </nav>
      <div className="sidebar-card"><strong>One company. One flow.</strong><p>People, payroll, projects and conversations — connected.</p>
        {canAddEmployee && <Link href="/employees/new" onClick={() => setOpen(false)}>Add employee <Icon name="arrow-right" size={16} /></Link>}
      </div>
      <Link className="signout" href="/login"><Icon name="log-out" size={17} /> Sign out</Link>
    </aside>
    <div className="main-wrap">
      <header className="topbar">
        <button className="menu-button" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open}><Icon name="menu" size={20} /></button>
        <div className="global-search"><Icon name="search" size={18} className="search-icon" /><input aria-label="Global search" placeholder="Search people, departments, requests…" /></div>
        <span className="demo-pill">Demo workspace</span>
        <label className="role-switcher">
          <Icon name="eye" size={17} />
          <span className="role-switcher-label">View as</span>
          <select data-testid="role-switcher" aria-label="View as role"
            value={isViewAs ? role.id : ""}
            onChange={(e) => setViewAs(e.target.value || null)}>
            <option value="">Super Admin (you)</option>
            {roles.filter((r) => !r.isSuperAdmin).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
        </label>
        <button className="icon-button" aria-label="Notifications"><Icon name="bell" size={20} /><i>3</i></button>
        <div className="profile"><span>KR</span><div><strong>Karthik Raja</strong><small data-testid="current-role">CEO • {role.name}{isViewAs ? " (preview)" : ""}</small></div></div>
      </header>
      {isViewAs && (
        <div className="view-as-banner" data-testid="view-as-banner" role="status">
          <span className="dot" style={{ background: role.colour }} />
          <span>Viewing as <strong>{role.name}</strong> — preview only. Pages and actions are limited to this role&apos;s permissions.</span>
          <button className="button secondary small" data-testid="view-as-exit" onClick={() => setViewAs(null)}>
            <Icon name="x" size={15} /> Exit preview
          </button>
        </div>
      )}
      <main id="main-content">{denied && page ? <AccessDenied page={page} /> : children}</main>
    </div>
  </div>;
}
export function PageHeader({ eyebrow, title, text, action }: { eyebrow: string; title: string; text: string; action?: React.ReactNode }) {
  return <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{text}</p></div>{action}</div>;
}
export function StatCard({ label, value, note, color, icon }: { label: string; value: string; note: string; color: string; icon: IconName }) {
  return <article className="stat-card"><span className="stat-icon" style={{ background: `${color}1f`, color }}><Icon name={icon} size={24} /></span><div><p>{label}</p><strong>{value}</strong><small>{note}</small></div></article>;
}
export function Avatar({ initials, color, size = "" }: { initials: string; color: string; size?: string }) {
  return <span className={`avatar ${size}`} style={{ background: color }} aria-hidden>{initials}</span>;
}
