"use client";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell, StatCard } from "@/components/shell";
import { useMaster } from "@/lib/master-store";

export default function LeavesPage() {
  const { can, ready } = useAccess();
  const canApprove = !ready || can("leaves", "approve");
  const canCreate = !ready || can("leaves", "create");
  const { state, update } = useMaster();
  const requests = state.leaveRequests;
  const [toast, setToast] = useState("");
  const pending = requests.filter((r) => r.status === "Pending").length;

  const decide = (id: string, status: "Approved" | "Rejected") => {
    update({ leaveRequests: requests.map((r) => (r.id === id ? { ...r, status } : r)) });
    setToast(`Leave request ${id} ${status.toLowerCase()} (demo).`);
  };

  return <Shell>
    <PageHeader eyebrow="Employee management" title="Leave management" text="Balances, overlap checks and approvals with a clear audit trail. No self-approval."
      action={canCreate ? <button className="button"><Icon name="plus" size={17} /> Apply leave</button> : undefined} />
    <section className="stats-grid"><StatCard label="Pending" value={String(pending)} note="Manager review" color="#d97706" icon="clock" /><StatCard label="Approved" value="18" note="This month" color="#0d9488" icon="check-circle" /><StatCard label="On leave today" value="4" note="Across departments" color="#db2777" icon="calendar" /><StatCard label="Avg. balance" value="14 days" note="All employees" color="#2563eb" icon="layers" /></section>
    <div className="grid-2">
      <section className="card"><h2>Requests</h2>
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
