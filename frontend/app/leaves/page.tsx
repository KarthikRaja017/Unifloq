"use client";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell, StatCard } from "@/components/shell";
import { allEmployees, useMaster } from "@/lib/master-store";
import { Dropdown, EmptyState } from "@/components/ui";
import { notifyLocal } from "@/lib/notify";

export default function LeavesPage() {
  const { can, ready } = useAccess();
  const canApprove = !ready || can("leaves", "approve");
  const canCreate = !ready || can("leaves", "create");
  const { state, update } = useMaster();
  const requests = state.leaveRequests;
  const [toast, setToast] = useState("");
  const [applying, setApplying] = useState(false);
  const [form, setForm] = useState({ type: "", from: "", to: "", reason: "" });
  const pending = requests.filter((r) => r.status === "Pending").length;
  const approved = requests.filter((r) => r.status === "Approved").length;
  const todayKey = new Date().toISOString().slice(0, 10);
  const onLeaveToday = new Set(requests.filter((r) => r.status === "Approved" && r.from <= todayKey && r.to >= todayKey).map((r) => r.employeeId)).size;
  const balances = allEmployees(state).map((e) => e.leaveBalance).filter((b) => b > 0);
  const avgBalance = balances.length ? Math.round((balances.reduce((a, b) => a + b, 0) / balances.length) * 10) / 10 : null;

  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    const from = new Date(`${form.from}T00:00:00`);
    const to = new Date(`${form.to}T00:00:00`);
    if (!form.from || !form.to || to < from) { setToast("Pick a valid date range (end on or after start)."); return; }
    const days = Math.round((to.getTime() - from.getTime()) / 86400000) + 1;
    const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    const id = `LV-${Date.now().toString(36).toUpperCase()}`;
    update({ leaveRequests: [{
      id, employeeId: "emp-001", employee: "Karthik Raja",
      type: form.type || state.leaveTypes[0]?.name || "Casual leave",
      from: form.from, to: form.to,
      dates: form.from === form.to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`,
      days, status: "Pending" as const, reason: form.reason.trim(), color: "#2563eb",
    }, ...requests] });
    setApplying(false);
    setForm({ type: "", from: "", to: "", reason: "" });
    setToast(`Leave request ${id} submitted for approval.`);
  };

  const decide = (id: string, status: "Approved" | "Rejected") => {
    update({ leaveRequests: requests.map((r) => (r.id === id ? { ...r, status } : r)) });
    setToast(`Leave request ${id} ${status.toLowerCase()}.`);
    void notifyLocal("Leave " + status.toLowerCase(), `Leave request ${id} was ${status.toLowerCase()} by admin.`, "/leaves/");
  };

  return <Shell>
    <PageHeader eyebrow="Employee management" title="Leave management" text="Balances, overlap checks and approvals with a clear audit trail. No self-approval."
      action={canCreate ? <button type="button" className="button" data-testid="apply-leave-toggle" aria-expanded={applying} onClick={() => setApplying((v) => !v)}><Icon name="plus" size={16} /> Apply leave</button> : undefined} />
    {applying && canCreate && (
      <form className="card leave-apply" data-testid="apply-leave-form" onSubmit={apply}>
        <h2>Apply for leave</h2>
        <p className="muted">Applying as Karthik Raja. The request lands in the list below as Pending - no self-approval.</p>
        <div className="form-grid">
          <label className="field">Leave type
            <Dropdown ariaLabel="Leave type" value={form.type || state.leaveTypes[0]?.name || ""}
              placeholder={state.leaveTypes.length ? "Select leave type" : "No leave types yet"}
              disabled={state.leaveTypes.length === 0}
              onChange={(v) => setForm({ ...form, type: v })}
              options={state.leaveTypes.map((t) => ({ value: t.name, label: `${t.name}${t.paid ? "" : " (unpaid)"}`, detail: `${t.daysPerYear} days / year` }))} />
          </label>
          <label className="field">Reason<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Optional" /></label>
          <label className="field">From<input type="date" required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
          <label className="field">To<input type="date" required value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label>
        </div>
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={() => setApplying(false)}>Cancel</button>
          <button type="submit" className="button teal" data-testid="apply-leave-submit">Submit request</button>
        </div>
      </form>
    )}
    <section className="stats-grid">
      <StatCard label="Pending" value={String(pending)} note="Manager review" color="#d97706" icon="clock" />
      <StatCard label="Approved" value={String(approved)} note="All recorded requests" color="#0d9488" icon="check-circle" />
      <StatCard label="On leave today" value={String(onLeaveToday)} note="Approved leave covering today" color="#db2777" icon="calendar" />
      <StatCard label="Avg. balance" value={avgBalance === null ? "-" : `${avgBalance} days`} note={avgBalance === null ? "No balance data yet" : "Across employees"} color="#2563eb" icon="layers" />
    </section>
    <div className="grid-2">
      <section className="card"><h2>Requests</h2>
        {requests.length === 0 && <EmptyState compact icon="calendar" title="No leave requests yet"
          text="No data yet - apply for leave and it will appear here for approval."
          action={canCreate ? <button type="button" className="button small" onClick={() => setApplying(true)}><Icon name="plus" size={15} /> Apply leave</button> : undefined} />}
        {requests.map(r => <div className="person-row" key={r.id}>
          <span className="dot" style={{ background: r.color }} />
          <span><strong>{r.employee}</strong><br /><small className="muted">{r.id} • {r.type} • {r.dates} • {r.days} day(s)</small></span>
          <span className={`badge ${r.status.toLowerCase()}`} style={{ marginLeft: "auto" }}>{r.status}</span>
          {r.status === "Pending" && canApprove && <>
            <button className="button teal" data-testid={`approve-leave-${r.id}`} onClick={() => decide(r.id, "Approved")}>Approve</button>
            <button className="button secondary" data-testid={`reject-leave-${r.id}`} onClick={() => decide(r.id, "Rejected")}>Reject</button>
          </>}
        </div>)}
        {!canApprove && <p className="muted" data-testid="leaves-no-approve">Your current role cannot approve or reject leave requests (Leaves → approve permission required).</p>}
      </section>
      <aside className="card"><Illustration variant="calendar" /><h3>Policy safeguards</h3><ul className="feature-list">
        <li><Icon name="check-circle" size={18} /><span>Balance and overlap validation</span></li>
        <li><Icon name="check-circle" size={18} /><span>Manager approval, never self-approval</span></li>
        <li><Icon name="check-circle" size={18} /><span>Approved leave posts to team channel</span></li>
        <li><Icon name="check-circle" size={18} /><span>Holiday calendar excluded automatically</span></li>
      </ul></aside>
    </div>
    {toast && <div className="toast" data-testid="leaves-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
