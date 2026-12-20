"use client";
import Link from "next/link";
import { useAccess } from "@/components/access";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { EmptyState, dash } from "@/components/ui";
import { allEmployees, useMaster } from "@/lib/master-store";
import { Icon } from "@/components/icons";

const DEPT_COLORS = ["#2563eb", "#0d9488", "#d97706", "#db2777", "#7c3aed", "#0891b2", "#ea580c", "#65a30d"];
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function Dashboard() {
  const { can, ready } = useAccess();
  const { state } = useMaster();
  const showAdd = !ready || can("employees", "create");
  const people = allEmployees(state);
  const now = new Date();
  const today = dayKey(now);
  const todays = state.attendanceRecords.filter((r) => r.date === today);
  const presentIds = new Set(todays.map((r) => r.employeeId));
  const pendingLeave = state.leaveRequests.filter((r) => r.status === "Pending");

  // Department donut — computed from the actual directory (7 core members).
  const deptCounts = state.departments
    .map((name, i) => ({
      name,
      count: people.filter((e) => e.department === name).length,
      color: DEPT_COLORS[i % DEPT_COLORS.length],
    }))
    .filter((d) => d.count > 0);
  const donutTotal = deptCounts.reduce((a, d) => a + d.count, 0);
  const R = 52;
  const CIRC = 2 * Math.PI * R;
  let donutOffset = 0;
  const donutSegments = deptCounts.map((d) => {
    const frac = donutTotal ? d.count / donutTotal : 0;
    const seg = { ...d, dash: `${frac * CIRC} ${CIRC}`, offset: -donutOffset * CIRC };
    donutOffset += frac;
    return seg;
  });

  // Attendance bars — clock-ins per day, last 7 days (honestly zero until used).
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - i));
    const key = dayKey(d);
    return {
      key,
      label: d.toLocaleDateString("en-IN", { weekday: "narrow" }),
      count: new Set(state.attendanceRecords.filter((r) => r.date === key).map((r) => r.employeeId)).size,
    };
  });
  const barMax = Math.max(1, people.length, ...last7.map((d) => d.count));
  const hasAttendance = state.attendanceRecords.length > 0;

  // Mini calendar for the current month; holiday dots from Master data.
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const holidayDates = new Set(state.holidays.map((h) => h.date));
  const monthLabel = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const dateLabel = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  const activity = [
    ...state.leaveRequests.map((r) => ({
      key: `leave-${r.id}`, title: `Leave ${r.status.toLowerCase()} — ${r.employee}`,
      detail: `${r.type} • ${r.dates}`, time: r.from, color: r.color,
    })),
    ...state.payrollRuns.map((r) => ({
      key: `pay-${r.id}`, title: `Payroll processed — ${r.month}`,
      detail: `${r.headcount} employees`, time: r.ranAt.slice(0, 10), color: "#0d9488",
    })),
    ...state.attendanceRecords.slice(0, 5).map((r) => ({
      key: `att-${r.id}`,
      title: `Clock-in — ${people.find((e) => e.id === r.employeeId)?.name ?? r.employeeId}`,
      detail: `${r.status} • ${r.method}`, time: r.date, color: "#2563eb",
    })),
  ].sort((a, b) => b.time.localeCompare(a.time)).slice(0, 6);

  return <Shell>
    <PageHeader eyebrow="Dashboard" title="Overview" text="People operations at a glance — every number is computed from the records in this workspace."
      action={showAdd ? <Link className="button" href="/employees/new"><Icon name="plus" size={17} /> Add employee</Link> : undefined} />

    <section className="welcome-banner">
      <div>
        <p className="eyebrow">{dateLabel}</p>
        <h2>Welcome back, Karthik</h2>
        <p>One company, one connected flow — {people.length} core team member{people.length === 1 ? "" : "s"} across {state.departments.length} department{state.departments.length === 1 ? "" : "s"}, with attendance, leave, payroll, projects and chat in one place.</p>
        <p className="welcome-pending">You have <strong>{pendingLeave.length} pending approval{pendingLeave.length === 1 ? "" : "s"}</strong> &amp; <strong>{presentIds.size}/{people.length} present today</strong>.</p>
        <div className="hero-actions">
          {(!ready || can("employees", "view")) && <Link className="button" href="/employees">View people</Link>}
          {(!ready || can("departments", "view")) && <Link className="button secondary" href="/departments">Organisation</Link>}
        </div>
      </div>
      <Illustration variant="dashboard" className="welcome-art" />
    </section>

    <section className="stats-grid" aria-label="Key metrics">
      <StatCard label="Employees" value={String(people.length)} note="Core team in directory" color="#2563eb" icon="users"
        trend={`${state.departments.length} depts`} />
      <StatCard label="Present today" value={String(presentIds.size)}
        note={todays.length ? "From today's clock-ins" : "No clock-ins yet today"} color="#0d9488" icon="user-check"
        trend={people.length ? `${presentIds.size}/${people.length}` : "—"} />
      <StatCard label="Leave requests" value={String(pendingLeave.length)} note="Awaiting approval" color="#db2777" icon="calendar"
        trend={pendingLeave.length ? "Action needed" : "All clear"} />
      <StatCard label="Departments" value={String(state.departments.length)} note="Across Orynez" color="#7c3aed" icon="building"
        trend={`${people.length} people`} />
    </section>

    <div className="dash-grid">
      <div className="dash-main">
        <div className="chart-row">
          <section className="card">
            <div className="card-head"><h2>Team by department</h2><span className="muted">{donutTotal} people</span></div>
            {donutTotal === 0 ? (
              <EmptyState compact icon="building" title="No data yet — add people first"
                text="Department split will chart here once the directory has members." />
            ) : (
              <div className="donut-wrap">
                <svg width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="Team by department donut chart">
                  <circle cx="70" cy="70" r={R} fill="none" stroke="#eef2f8" strokeWidth="18" />
                  {donutSegments.map((seg) => (
                    <circle key={seg.name} cx="70" cy="70" r={R} fill="none" stroke={seg.color} strokeWidth="18"
                      strokeDasharray={seg.dash} strokeDashoffset={seg.offset}
                      transform="rotate(-90 70 70)" />
                  ))}
                  <text x="70" y="67" textAnchor="middle" fontSize="24" fontWeight="800" fill="#1e293b">{donutTotal}</text>
                  <text x="70" y="86" textAnchor="middle" fontSize="11" fill="#64748b">people</text>
                </svg>
                <div className="donut-legend">
                  {deptCounts.map((d) => (
                    <div className="legend-row" key={d.name}>
                      <span className="dot" style={{ background: d.color }} />
                      <strong>{d.name}</strong>
                      <span style={{ marginLeft: "auto" }}>{d.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-head"><h2>Attendance — last 7 days</h2>
              <Link className="button secondary small" href="/attendance">Open</Link></div>
            <div className="bar-chart" role="img" aria-label="Clock-ins per day for the last 7 days">
              {last7.map((d) => (
                <div className="bar-col" key={d.key}>
                  <strong>{hasAttendance ? d.count : ""}</strong>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ height: `${(d.count / barMax) * 100}%` }} />
                  </div>
                  <small>{d.label}</small>
                </div>
              ))}
            </div>
            {!hasAttendance && <p className="muted" style={{ margin: "10px 0 0" }}>No data yet — bars fill in as the team clocks in.</p>}
          </section>
        </div>

        <section className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="card-head" style={{ padding: "16px 16px 0" }}>
            <h2>Core team</h2>
            <Link className="button secondary small" href="/employees">View directory <Icon name="arrow-right" size={14} /></Link>
          </div>
          {people.length === 0 ? (
            <EmptyState compact icon="users" title="No data yet — add your first employee"
              action={showAdd ? <Link className="button small" href="/employees/new"><Icon name="plus" size={15} /> Add employee</Link> : undefined} />
          ) : (
            <div className="table-wrap" style={{ border: 0, boxShadow: "none", borderRadius: 0 }}>
              <table>
                <thead><tr><th>Employee</th><th>Department</th><th>Location</th><th>Status</th></tr></thead>
                <tbody>
                  {people.map((e) => (
                    <tr key={e.id}>
                      <td><Link className="person-row" href={`/employees/${e.id}`}>
                        <Avatar initials={e.initials} color={e.color} src={e.avatarUrl} name={e.name} />
                        <span><strong>{e.name}</strong><br /><small className="muted">{dash(e.designation)}</small></span>
                      </Link></td>
                      <td>{dash(e.department)}</td>
                      <td>{dash(e.location)}</td>
                      <td><span className={`badge ${e.status === "On leave" ? "leave" : e.status === "Probation" ? "probation" : ""}`}>{dash(e.status)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head"><h2>Recent activity</h2></div>
          {activity.length === 0
            ? <EmptyState compact icon="layers" title="No activity yet" text="Leave, payroll and attendance updates will show up here." />
            : activity.map((x) => <div className="activity-row" key={x.key}><span className="dot" style={{ background: x.color }} /><div><strong>{x.title}</strong><div className="muted">{x.detail}</div></div><time>{x.time}</time></div>)}
        </section>
      </div>

      <aside className="dash-rail">
        <section className="card">
          <div className="card-head"><h2>{monthLabel}</h2><span className="muted">Calendar</span></div>
          <div className="mini-cal" aria-label={`Calendar for ${monthLabel}`}>
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span className="dow" key={d}>{d}</span>)}
            {Array.from({ length: firstDow }, (_, i) => <span className="day blank" key={`b-${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              return (
                <span key={key}
                  className={`day${key === today ? " today" : ""}${holidayDates.has(key) ? " holiday" : ""}`}
                  title={state.holidays.find((h) => h.date === key)?.name}>
                  {day}
                </span>
              );
            })}
          </div>
          <p className="muted" style={{ margin: "10px 0 0" }}>
            {state.holidays.length === 0
              ? "No holidays recorded yet — add them in Master settings."
              : `${state.holidays.length} holiday${state.holidays.length === 1 ? "" : "s"} on the calendar.`}
          </p>
        </section>

        <section className="card">
          <div className="card-head"><h2>Attendance overview</h2>
            <Link className="button secondary small" href="/attendance">View details</Link></div>
          <div className="att-overview">
            <strong>{presentIds.size}<span>/{people.length}</span></strong>
            <div className="progress"><i style={{ width: `${people.length ? (presentIds.size / people.length) * 100 : 0}%`, background: "linear-gradient(90deg,#0d9488,#2563eb)" }} /></div>
            <p className="muted">{todays.length === 0 ? "No clock-ins yet today." : `${people.length ? Math.round((presentIds.size / people.length) * 100) : 0}% of the team present.`}</p>
          </div>
          <h3 className="rail-subtitle">Clock-in / out today</h3>
          {todays.length === 0
            ? <EmptyState compact icon="clock" title="No clock-ins yet" text="Today's clock-in and clock-out times will list here." />
            : todays.slice(0, 6).map((r) => {
              const person = people.find((e) => e.id === r.employeeId);
              const fmt = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "—";
              return (
                <div className="team-row" key={r.id}>
                  <Avatar initials={person?.initials ?? "?"} color={person?.color ?? "#2563eb"} src={person?.avatarUrl} name={person?.name} />
                  <span className="team-row-text"><strong>{person?.name ?? r.employeeId}</strong><small>{dash(person?.designation ?? "")} • {r.status}</small></span>
                  <span className="clock-times"><strong>{fmt(r.clockIn)}</strong><small>out {fmt(r.clockOut)}</small></span>
                </div>
              );
            })}
        </section>

        <section className="card">
          <div className="card-head"><h2>Employee status</h2><span className="muted">{people.length} total</span></div>
          {["Active", "On leave", "Probation"].map((status) => {
            const count = people.filter((e) => e.status === status).length;
            return (
              <div className="legend-row" key={status}>
                <span className="dot" style={{ background: status === "Active" ? "#0d9488" : status === "On leave" ? "#d97706" : "#7c3aed" }} />
                <strong>{status}</strong>
                <span className="muted">{people.length ? Math.round((count / people.length) * 100) : 0}%</span>
                <span style={{ marginLeft: "auto" }}>{count}</span>
              </div>
            );
          })}
        </section>

        <section className="card">
          <div className="card-head"><h2>Pending approvals</h2>
            <span className="badge pending">{pendingLeave.length}</span></div>
          {pendingLeave.length === 0 ? (
            <EmptyState compact icon="check-circle" title="All clear" text="No leave requests waiting for approval." />
          ) : pendingLeave.slice(0, 5).map((r) => (
            <div className="team-row" key={r.id}>
              <span className="dot" style={{ background: r.color }} />
              <span className="team-row-text"><strong>{r.employee}</strong><small>{r.type} • {r.dates}</small></span>
              <Link className="button secondary small" href="/leaves">Review</Link>
            </div>
          ))}
        </section>

        <section className="card">
          <div className="card-head"><h2>Team</h2><span className="muted">{people.length} members</span></div>
          {people.length === 0
            ? <EmptyState compact icon="users" title="No team yet" text="No data yet — add your first employee." />
            : people.map((e) => (
              <Link className="team-row" href={`/employees/${e.id}`} key={e.id}>
                <Avatar initials={e.initials} color={e.color} src={e.avatarUrl} name={e.name} />
                <span className="team-row-text"><strong>{e.name}</strong><small>{dash(e.designation)} • {dash(e.department)}</small></span>
                <span className="badge">{dash(e.status)}</span>
              </Link>
            ))}
        </section>
      </aside>
    </div>
  </Shell>;
}
