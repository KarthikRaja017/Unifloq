"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon, type IconName } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { Dropdown, EmptyState } from "@/components/ui";
import {
  defaultMasterState,
  useMaster,
  type MasterState,
} from "@/lib/master-store";

const TABS: { id: string; label: string; icon: IconName; color: string }[] = [
  { id: "company", label: "Company", icon: "building", color: "#2563eb" },
  { id: "payroll", label: "Payroll Rules", icon: "wallet", color: "#d97706" },
  { id: "components", label: "Salary Components", icon: "layers", color: "#7c3aed" },
  { id: "attendance", label: "Attendance & Geofence", icon: "map-pin", color: "#0d9488" },
  { id: "invoice", label: "Invoice", icon: "file-text", color: "#db2777" },
  { id: "leave", label: "Leave Types", icon: "calendar", color: "#0891b2" },
  { id: "org", label: "Departments / Designations", icon: "users", color: "#ea580c" },
  { id: "roles", label: "Roles", icon: "shield", color: "#65a30d" },
];

// RBAC state (rbacRoles / employeeRoles / viewAsRoleId) is managed in the
// role builder and saved immediately — it is not part of this draft, so
// Save here can never overwrite role changes.
type Draft = Omit<MasterState, "salaries" | "attendanceRecords" | "payrollRuns" | "rbacRoles" | "employeeRoles" | "viewAsRoleId" | "extraEmployees" | "leaveRequests" | "assistantNotes" | "holidays" | "connectors" | "profileImages">;
const toDraft = (s: MasterState): Draft => ({
  company: s.company, payroll: s.payroll, components: s.components,
  departments: s.departments, designations: s.designations, leaveTypes: s.leaveTypes,
  attendance: s.attendance, invoice: s.invoice,
});

export default function MasterPage() {
  const { state, ready, update, reset } = useMaster();
  const { can } = useAccess();
  const canEditMaster = !ready || can("master", "edit");
  const [tab, setTab] = useState("company");
  const [draft, setDraft] = useState<Draft>(() => toDraft(defaultMasterState()));
  const [toast, setToast] = useState("");
  const synced = useRef(false);

  useEffect(() => {
    if (ready && !synced.current) { setDraft(toDraft(state)); synced.current = true; }
  }, [ready, state]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const save = () => {
    update(draft);
    setToast("Master settings saved — payroll, invoice and attendance now use these values.");
  };
  const resetAll = () => {
    reset();
    setDraft(toDraft(defaultMasterState()));
    setToast("Master settings reset to defaults.");
  };

  const num = (v: string) => (v === "" ? 0 : Number(v) || 0);
  const c = draft.company, p = draft.payroll, a = draft.attendance, inv = draft.invoice;
  const setCompany = (patch: Partial<Draft["company"]>) => setDraft((d) => ({ ...d, company: { ...d.company, ...patch } }));
  const setPayroll = (patch: Partial<Draft["payroll"]>) => setDraft((d) => ({ ...d, payroll: { ...d.payroll, ...patch } }));
  const setAttendance = (patch: Partial<Draft["attendance"]>) => setDraft((d) => ({ ...d, attendance: { ...d.attendance, ...patch } }));
  const setInvoice = (patch: Partial<Draft["invoice"]>) => setDraft((d) => ({ ...d, invoice: { ...d.invoice, ...patch } }));

  const textField = (label: string, value: string, onChange: (v: string) => void, testid?: string, hint?: string) => (
    <label className="field" key={label}>{label}
      <input data-testid={testid} value={value} onChange={(e) => onChange(e.target.value)} />
      {hint && <small>{hint}</small>}
    </label>
  );
  const numField = (label: string, value: number, onChange: (v: number) => void, testid?: string, hint?: string, step = "any") => (
    <label className="field" key={label}>{label}
      <input data-testid={testid} type="number" step={step} value={value} onChange={(e) => onChange(num(e.target.value))} />
      {hint && <small>{hint}</small>}
    </label>
  );
  const boolField = (label: string, value: boolean, onChange: (v: boolean) => void, testid?: string, hint?: string) => (
    <label className="field" key={label}>{label}
      <span className="switch"><input data-testid={testid} type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> {value ? "Enabled" : "Disabled"}</span>
      {hint && <small>{hint}</small>}
    </label>
  );

  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <Shell>
      <PageHeader
        eyebrow="Master settings"
        title="One place. Every rule."
        text="Company, payroll, attendance and invoice configuration. Save applies instantly — changes flow straight into payroll runs, payslips/invoices and the attendance geofence."
        action={canEditMaster ? (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="button secondary" data-testid="master-reset" onClick={resetAll}><Icon name="rotate-ccw" size={17} /> Reset defaults</button>
            <button className="button" data-testid="master-save" onClick={save}><Icon name="save" size={17} /> Save settings</button>
          </div>
        ) : undefined}
      />
      <div className="note-banner">
        <Icon name="shield" size={20} />
        <span><strong>Workspace settings:</strong> changes save in this workspace and flow into payroll, payslips, invoices and attendance. Fill in real company, GSTIN, PAN and bank values before issuing documents.</span>
      </div>

      {!canEditMaster && (
        <div className="note-banner" data-testid="master-readonly">
          <Icon name="shield" size={20} />
          <span><strong>Read-only:</strong> your current role can view master settings but not change them (Master → edit permission required).</span>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Master settings sections">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} data-testid={`master-tab-${t.id}`}
            className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={16} /> {t.label}
          </button>
        ))}
      </div>

      <fieldset className="rbac-fieldset" disabled={!canEditMaster}>
      <section className="card">
        <div className="section-title">
          <span className="stat-icon" style={{ background: `${active.color}1f`, color: active.color }}><Icon name={active.icon} size={22} /></span>
          <h2 style={{ margin: 0 }}>{active.label}</h2>
        </div>

        {tab === "company" && (
          <>
            <p className="muted">Shown on every payslip and invoice header.</p>
            <div className="form-grid">
              {textField("Company name", c.name, (v) => setCompany({ name: v }), "master-company-name")}
              {textField("Legal name", c.legalName, (v) => setCompany({ legalName: v }), "master-legal-name")}
              {textField("Address", c.address, (v) => setCompany({ address: v }), "master-company-address")}
              {textField("City", c.city, (v) => setCompany({ city: v }))}
              {textField("GSTIN", c.gstin, (v) => setCompany({ gstin: v }), "master-gstin", "Printed on invoices.")}
              {textField("PAN", c.pan, (v) => setCompany({ pan: v }), "master-pan", "Printed on payslips/invoices.")}
              {textField("Email", c.email, (v) => setCompany({ email: v }))}
              {textField("Phone", c.phone, (v) => setCompany({ phone: v }))}
              {textField("Logo text", c.logoText, (v) => setCompany({ logoText: v }), "master-logo-text", "Wordmark printed on payslips/invoices.")}
              {textField("Website", c.website, (v) => setCompany({ website: v }))}
            </div>
          </>
        )}

        {tab === "payroll" && (
          <>
            <p className="muted">Statutory rules used by every payroll run and payslip. Verify against current PF / ESI / PT / TDS rules before payout.</p>
            <div className="form-grid">
              {numField("Basic % of gross", p.basicPct, (v) => setPayroll({ basicPct: v }), "master-basic-pct")}
              {numField("HRA % of basic", p.hraPctOfBasic, (v) => setPayroll({ hraPctOfBasic: v }), "master-hra-pct")}
              {numField("PF rate % (employee)", p.pfRate, (v) => setPayroll({ pfRate: v }), "master-pf-rate")}
              {numField("PF wage cap ₹/month", p.pfWageCap, (v) => setPayroll({ pfWageCap: v }), "master-pf-wage-cap")}
              {numField("PF max ₹/month (0 = no cap)", p.pfMax, (v) => setPayroll({ pfMax: v }), "master-pf-max")}
              {numField("ESI employee %", p.esiEmployee, (v) => setPayroll({ esiEmployee: v }), "master-esi-employee")}
              {numField("ESI employer %", p.esiEmployer, (v) => setPayroll({ esiEmployer: v }), "master-esi-employer")}
              {numField("ESI wage limit ₹/month", p.esiLimit, (v) => setPayroll({ esiLimit: v }), "master-esi-limit", "ESI applies only when monthly gross is at or below this.")}
              {numField("Standard days (LOP divisor)", p.standardDays, (v) => setPayroll({ standardDays: v }), "master-standard-days")}
              {boolField("TDS (new regime, approx.)", p.tdsEnabled, (v) => setPayroll({ tdsEnabled: v }), "master-tds-enabled", "Approximate monthly TDS; actual depends on declarations.")}
            </div>
            <h3 style={{ marginTop: 26 }}>Professional tax slabs (monthly gross → PT ₹)</h3>
            {p.ptSlabs.length === 0 && <EmptyState compact icon="wallet" title="No PT slabs yet" text="No data yet — add a slab below; payroll will apply it automatically." />}
            <div className="data-table-wrap"><table className="data-table">
              <thead><tr><th>Gross up to ₹ (blank = above)</th><th className="num">PT amount ₹</th><th aria-label="Remove" /></tr></thead>
              <tbody>
                {p.ptSlabs.map((slab, i) => (
                  <tr key={i}>
                    <td><input type="number" data-testid={`master-pt-upto-${i}`} value={slab.upTo ?? ""}
                      onChange={(e) => setPayroll({ ptSlabs: p.ptSlabs.map((s, j) => j === i ? { ...s, upTo: e.target.value === "" ? null : num(e.target.value) } : s) })} /></td>
                    <td className="num"><input type="number" data-testid={`master-pt-amount-${i}`} value={slab.amount}
                      onChange={(e) => setPayroll({ ptSlabs: p.ptSlabs.map((s, j) => j === i ? { ...s, amount: num(e.target.value) } : s) })} /></td>
                    <td><button className="icon-btn" aria-label={`Remove PT slab ${i + 1}`} onClick={() => setPayroll({ ptSlabs: p.ptSlabs.filter((_, j) => j !== i) })}><Icon name="trash" size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <button className="button secondary" style={{ marginTop: 14 }} data-testid="master-pt-add"
              onClick={() => setPayroll({ ptSlabs: [...p.ptSlabs, { upTo: null, amount: 0 }] })}>
              <Icon name="plus" size={16} /> Add slab
            </button>
          </>
        )}

        {tab === "components" && (
          <>
            <p className="muted">Extra earnings/deductions beyond Basic, HRA and Special Allowance. Active components flow into payroll and payslips. % is of monthly gross.</p>
            {draft.components.length === 0 && <EmptyState compact icon="layers" title="No salary components yet" text="No data yet — add a component below and it will flow into payroll." />}
            <div className="data-table-wrap"><table className="data-table">
              <thead><tr><th>Name</th><th className="col-hide">Type</th><th className="col-hide">Calc</th><th className="num">Value</th><th>Active</th><th aria-label="Remove" /></tr></thead>
              <tbody>
                {draft.components.map((comp, i) => {
                  const patch = (x: Partial<typeof comp>) => setDraft((d) => ({ ...d, components: d.components.map((y, j) => j === i ? { ...y, ...x } : y) }));
                  return (
                    <tr key={comp.id}>
                      <td><input type="text" data-testid={`component-name-${comp.id}`} value={comp.name} onChange={(e) => patch({ name: e.target.value })} /></td>
                      <td className="col-hide"><Dropdown size="sm" ariaLabel="Component type" value={comp.type}
                        onChange={(v) => patch({ type: v as typeof comp.type })}
                        options={[{ value: "earning", label: "Earning" }, { value: "deduction", label: "Deduction" }]} /></td>
                      <td className="col-hide"><Dropdown size="sm" ariaLabel="Calculation type" value={comp.calc}
                        onChange={(v) => patch({ calc: v as typeof comp.calc })}
                        options={[{ value: "flat", label: "Flat ₹" }, { value: "pct", label: "% of gross" }]} /></td>
                      <td className="num"><input type="number" value={comp.value} onChange={(e) => patch({ value: num(e.target.value) })} aria-label="Component value" /></td>
                      <td><input type="checkbox" style={{ width: 20, height: 20, accentColor: "var(--teal)" }} checked={comp.active} onChange={(e) => patch({ active: e.target.checked })} aria-label={`Activate ${comp.name}`} /></td>
                      <td><button className="icon-btn" aria-label={`Remove ${comp.name}`} onClick={() => setDraft((d) => ({ ...d, components: d.components.filter((_, j) => j !== i) }))}><Icon name="trash" size={16} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
            <button className="button secondary" style={{ marginTop: 14 }} data-testid="component-add"
              onClick={() => setDraft((d) => ({ ...d, components: [...d.components, { id: `cmp-${Date.now()}`, name: "New component", type: "earning", calc: "flat", value: 0, active: true }] }))}>
              <Icon name="plus" size={16} /> Add component
            </button>
          </>
        )}

        {tab === "attendance" && (
          <>
            <p className="muted">Office geofence and clock-in rules used on the Attendance page.</p>
            <div className="form-grid">
              {textField("Office name", a.officeName, (v) => setAttendance({ officeName: v }), "master-office-name")}
              {numField("Geofence radius (metres)", a.radiusM, (v) => setAttendance({ radiusM: v }), "master-geofence-radius")}
              {numField("Office latitude", a.lat, (v) => setAttendance({ lat: v }), "master-office-lat", "Default: Chennai (13.0827).", "0.0001")}
              {numField("Office longitude", a.lng, (v) => setAttendance({ lng: v }), "master-office-lng", "Default: Chennai (80.2707).", "0.0001")}
              {textField("Shift start (HH:MM)", a.shiftStart, (v) => setAttendance({ shiftStart: v }), "master-shift-start")}
              {textField("Shift end (HH:MM)", a.shiftEnd, (v) => setAttendance({ shiftEnd: v }), "master-shift-end")}
              {numField("Grace minutes", a.graceMins, (v) => setAttendance({ graceMins: v }), "master-grace-mins")}
              {boolField("Require location", a.requireLocation, (v) => setAttendance({ requireLocation: v }), "master-require-location")}
              {boolField("Require PIN", a.requirePin, (v) => setAttendance({ requirePin: v }), "master-require-pin")}
              {boolField("Allow biometric (passkey)", a.allowBiometric, (v) => setAttendance({ allowBiometric: v }), "master-allow-biometric", "Phone fingerprint/face via WebAuthn passkey; needs HTTPS + supported device.")}
            </div>
          </>
        )}

        {tab === "invoice" && (
          <>
            <p className="muted">Numbering, GST and bank details printed on payslip/invoice documents.</p>
            <div className="form-grid">
              {textField("Invoice prefix", inv.prefix, (v) => setInvoice({ prefix: v }), "master-invoice-prefix")}
              {textField("Payslip prefix", inv.payslipPrefix, (v) => setInvoice({ payslipPrefix: v }), "master-payslip-prefix")}
              {numField("Next number", inv.nextNumber, (v) => setInvoice({ nextNumber: v }), "master-invoice-next-number")}
              {numField("GST rate %", inv.taxRate, (v) => setInvoice({ taxRate: v }), "master-gst-rate")}
              {textField("Bank name", inv.bankName, (v) => setInvoice({ bankName: v }))}
              {textField("Bank account (masked)", inv.bankAccountMasked, (v) => setInvoice({ bankAccountMasked: v }), "master-bank-masked", "Keep masked — never store a full account number here.")}
              {textField("IFSC", inv.ifsc, (v) => setInvoice({ ifsc: v }))}
              {textField("Signatory", inv.signatory, (v) => setInvoice({ signatory: v }), "master-signatory")}
              {textField("Signatory title", inv.signatoryTitle, (v) => setInvoice({ signatoryTitle: v }))}
              <label className="field full">Terms
                <textarea rows={3} data-testid="master-invoice-terms" value={inv.terms} onChange={(e) => setInvoice({ terms: e.target.value })} />
              </label>
            </div>
          </>
        )}

        {tab === "leave" && (
          <>
            <p className="muted">Leave categories and yearly entitlement.</p>
            {draft.leaveTypes.length === 0 && <EmptyState compact icon="calendar" title="No leave types yet" text="No data yet — add a leave type below so the team can apply for leave." />}
            <div className="data-table-wrap"><table className="data-table">
              <thead><tr><th>Name</th><th className="num">Days / year</th><th>Paid</th><th aria-label="Remove" /></tr></thead>
              <tbody>
                {draft.leaveTypes.map((lt, i) => {
                  const patch = (x: Partial<typeof lt>) => setDraft((d) => ({ ...d, leaveTypes: d.leaveTypes.map((y, j) => j === i ? { ...y, ...x } : y) }));
                  return (
                    <tr key={lt.id}>
                      <td><input type="text" value={lt.name} onChange={(e) => patch({ name: e.target.value })} aria-label="Leave type name" /></td>
                      <td className="num"><input type="number" className="small" value={lt.daysPerYear} onChange={(e) => patch({ daysPerYear: num(e.target.value) })} aria-label="Days per year" /></td>
                      <td><input type="checkbox" style={{ width: 20, height: 20, accentColor: "var(--teal)" }} checked={lt.paid} onChange={(e) => patch({ paid: e.target.checked })} aria-label={`${lt.name} paid`} /></td>
                      <td><button className="icon-btn" aria-label={`Remove ${lt.name}`} onClick={() => setDraft((d) => ({ ...d, leaveTypes: d.leaveTypes.filter((_, j) => j !== i) }))}><Icon name="trash" size={16} /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
            <button className="button secondary" style={{ marginTop: 14 }} data-testid="leave-type-add"
              onClick={() => setDraft((d) => ({ ...d, leaveTypes: [...d.leaveTypes, { id: `lv-${Date.now()}`, name: "New leave type", daysPerYear: 0, paid: true }] }))}>
              <Icon name="plus" size={16} /> Add leave type
            </button>
          </>
        )}

        {tab === "org" && (
          <div className="grid-2">
            {(["departments", "designations"] as const).map((key) => (
              <div key={key}>
                <h3 style={{ textTransform: "capitalize" }}>{key}</h3>
                <div className="list-editor">
                  {draft[key].length === 0 && <p className="muted">No {key} yet — add the first one below.</p>}
                  {draft[key].map((item, i) => (
                    <div className="row" key={`${key}-${i}`}>
                      <input value={item} aria-label={`${key} ${i + 1}`}
                        onChange={(e) => setDraft((d) => ({ ...d, [key]: d[key].map((y, j) => j === i ? e.target.value : y) }))} />
                      <button className="icon-btn" aria-label={`Remove ${item}`}
                        onClick={() => setDraft((d) => ({ ...d, [key]: d[key].filter((_, j) => j !== i) }))}><Icon name="trash" size={16} /></button>
                    </div>
                  ))}
                  <button className="button secondary" data-testid={`${key}-add`}
                    onClick={() => setDraft((d) => ({ ...d, [key]: [...d[key], key === "departments" ? "New department" : "New designation"] }))}>
                    <Icon name="plus" size={16} /> Add {key === "departments" ? "department" : "designation"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "roles" && (
          <>
            <p className="muted">
              Roles control which pages each person can view and what they can do there
              (create, edit, delete, approve, export). Build roles, set the permission
              matrix, assign employees and preview any role in the role builder.
            </p>
            <div className="role-summary-grid">
              {state.rbacRoles.map((role) => {
                const members = Object.values(state.employeeRoles).filter((ids) => ids.includes(role.id)).length;
                return (
                  <article className="role-summary" key={role.id} data-testid={`role-summary-${role.id}`}>
                    <span className="dot role-dot" style={{ background: role.colour }} />
                    <span>
                      <strong>{role.name}</strong>
                      <small className="muted">{members} member{members === 1 ? "" : "s"} · {role.isSuperAdmin ? "Locked" : role.isPreset ? "Preset" : "Custom"}</small>
                    </span>
                  </article>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 18 }}>
              <Link className="button" href="/master/roles" data-testid="roles-builder-link">
                <Icon name="shield" size={17} /> Open role builder
              </Link>
              <Link className="button secondary" href="/master/connectors" data-testid="connectors-link">
                <Icon name="layers" size={17} /> Product connectors
              </Link>
            </div>
          </>
        )}

        {canEditMaster && (
          <div className="form-actions">
            <span className="muted">Changes flow to payroll, invoice and attendance after saving.</span>
            <button className="button" data-testid="master-save-bottom" onClick={save}><Icon name="save" size={17} /> Save settings</button>
          </div>
        )}
      </section>
      </fieldset>

      <section className="card" style={{ marginTop: 20 }}>
        <div className="grid-2" style={{ alignItems: "center" }}>
          <div>
            <h2>How master settings flow</h2>
            <ul className="feature-list">
              <li><Icon name="check-circle" size={18} /><span>Payroll rules + components recalculate every salary, PF/ESI/PT/TDS and net pay.</span></li>
              <li><Icon name="check-circle" size={18} /><span>Company + invoice settings print on payslips and tax invoices.</span></li>
              <li><Icon name="check-circle" size={18} /><span>Office coordinates + radius drive the attendance geofence check.</span></li>
            </ul>
          </div>
          <Illustration variant="payroll" />
        </div>
      </section>

      {toast && <div className="toast" data-testid="master-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
    </Shell>
  );
}
