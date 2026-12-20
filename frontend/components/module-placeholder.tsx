import { EmptyState, Illustration } from "./illustrations";
import { PageHeader, Shell } from "./shell";
type Variant = "payroll" | "projects" | "chat";
export function ModulePlaceholder({ eyebrow, title, text, variant, features }: { eyebrow: string; title: string; text: string; variant: Variant; features: string[] }) {
  return <Shell><PageHeader eyebrow={eyebrow} title={title} text={text} />
    <section className="card module-hero"><div><p className="eyebrow">Coming in the next phase</p><h2>{title} is designed, not faked.</h2><p className="muted">This preview shows the intended experience. Live data and actions arrive with the module API — no invented figures are presented as real.</p><ul className="feature-list">{features.map(f => <li key={f}>{f}</li>)}</ul></div><Illustration variant={variant} /></section>
    <section className="card" style={{ marginTop: 20 }}><EmptyState variant={variant} title={`No ${title.toLowerCase()} data yet`} text="Connect the backend and complete the module phase to populate this workspace." /></section>
  </Shell>;
}
