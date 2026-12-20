/**
 * Role-based access control definitions (frontend demo).
 *
 * A role grants, per page, any of: view / create / edit / delete /
 * approve / export. Granting any non-view action implies view
 * (see normalizeMatrix). The Super Admin preset bypasses every check
 * and is locked. Production must re-enforce all of this server-side
 * (Flask API + Supabase RLS); the UI gating here is not a security
 * boundary on its own.
 */
import type { IconName } from "@/components/icons";

export type PageId =
  | "dashboard" | "employees" | "attendance" | "leaves" | "departments"
  | "payroll" | "projects" | "chat" | "master";

export type ActionId = "view" | "create" | "edit" | "delete" | "approve" | "export";

export interface PageDef {
  id: PageId;
  label: string;
  href: string;
  icon: IconName;
  color: string;
}

export const PAGES: PageDef[] = [
  { id: "dashboard", label: "Dashboard", href: "/", icon: "dashboard", color: "#2563eb" },
  { id: "employees", label: "Employees", href: "/employees", icon: "users", color: "#7c3aed" },
  { id: "attendance", label: "Attendance", href: "/attendance", icon: "clock", color: "#0d9488" },
  { id: "leaves", label: "Leaves", href: "/leaves", icon: "calendar", color: "#db2777" },
  { id: "departments", label: "Departments", href: "/departments", icon: "building", color: "#0891b2" },
  { id: "payroll", label: "Payroll", href: "/payroll", icon: "wallet", color: "#d97706" },
  { id: "projects", label: "Projects", href: "/projects", icon: "kanban", color: "#ea580c" },
  { id: "chat", label: "Team Chat", href: "/chat", icon: "message", color: "#2563eb" },
  { id: "master", label: "Master", href: "/master", icon: "settings", color: "#db2777" },
];

export const ACTIONS: { id: ActionId; label: string }[] = [
  { id: "view", label: "View" },
  { id: "create", label: "Create" },
  { id: "edit", label: "Edit" },
  { id: "delete", label: "Delete" },
  { id: "approve", label: "Approve" },
  { id: "export", label: "Export" },
];

export type PermissionMatrix = Record<PageId, Record<ActionId, boolean>>;

export interface RoleDef {
  id: string;
  name: string;
  description: string;
  colour: string;
  isPreset: boolean;
  isSuperAdmin?: boolean;
  permissions: PermissionMatrix;
}

export const SUPER_ADMIN_ID = "super-admin";

export const ROLE_COLOURS = [
  "#2563eb", "#7c3aed", "#db2777", "#0d9488", "#d97706",
  "#0891b2", "#ea580c", "#65a30d", "#e11d48", "#475569",
] as const;

export function emptyMatrix(): PermissionMatrix {
  return Object.fromEntries(
    PAGES.map((p) => [p.id, Object.fromEntries(ACTIONS.map((a) => [a.id, false]))]),
  ) as PermissionMatrix;
}

export function fullMatrix(): PermissionMatrix {
  return Object.fromEntries(
    PAGES.map((p) => [p.id, Object.fromEntries(ACTIONS.map((a) => [a.id, true]))]),
  ) as PermissionMatrix;
}

/**
 * Coerce unknown/partial input into a complete matrix.
 * Any granted non-view action implies view on that page.
 */
export function normalizeMatrix(input: unknown): PermissionMatrix {
  const out = emptyMatrix();
  if (!input || typeof input !== "object") return out;
  const src = input as Record<string, unknown>;
  for (const page of PAGES) {
    const row = src[page.id];
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    for (const action of ACTIONS) out[page.id][action.id] = r[action.id] === true;
    if (ACTIONS.some((a) => a.id !== "view" && out[page.id][a.id])) out[page.id].view = true;
  }
  return out;
}

/** Build a matrix from a compact spec: page -> granted actions. */
function matrix(spec: Partial<Record<PageId, ActionId[]>>): PermissionMatrix {
  const out = emptyMatrix();
  for (const [page, actions] of Object.entries(spec) as [PageId, ActionId[]][]) {
    for (const action of actions) out[page][action] = true;
  }
  return normalizeMatrix(out);
}

export function presetRoles(): RoleDef[] {
  return [
    {
      id: SUPER_ADMIN_ID,
      name: "Super Admin",
      description: "Full access to every page and action. Locked — cannot be edited or deleted.",
      colour: "#7c3aed",
      isPreset: true,
      isSuperAdmin: true,
      permissions: fullMatrix(),
    },
    {
      id: "hr",
      name: "HR",
      description: "People operations: employees, attendance, leave approvals and org structure.",
      colour: "#db2777",
      isPreset: true,
      permissions: matrix({
        dashboard: ["view"],
        employees: ["view", "create", "edit", "export"],
        attendance: ["view", "edit", "approve", "export"],
        leaves: ["view", "create", "edit", "approve", "export"],
        departments: ["view", "create", "edit"],
        payroll: ["view"],
        projects: ["view", "create", "edit"],
        chat: ["view", "create", "edit"],
        master: ["view"],
      }),
    },
    {
      id: "finance",
      name: "Finance",
      description: "Payroll runs, salary edits and payroll exports. Read-only elsewhere.",
      colour: "#d97706",
      isPreset: true,
      permissions: matrix({
        dashboard: ["view"],
        employees: ["view", "export"],
        attendance: ["view"],
        leaves: ["view"],
        departments: ["view"],
        payroll: ["view", "create", "edit", "approve", "export"],
        projects: ["view"],
        chat: ["view", "create"],
        master: ["view"],
      }),
    },
    {
      id: "manager",
      name: "Manager",
      description: "Team oversight: leave and attendance approvals, projects. No payroll or master access.",
      colour: "#2563eb",
      isPreset: true,
      permissions: matrix({
        dashboard: ["view"],
        employees: ["view", "export"],
        attendance: ["view", "approve", "export"],
        leaves: ["view", "create", "approve"],
        departments: ["view"],
        projects: ["view", "create", "edit", "approve"],
        chat: ["view", "create", "edit"],
      }),
    },
    {
      id: "employee",
      name: "Employee",
      description: "Self-service: clock in, apply for leave, projects and team chat. No payroll or master access.",
      colour: "#0d9488",
      isPreset: true,
      permissions: matrix({
        dashboard: ["view"],
        employees: ["view"],
        attendance: ["view", "create"],
        leaves: ["view", "create"],
        departments: ["view"],
        projects: ["view", "create", "edit"],
        chat: ["view", "create"],
      }),
    },
  ];
}

/** Permission check. Super Admin bypasses; any non-view grant implies view. */
export function can(role: RoleDef | null | undefined, page: PageId, action: ActionId): boolean {
  if (!role) return false;
  if (role.isSuperAdmin) return true;
  const row = role.permissions?.[page];
  if (!row) return false;
  if (action === "view") return row.view === true || ACTIONS.some((a) => a.id !== "view" && row[a.id] === true);
  return row[action] === true;
}

/** Map a pathname to its page definition (null for login/unknown routes). */
export function pageForPath(pathname: string | null | undefined): PageDef | null {
  if (!pathname) return null;
  if (pathname === "/") return PAGES[0];
  // Longest href first so /master/roles -> master, /payroll/payslip -> payroll.
  const match = [...PAGES]
    .filter((p) => p.href !== "/")
    .sort((a, b) => b.href.length - a.href.length)
    .find((p) => pathname === p.href || pathname.startsWith(`${p.href}/`));
  return match ?? null;
}

export function pageIdForPath(pathname: string | null | undefined): PageId | null {
  return pageForPath(pathname)?.id ?? null;
}

/** First page (in nav order) the role may view — a safe landing target. */
export function firstAllowedPage(role: RoleDef | null | undefined): PageDef | null {
  return PAGES.find((p) => can(role, p.id, "view")) ?? null;
}

export function slugifyRoleId(name: string, existing: RoleDef[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "role";
  let id = base;
  let n = 2;
  while (existing.some((r) => r.id === id)) id = `${base}-${n++}`;
  return id;
}
