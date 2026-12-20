"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccess } from "@/components/access";
import { Icon } from "@/components/icons";
import { Illustration } from "@/components/illustrations";
import { Avatar, PageHeader, Shell, StatCard } from "@/components/shell";
import { allEmployees, useMaster } from "@/lib/master-store";
import { EmptyState, dash } from "@/components/ui";
import { calculatePayroll, documentNumber, formatINR, formatINRShort } from "@/lib/payroll";

const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const monthLabel = (m: string) => {
  const [y, mo] = m.split("-").map(Number);
  return new Date(y, (mo || 1) - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
};

export default function PayrollPage() {
  const { state, setSalary, addPayrollRun } = useMaster();
  const { can, ready } = useAccess();
  const canEditPayroll = !ready || can("payroll", "edit");
  const [month, setMonth] = useState(currentMonth);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const employees = allEmployees(state);
  const rows = useMemo(
    () => employees.map((emp, index) => {
      const salary = state.salaries[emp.id] ?? { gross: 0, lopDays: 0 };
      return { emp, index, salary, calc: calculatePayroll(salary.gross, salary.lopDays, state.payroll, state.components) };
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state],
  );
  const totals = rows.reduce(
    (t, r) => ({ gross: t.gross + r.calc.totalEarnings, deductions: t.deductions + r.calc.totalDeductions, net: t.net + r.calc.net }),
    { gross: 0, deductions: 0, net: 0 },
  );
  const hasSalaryData = rows.some((r) => r.salary.gross > 0);
  const run = state.payrollRuns.find((r) => r.month === month);
  const status = run ? "Processed" : "Draft";

  const runPayroll = () => {
    addPayrollRun({
      id: `run-${month}`, month, ranAt: new Date().toISOString(), status: "Processed",
      headcount: rows.length, totalGross: Math.round(totals.gross),
      totalDeductions: Math.round(totals.deductions), totalNet: Math.round(totals.net),
    });
    setToast(`Payroll processed for ${monthLabel(month)} — net payout ${formatINRShort(totals.net)} for ${rows.length} employees.`);
  };

  return (
    <Shell>
      <PageHeader
        eyebrow="Payroll & payslips" title="Payroll"
        text="Edit monthly gross and LOP days — PF, ESI, professional tax and TDS recalculate instantly from Master settings. Verify statutory figures before any payout."
        action={
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
            <label className="field" style={{ gap: 4 }}>Payroll month
              <input type="month" data-testid="payroll-month" value={month} onChange={(e) => setMonth(e.target.value || currentMonth())} />
            </label>
            <button className="button" data-testid="payroll-run" onClick={runPayroll} disabled={!canEditPayroll || !hasSalaryData}
              title={!canEditPayroll ? "Your role cannot edit payroll" : !hasSalaryData ? "Add salary data first" : undefined}><Icon name="wallet" size={17} /> Run payroll</button>
          </div>
        }
      />
      <div className="chip-row" aria-label="Active master rules">
        <span className="chip">Basic <b>{state.payroll.basicPct}%</b></span>
        <span className="chip">HRA <b>{state.payroll.hraPctOfBasic}% of basic</b></span>
        <span className="chip">PF <b>{state.payroll.pfRate}%</b> cap <b>{formatINRShort(state.payroll.pfMax)}</b></span>
        <span className="chip">ESI <b>{state.payroll.esiEmployee}%</b> up to <b>{formatINRShort(state.payroll.esiLimit)}</b></span>
        <span className="chip">TDS <b>{state.payroll.tdsEnabled ? "On (approx.)" : "Off"}</b></span>
        {(!ready || can("master", "view")) && <Link className="chip" href="/master"><Icon name="settings" size={14} /> Edit in Master</Link>}
      </div>
      {!canEditPayroll && (
        <div className="note-banner" data-testid="payroll-readonly">
          <Icon name="shield" size={20} />
          <span><strong>Read-only:</strong> your current role can view payroll but cannot edit salaries or run payroll (Payroll → edit permission required).</span>
        </div>
      )}

      {!hasSalaryData && (
        <div className="note-banner" data-testid="payroll-empty">
          <Icon name="wallet" size={20} />
          <span><strong>No salary data yet</strong> — add each employee&apos;s monthly gross below and totals, payslips and invoices will calculate from Master settings.</span>
        </div>
      )}
      <section className="stats-grid" aria-label="Payroll totals">
        <StatCard label="Total earnings" value={hasSalaryData ? formatINRShort(totals.gross) : "—"} note={hasSalaryData ? monthLabel(month) : "No salary data yet"} color="#2563eb" icon="wallet" />
        <StatCard label="Total deductions" value={hasSalaryData ? formatINRShort(totals.deductions) : "—"} note="PF · ESI · PT · TDS · LOP" color="#db2777" icon="shield" />
        <StatCard label="Net payout" value={hasSalaryData ? formatINRShort(totals.net) : "—"} note={`${rows.length} employees`} color="#0d9488" icon="check-circle" />
        <StatCard label="Status" value={status} note={run ? `Ran ${new Date(run.ranAt).toLocaleString("en-IN")}` : "Not run yet"} color="#d97706" icon="clock" />
      </section>

      <section className="data-table-wrap" aria-label="Employee payroll">
        <table className="data-table">
          <thead><tr>
            <th>Employee</th><th className="num">Monthly gross ₹</th><th className="num col-hide">LOP days</th>
            <th className="num col-hide">Earnings</th><th className="num col-hide">Deductions</th>
            <th className="num">Net pay</th><th className="col-hide">Status</th><th>Payslip</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={8}><EmptyState compact icon="users" title="No data yet — add employees first" text="Payroll rows appear once people are in the directory." /></td></tr>
            )}
            {rows.map(({ emp, salary, calc }) => (
              <tr key={emp.id}>
                <td><div className="person-row"><Avatar initials={emp.initials} color={emp.color} src={emp.avatarUrl} name={emp.name} />
                  <span><strong>{emp.name}</strong><br /><small className="muted">{dash(emp.empCode)} · {dash(emp.department)}</small></span></div></td>
                <td className="num"><input type="number" min={0} data-testid={`salary-gross-${emp.id}`} aria-label={`Monthly gross for ${emp.name}`} disabled={!canEditPayroll}
                  value={salary.gross} onChange={(e) => setSalary(emp.id, { gross: Number(e.target.value) || 0 })} /></td>
                <td className="num col-hide"><input type="number" min={0} className="small" data-testid={`lop-days-${emp.id}`} aria-label={`LOP days for ${emp.name}`} disabled={!canEditPayroll}
                  value={salary.lopDays} onChange={(e) => setSalary(emp.id, { lopDays: Number(e.target.value) || 0 })} /></td>
                <td className="num col-hide">{formatINR(calc.totalEarnings)}</td>
                <td className="num col-hide">{formatINR(calc.totalDeductions)}</td>
                <td className="num"><strong data-testid={`net-pay-${emp.id}`}>{formatINR(calc.net)}</strong></td>
                <td className="col-hide"><span className={`badge ${run ? "" : "pending"}`} data-testid={`payroll-status-${emp.id}`}>{status}</span></td>
                <td><Link className="button secondary" style={{ padding: "10px 14px" }} data-testid={`payslip-link-${emp.id}`}
                  href={`/payroll/payslip/${emp.id}?month=${month}`}><Icon name="file-text" size={16} /> Payslip</Link></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr>
            <td>Totals · {monthLabel(month)}</td>
            <td className="num" data-testid="total-gross">{formatINR(totals.gross)}</td>
            <td className="col-hide" />
            <td className="num col-hide">{formatINR(totals.gross)}</td>
            <td className="num col-hide" data-testid="total-deductions">{formatINR(totals.deductions)}</td>
            <td className="num" data-testid="total-net">{formatINR(totals.net)}</td>
            <td className="col-hide" /><td />
          </tr></tfoot>
        </table>
      </section>

      <section className="card" style={{ marginTop: 22 }}>
        <div className="section-title">
          <span className="stat-icon" style={{ background: "#db27771f", color: "#db2777" }}><Icon name="file-text" size={22} /></span>
          <h2 style={{ margin: 0 }}>Invoices · {monthLabel(month)}</h2>
        </div>
        <p className="muted">Invoice documents from this payroll run using Master invoice settings (prefix <strong>{dash(state.invoice.prefix)}</strong>, GST <strong>{state.invoice.taxRate}%</strong>). Open a document in invoice mode to print with GST.</p>
        {!hasSalaryData
          ? <EmptyState compact icon="file-text" title="No invoices yet" text="No data yet — invoices are generated once salary data is added above." />
          : <div className="data-table-wrap"><table className="data-table">
          <thead><tr><th>Invoice no.</th><th>Employee</th><th className="num col-hide">Taxable</th><th className="num col-hide">GST {state.invoice.taxRate}%</th><th className="num">Total</th><th>Document</th></tr></thead>
          <tbody>
            {rows.map(({ emp, index, calc }) => {
              const gst = Math.round(calc.gross * state.invoice.taxRate) / 100;
              return (
                <tr key={emp.id}>
                  <td><strong data-testid={`invoice-number-${emp.id}`}>{documentNumber(state.invoice.prefix, state.invoice.nextNumber, index)}</strong></td>
                  <td>{emp.name}<br /><small className="muted">{emp.designation}</small></td>
                  <td className="num col-hide">{formatINR(calc.gross)}</td>
                  <td className="num col-hide">{formatINR(gst)}</td>
                  <td className="num">{formatINR(calc.gross + gst)}</td>
                  <td><Link className="button secondary" style={{ padding: "10px 14px" }} data-testid={`invoice-link-${emp.id}`}
                    href={`/payroll/payslip/${emp.id}?month=${month}&invoice=1`}><Icon name="printer" size={16} /> View</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table></div>}
      </section>

      {state.payrollRuns.length === 0 && (
        <section className="card" style={{ marginTop: 22 }}>
          <h2>Payroll run history</h2>
          <EmptyState compact icon="clock" title="No payroll runs yet" text="Processed runs will be listed here with headcount and net payout." />
        </section>
      )}
      {state.payrollRuns.length > 0 && (
        <section className="card" style={{ marginTop: 22 }}>
          <h2>Payroll run history</h2>
          {state.payrollRuns.map((r) => (
            <div className="activity-row" key={r.id}>
              <span className="dot" style={{ background: "#0d9488" }} />
              <div><strong>{monthLabel(r.month)}</strong><div className="muted">{r.headcount} employees · net {formatINRShort(r.totalNet)}</div></div>
              <time>{new Date(r.ranAt).toLocaleDateString("en-IN")}</time>
            </div>
          ))}
        </section>
      )}

      <section className="card" style={{ marginTop: 22 }}>
        <div className="grid-2" style={{ alignItems: "center" }}>
          <div>
            <h2>How this payroll is calculated</h2>
            <ul className="feature-list">
              <li><Icon name="check-circle" size={18} /><span>Basic {state.payroll.basicPct}% of gross, HRA {state.payroll.hraPctOfBasic}% of basic, balance as Special Allowance.</span></li>
              <li><Icon name="check-circle" size={18} /><span>PF {state.payroll.pfRate}% on basic capped at {formatINRShort(state.payroll.pfWageCap)} wage / {formatINRShort(state.payroll.pfMax)} max.</span></li>
              <li><Icon name="check-circle" size={18} /><span>ESI, professional tax slabs, approximate new-regime TDS and LOP ({state.payroll.standardDays}-day divisor) from Master.</span></li>
            </ul>
          </div>
          <Illustration variant="payroll" />
        </div>
      </section>
      {toast && <div className="toast" data-testid="payroll-toast" role="status"><Icon name="check-circle" size={19} /> {toast}</div>}
    </Shell>
  );
}
