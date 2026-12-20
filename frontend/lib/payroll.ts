/**
 * Pure payroll calculations for Unifloq (frontend demo mirror).
 * No React, no storage — every function is unit-testable in isolation.
 * Statutory figures are approximations for preview; production payroll
 * must be validated against current PF/ESI/PT/TDS rules before payout.
 */

export interface PtSlab {
  /** Monthly gross upper bound for this slab; null = above previous slab. */
  upTo: number | null;
  amount: number;
}

export interface PayrollRules {
  basicPct: number; // % of monthly gross
  hraPctOfBasic: number; // % of basic
  pfRate: number; // employee PF % of PF wage
  pfWageCap: number; // monthly PF wage ceiling (₹)
  pfMax: number; // max employee PF per month (₹); 0 = no cap beyond wage cap
  esiEmployee: number; // %
  esiEmployer: number; // %
  esiLimit: number; // ESI applies when monthly gross <= this (₹)
  ptSlabs: PtSlab[];
  standardDays: number; // divisor for LOP per-day rate
  tdsEnabled: boolean;
}

export interface SalaryComponent {
  id: string;
  name: string;
  type: "earning" | "deduction";
  calc: "pct" | "flat"; // pct = % of monthly gross
  value: number;
  active: boolean;
}

export interface PayrollBreakup {
  gross: number;
  basic: number;
  hra: number;
  specialAllowance: number;
  extraEarnings: { name: string; amount: number }[];
  totalEarnings: number;
  pfWage: number;
  pf: number;
  pfEmployer: number;
  esiApplicable: boolean;
  esiEmployeeAmt: number;
  esiEmployerAmt: number;
  pt: number;
  tds: number;
  lopDays: number;
  lopAmount: number;
  extraDeductions: { name: string; amount: number }[];
  totalDeductions: number;
  net: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp0 = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function professionalTax(gross: number, slabs: PtSlab[]): number {
  const sorted = [...slabs].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  for (const slab of sorted) {
    if (slab.upTo === null || gross <= slab.upTo) return clamp0(slab.amount);
  }
  return 0;
}

/**
 * Approximate monthly TDS under the new tax regime (FY 2024-25 slabs):
 * ₹75,000 standard deduction, 87A rebate up to ₹7L taxable income,
 * 4% health & education cess. Annualised from monthly gross / 12.
 * This is an estimate only — actual TDS depends on declarations,
 * regime choice, other income and mid-year changes.
 */
export function monthlyTds(monthlyGross: number): number {
  const taxable = Math.max(0, clamp0(monthlyGross) * 12 - 75000);
  if (taxable <= 700000) return 0; // 87A rebate
  const slabs: [number, number][] = [
    [300000, 0],
    [700000, 0.05],
    [1000000, 0.1],
    [1200000, 0.15],
    [1500000, 0.2],
    [Infinity, 0.3],
  ];
  let tax = 0;
  let prev = 0;
  for (const [limit, rate] of slabs) {
    if (taxable > prev) tax += (Math.min(taxable, limit) - prev) * rate;
    prev = limit;
  }
  return r2((tax * 1.04) / 12);
}

export function calculatePayroll(
  grossInput: number,
  lopDaysInput: number,
  rules: PayrollRules,
  components: SalaryComponent[] = [],
): PayrollBreakup {
  const gross = clamp0(grossInput);
  const lopDays = clamp0(lopDaysInput);

  const basic = r2((gross * clamp0(rules.basicPct)) / 100);
  const hra = r2((basic * clamp0(rules.hraPctOfBasic)) / 100);
  const specialAllowance = r2(Math.max(0, gross - basic - hra));

  const extraEarnings = components
    .filter((c) => c.active && c.type === "earning")
    .map((c) => ({
      name: c.name,
      amount: r2(c.calc === "pct" ? (gross * clamp0(c.value)) / 100 : clamp0(c.value)),
    }));
  const extraDeductions = components
    .filter((c) => c.active && c.type === "deduction")
    .map((c) => ({
      name: c.name,
      amount: r2(c.calc === "pct" ? (gross * clamp0(c.value)) / 100 : clamp0(c.value)),
    }));

  const totalEarnings = r2(
    basic + hra + specialAllowance + extraEarnings.reduce((s, e) => s + e.amount, 0),
  );

  const pfWage = Math.min(basic, clamp0(rules.pfWageCap) || basic);
  let pf = r2((pfWage * clamp0(rules.pfRate)) / 100);
  if (rules.pfMax > 0) pf = Math.min(pf, rules.pfMax);
  const pfEmployer = pf; // employer matches employee PF in this demo model

  const esiApplicable = gross > 0 && gross <= rules.esiLimit;
  const esiEmployeeAmt = esiApplicable ? r2((gross * clamp0(rules.esiEmployee)) / 100) : 0;
  const esiEmployerAmt = esiApplicable ? r2((gross * clamp0(rules.esiEmployer)) / 100) : 0;

  const pt = gross > 0 ? professionalTax(gross, rules.ptSlabs) : 0;
  const tds = rules.tdsEnabled ? monthlyTds(gross) : 0;
  const standardDays = rules.standardDays > 0 ? rules.standardDays : 30;
  const lopAmount = r2((gross / standardDays) * lopDays);

  const totalDeductions = r2(
    pf + esiEmployeeAmt + pt + tds + lopAmount + extraDeductions.reduce((s, d) => s + d.amount, 0),
  );

  return {
    gross,
    basic,
    hra,
    specialAllowance,
    extraEarnings,
    totalEarnings,
    pfWage,
    pf,
    pfEmployer,
    esiApplicable,
    esiEmployeeAmt,
    esiEmployerAmt,
    pt,
    tds,
    lopDays,
    lopAmount,
    extraDeductions,
    totalDeductions,
    net: r2(totalEarnings - totalDeductions),
  };
}

/** Great-circle distance in metres between two lat/lng points. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(a))));
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}
function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return `${h ? `${ONES[h]} Hundred` : ""}${h && rest ? " " : ""}${rest ? twoDigits(rest) : ""}`;
}

/** Indian-system amount in words, e.g. 123456 → "One Lakh Twenty Three Thousand Four Hundred Fifty Six Rupees Only". */
export function amountInWords(amount: number): string {
  const n = Math.round(Math.abs(amount));
  if (n === 0) return "Zero Rupees Only";
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  const parts: string[] = [];
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `${parts.join(" ")} Rupees Only`;
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatINRShort(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

/** Document number from a Master prefix + next number + row offset, e.g. INV-1001. */
export function documentNumber(prefix: string, next: number, index: number): string {
  return `${prefix}-${String(next + index).padStart(4, "0")}`;
}
