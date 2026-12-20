"use client";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { EmptyState } from "@/components/ui";
import { allEmployees, useMaster } from "@/lib/master-store";

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const COLORS = ["#2563eb", "#0d9488", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#ea580c", "#65a30d"];
const isLead = (designation: string, role: string) =>
  /chief|head|consultant/i.test(designation) || ["CEO", "COO", "CTO"].includes(role);

export default function DepartmentsPage() {
  const { can, ready } = useAccess();
  const canCreate = !ready || can("departments", "create");
  const canDelete = !ready || can("departments", "delete");
  const { state, update } = useMaster();
  const people = allEmployees(state);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [toast, setToast] = useState("");

  const depts = state.departments.map((name, i) => {
    const members = people.filter((e) => e.department === name);
    const head = members.find((e) => isLead(e.designation, e.role));
    return { name, members, head, color: head?.color ?? COLORS[i % COLORS.length] };
  });

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    if (state.departments.some((d) => d.toLowerCase() === name.toLowerCase())) {
      setToast(`Department “${name}” already exists.`);
      return;
    }
    update({ departments: [...state.departments, name] });
    setNewName("");
    setAdding(false);
    setToast(`Department “${name}” added.`);
  };
  const remove = (name: string) => {
    update({ departments: state.departments.filter((d) => d !== name) });
    setToast(`Department “${name}” removed.`);
  };

  return <Shell>
    <PageHeader eyebrow="Organisation" title="Departments & org structure" text="Clear ownership for every Orynez function, product and team. Member counts are computed from the directory."
      action={canCreate ? <button className="button" data-testid="department-add" onClick={() => setAdding((v) => !v)}><Icon name="plus" size={17} /> Department</button> : undefined} />
    {adding && canCreate && (
      <section className="card dept-add-form">
        <label className="field">Department name
          <input data-testid="department-name" value={newName} placeholder="e.g. Customer Success"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        </label>
        <button className="button" data-testid="department-add-confirm" onClick={add}><Icon name="check" size={16} /> Add department</button>
        <button className="button secondary" onClick={() => setAdding(false)}>Cancel</button>
      </section>
    )}
    {depts.length === 0 ? (
      <section className="card">
        <EmptyState title="No data yet — add your first department"
          text="Departments organise people, payroll and project staffing."
          action={canCreate ? <button className="button" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Add department</button> : undefined} />
      </section>
    ) : (
      <div className="grid-3">{depts.map((d) => <article className="card dept-card" key={d.name} style={{ "--accent": d.color } as React.CSSProperties}>
        <p className="eyebrow" style={{ color: d.color }}>{d.head?.designation || "Department"}</p>
        <h2>{d.name}</h2>
        <div className="big">{d.members.length}</div>
        <p className="muted">{d.members.length === 1 ? "person" : "people"} • led by <strong>{d.head?.name ?? "—"}</strong></p>
        <div className="progress"><i style={{ width: `${people.length ? Math.round((d.members.length / people.length) * 100) : 0}%`, background: d.color }} /></div>
        {d.members.length === 0 && <p className="muted">No members yet — assign people from the directory.</p>}
        {canDelete && <button type="button" className="button secondary small danger dept-delete"
          data-testid={`delete-department-${slug(d.name)}`} aria-label={`Delete ${d.name} department`}
          onClick={() => remove(d.name)}><Icon name="trash" size={15} /> Delete department</button>}
      </article>)}</div>
    )}
    <div className="grid-2" style={{ marginTop: 14 }}><section className="card"><h2>Reporting structure</h2>
      {people.length === 0
        ? <EmptyState compact icon="users" title="No data yet — add people first" text="The reporting structure is built from employee records." />
        : <div className="org">
            <div className="org-node"><strong>Karthik Raja</strong><span>CEO</span></div>
            {depts.map((d) => <div className="org-node" key={d.name} style={{ marginLeft: 28 }}><span><strong>{d.head?.name ?? "—"}</strong><br /><small className="muted">{d.name}</small></span><span>{d.members.length} {d.members.length === 1 ? "person" : "people"}</span></div>)}
          </div>}
    </section><aside className="card"><Illustration variant="people" /><h3>Designations</h3>
      {state.designations.length === 0
        ? <p className="muted">No designations yet — add them in Master → Departments / Designations.</p>
        : <div className="chip-row" style={{ marginBottom: 0 }}>{state.designations.map((d) => <span className="chip" key={d}>{d}</span>)}</div>}
    </aside></div>
    {toast && <div className="toast" data-testid="departments-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
