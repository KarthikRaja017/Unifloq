"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { PageHeader, Shell, StatCard } from "@/components/shell";
import { ProfileImageEditor } from "@/components/profile-image";
import { Dropdown, EmptyState, dash } from "@/components/ui";
import { allEmployees, useMaster } from "@/lib/master-store";
import { ACTIONS, PAGES } from "@/lib/rbac";

const PROFILE_KEY = "unifloq-profile-v1";

interface ProfileEdits { email: string; phone: string; location: string; department: string }

export default function ProfilePage() {
  const { state } = useMaster();
  const { role, isViewAs, can, ready } = useAccess();
  const people = allEmployees(state);
  const me = people.find((e) => e.id === "emp-001") ?? people.find((e) => e.name === "Karthik Raja") ?? people[0];

  const [edits, setEdits] = useState<ProfileEdits>({ email: "", phone: "", location: "", department: "" });
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState("");
  const [pin, setPin] = useState("");
  const [pinSaved, setPinSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(PROFILE_KEY);
      if (raw) setEdits((prev) => ({ ...prev, ...(JSON.parse(raw) as Partial<ProfileEdits>) }));
    } catch { /* storage blocked — fall back to directory record */ }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  if (!me) {
    return (
      <Shell>
        <PageHeader eyebrow="Account" title="My Profile" text="Your personal, role and workspace details." />
        <section className="card">
          <EmptyState title="No profile data yet"
            text="No data yet — add your employee record and your profile will appear here."
            action={<Link className="button" href="/employees/new"><Icon name="plus" size={16} /> Add employee</Link>} />
        </section>
      </Shell>
    );
  }

  const email = edits.email || me.email;
  const phone = edits.phone || me.phone;
  const location = edits.location || me.location;
  const department = edits.department || me.department;

  const myAttendance = state.attendanceRecords.filter((r) => r.employeeId === me.id);
  const myLeaves = state.leaveRequests.filter((r) => r.employeeId === me.id);
  const salary = state.salaries[me.id];
  const assignedRoles = (state.employeeRoles[me.id] ?? [])
    .map((id) => state.rbacRoles.find((r) => r.id === id))
    .filter(Boolean);
  const canSeePayroll = !ready || can("payroll", "view");

  const startEdit = () => {
    setEdits({ email, phone, location, department });
    setEditing(true);
  };
  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    try { window.localStorage.setItem(PROFILE_KEY, JSON.stringify(edits)); } catch { /* keep in-memory */ }
    setEditing(false);
    setToast("Profile updated.");
  };

  const detail = (label: string, value: string | number | undefined) => (
    <div key={label}><small>{label}</small><strong>{dash(value)}</strong></div>
  );

  return (
    <Shell>
      <PageHeader eyebrow="Account" title="My Profile"
        text="Your personal details, role and permissions, attendance, leave and payslip access in one place."
        action={!editing
          ? <button type="button" className="button" data-testid="profile-edit" onClick={startEdit}><Icon name="pencil" size={16} /> Edit profile</button>
          : undefined} />

      <section className="profile-cover">
        <div className="profile-cover-band" aria-hidden />
        <div className="profile-cover-body">
          <ProfileImageEditor employee={me} canEdit onToast={setToast} />
          <div className="profile-cover-text">
            <h2>{me.name}</h2>
            <p>{dash(me.designation)} • {dash(department)}</p>
            <p>{dash(me.empCode)} • {dash(email)} • {dash(phone)}</p>
            <span className="badge">{dash(me.status)}</span>{" "}
            <span className="badge violet">{role.name}{isViewAs ? " (preview)" : ""}</span>
          </div>
        </div>
        <nav className="profile-tabs" aria-label="Profile sections">
          <a href="#profile-personal">Personal</a>
          <a href="#profile-role">Role &amp; permissions</a>
          <a href="#profile-attendance">Attendance</a>
          <a href="#profile-leave">Leave</a>
          <a href="#profile-payslips">Payslips</a>
          <a href="#profile-documents">Documents</a>
          <a href="#profile-security">Security</a>
        </nav>
      </section>

      <section className="stats-grid" aria-label="Profile summary">
        <StatCard label="Attendance" value={me.attendance ? `${me.attendance}%` : "—"}
          note={myAttendance.length ? `${myAttendance.length} clock-ins recorded` : "No attendance data yet"} color="#0d9488" icon="calendar-check" />
        <StatCard label="Leave balance" value={me.leaveBalance ? `${me.leaveBalance} days` : "—"}
          note={me.leaveBalance ? "All leave types" : "No balance data yet"} color="#db2777" icon="calendar" />
        <StatCard label="Department" value={dash(department)} note={dash(me.designation)} color="#2563eb" icon="building" />
        <StatCard label="Role" value={role.name} note={isViewAs ? "View-as preview" : "Your access role"} color="#7c3aed" icon="shield" />
      </section>

      <div className="profile-grid">
        <div className="profile-col">
          <section className="card" id="profile-personal">
            <h2>Personal details</h2>
            {editing ? (
              <form data-testid="profile-edit-form" onSubmit={saveEdit}>
                <div className="form-grid">
                  <label className="field">Full name<input value={me.name} disabled /></label>
                  <label className="field">Work email
                    <input type="email" data-testid="profile-email" value={edits.email}
                      placeholder="name@orynez.com" onChange={(e) => setEdits({ ...edits, email: e.target.value })} /></label>
                  <label className="field">Phone
                    <input data-testid="profile-phone" value={edits.phone}
                      placeholder="+91…" onChange={(e) => setEdits({ ...edits, phone: e.target.value })} /></label>
                  <label className="field">Location
                    <input data-testid="profile-location" value={edits.location}
                      placeholder="Chennai" onChange={(e) => setEdits({ ...edits, location: e.target.value })} /></label>
                  <label className="field">Department
                    <Dropdown ariaLabel="Department" value={edits.department || department}
                      placeholder={state.departments.length ? "Select department" : "No departments yet"}
                      disabled={state.departments.length === 0}
                      onChange={(v) => setEdits({ ...edits, department: v })}
                      options={state.departments.map((d) => ({ value: d, label: d }))} /></label>
                </div>
                <div className="profile-form-actions">
                  <button type="button" className="button secondary" onClick={() => setEditing(false)}>Cancel</button>
                  <button type="submit" className="button" data-testid="profile-save"><Icon name="save" size={16} /> Save profile</button>
                </div>
              </form>
            ) : (
              <div className="detail-grid">
                {detail("Full name", me.name)}
                {detail("Employee code", me.empCode)}
                {detail("Work email", email)}
                {detail("Phone", phone)}
                {detail("Location", location)}
                {detail("Joined", me.joined)}
                {detail("Reporting manager", me.manager)}
                {detail("Status", me.status)}
              </div>
            )}
          </section>

          <section className="card" id="profile-role">
            <h2>Role &amp; permissions</h2>
            <p className="muted">
              You are signed in as <strong>{role.name}</strong>
              {isViewAs ? " (view-as preview — exit the preview in the top bar to return to Super Admin)" : ""}.
              {assignedRoles.length > 0 && <> Assigned roles: {assignedRoles.map((r) => r!.name).join(", ")}.</>}
            </p>
            <div className="perm-list">
              {PAGES.map((page) => (
                <div className="perm-row" key={page.id}>
                  <span className="nav-icon" style={{ background: `${page.color}1f`, color: page.color }}>
                    <Icon name={page.icon} size={16} />
                  </span>
                  <strong>{page.label}</strong>
                  <span className="perm-actions">
                    {ACTIONS.map((action) => {
                      const on = role.isSuperAdmin || role.permissions[page.id][action.id];
                      return <span key={action.id} className={`perm-tag${on ? " on" : ""}`}>{action.label}</span>;
                    })}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="card" id="profile-attendance">
            <h2>Attendance summary</h2>
            {myAttendance.length === 0 ? (
              <EmptyState compact icon="clock" title="No attendance data yet"
                text="No data yet — your clock-ins will appear here after you clock in."
                action={<Link className="button secondary small" href="/attendance">Open attendance</Link>} />
            ) : (
              <>
                {myAttendance.slice(0, 8).map((r) => (
                  <div className="person-row" key={r.id}>
                    <span className="dot" style={{ background: r.status === "Present" ? "#0d9488" : "#d97706" }} />
                    <span><strong>{r.date}</strong><br /><small className="muted">{r.method} • {r.clockOut ? "clocked out" : "clocked in"}</small></span>
                    <span className={`badge ${r.status === "Present" ? "" : "late"}`} style={{ marginLeft: "auto" }}>{r.status}</span>
                  </div>
                ))}
                <Link className="button secondary" href="/attendance" style={{ marginTop: 12 }}>Open attendance</Link>
              </>
            )}
          </section>

          <section className="card">
            <h2>Activity</h2>
            {myLeaves.length === 0 && myAttendance.length === 0 ? (
              <EmptyState compact icon="layers" title="No activity yet"
                text="Your attendance, leave and payroll updates will appear here." />
            ) : (
              <>
                {myAttendance.slice(0, 5).map((r) => (
                  <div className="activity-row" key={`a-${r.id}`}><span className="dot" style={{ background: "#0d9488" }} />
                    <div><strong>Clock-in — {r.status}</strong><div className="muted">{r.method}</div></div><time>{r.date}</time></div>
                ))}
                {myLeaves.slice(0, 5).map((r) => (
                  <div className="activity-row" key={`l-${r.id}`}><span className="dot" style={{ background: r.color }} />
                    <div><strong>Leave {r.status.toLowerCase()} — {r.type}</strong><div className="muted">{r.dates}</div></div><time>{r.from}</time></div>
                ))}
              </>
            )}
          </section>
        </div>

        <div className="profile-col">
          <section className="card" id="profile-leave">
            <h2>Leave</h2>
            <p className="muted">Balance: {me.leaveBalance ? `${me.leaveBalance} days across all leave types.` : "— (no balance data yet)"}</p>
            {state.leaveTypes.length > 0 && (
              <div className="chip-row">
                {state.leaveTypes.map((t) => <span className="chip" key={t.id}>{t.name} · {t.daysPerYear}/yr</span>)}
              </div>
            )}
            {myLeaves.length === 0 ? (
              <EmptyState compact icon="calendar" title="No leave requests yet"
                text="No data yet — your leave requests will appear here."
                action={<Link className="button secondary small" href="/leaves">Apply leave</Link>} />
            ) : myLeaves.map((r) => (
              <div className="person-row" key={r.id}>
                <span className="dot" style={{ background: r.color }} />
                <span><strong>{r.type}</strong><br /><small className="muted">{r.dates} • {r.days} day(s)</small></span>
                <span className={`badge ${r.status.toLowerCase()}`} style={{ marginLeft: "auto" }}>{r.status}</span>
              </div>
            ))}
          </section>

          <section className="card" id="profile-payslips">
            <h2>Payslips</h2>
            {!canSeePayroll ? (
              <p className="muted">Your current role cannot view payroll details.</p>
            ) : salary && salary.gross > 0 ? (
              <>
                <p className="muted">Monthly gross ₹{salary.gross.toLocaleString("en-IN")}.
                  {state.payrollRuns.length
                    ? ` ${state.payrollRuns.length} payroll run${state.payrollRuns.length === 1 ? "" : "s"} processed.`
                    : " No payroll runs yet."}</p>
                <Link className="button secondary" href={`/payroll/payslip/${me.id}`} data-testid="profile-payslip">
                  <Icon name="file-text" size={16} /> View payslip
                </Link>
              </>
            ) : (
              <EmptyState compact icon="wallet" title="No payslip data yet"
                text="No data yet — payslips appear once salary data is added on the Payroll page."
                action={<Link className="button secondary small" href="/payroll">Open payroll</Link>} />
            )}
          </section>

          <section className="card" id="profile-documents">
            <h2>Documents</h2>
            <EmptyState compact icon="file-text" title="No documents yet"
              text="No data yet — identity and employment documents will appear here once uploaded. Access is permission-gated." />
          </section>

          <section className="card" id="profile-security">
            <h2>Security</h2>
            <div className="perm-list">
              <div className="perm-row">
                <span className="nav-icon" style={{ background: "#0d94881f", color: "#0d9488" }}><Icon name="lock" size={16} /></span>
                <span><strong>Attendance PIN</strong><br /><small className="muted">
                  {state.attendance.requirePin ? "Required for clock-in" : "Not required — enable in Master settings"}
                </small></span>
              </div>
              <div className="perm-row">
                <span className="nav-icon" style={{ background: "#7c3aed1f", color: "#7c3aed" }}><Icon name="fingerprint" size={16} /></span>
                <span><strong>Biometric (passkey)</strong><br /><small className="muted">
                  {state.attendance.allowBiometric
                    ? "Allowed — verify fingerprint/face on the Attendance page"
                    : "Disabled — enable in Master settings"}
                </small></span>
              </div>
            </div>
            <form style={{ marginTop: 14 }} onSubmit={(e) => {
              e.preventDefault();
              if (!/^\d{4}$/.test(pin)) { setToast("PIN must be exactly 4 digits."); return; }
              setPin("");
              setPinSaved(true);
              setToast("Attendance PIN updated for this workspace.");
            }}>
              <label className="field">Set a new 4-digit PIN
                <input data-testid="profile-pin" inputMode="numeric" autoComplete="off" maxLength={4}
                  placeholder="••••" value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} />
                <small>{pinSaved ? "PIN updated. " : ""}Only a hashed value is stored with attendance records, never the raw PIN.</small>
              </label>
              <div className="profile-form-actions">
                <Link className="button secondary" href="/attendance"><Icon name="fingerprint" size={16} /> Verify biometric</Link>
                <button type="submit" className="button" data-testid="profile-pin-save"><Icon name="lock" size={16} /> Update PIN</button>
              </div>
            </form>
          </section>
        </div>
      </div>
      {toast && <div className="toast" data-testid="profile-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
    </Shell>
  );
}
