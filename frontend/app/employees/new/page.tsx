"use client";
import Link from "next/link";
import { useState } from "react";
import { AccessDenied, useAccess } from "@/components/access";
import { Illustration } from "@/components/illustrations";
import { PageHeader, Shell } from "@/components/shell";
import { useMaster } from "@/lib/master-store";
import { Dropdown } from "@/components/ui";
import { Icon } from "@/components/icons";
const steps = ["Personal", "Employment", "Identity & documents", "Bank & payroll", "Emergency"];
export default function NewEmployee() {
  const [step, setStep] = useState(0); const [done, setDone] = useState(false);
  const { can, ready } = useAccess();
  const { state } = useMaster();
  const [department, setDepartment] = useState("");
  const [salaryStructure, setSalaryStructure] = useState("Standard");
  if (ready && !can("employees", "create")) return <Shell><AccessDenied page="employees" /></Shell>;
  return <Shell><PageHeader eyebrow="Employee management" title="Add employee" text="Guided onboarding with validation at every step." />
    <div className="grid-2"><section className="card">
      <div className="wizard-steps">{steps.map((s, i) => <span key={s} className={i === step ? "active" : ""}>{i + 1}. {s}</span>)}</div>
      {done ? <div><Illustration variant="people" /><h2>Ready for API submission</h2><p className="muted">In production this creates the employee, sends the invite, adds them to #general and writes an audit log.</p><Link className="button" href="/employees">Back to directory</Link></div> : <>
      <h2>{steps[step]}</h2><div className="form-grid">
        {step === 0 && <><label className="field">Full name<input required placeholder="Employee name" /></label><label className="field">Work email<input type="email" placeholder="name@orynez.com" /></label><label className="field">Phone<input placeholder="+91…" /></label><label className="field">Date of birth<input type="date" /></label></>}
        {step === 1 && <><label className="field">Employee code<input placeholder="Employee code" /><small>Must be unique.</small></label><label className="field">Department<Dropdown ariaLabel="Department" value={department || state.departments[0] || ""}
        placeholder={state.departments.length ? "Select department" : "No departments yet — add one in Master"}
        disabled={state.departments.length === 0} onChange={setDepartment}
        options={state.departments.map((d) => ({ value: d, label: d }))} /></label><label className="field">Designation<input placeholder="Full-stack Developer" /></label><label className="field">Joining date<input type="date" /></label></>}
        {step === 2 && <><label className="field">PAN<input placeholder="ABCDE1234F" pattern="[A-Z]{5}[0-9]{4}[A-Z]" /></label><label className="field">Aadhaar last 4<input inputMode="numeric" maxLength={4} placeholder="1234" /><small>Store only what policy requires.</small></label><label className="field full">Documents<input type="file" multiple /><small>PDF/JPG/PNG, maximum 10 MB each.</small></label></>}
        {step === 3 && <><label className="field">Bank name<input placeholder="Bank" /></label><label className="field">Account number<input inputMode="numeric" autoComplete="off" /></label><label className="field">IFSC<input placeholder="IFSC code" /></label><label className="field">Salary structure<Dropdown ariaLabel="Salary structure" value={salaryStructure}
        onChange={setSalaryStructure}
        options={[{ value: "Standard", label: "Standard" }, { value: "Leadership", label: "Leadership" }, { value: "Intern", label: "Intern" }]} /></label></>}
        {step === 4 && <><label className="field">Emergency contact<input placeholder="Contact name" /></label><label className="field">Relationship<input placeholder="Parent / spouse / sibling" /></label><label className="field full">Emergency phone<input placeholder="+91…" /></label></>}
      </div><div className="form-actions"><button className="button secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
      {step < steps.length - 1 ? <button className="button" onClick={() => setStep(step + 1)}>Continue <Icon name="arrow-right" size={16} /></button> : <button className="button teal" onClick={() => setDone(true)}>Review & create</button>}</div></>}
    </section><aside className="card"><Illustration variant="people" /><h3>Onboarding checklist</h3><ul className="feature-list"><li><Icon name="check-circle" size={18} /><span>Unique employee code and work email</span></li><li><Icon name="check-circle" size={18} /><span>Department, manager and role assigned</span></li><li><Icon name="check-circle" size={18} /><span>Documents verified and stored securely</span></li><li><Icon name="check-circle" size={18} /><span>Payroll structure selected</span></li><li><Icon name="check-circle" size={18} /><span>Auto-added to #general after creation</span></li></ul></aside></div>
  </Shell>;
}
