"use client";
/**
 * Connected Apps — separate tab for Orynez products. Role-scoped:
 * a role without connector access doesn't see the product or its data.
 * Admin configures per-role data scopes here. Demo data labelled until
 * real APIs connect (see docs/CONNECTED-APPS-PLAN.md).
 */
import Link from "next/link";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { CONNECTOR_DEMO_DATA, type ConnectorDef } from "@/lib/connectors";
import { useMaster } from "@/lib/master-store";

export default function ProductsPage() {
  const { state, update } = useMaster();
  const { can, ready, role } = useAccess();
  const [toast, setToast] = useState("");
  const isAdmin = !ready || can("master", "edit");
  const visible = state.connectors.filter((c) =>
    c.id !== "unifloq" &&
    (role.isSuperAdmin || c.allowedRoleIds.includes(role.id) || isAdmin));

  const patch = (id: string, p: Partial<ConnectorDef>) =>
    update({ connectors: state.connectors.map((c) => (c.id === id ? { ...c, ...p } : c)) });

  const toggleScope = (c: ConnectorDef, roleId: string, scope: string, on: boolean) => {
    const current = c.roleScopes?.[roleId] ?? (c.allowedRoleIds.includes(roleId) ? [...c.scopes] : []);
    const next = on ? [...new Set([...current, scope])] : current.filter((s) => s !== scope);
    patch(c.id, {
      roleScopes: { ...(c.roleScopes ?? {}), [roleId]: next },
      allowedRoleIds: next.length
        ? [...new Set([...c.allowedRoleIds, roleId])]
        : c.allowedRoleIds.filter((r) => r !== roleId),
    });
  };

  return (
    <Shell>
      <PageHeader eyebrow="Orynez ecosystem" title="Connected Apps"
        text="Access every Orynez product from Unifloq. Each app stays deployed separately; Unifloq connects via API with role + data-scope permissions. Demo data is labelled until live APIs connect." />

      <section className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
          <Illustration variant="projects" className="profile-hero-art" />
          <div style={{ flex: 1, minWidth: 260 }}>
            <h2>How each app runs here</h2>
            <p className="muted">
              Products stay on Vercel/Render. Unifloq backend proxies their APIs with
              service tokens (keys never reach the browser), shared SSO login, deep-link
              open, webhooks into notifications, and audit logs. Full plan:{" "}
              <code>docs/CONNECTED-APPS-PLAN.md</code> in the repo.
            </p>
            {isAdmin && <Link className="button secondary" href="/master/connectors">
              <Icon name="settings" size={16} /> Connector settings (endpoint + keys)
            </Link>}
          </div>
        </div>
      </section>

      {visible.length === 0 ? (
        <section className="card" data-testid="products-empty">
          <Illustration variant="empty" />
          <h2>No connected apps for the {role.name} role</h2>
          <p className="muted">Ask a Super Admin to grant product access in Connected Apps / Master → Connectors.</p>
        </section>
      ) : (
        <div className="grid-2">
          {visible.map((c) => {
            const demo = CONNECTOR_DEMO_DATA[c.id];
            const myScopes = role.isSuperAdmin ? c.scopes : (c.roleScopes?.[role.id] ?? c.scopes);
            return (
              <section className="card" key={c.id} data-testid={`product-${c.id}`}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span className="stat-icon" style={{ background: `${c.colour}1f`, color: c.colour }}>
                    <Icon name="layers" size={23} />
                  </span>
                  <div style={{ flex: 1, minWidth: 150 }}>
                    <h2 style={{ margin: 0 }}>{c.product}</h2>
                    <small className="muted">{c.tagline}</small>
                  </div>
                  <span className={`badge ${c.enabled ? "" : "probation"}`}>{c.enabled ? c.status : "Not connected"}</span>
                </div>

                {c.enabled ? (
                  <>
                    <div className="grid-3" style={{ marginTop: 16 }}>
                      {demo.rows.filter(([k]) => myScopes.some((s) => k.toLowerCase().includes(s.replace(/s$/, "")) || s === "revenue" && k.toLowerCase().includes("revenue"))).map(([k, v]) => (
                        <div key={k} className="role-summary" style={{ display: "grid" }}>
                          <small className="muted">{k}</small><strong>{v}</strong>
                        </div>
                      ))}
                    </div>
                    <p className="muted" style={{ marginTop: 10 }}>{demo.headline}</p>
                  </>
                ) : (
                  <p className="muted" style={{ marginTop: 14 }}>Not connected yet. {isAdmin ? "Enable it to see data widgets and chatbot answers." : "Ask admin to connect it."}</p>
                )}

                <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 12 }}>
                  {c.enabled && (
                    <a className="button" href={c.endpoint || "#"} target="_blank" rel="noreferrer"
                      data-testid={`product-open-${c.id}`}
                      onClick={(e) => { if (!c.endpoint) { e.preventDefault(); setToast(`${c.product} demo mode — add its live URL in Master → Connectors to open the real app.`); } }}>
                      Open {c.product} <Icon name="arrow-right" size={16} />
                    </a>
                  )}
                  {isAdmin && (
                    <button className="button secondary" data-testid={`product-toggle-${c.id}`}
                      onClick={() => {
                        patch(c.id, { enabled: !c.enabled, status: !c.enabled ? "Connected (demo)" : "Not connected", lastSync: !c.enabled ? new Date().toISOString() : c.lastSync });
                        setToast(`${c.product} ${!c.enabled ? "connected (demo data)" : "disconnected"}.`);
                      }}>
                      {c.enabled ? "Disconnect" : "Connect"}
                    </button>
                  )}
                </div>

                {isAdmin && (
                  <div style={{ marginTop: 16 }}>
                    <p className="muted" style={{ margin: "0 0 8px" }}><strong>Data access by role</strong> — tick scopes each role may see:</p>
                    {state.rbacRoles.filter((r) => !r.isSuperAdmin).map((r) => (
                      <div key={r.id} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
                        <strong style={{ minWidth: 92 }}>{r.name}</strong>
                        {c.scopes.map((scope) => {
                          const on = c.allowedRoleIds.includes(r.id) &&
                            ((c.roleScopes?.[r.id] ?? c.scopes).includes(scope));
                          return (
                            <label key={scope} className="badge" style={{ cursor: "pointer", display: "inline-flex", gap: 6, alignItems: "center" }}>
                              <input type="checkbox" checked={on}
                                data-testid={`scope-${c.id}-${r.id}-${scope}`}
                                onChange={(e) => toggleScope(c, r.id, scope, e.target.checked)} />
                              {scope}
                            </label>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      {toast && <div className="toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
    </Shell>
  );
}
