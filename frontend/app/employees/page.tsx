"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { Dropdown, EmptyState, dash } from "@/components/ui";
import { allEmployees, useMaster, type Employee } from "@/lib/master-store";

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
    setToast(`${emp.name} removed from the directory.`);
  };

  return <Shell>
    <PageHeader eyebrow="Employee management" title="People directory" text="The HR backbone of Unifloq — one trusted record for every employee, department and reporting line."
      action={canCreate ? <Link className="button" href="/employees/new"><Icon name="plus" size={17} /> Add employee</Link> : undefined} />
    <section className="stats-grid">
      <StatCard label="Total people" value={String(people.length)} note="In the directory" color="#2563eb" icon="users" />
      <StatCard label="Active" value={String(people.filter((e) => e.status === "Active").length)} note={`Across ${state.departments.length} department${state.departments.length === 1 ? "" : "s"}`} color="#0d9488" icon="user-check" />
      <StatCard label="On leave" value={String(people.filter((e) => e.status === "On leave").length)} note="Current status" color="#d97706" icon="calendar" />
      <StatCard label="Probation" value={String(people.filter((e) => e.status === "Probation").length)} note="Current status" color="#7c3aed" icon="clipboard-check" />
    </section>
    <div className="toolbar"><input aria-label="Search employees" placeholder="Search name, code, role or department…" value={query} onChange={e => setQuery(e.target.value)} />
      <Dropdown ariaLabel="Filter by department" value={dept} onChange={setDept}
        options={[{ value: "All", label: "All departments" }, ...[...new Set([...state.departments, ...people.map((e) => e.department).filter(Boolean)])].map((d) => ({ value: d, label: d }))]} />
      <Dropdown ariaLabel="Filter by status" value={status} onChange={setStatus}
        options={[{ value: "All", label: "All statuses" }, { value: "Active", label: "Active" }, { value: "On leave", label: "On leave" }, { value: "Probation", label: "Probation" }]} /></div>
    {rows.length ? <div className="table-wrap"><table><thead><tr><th>Employee</th><th>Department</th><th>Manager</th><th>Location</th><th>Attendance</th><th>Status</th>{(canEdit || canDelete) && <th>Actions</th>}</tr></thead><tbody>
      {rows.map(e => <tr key={e.id}>
        <td><Link className="person-row" href={`/employees/${e.id}`}><Avatar initials={e.initials} color={e.color} src={e.avatarUrl} name={e.name} /><span><strong>{e.name}</strong><br /><small className="muted">{dash(e.empCode)} • {dash(e.designation)}</small></span></Link></td>
        <td>{dash(e.department)}</td><td>{dash(e.manager)}</td><td>{dash(e.location)}</td><td>{e.attendance ? `${e.attendance}%` : "—"}</td>
        <td><span className={`badge ${e.status === "On leave" ? "leave" : e.status === "Probation" ? "probation" : ""}`}>{e.status}</span></td>
        {(canEdit || canDelete) && <td><span className="row-actions">
          {canEdit && <Link className="button secondary small" href={`/employees/${e.id}`} data-testid={`edit-employee-${e.id}`} aria-label={`Edit ${e.name}`}><Icon name="pencil" size={15} /> Edit</Link>}
          {canDelete && <button type="button" className="button secondary small danger" data-testid={`delete-employee-${e.id}`} aria-label={`Delete ${e.name}`} onClick={() => remove(e)}><Icon name="trash" size={15} /> Delete</button>}
        </span></td>}
      </tr>)}
    </tbody></table></div> : <section className="card">{people.length === 0
      ? <EmptyState title="No data yet — add your first employee" text="Employee records will appear here once added."
          action={canCreate ? <Link className="button" href="/employees/new"><Icon name="plus" size={16} /> Add employee</Link> : undefined} />
      : <EmptyState title="No people match those filters" text="Try a different search, department or status." />}</section>}
    {toast && <div className="toast" data-testid="employees-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
