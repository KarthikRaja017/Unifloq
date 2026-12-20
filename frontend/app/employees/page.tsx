"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { departments, type Employee } from "@/lib/demo-data";
import { allEmployees, useMaster } from "@/lib/master-store";

export default function EmployeesPage() {
  const { can, ready } = useAccess();
  const canCreate = !ready || can("employees", "create");
  const canEdit = !ready || can("employees", "edit");
  const canDelete = !ready || can("employees", "delete");
  const { state, update } = useMaster();
  const [removed, setRemoved] = useState<string[]>([]);
  const people = allEmployees(state).filter((e) => !removed.includes(e.id));
  const [query, setQuery] = useState("");
  const [dept, setDept] = useState("All");
  const [status, setStatus] = useState("All");
  const [toast, setToast] = useState("");
  const rows = useMemo(() => people.filter(e =>
    (dept === "All" || e.department === dept) && (status === "All" || e.status === status) &&
    `${e.name} ${e.empCode} ${e.designation} ${e.department}`.toLowerCase().includes(query.toLowerCase())), [people, query, dept, status]);

  const remove = (emp: Employee) => {
    setRemoved((list) => [...list, emp.id]);
    update({ extraEmployees: state.extraEmployees.filter((e) => e.id !== emp.id) });
    setToast(`${emp.name} removed from the directory (demo — reload restores).`);
  };

  return <Shell>
    <PageHeader eyebrow="Employee management" title="People directory" text="The HR backbone of Unifloq — one trusted record for every employee, department and reporting line."
      action={canCreate ? <Link className="button" href="/employees/new"><Icon name="plus" size={17} /> Add employee</Link> : undefined} />
    <section className="stats-grid"><StatCard label="Total people" value="59" note="Demo data" color="#2563eb" icon="users" /><StatCard label="Active" value="54" note="Across 5 departments" color="#0d9488" icon="user-check" /><StatCard label="On leave" value="4" note="Returning this week" color="#d97706" icon="calendar" /><StatCard label="Probation" value="3" note="Reviews due soon" color="#7c3aed" icon="clipboard-check" /></section>
    <div className="toolbar"><input aria-label="Search employees" placeholder="Search name, code, role or department…" value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="Filter by department" value={dept} onChange={e => setDept(e.target.value)}><option>All</option>{departments.map(d => <option key={d.name}>{d.name}</option>)}</select>
      <select aria-label="Filter by status" value={status} onChange={e => setStatus(e.target.value)}><option>All</option><option>Active</option><option>On leave</option><option>Probation</option></select></div>
    {rows.length ? <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Department</th><th>Manager</th><th>Location</th><th>Attendance</th><th>Status</th>{(canEdit || canDelete) && <th>Actions</th>}</tr></thead><tbody>
      {rows.map(e => <tr key={e.id}>
        <td><Link className="person-row" href={`/employees/${e.id}`}><Avatar initials={e.initials} color={e.color} /><span><strong>{e.name}</strong><br /><small className="muted">{e.empCode} • {e.designation}</small></span></Link></td>
        <td>{e.department}</td><td>{e.manager}</td><td>{e.location}</td><td>{e.attendance}%</td>
        <td><span className={`badge ${e.status === "On leave" ? "leave" : e.status === "Probation" ? "probation" : ""}`}>{e.status}</span></td>
        {(canEdit || canDelete) && <td><span className="row-actions">
          {canEdit && <Link className="button secondary small" href={`/employees/${e.id}`} data-testid={`edit-employee-${e.id}`} aria-label={`Edit ${e.name}`}><Icon name="pencil" size={15} /> Edit</Link>}
          {canDelete && <button type="button" className="button secondary small danger" data-testid={`delete-employee-${e.id}`} aria-label={`Delete ${e.name}`} onClick={() => remove(e)}><Icon name="trash" size={15} /> Delete</button>}
        </span></td>}
      </tr>)}
    </tbody></table></div> : <section className="card"><Illustration variant="people" /><h2>No people match those filters</h2><p className="muted">Try a different search or department.</p></section>}
    {toast && <div className="toast" data-testid="employees-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
