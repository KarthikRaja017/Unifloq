import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { attendanceToday, employees } from "@/lib/demo-data";
export default function AttendancePage() {
  return <Shell><PageHeader eyebrow="Employee management" title="Attendance" text="Daily presence, remote work and exceptions — feeding leave and payroll without manual spreadsheets." action={<button className="button">Export today</button>} />
    <section className="stats-grid">{attendanceToday.map(x => <StatCard key={x.label} label={x.label} value={String(x.value)} note="Demo count" color={x.color} icon="◷" />)}</section>
    <div className="grid-2"><section className="card"><h2>Team check-ins</h2>{employees.slice(0, 6).map((e, i) => <div className="person-row" key={e.id}><Avatar initials={e.initials} color={e.color} /><span><strong>{e.name}</strong><br /><small className="muted">{e.department}</small></span><span className="badge" style={{ marginLeft: "auto" }}>{i === 4 ? "On leave" : i % 3 === 0 ? "Remote" : "Present"}</span></div>)}</section>
    <aside className="card"><Illustration variant="calendar" /><h3>Attendance rules</h3><ul className="feature-list"><li>Check-in/out with work mode</li><li>Late, half-day and LOP flags</li><li>Manager correction with audit trail</li><li>LOP days flow into payroll runs</li></ul></aside></div>
  </Shell>;
}
