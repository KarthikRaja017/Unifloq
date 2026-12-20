"use client";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { departments as demoDepartments } from "@/lib/demo-data";

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export default function DepartmentsPage() {
  const { can, ready } = useAccess();
  const canCreate = !ready || can("departments", "create");
  const canDelete = !ready || can("departments", "delete");
  const [depts, setDepts] = useState(demoDepartments);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [toast, setToast] = useState("");

  const add = () => {
    const name = newName.trim();
    if (!name) return;
    if (depts.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      setToast(`Department “${name}” already exists.`);
      return;
    }
    setDepts((list) => [...list, { name, head: "To be assigned", members: 0, color: "#0891b2", focus: "New department" }]);
    setNewName("");
    setAdding(false);
    setToast(`Department “${name}” added (demo — reload restores).`);
  };
  const remove = (name: string) => {
    setDepts((list) => list.filter((d) => d.name !== name));
    setToast(`Department “${name}” removed (demo — reload restores).`);
  };

  return <Shell>
    <PageHeader eyebrow="Organisation" title="Departments & org structure" text="Clear ownership for every Orynez function, product and team."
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
    <div className="grid-3">{depts.map(d => <article className="card dept-card" key={d.name} style={{ "--accent": d.color } as React.CSSProperties}>
      <p className="eyebrow" style={{ color: d.color }}>{d.focus}</p>
      <h2>{d.name}</h2>
      <div className="big">{d.members}</div>
      <p className="muted">people • led by <strong>{d.head}</strong></p>
      <div className="progress"><i style={{ width: `${Math.min(100, d.members * 5)}%`, background: d.color }} /></div>
      {canDelete && <button type="button" className="button secondary small danger dept-delete"
        data-testid={`delete-department-${slug(d.name)}`} aria-label={`Delete ${d.name} department`}
        onClick={() => remove(d.name)}><Icon name="trash" size={15} /> Delete department</button>}
    </article>)}</div>
    <div className="grid-2" style={{ marginTop: 20 }}><section className="card"><h2>Reporting structure</h2><div className="org">
      <div className="org-node"><strong>Karthik Raja</strong><span>CEO</span></div>
      {depts.map(d => <div className="org-node" key={d.name} style={{ marginLeft: 28 }}><span><strong>{d.head}</strong><br /><small className="muted">{d.name}</small></span><span>{d.members} people</span></div>)}
    </div></section><aside className="card"><Illustration variant="people" /><h3>Designations</h3><p className="muted">Role levels, salary bands and permissions will be managed here and reused by payroll and project staffing.</p></aside></div>
    {toast && <div className="toast" data-testid="departments-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
