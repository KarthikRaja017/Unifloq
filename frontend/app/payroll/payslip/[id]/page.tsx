"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Icon } from "@/components/icons";
import { PageHeader, Shell } from "@/components/shell";
import { allEmployees, useMaster } from "@/lib/master-store";
import { amountInWords, calculatePayroll, documentNumber, formatINR } from "@/lib/payroll";
import { dash } from "@/components/ui";

function PayslipDocument() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const { state } = useMaster();
  const [invoiceMode, setInvoiceMode] = useState(search.get("invoice") === "1");
  const monthParam = search.get("month") ?? "";
  const [y, mo] = monthParam.split("-").map(Number);
  const monthLabel = y && mo
    ? new Date(y, mo - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    : new Date().toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  const directory = allEmployees(state);
  const index = directory.findIndex((e) => e.id === params.id);
  const emp = directory[index];
  if (!emp) {
    return (
      <Shell>
        <PageHeader eyebrow="Payroll" title="Employee not found" text="This payslip link does not match an employee in the directory." />
        <Link className="button" href="/payroll"><Icon name="arrow-left" size={17} /> Back to payroll</Link>
      </Shell>
    );
  }

  const salary = state.salaries[emp.id] ?? { gross: 0, lopDays: 0 };
  const calc = calculatePayroll(salary.gross, salary.lopDays, state.payroll, state.components);
  const { company, invoice } = state;
  const invoiceNo = documentNumber(invoice.prefix, invoice.nextNumber, index);
  const payslipNo = documentNumber(invoice.payslipPrefix, invoice.nextNumber, index);
  const gst = Math.round(calc.gross * invoice.taxRate) / 100;
  const cgst = Math.round((gst / 2) * 100) / 100;
  const sgst = Math.round((gst - cgst) * 100) / 100;
  const invoiceTotal = calc.gross + gst;
  const run = state.payrollRuns.find((r) => r.month === monthParam);

  const earningRows: [string, number][] = [
    ["Basic salary", calc.basic],
    ["House Rent Allowance (HRA)", calc.hra],
    ["Special Allowance", calc.specialAllowance],
    ...calc.extraEarnings.map((e): [string, number] => [e.name, e.amount]),
  ];
  const deductionRows: [string, number][] = [
    [`Provident Fund (PF ${state.payroll.pfRate}%)`, calc.pf],
    ...(calc.esiApplicable ? [[`ESI (${state.payroll.esiEmployee}%)`, calc.esiEmployeeAmt] as [string, number]] : []),
    ["Professional Tax (PT)", calc.pt],
    ...(state.payroll.tdsEnabled ? [["TDS (approx., new regime)", calc.tds] as [string, number]] : []),
    ...(calc.lopDays > 0 ? [[`Loss of Pay (${calc.lopDays} day${calc.lopDays === 1 ? "" : "s"})`, calc.lopAmount] as [string, number]] : []),
    ...calc.extraDeductions.map((d): [string, number] => [d.name, d.amount]),
  ];

  return (
    <Shell>
      <div className="no-print">
        <PageHeader
          eyebrow="Payroll document"
          title={`${emp.name} — ${monthLabel}`}
          text="Print-ready A4 payslip / invoice. Company, numbering, GST and bank details come from Master settings."
          action={
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <label className="switch" style={{ background: "white", border: "1px solid var(--line)", borderRadius: 14, padding: "12px 16px" }}>
                <input type="checkbox" data-testid="invoice-mode-toggle" checked={invoiceMode} onChange={(e) => setInvoiceMode(e.target.checked)} />
                Invoice mode (GST)
              </label>
              <button className="button" data-testid="print-payslip" onClick={() => window.print()}>
                <Icon name="printer" size={17} /> Print / Download PDF
              </button>
              <Link className="button secondary" href="/payroll"><Icon name="arrow-left" size={17} /> Payroll</Link>
            </div>
          }
        />
      </div>

      {salary.gross <= 0 && (
        <div className="note-banner no-print" data-testid="payslip-empty">
          <Icon name="wallet" size={20} />
          <span><strong>No salary data yet</strong> for {emp.name} — add monthly gross on the Payroll page and this document will calculate.</span>
        </div>
      )}
      <article className="payslip-doc" data-testid="payslip-document">
        <header className="payslip-head">
          <div>
            <span className="payslip-logo"><span className="mark">{company.logoText.slice(0, 1) || "O"}</span>{company.logoText}</span>
            <address>
              <strong>{dash(company.legalName)}</strong><br />
              {dash(company.address)}{company.city ? `, ${company.city}` : ""}<br />
              GSTIN: {dash(company.gstin)} · PAN: {dash(company.pan)}<br />
              {[company.email, company.phone, company.website].filter(Boolean).join(" · ") || "—"}
            </address>
          </div>
          <div className="doc-meta">
            <h2>{invoiceMode ? "Tax Invoice" : "Payslip"}</h2>
            <div>Invoice No: <span className="doc-no" data-testid="invoice-number">{invoiceNo}</span></div>
            <div>Payslip No: <span data-testid="payslip-number">{payslipNo}</span></div>
            <div>Pay period: <strong>{monthLabel}</strong></div>
            <div>Status: <strong>{run ? "Processed" : "Draft"}</strong></div>
            <div>Issued: {new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</div>
          </div>
        </header>

        <div className="payslip-grid">
          <section className="payslip-box">
            <h3>Employee details</h3>
            <dl>
              <dt>Name</dt><dd>{dash(emp.name)}</dd>
              <dt>Employee ID</dt><dd>{dash(emp.empCode)}</dd>
              <dt>Designation</dt><dd>{dash(emp.designation)}</dd>
              <dt>Department</dt><dd>{dash(emp.department)}</dd>
              <dt>Location</dt><dd>{dash(emp.location)}</dd>
              <dt>Date of joining</dt><dd>{dash(emp.joined)}</dd>
              <dt>Manager</dt><dd>{dash(emp.manager)}</dd>
            </dl>
          </section>
          <section className="payslip-box">
            <h3>Pay &amp; bank details</h3>
            <dl>
              <dt>Monthly gross</dt><dd>{formatINR(calc.gross)}</dd>
              <dt>Standard days</dt><dd>{state.payroll.standardDays}</dd>
              <dt>LOP days</dt><dd>{calc.lopDays}</dd>
              <dt>Employee bank</dt><dd>—</dd>
              <dt>PF wage</dt><dd>{formatINR(calc.pfWage)}</dd>
              <dt>Employer PF</dt><dd>{formatINR(calc.pfEmployer)}</dd>
              <dt>Employer ESI</dt><dd>{calc.esiApplicable ? formatINR(calc.esiEmployerAmt) : "Not applicable"}</dd>
            </dl>
          </section>
        </div>

        <div className="payslip-tables">
          <section>
            <table>
              <thead><tr><th>Earnings</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {earningRows.map(([name, amount]) => (
                  <tr key={name}><td>{name}</td><td className="num">{formatINR(amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total earnings</td><td className="num">{formatINR(calc.totalEarnings)}</td></tr></tfoot>
            </table>
          </section>
          <section>
            <table>
              <thead><tr><th>Deductions</th><th className="num">Amount</th></tr></thead>
              <tbody>
                {deductionRows.map(([name, amount]) => (
                  <tr key={name}><td>{name}</td><td className="num">{formatINR(amount)}</td></tr>
                ))}
              </tbody>
              <tfoot><tr><td>Total deductions</td><td className="num">{formatINR(calc.totalDeductions)}</td></tr></tfoot>
            </table>
          </section>
        </div>

        <section className="payslip-box" style={{ marginBottom: 22 }}>
          <h3>Statutory breakup</h3>
          <dl>
            <dt>PF — employee {state.payroll.pfRate}% (cap {formatINR(state.payroll.pfMax)})</dt><dd>{formatINR(calc.pf)}</dd>
            <dt>PF — employer contribution</dt><dd>{formatINR(calc.pfEmployer)}</dd>
            <dt>ESI — employee {state.payroll.esiEmployee}% / employer {state.payroll.esiEmployer}%</dt>
            <dd>{calc.esiApplicable ? `${formatINR(calc.esiEmployeeAmt)} / ${formatINR(calc.esiEmployerAmt)}` : `Not applicable (gross above ${formatINR(state.payroll.esiLimit)})`}</dd>
            <dt>Professional Tax</dt><dd>{formatINR(calc.pt)}</dd>
            <dt>TDS (approx. new regime)</dt><dd>{state.payroll.tdsEnabled ? formatINR(calc.tds) : "Disabled in Master"}</dd>
          </dl>
        </section>

        {invoiceMode && (
          <section className="payslip-box" style={{ marginBottom: 22 }} data-testid="invoice-gst-section">
            <h3>Invoice &amp; GST summary</h3>
            <dl>
              <dt>Taxable value</dt><dd>{formatINR(calc.gross)}</dd>
              <dt>CGST @ {invoice.taxRate / 2}%</dt><dd>{formatINR(cgst)}</dd>
              <dt>SGST @ {invoice.taxRate / 2}%</dt><dd>{formatINR(sgst)}</dd>
              <dt>Total GST @ {invoice.taxRate}%</dt><dd data-testid="invoice-gst">{formatINR(gst)}</dd>
              <dt>Invoice total</dt><dd data-testid="invoice-total">{formatINR(invoiceTotal)}</dd>
              <dt>Amount in words</dt><dd>{amountInWords(invoiceTotal)}</dd>
              <dt>Bank</dt><dd>{[invoice.bankName, invoice.bankAccountMasked, invoice.ifsc ? `IFSC ${invoice.ifsc}` : ""].filter(Boolean).join(" · ") || "—"}</dd>
            </dl>
          </section>
        )}

        <div className="net-band">
          <div>
            <span className="eyebrow">Net pay</span>
            <p data-testid="net-in-words">{amountInWords(calc.net)}</p>
          </div>
          <strong data-testid="net-pay">{formatINR(calc.net)}</strong>
        </div>

        <p className="muted" style={{ margin: 0 }}>{invoice.terms}</p>
        <p className="muted">Generated by Unifloq from Master settings. Statutory amounts are approximations — verify before payout or filing.</p>

        <footer className="payslip-foot">
          <div className="qr-placeholder" data-testid="qr-placeholder">
            Verification QR<br />in production
          </div>
          <div className="signature">
            <div>For {dash(company.legalName)}</div>
            <div className="sig-line">{dash(invoice.signatory)}</div>
            <small className="muted">{dash(invoice.signatoryTitle)} · Authorised signatory</small>
          </div>
        </footer>
      </article>
    </Shell>
  );
}

export default function PayslipPage() {
  return (
    <Suspense fallback={<Shell><p className="muted">Loading payslip…</p></Shell>}>
      <PayslipDocument />
    </Suspense>
  );
}
