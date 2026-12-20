import Link from "next/link";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell, StatCard } from "@/components/shell";
import { activity, attendanceToday, departments, employees, leaveRequests } from "@/lib/demo-data";
export default function Dashboard() {
  return <Shell>
    <PageHeader eyebrow="Orynez workspace" title="Good morning, Karthik" text="Your people operations at a glance. Demo data is shown until Supabase and the Flask API are connected." action={<Link className="button" href="/employees/new">+ Add employee</Link>} />
    <section className="hero"><div><p className="eyebrow">Unifloq command centre</p><h2>One company.<br />One connected flow.</h2><p>Employee records are the source of truth for attendance, leave, payroll, projects and team conversations.</p><div className="hero-actions"><Link className="button" href="/employees">View people</Link><Link className="button secondary" href="/departments">Organisation</Link></div></div><Illustration variant="dashboard" /></section>
    <section className="stats-grid" aria-label="Key metrics">
      <StatCard label="Employees" value="59" note="Demo headcount" color="#2563eb" icon="◉" />
      <StatCard label="Present today" value="53" note="41 office • 12 remote" color="#0d9488" icon="✓" />
      <StatCard label="Leave requests" value={String(leaveRequests.filter(x => x.status === "Pending").length)} note="Awaiting approval" color="#db2777" icon="▤" />
      <StatCard label="Departments" value={String(departments.length)} note="Across Orynez" color="#7c3aed" icon="⬡" />
    </section>
    <div className="grid-2">
      <section className="card"><h2>Attendance today</h2><p className="muted">Live view will come from the attendance API.</p>{attendanceToday.map(x => <div className="legend-row" key={x.label}><span className="dot" style={{ background: x.color }} /><strong>{x.label}</strong><span style={{ marginLeft: "auto" }}>{x.value}</span></div>)}<div className="progress" aria-label="Attendance 90 percent"><i style={{ width: "90%", background: "linear-gradient(90deg,#0d9488,#2563eb)" }} /></div><p className="muted">90% workforce availability</p></section>
      <section className="card"><h2>Recent activity</h2>{activity.map(x => <div className="activity-row" key={x.title}><span className="dot" style={{ background: x.color }} /><div><strong>{x.title}</strong><div className="muted">{x.detail}</div></div><time>{x.time}</time></div>)}</section>
    </div>
    <section className="card" style={{ marginTop: 20 }}><h2>Leadership snapshot</h2><div className="grid-3">{employees.slice(0, 6).map(e => <Link className="person-row" href={`/employees/${e.id}`} key={e.id}><span className="avatar" style={{ background: e.color }}>{e.initials}</span><span><strong>{e.name}</strong><br /><small className="muted">{e.designation}</small></span></Link>)}</div></section>
  </Shell>;
}
