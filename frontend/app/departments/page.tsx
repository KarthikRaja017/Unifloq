import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { departments } from "@/lib/demo-data";
export default function DepartmentsPage() {
  return <Shell><PageHeader eyebrow="Organisation" title="Departments & org structure" text="Clear ownership for every Orynez function, product and team." action={<button className="button">+ Department</button>} />
    <div className="grid-3">{departments.map(d => <article className="card dept-card" key={d.name} style={{ "--accent": d.color } as React.CSSProperties}><p className="eyebrow" style={{ color: d.color }}>{d.focus}</p><h2>{d.name}</h2><div className="big">{d.members}</div><p className="muted">people • led by <strong>{d.head}</strong></p><div className="progress"><i style={{ width: `${Math.min(100, d.members * 5)}%`, background: d.color }} /></div></article>)}</div>
    <div className="grid-2" style={{ marginTop: 20 }}><section className="card"><h2>Reporting structure</h2><div className="org">
      <div className="org-node"><strong>Karthik Raja</strong><span>CEO</span></div>
      {departments.map(d => <div className="org-node" key={d.name} style={{ marginLeft: 28 }}><span><strong>{d.head}</strong><br /><small className="muted">{d.name}</small></span><span>{d.members} people</span></div>)}
    </div></section><aside className="card"><Illustration variant="people" /><h3>Designations</h3><p className="muted">Role levels, salary bands and permissions will be managed here and reused by payroll and project staffing.</p></aside></div>
  </Shell>;
}
