import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell, StatCard } from "@/components/shell";
import { leaveRequests } from "@/lib/demo-data";
export default function LeavesPage() {
  return <Shell><PageHeader eyebrow="Employee management" title="Leave management" text="Balances, overlap checks and approvals with a clear audit trail. No self-approval." action={<button className="button">+ Apply leave</button>} />
    <section className="stats-grid"><StatCard label="Pending" value="2" note="Manager review" color="#d97706" icon="◷" /><StatCard label="Approved" value="18" note="This month" color="#0d9488" icon="✓" /><StatCard label="On leave today" value="4" note="Across departments" color="#db2777" icon="▤" /><StatCard label="Avg. balance" value="14 days" note="All employees" color="#2563eb" icon="◉" /></section>
    <div className="grid-2"><section className="card"><h2>Requests</h2>{leaveRequests.map(r => <div className="person-row" key={r.id}><span className="dot" style={{ background: r.color }} /><span><strong>{r.employee}</strong><br /><small className="muted">{r.id} • {r.type} • {r.dates} • {r.days} day(s)</small></span><span className={`badge ${r.status.toLowerCase()}`} style={{ marginLeft: "auto" }}>{r.status}</span>{r.status === "Pending" && <><button className="button teal">Approve</button><button className="button secondary">Reject</button></>}</div>)}</section>
    <aside className="card"><Illustration variant="calendar" /><h3>Policy safeguards</h3><ul className="feature-list"><li>Balance and overlap validation</li><li>Manager approval, never self-approval</li><li>Approved leave posts to team channel</li><li>Holiday calendar excluded automatically</li></ul></aside></div>
  </Shell>;
}
