"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { PAGES, firstAllowedPage, pageForPath } from "@/lib/rbac";
import { AccessDenied, useAccess } from "./access";
import { allEmployees, useMaster } from "@/lib/master-store";
import { Icon, type IconName } from "./icons";
import { Logo } from "./logo";
import { Dropdown } from "./ui";

const COLLAPSE_KEY = "unifloq-sidebar-collapsed";

interface SearchHit {
  group: "People" | "Departments" | "Pages";
  label: string;
  detail: string;
  href: string;
  icon: IconName;
  color: string;
}

interface Notice {
  id: string;
  title: string;
  detail: string;
  href: string;
  icon: IconName;
  color: string;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false); // mobile drawer
  const [collapsed, setCollapsed] = useState(false); // desktop icon-only
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeHit, setActiveHit] = useState(0);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const noticesRef = useRef<HTMLDivElement>(null);
  const { role, isViewAs, ready, roles, can, setViewAs } = useAccess();
  const { state: masterState } = useMaster();
  const me = allEmployees(masterState).find((e) => e.id === "emp-001");

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      // Storage blocked: default to expanded.
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1");
      } catch {
        // Non-persistent is fine.
      }
      return !v;
    });
  };

  // Close transient panels on outside click / Escape.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (noticesRef.current && !noticesRef.current.contains(e.target as Node)) setNoticesOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setNoticesOpen(false);
        setProfileOpen(false);
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const showProducts = !ready || role.isSuperAdmin || can("master", "edit")
    || masterState.connectors.some((c) => c.id !== "unifloq" && c.allowedRoleIds.includes(role.id));
  // Before the store hydrates, show everything (default = Super Admin)
  // rather than flashing a denied page or a shrunken nav.
  const visibleNav = PAGES.filter((p) => !ready || can(p.id, "view"));
  const page = pageForPath(path);
  const denied = ready && page !== null && !can(page.id, "view");
  const home = (ready ? firstAllowedPage(role)?.href : "/") ?? "/";
  const canAddEmployee = !ready || can("employees", "create") || can("employees", "edit");
  const allowed = (pageId: Parameters<typeof can>[0]) => !ready || can(pageId, "view");

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: SearchHit[] = [];
    if (allowed("employees")) {
      for (const e of allEmployees(masterState)) {
        if (`${e.name} ${e.designation} ${e.department} ${e.empCode}`.toLowerCase().includes(q)) {
          out.push({ group: "People", label: e.name, detail: `${e.designation} • ${e.department}`, href: `/employees/${e.id}`, icon: "user", color: e.color });
        }
      }
    }
    if (allowed("departments")) {
      for (const name of masterState.departments) {
        if (name.toLowerCase().includes(q)) {
          const count = allEmployees(masterState).filter((e) => e.department === name).length;
          out.push({ group: "Departments", label: name, detail: `${count} people in directory`, href: "/departments", icon: "building", color: "#0891b2" });
        }
      }
    }
    const pageHits: SearchHit[] = visibleNav.map((p) => ({
      group: "Pages", label: p.label, detail: "Open page", href: p.href, icon: p.icon, color: p.color,
    }));
    if (showProducts) pageHits.push({ group: "Pages", label: "Connected Apps", detail: "Open page", href: "/products", icon: "layers", color: "#0891b2" });
    pageHits.push({ group: "Pages", label: "My Profile", detail: "Open page", href: "/profile", icon: "user", color: "#7c3aed" });
    if (canAddEmployee) pageHits.push({ group: "Pages", label: "Add employee", detail: "Onboarding wizard", href: "/employees/new", icon: "plus", color: "#7c3aed" });
    if (allowed("master")) {
      pageHits.push({ group: "Pages", label: "Roles & permissions", detail: "Master settings", href: "/master/roles", icon: "shield", color: "#db2777" });
      pageHits.push({ group: "Pages", label: "Connectors", detail: "Master settings", href: "/master/connectors", icon: "layers", color: "#0891b2" });
    }
    for (const h of pageHits) if (h.label.toLowerCase().includes(q)) out.push(h);
    return out.slice(0, 9);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, masterState, ready, role.id, showProducts, canAddEmployee]);

  const notices = useMemo<Notice[]>(() => {
    const out: Notice[] = [];
    if (allowed("leaves")) {
      for (const r of masterState.leaveRequests.filter((x) => x.status === "Pending")) {
        out.push({
          id: `leave-${r.id}`, title: `Leave approval pending — ${r.employee}`,
          detail: `${r.type} • ${r.dates} • ${r.days} day(s)`, href: "/leaves", icon: "calendar", color: "#db2777",
        });
      }
    }
    if (allowed("attendance")) {
      const exceptions = masterState.attendanceRecords.filter((r) => r.status !== "Present");
      if (exceptions.length) {
        out.push({
          id: "attendance-exceptions", title: `${exceptions.length} attendance exception${exceptions.length > 1 ? "s" : ""}`,
          detail: "Late or outside-geofence clock-ins to review", href: "/attendance", icon: "clock", color: "#d97706",
        });
      }
    }
    if (allowed("payroll")) {
      const latest = masterState.payrollRuns[0];
      if (latest) {
        out.push({ id: "payroll-run", title: `Payroll processed — ${latest.month}`, detail: `${latest.headcount} employees`, href: "/payroll", icon: "wallet", color: "#0d9488" });
      }
    }
    const today = new Date().toISOString().slice(0, 10);
    const holiday = [...masterState.holidays].sort((a, b) => a.date.localeCompare(b.date)).find((h) => h.date >= today);
    if (holiday) {
      out.push({
        id: `holiday-${holiday.date}`, title: `Upcoming holiday — ${holiday.name}`,
        detail: holiday.date, href: "/leaves", icon: "calendar-check", color: "#0891b2",
      });
    }
    return out.slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [masterState, ready, role.id]);

  const goHit = (hit: SearchHit) => {
    setQuery("");
    setSearchOpen(false);
    setOpen(false);
    router.push(hit.href);
  };

  const navLink = (href: string, label: string, icon: IconName, color: string, testId?: string) => {
    const active = href === "/" ? path === "/" : path.startsWith(href);
    return (
      <Link key={href + label} href={href} onClick={() => setOpen(false)} title={collapsed ? label : undefined}
        className={active ? "nav-link active" : "nav-link"} aria-current={active ? "page" : undefined} data-testid={testId}>
        <span className="nav-icon" style={{ background: `${color}1f`, color }}><Icon name={icon} size={18} /></span>
        <span className="nav-text">{label}</span>
      </Link>
    );
  };

  const crumb = (() => {
    if (path === "/profile") return { parent: "Account", label: "My Profile" };
    if (path === "/products") return { parent: "Workspace", label: "Connected Apps" };
    if (path === "/employees/new") return { parent: "Employees", label: "Add employee" };
    if (path.startsWith("/employees/")) return { parent: "Employees", label: "Employee profile" };
    if (path === "/master/roles") return { parent: "Master", label: "Roles & permissions" };
    if (path === "/master/connectors") return { parent: "Master", label: "Connectors" };
    if (path.startsWith("/payroll/payslip/")) return { parent: "Payroll", label: "Payslip" };
    return { parent: "Workspace", label: page?.label ?? "Unifloq" };
  })();

  return <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
    {open && <button type="button" className="sidebar-overlay" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? "open" : ""}`} aria-label="Primary">
      <div className="brand-row">
        <Link className="brand" href={home} onClick={() => setOpen(false)} aria-label="Unifloq home">
          <Logo size={30} subtitle="by Orynez" />
        </Link>
        <button type="button" className="collapse-button" onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
          <Icon name={collapsed ? "arrow-right" : "arrow-left"} size={16} />
        </button>
      </div>
      <div className="sidebar-scroll">
        <nav aria-label="Workspace">
          {([
            { label: "Overview", ids: ["dashboard"] },
            { label: "People", ids: ["employees", "attendance", "leaves", "departments"] },
            { label: "Finance", ids: ["payroll"] },
            { label: "Work", ids: ["projects", "chat"] },
            { label: "Admin", ids: ["master"] },
          ] as const).map((group) => {
            const items = visibleNav.filter((p) => (group.ids as readonly string[]).includes(p.id));
            if (items.length === 0 && group.label !== "Admin") return null;
            return (
              <div className="nav-group" key={group.label}>
                <p className="nav-label">{group.label}</p>
                {items.map((p) => navLink(p.href, p.label, p.icon, p.color))}
                {group.label === "Admin" && showProducts && navLink("/products", "Connected Apps", "layers", "#0891b2", "nav-products")}
                {group.label === "Admin" && navLink("/profile", "My Profile", "user", "#7c3aed", "nav-profile")}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-card"><strong>One company. One flow.</strong><p>People, payroll, projects and conversations — connected.</p>
          {canAddEmployee && <Link href="/employees/new" onClick={() => setOpen(false)}>Add employee <Icon name="arrow-right" size={15} /></Link>}
        </div>
      </div>
      <div className="sidebar-footer">
        <Link className="sidebar-user" href="/profile" onClick={() => setOpen(false)} title="My profile" data-testid="sidebar-profile">
          <Avatar initials="KR" color="#2563eb" src={me?.avatarUrl} name="Karthik Raja" />
          <span className="sidebar-user-text"><strong>Karthik Raja</strong><small>CEO • {role.name}{isViewAs ? " (preview)" : ""}</small></span>
        </Link>
        <Link className="signout" href="/login" title="Sign out" aria-label="Sign out">
          <Icon name="log-out" size={16} /> <span className="nav-text">Sign out</span>
        </Link>
      </div>
    </aside>
    <div className="main-wrap">
      <header className="topbar">
        <button type="button" className="menu-button" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open}><Icon name="menu" size={20} /></button>
        <nav className="topbar-crumb" aria-label="Breadcrumb">
          <Link className="crumb-parent" href={home}>Unifloq</Link>
          <span className="crumb-sep" aria-hidden>/</span>
          <span className="crumb-parent">{crumb.parent}</span>
          <span className="crumb-sep" aria-hidden>/</span>
          <strong aria-current="page">{crumb.label}</strong>
        </nav>
        <div className="global-search" ref={searchRef}>
          <Icon name="search" size={17} className="search-icon" />
          <input aria-label="Global search" placeholder="Search people, departments, pages…"
            value={query} role="combobox" aria-expanded={searchOpen && query.trim() !== ""} aria-controls="global-search-results"
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); setActiveHit(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActiveHit((i) => Math.min(i + 1, hits.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActiveHit((i) => Math.max(i - 1, 0)); }
              else if (e.key === "Enter" && hits[activeHit]) { e.preventDefault(); goHit(hits[activeHit]); }
            }} />
          {query && (
            <button type="button" className="search-clear" aria-label="Clear search"
              onClick={() => { setQuery(""); setSearchOpen(false); }}><Icon name="x" size={15} /></button>
          )}
          {searchOpen && query.trim() !== "" && (
            <div className="search-results" id="global-search-results" role="listbox" aria-label="Search results">
              {hits.length === 0
                ? <p className="search-empty">No results for “{query.trim()}”. Try a name, department or page.</p>
                : hits.map((hit, i) => (
                  <span key={`${hit.group}-${hit.href}-${hit.label}`}>
                    {(i === 0 || hits[i - 1].group !== hit.group) && <p className="search-group">{hit.group}</p>}
                    <button type="button" role="option" aria-selected={i === activeHit}
                      className={`search-hit ${i === activeHit ? "active" : ""}`}
                      onMouseEnter={() => setActiveHit(i)} onClick={() => goHit(hit)}>
                      <span className="nav-icon" style={{ background: `${hit.color}1f`, color: hit.color }}><Icon name={hit.icon} size={16} /></span>
                      <span className="search-hit-text"><strong>{hit.label}</strong><small>{hit.detail}</small></span>
                      <Icon name="arrow-right" size={15} />
                    </button>
                  </span>
                ))}
            </div>
          )}
        </div>
        <div className="role-switcher">
          <Icon name="eye" size={16} />
          <span className="role-switcher-label">View as</span>
          <Dropdown testId="role-switcher" ariaLabel="View as role" align="right"
            value={isViewAs ? role.id : ""}
            onChange={(v) => setViewAs(v || null)}
            options={[
              { value: "", label: "Super Admin (you)" },
              ...roles.filter((r) => !r.isSuperAdmin).map((r) => ({ value: r.id, label: r.name })),
            ]} />
        </div>
        {allowed("master") && (
          <Link className="icon-button topbar-icon-link" href="/master" aria-label="Master settings" title="Master settings">
            <Icon name="settings" size={18} />
          </Link>
        )}
        <div className="notices" ref={noticesRef}>
          <button type="button" className="icon-button" aria-label="Notifications" aria-expanded={noticesOpen} aria-haspopup="true"
            onClick={() => setNoticesOpen((v) => !v)}>
            <Icon name="bell" size={19} />{notices.length > 0 && <i>{notices.length}</i>}
          </button>
          {noticesOpen && (
            <div className="notices-panel" role="menu" aria-label="Notifications">
              <div className="notices-head"><strong>Notifications</strong><span>{notices.length ? `${notices.length} item${notices.length > 1 ? "s" : ""}` : "All caught up"}</span></div>
              {notices.length === 0
                ? <p className="search-empty">No notifications yet — approvals and updates will appear here.</p>
                : notices.map((n) => (
                  <Link key={n.id} href={n.href} className="notice-item" onClick={() => setNoticesOpen(false)}>
                    <span className="nav-icon" style={{ background: `${n.color}1f`, color: n.color }}><Icon name={n.icon} size={16} /></span>
                    <span className="search-hit-text"><strong>{n.title}</strong><small>{n.detail}</small></span>
                    <Icon name="arrow-right" size={15} />
                  </Link>
                ))}
            </div>
          )}
        </div>
        <div className="profile-menu" ref={profileRef}>
          <button type="button" className="profile-trigger" data-testid="profile-menu" aria-haspopup="menu"
            aria-expanded={profileOpen} aria-label="Account menu" onClick={() => setProfileOpen((v) => !v)}>
            <Avatar initials="KR" color="#2563eb" src={me?.avatarUrl} name="Karthik Raja" />
            <span className="profile-text" style={{ display: "grid", lineHeight: 1.2 }}>
              <strong style={{ fontSize: 13.5 }}>Karthik Raja</strong>
              <small data-testid="current-role" style={{ color: "var(--muted)", fontSize: 11.5 }}>CEO • {role.name}{isViewAs ? " (preview)" : ""}</small>
            </span>
            <Icon name="chevron-down" size={15} className="dd-chevron" />
          </button>
          {profileOpen && (
            <div className="profile-pop" role="menu" aria-label="Account">
              <div className="profile-pop-head">
                <strong>Karthik Raja</strong>
                <small>CEO • {role.name}{isViewAs ? " (preview)" : ""}</small>
              </div>
              <Link href="/profile" role="menuitem" data-testid="profile-menu-profile" onClick={() => setProfileOpen(false)}>
                <Icon name="user" size={16} /> My profile
              </Link>
              <Link href="/employees" role="menuitem" onClick={() => setProfileOpen(false)}>
                <Icon name="users" size={16} /> People directory
              </Link>
              <Link href="/login" role="menuitem" onClick={() => setProfileOpen(false)}>
                <Icon name="log-out" size={16} /> Sign out
              </Link>
            </div>
          )}
        </div>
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
      <main id="main-content" className={path === "/chat" ? "main-chat" : undefined}>{denied && page ? <AccessDenied page={page} /> : children}</main>
    </div>
  </div>;
}
export function PageHeader({ eyebrow, title, text, action }: { eyebrow: string; title: string; text: string; action?: React.ReactNode }) {
  return <div className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{text}</p></div>{action}</div>;
}
export function StatCard({ label, value, note, color, icon, trend }: { label: string; value: string; note: string; color: string; icon: IconName; trend?: string }) {
  return <article className="stat-card"><span className="stat-icon" style={{ background: `${color}1f`, color }}><Icon name={icon} size={22} /></span><div className="stat-body"><p>{label}</p><strong>{value}</strong><small>{note}</small></div>{trend && <span className="trend-chip" style={{ background: `${color}1a`, color }}>{trend}</span>}</article>;
}
export function Avatar({ initials, color, size = "", src, name }: {
  initials: string; color: string; size?: string;
  /** Profile image URL/data URL; falls back to coloured initials. */
  src?: string; name?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  if (src && !failed) {
    return (
      <span className={`avatar has-image ${size}`} style={{ background: color }} data-testid="avatar-image">
        {/* eslint-disable-next-line @next/next/no-img-element -- data URL / storage URL avatar */}
        <img src={src} alt={name ? `${name} profile photo` : "Profile photo"} onError={() => setFailed(true)} />
      </span>
    );
  }
  return <span className={`avatar ${size}`} style={{ background: color }} aria-hidden>{initials}</span>;
}
