"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { departments, employees } from "@/lib/demo-data";
export default function EmployeesPage() {
  const [query, setQuery] = useState(""); const [dept, setDept] = useState("All"); const [status, setStatus] = useState("All");
  const rows = useMemo(() => employees.filter(e =>
    (dept === "All" || e.department === dept) && (status === "All" || e.status === status) &&
    `${e.name} ${e.empCode} ${e.designation} ${e.department}`.toLowerCase().includes(query.toLowerCase())), [query, dept, status]);
  return <Shell>
    <PageHeader eyebrow="Employee management" title="People directory" text="The HR backbone of Unifloq — one trusted record for every employee, department and reporting line." action={<Link className="button" href="/employees/new">+ Add employee</Link>} />
    <section className="stats-grid"><StatCard label="Total people" value="59" note="Demo data" color="#2563eb" icon="◉" /><StatCard label="Active" value="54" note="Across 5 departments" color="#0d9488" icon="✓" /><StatCard label="On leave" value="4" note="Returning this week" color="#d97706" icon="▤" /><StatCard label="Probation" value="3" note="Reviews due soon" color="#7c3aed" icon="◷" /></section>
    <div className="toolbar"><input aria-label="Search employees" placeholder="Search name, code, role or department…" value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="Filter by department" value={dept} onChange={e => setDept(e.target.value)}><option>All</option>{departments.map(d => <option key={d.name}>{d.name}</option>)}</select>
      <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}><option>All</option><option>Active</option><option>On leave</option><option>Probation</option></select></div>
    {rows.length ? <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Department</th><th>Manager</th><th>Location</th><th>Attendance</th><th>Status</th></tr></thead><tbody>
      {rows.map(e => <tr key={e.id}><td><Link className="person-row" href={`/employees/${e.id}`}><Avatar initials={e.initials} color={e.color} /><span><strong>{e.name}</strong><br /><small className="muted">{e.empCode} • {e.designation}</small></span></Link></td><td>{e.department}</td><td>{e.manager}</td><td>{e.location}</td><td>{e.attendance}%</td><td><span className={`badge ${e.status === "On leave" ? "leave" : e.status === "Probation" ? "probation" : ""}`}>{e.status}</span></td></tr>)}
    </tbody></table></div> : <section className="card"><Illustration variant="people" /><h2>No people match those filters</h2><p className="muted">Try a different search or department.</p></section>}
  </Shell>;
}
