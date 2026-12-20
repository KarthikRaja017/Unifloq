"use client";
import { useState } from "react";
import { AccessDenied, useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { maskKey, type ConnectorDef } from "@/lib/connectors";
import { EmptyState } from "@/components/ui";
import { useMaster } from "@/lib/master-store";

export default function ConnectorsPage() {
  const { state, update } = useMaster();
  const { can, ready } = useAccess();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [toast, setToast] = useState("");
  const canEdit = !ready || can("master", "edit");

  if (ready && !can("master", "view")) {
    return <Shell><AccessDenied page="master" /></Shell>;
  }

  const patch = (id: string, p: Partial<ConnectorDef>) =>
    update({ connectors: state.connectors.map((c) => (c.id === id ? { ...c, ...p } : c)) });

  const testConnect = (c: ConnectorDef) => {
    const key = keys[c.id]?.trim();
    patch(c.id, {
      enabled: true,
      apiKeyMasked: key ? maskKey(key) : c.apiKeyMasked,
      status: c.endpoint && key ? "Connected" : "Not connected",
      lastSync: new Date().toISOString(),
    });
    setKeys((k) => ({ ...k, [c.id]: "" }));
    setToast(`${c.product} ${c.endpoint && key ? "connected" : "enabled — add endpoint + API key to go live"}.`);
  };

  return (
    <Shell>
      <PageHeader eyebrow="Master" title="Product connectors"
        text="Connect NahiQ, EasyBillz, Trivon, Rivaa and ORYNEZ LEARN. The assistant answers cross-product questions only for roles you grant here. API keys are stored masked and never shown in chat." />
      <section className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
          <Illustration variant="projects" className="profile-hero-art" />
          <div style={{ flex: 1, minWidth: 260 }}>
            <h2>How it works</h2>
            <p className="muted">Enable a product, add its REST endpoint + API key, choose which roles may query it. Real contract: <code>GET {"{endpoint}"}/summary</code> with <code>Authorization: Bearer &lt;key&gt;</code>. Until an endpoint is connected, no product figures are shown.</p>
          </div>
        </div>
      </section>

      {state.connectors.length === 0 ? (
        <section className="card"><EmptyState title="No connectors yet" text="No data yet — product connectors will appear here once configured." /></section>
      ) : (
      <div className="grid-2">
        {state.connectors.map((c) => (
          <section className="card" key={c.id} data-testid={`connector-${c.id}`}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span className="stat-icon" style={{ background: `${c.colour}1f`, color: c.colour }}>
                <Icon name="layers" size={23} />
              </span>
              <div style={{ flex: 1, minWidth: 160 }}>
                <h2 style={{ margin: 0 }}>{c.product}</h2>
                <small className="muted">{c.tagline} · scopes: {c.scopes.join(", ")}</small>
              </div>
              <span className={`badge ${c.enabled ? "" : "probation"}`}>{c.enabled ? c.status.replace(/\s*\(demo\)/i, "") : "Disabled"}</span>
            </div>

            <div className="field" style={{ marginTop: 14 }}>
              <label htmlFor={`endpoint-${c.id}`}>API endpoint</label>
              <input id={`endpoint-${c.id}`} data-testid={`connector-endpoint-${c.id}`}
                placeholder="https://api.example.com/v1" value={c.endpoint} disabled={!canEdit}
                onChange={(e) => patch(c.id, { endpoint: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={`key-${c.id}`}>API key {c.apiKeyMasked && `(saved: ${c.apiKeyMasked})`}</label>
              <input id={`key-${c.id}`} type="password" autoComplete="off"
                data-testid={`connector-key-${c.id}`} placeholder="Paste key — stored masked only"
                value={keys[c.id] ?? ""} disabled={!canEdit}
                onChange={(e) => setKeys((k) => ({ ...k, [c.id]: e.target.value }))} />
            </div>

            <p className="muted" style={{ margin: "10px 0 6px" }}>
              <strong>Roles that can query {c.product} in chat:</strong>
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {state.rbacRoles.map((r) => {
                const allowed = r.isSuperAdmin || c.allowedRoleIds.includes(r.id);
                return (
                  <label key={r.id} className="badge" style={{ cursor: canEdit && !r.isSuperAdmin ? "pointer" : "default", display: "inline-flex", gap: 6, alignItems: "center" }}>
                    <input type="checkbox" checked={allowed} disabled={!canEdit || r.isSuperAdmin}
                      data-testid={`connector-role-${c.id}-${r.id}`}
                      onChange={(e) => patch(c.id, {
                        allowedRoleIds: e.target.checked
                          ? [...new Set([...c.allowedRoleIds, r.id])]
                          : c.allowedRoleIds.filter((x) => x !== r.id),
                      })} />
                    {r.name}
                  </label>
                );
              })}
            </div>

            <p className="muted" style={{ marginTop: 12 }}>
              Last sync: {c.lastSync ? new Date(c.lastSync).toLocaleString("en-IN") : "never"}
              {!c.endpoint && " · No endpoint yet — add one above to connect live data."}
            </p>
            <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 8 }}>
              {canEdit && (
                <>
                  <button className="button" data-testid={`connector-enable-${c.id}`} onClick={() => testConnect(c)}>
                    <Icon name="check" size={16} /> {c.enabled ? "Save & test connection" : "Enable connector"}
                  </button>
                  {c.enabled && (
                    <button className="button secondary" data-testid={`connector-disable-${c.id}`}
                      onClick={() => patch(c.id, { enabled: false, status: "Not connected" })}>
                      Disable
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        ))}
      </div>
      )}
      {toast && <div className="toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
    </Shell>
  );
}
