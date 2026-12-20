"use client";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { employees } from "@/lib/demo-data";
import { useMaster, type RoleDef } from "@/lib/master-store";

export default function EmployeeDetail() {
  const params = useParams<{ id: string }>();
  const { state, update } = useMaster();
  const { can, ready } = useAccess();
  const [toast, setToast] = useState("");
  const e = employees.find(x => x.id === params.id);
  if (!e) notFound();

  const assignedIds = state.employeeRoles[e.id] ?? [];
  const assigned = assignedIds
    .map((id) => state.rbacRoles.find((r) => r.id === id))
    .filter(Boolean) as RoleDef[];
  const canAssign = ready && can("master", "edit");

  const toggleRole = (role: RoleDef) => {
    const has = assignedIds.includes(role.id);
    if (has && role.isSuperAdmin) {
      const members = Object.values(state.employeeRoles).filter((ids) => ids.includes(role.id)).length;
      if (members <= 1) {
        setToast("Super Admin must stay assigned to at least one person.");
        return;
      }
    }
    const next = has ? assignedIds.filter((id) => id !== role.id) : [...assignedIds, role.id];
    update({ employeeRoles: { ...state.employeeRoles, [e.id]: next } });
    setToast(`${role.name} ${has ? "removed from" : "assigned to"} ${e.name}.`);
  };

  return <Shell>
    <PageHeader eyebrow="Employee profile" title={e.name} text={`${e.designation} • ${e.department}`}
      action={<Link className="button secondary" href="/employees"><Icon name="arrow-left" size={16} /> Directory</Link>} />
    <section className="card profile-hero"><Avatar initials={e.initials} color={e.color} size="large" />
      <div><h2>{e.name}</h2><p className="muted">{e.empCode} • {e.email} • {e.phone}</p><span className="badge">{e.status}</span></div>
      <div className="profile-hero-art"><Illustration variant="people" /></div>
    </section>
    <div className="tabs" aria-label="Profile sections"><span>Overview</span><span>Documents</span><span>Attendance</span><span>Leave</span><span>Payroll</span><span>Emergency</span></div>
    <section className="stats-grid">
      <StatCard label="Attendance" value={`${e.attendance}%`} note="Current month" color="#0d9488" icon="calendar-check" />
      <StatCard label="Leave balance" value={`${e.leaveBalance} days`} note="All leave types" color="#db2777" icon="calendar" />
      <StatCard label="Manager" value={e.manager.split(" ")[0]} note={e.manager} color="#2563eb" icon="user" />
      <StatCard label="Location" value={e.location} note="Work location" color="#d97706" icon="map-pin" />
    </section>
    <section className="card" style={{ marginBottom: 20 }}>
      <div className="section-title">
        <span className="stat-icon" style={{ background: "#7c3aed1f", color: "#7c3aed" }}><Icon name="shield" size={22} /></span>
        <h2 style={{ margin: 0 }}>Access roles</h2>
      </div>
      <div className="role-chip-row" data-testid="profile-roles">
        {assigned.length ? assigned.map((r) => (
          <span key={r.id} className="role-chip" data-testid={`profile-role-chip-${r.id}`}
            style={{ background: `${r.colour}1f`, color: r.colour }}>
            <span className="dot" style={{ background: r.colour }} />{r.name}
          </span>
        )) : <span className="muted">No roles assigned.</span>}
      </div>
      {canAssign && <>
        <p className="muted">Assign or remove roles (Master → edit permission). Changes save instantly.</p>
        <div className="chip-toggle-row" role="group" aria-label={`Roles for ${e.name}`}>
          {state.rbacRoles.map((role) => {
            const active = assignedIds.includes(role.id);
            return (
              <button key={role.id} type="button" data-testid={`profile-role-${role.id}`} aria-pressed={active}
                className={`chip-toggle ${active ? "active" : ""}`}
                style={active ? { background: role.colour, borderColor: role.colour } : undefined}
                onClick={() => toggleRole(role)}>
                <span className="dot" style={{ background: active ? "#fff" : role.colour }} />
                {role.name}
                {active && <Icon name="check" size={14} />}
              </button>
            );
          })}
        </div>
      </>}
    </section>
    <section className="card"><h2>Employment details</h2><div className="detail-grid">
      {[[ "Employee code", e.empCode], ["Department", e.department], ["Designation", e.designation], ["Reporting manager", e.manager], ["Joined", e.joined], ["Status", e.status], ["Work email", e.email], ["Phone", e.phone], ["Location", e.location]].map(([k, v]) => <div key={k}><small>{k}</small><strong>{v}</strong></div>)}
    </div><p className="muted">Sensitive identity and bank details are intentionally hidden in this demo profile and will be permission-gated with audit logging.</p></section>
    {toast && <div className="toast" data-testid="profile-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
