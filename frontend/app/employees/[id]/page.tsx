import Link from "next/link";
import { notFound } from "next/navigation";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { employees } from "@/lib/demo-data";
export default async function EmployeeDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const e = employees.find(x => x.id === id); if (!e) notFound();
  return <Shell><PageHeader eyebrow="Employee profile" title={e.name} text={`${e.designation} • ${e.department}`} action={<Link className="button secondary" href="/employees">← Directory</Link>} />
    <section className="card profile-hero"><Avatar initials={e.initials} color={e.color} size="large" /><div><h2>{e.name}</h2><p className="muted">{e.empCode} • {e.email} • {e.phone}</p><span className="badge">{e.status}</span></div><div style={{ marginLeft: "auto", width: 280 }}><Illustration variant="people" /></div></section>
    <div className="tabs" aria-label="Profile sections"><span>Overview</span><span>Documents</span><span>Attendance</span><span>Leave</span><span>Payroll</span><span>Emergency</span></div>
    <section className="stats-grid"><StatCard label="Attendance" value={`${e.attendance}%`} note="Current month" color="#0d9488" icon="✓" /><StatCard label="Leave balance" value={`${e.leaveBalance} days`} note="All leave types" color="#db2777" icon="▤" /><StatCard label="Manager" value={e.manager.split(" ")[0]} note={e.manager} color="#2563eb" icon="◉" /><StatCard label="Location" value={e.location} note="Work location" color="#d97706" icon="⌖" /></section>
    <section className="card"><h2>Employment details</h2><div className="detail-grid">
      {[["Employee code", e.empCode], ["Department", e.department], ["Designation", e.designation], ["Reporting manager", e.manager], ["Joined", e.joined], ["Status", e.status], ["Work email", e.email], ["Phone", e.phone], ["Location", e.location]].map(([k, v]) => <div key={k}><small>{k}</small><strong>{v}</strong></div>)}
    </div><p className="muted">Sensitive identity and bank details are intentionally hidden in this demo profile and will be permission-gated with audit logging.</p></section>
  </Shell>;
}
