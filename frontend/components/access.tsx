"use client";
/**
 * Access helpers: the effective role is Super Admin ("you") unless a
 * view-as preview role is selected in the store. Enforcement is UI-level
 * for this demo; production must re-check server-side.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { useMaster } from "@/lib/master-store";
import {
  PAGES,
  SUPER_ADMIN_ID,
  can as roleCan,
  firstAllowedPage,
  type ActionId,
  type PageDef,
  type PageId,
  type RoleDef,
} from "@/lib/rbac";
import { Icon } from "./icons";
import { Illustration } from "./illustrations";

export interface Access {
  /** Effective role (preview role when viewing as, else Super Admin). */
  role: RoleDef;
  isViewAs: boolean;
  /** False until localStorage has loaded — don't gate/deny before then. */
  ready: boolean;
  roles: RoleDef[];
  can: (page: PageId, action: ActionId) => boolean;
  setViewAs: (roleId: string | null) => void;
}

export function useAccess(): Access {
  const { state, ready, update } = useMaster();
  const superAdmin =
    state.rbacRoles.find((r) => r.isSuperAdmin) ??
    state.rbacRoles.find((r) => r.id === SUPER_ADMIN_ID) ??
    state.rbacRoles[0];
  const preview = state.viewAsRoleId
    ? state.rbacRoles.find((r) => r.id === state.viewAsRoleId && !r.isSuperAdmin)
    : undefined;
  const role = preview ?? superAdmin;
  return {
    role,
    isViewAs: Boolean(preview),
    ready,
    roles: state.rbacRoles,
    can: (page, action) => roleCan(role, page, action),
    setViewAs: (roleId) =>
      update({ viewAsRoleId: !roleId || roleId === SUPER_ADMIN_ID ? null : roleId }),
  };
}

/** Render children only when the effective role may perform the action. */
export function Gate({
  page,
  action,
  children,
  fallback = null,
}: {
  page: PageId;
  action: ActionId;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { can, ready } = useAccess();
  if (!ready) return <>{children}</>;
  return <>{can(page, action) ? children : fallback}</>;
}

export function AccessDenied({ page }: { page: PageDef | PageId }) {
  const { role, isViewAs, setViewAs } = useAccess();
  const def = typeof page === "string" ? PAGES.find((p) => p.id === page) : page;
  const allowed = firstAllowedPage(role);
  return (
    <section className="card access-denied" data-testid="access-denied">
      <div className="access-denied-copy">
        <p className="eyebrow">Access restricted</p>
        <h1>
          <Icon name="shield" size={30} /> {def ? `${def.label} isn't available` : "Page isn't available"}{" "}
          for the {role.name} role
        </h1>
        <p className="muted">
          The <strong>{role.name}</strong> role does not have view permission for{" "}
          <strong>{def?.label ?? "this page"}</strong>.
          {isViewAs
            ? " You are previewing this role — exit the preview to return to Super Admin access."
            : " Ask a Super Admin to update this role in Master → Roles if access is needed."}
        </p>
        <div className="access-denied-actions">
          {isViewAs && (
            <button className="button" data-testid="access-denied-exit" onClick={() => setViewAs(null)}>
              <Icon name="eye" size={17} /> Exit preview
            </button>
          )}
          {allowed && allowed.id !== def?.id && (
            <Link className="button secondary" data-testid="access-denied-back" href={allowed.href}>
              <Icon name="arrow-left" size={17} /> Back to {allowed.label}
            </Link>
          )}
        </div>
      </div>
      <Illustration variant="empty" className="access-denied-art" />
    </section>
  );
}
