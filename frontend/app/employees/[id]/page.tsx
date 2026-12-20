"use client";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell, StatCard } from "@/components/shell";
import { ProfileImageEditor } from "@/components/profile-image";
import { allEmployees, useMaster, type RoleDef } from "@/lib/master-store";
import { EmptyState, dash } from "@/components/ui";

export default function EmployeeDetail() {
  const params = useParams<{ id: string }>();
  const { state, update } = useMaster();
  const { can, ready } = useAccess();
  const [toast, setToast] = useState("");
  const [tab, setTab] = useState("Overview");
  const e = allEmployees(state).find(x => x.id === params.id);
  if (!e) notFound();

  const assignedIds = state.employeeRoles[e.id] ?? [];
  const assigned = assignedIds
    .map((id) => state.rbacRoles.find((r) => r.id === id))
    .filter(Boolean) as RoleDef[];
  const canAssign = ready && can("master", "edit");
  const myLeaves = state.leaveRequests.filter((r) => r.employeeId === e.id);
  const myAttendance = state.attendanceRecords.filter((r) => r.employeeId === e.id);
  const myRuns = state.payrollRuns;
  const salary = state.salaries[e.id];
  const canSeePayroll = !ready || can("payroll", "view");
  const tabs = ["Overview", "Documents", "Attendance", "Leave", "Payroll", "Emergency", "Activity"];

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
    <PageHeader eyebrow="Employee profile" title={e.name} text={`${dash(e.designation)} • ${dash(e.department)}`}
      action={<Link className="button secondary" href="/employees"><Icon name="arrow-left" size={16} /> Directory</Link>} />
    <section className="card profile-hero"><ProfileImageEditor employee={e} canEdit={e.id === "emp-001" || (ready && (can("employees", "edit") || can("master", "edit")))} onToast={setToast} />
      <div><h2>{e.name}</h2><p className="muted">{dash(e.empCode)} • {dash(e.email)} • {dash(e.phone)}</p><span className="badge">{dash(e.status)}</span></div>
      <div className="profile-hero-art"><Illustration variant="people" /></div>
    </section>
    <div className="tabs" role="tablist" aria-label="Profile sections">
      {tabs.map((t) => (
        <button key={t} type="button" role="tab" aria-selected={tab === t}
          data-testid={`profile-tab-${t.toLowerCase()}`}
          className={tab === t ? "active" : ""} onClick={() => setTab(t)}>{t}</button>
      ))}
    </div>
    {tab === "Documents" && <section className="card"><h2>Documents</h2>
      <EmptyState compact icon="file-text" title="No documents yet"
        text="No data yet — identity and employment documents will appear here once uploaded. Access is permission-gated with audit logging." /></section>}
    {tab === "Attendance" && <section className="card"><h2>Attendance</h2>
      {myAttendance.length === 0
        ? <EmptyState compact icon="clock" title="No attendance data yet"
            text={`No clock-ins recorded for ${e.name} yet. Records will appear here after the first clock-in.`}
            action={<Link className="button secondary small" href="/attendance">Open attendance</Link>} />
        : <>
            <p className="muted">{myAttendance.length} clock-in{myAttendance.length === 1 ? "" : "s"} recorded
              {e.attendance ? ` • ${e.attendance}% attendance` : ""} • {dash(e.location)}</p>
            {myAttendance.slice(0, 10).map((r) => (
              <div className="person-row" key={r.id}>
                <span className="dot" style={{ background: r.status === "Present" ? "#0d9488" : "#d97706" }} />
                <span><strong>{r.date}</strong><br /><small className="muted">{r.method} • {r.clockOut ? "clocked out" : "clocked in"}</small></span>
                <span className={`badge ${r.status === "Present" ? "" : "late"}`} style={{ marginLeft: "auto" }}>{r.status}</span>
              </div>
            ))}
            <Link className="button secondary" href="/attendance" style={{ marginTop: 12 }}>Open attendance</Link>
          </>}
    </section>}
    {tab === "Leave" && <section className="card"><h2>Leave</h2><p className="muted">Balance: {e.leaveBalance ? `${e.leaveBalance} days across all leave types.` : "— (no balance data yet)"}</p>
      {myLeaves.length ? myLeaves.map((r) => <div className="person-row" key={r.id}><span className="dot" style={{ background: r.color }} /><span><strong>{r.type}</strong><br /><small className="muted">{r.id} • {r.dates} • {r.days} day(s)</small></span><span className={`badge ${r.status.toLowerCase()}`} style={{ marginLeft: "auto" }}>{r.status}</span></div>)
        : <EmptyState compact icon="calendar" title="No leave requests yet" text={`No data yet — leave requests for ${e.name} will appear here.`} />}
      <Link className="button secondary" href="/leaves" style={{ marginTop: 12 }}>Open leave management</Link></section>}
    {tab === "Payroll" && <section className="card"><h2>Payroll</h2>
      {canSeePayroll
        ? salary && salary.gross > 0
          ? <><p className="muted">Monthly gross: ₹{salary.gross.toLocaleString("en-IN")}{salary.lopDays ? ` • ${salary.lopDays} LOP day(s)` : ""}.
              {myRuns.length ? ` ${myRuns.length} payroll run${myRuns.length === 1 ? "" : "s"} processed.` : " No payroll runs yet."}</p>
            <Link className="button secondary" href={`/payroll/payslip/${e.id}`}>View payslip</Link></>
          : <EmptyState compact icon="wallet" title="No salary data yet"
              text="No data yet — add monthly gross on the Payroll page and payslips will be available here."
              action={<Link className="button secondary small" href="/payroll">Open payroll</Link>} />
        : <p className="muted">Your current role cannot view payroll details.</p>}
    </section>}
    {tab === "Emergency" && <section className="card"><h2>Emergency contact</h2>
      <EmptyState compact icon="shield" title="No emergency contact yet"
        text="No data yet — add an emergency contact to this employee record. It stays permission-gated." /></section>}
    {tab === "Activity" && <section className="card"><h2>Activity</h2>
      {myLeaves.length === 0 && myAttendance.length === 0
        ? <EmptyState compact icon="layers" title="No activity yet" text="Attendance, leave and payroll updates for this employee will appear here." />
        : <>
            {myAttendance.slice(0, 5).map((r) => <div className="activity-row" key={`a-${r.id}`}><span className="dot" style={{ background: "#0d9488" }} /><div><strong>Clock-in — {r.status}</strong><div className="muted">{r.method}</div></div><time>{r.date}</time></div>)}
            {myLeaves.slice(0, 5).map((r) => <div className="activity-row" key={`l-${r.id}`}><span className="dot" style={{ background: r.color }} /><div><strong>Leave {r.status.toLowerCase()} — {r.type}</strong><div className="muted">{r.dates}</div></div><time>{r.from}</time></div>)}
          </>}
    </section>}
    {tab === "Overview" && <>
    <section className="stats-grid">
      <StatCard label="Attendance" value={e.attendance ? `${e.attendance}%` : "—"} note={myAttendance.length ? `${myAttendance.length} clock-ins recorded` : "No attendance data yet"} color="#0d9488" icon="calendar-check" />
      <StatCard label="Leave balance" value={e.leaveBalance ? `${e.leaveBalance} days` : "—"} note={e.leaveBalance ? "All leave types" : "No balance data yet"} color="#db2777" icon="calendar" />
      <StatCard label="Manager" value={e.manager ? e.manager.split(" ")[0] : "—"} note={dash(e.manager)} color="#2563eb" icon="user" />
      <StatCard label="Location" value={dash(e.location)} note="Work location" color="#d97706" icon="map-pin" />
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
      {[["Employee code", e.empCode], ["Department", e.department], ["Designation", e.designation], ["Reporting manager", e.manager], ["Joined", e.joined], ["Status", e.status], ["Work email", e.email], ["Phone", e.phone], ["Location", e.location]].map(([k, v]) => <div key={k}><small>{k}</small><strong>{dash(v)}</strong></div>)}
    </div><p className="muted">Sensitive identity and bank details are permission-gated with audit logging and are not shown here.</p></section>
    </>}
    {toast && <div className="toast" data-testid="profile-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
  </Shell>;
}
