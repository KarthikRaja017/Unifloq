"use client";
/**
 * Master settings store — single source of truth for company, payroll,
 * attendance/geofence, invoice, leave, org and role configuration.
 *
 * DEMO PERSISTENCE: state is saved to localStorage (`unifloq-master-v1`)
 * in this browser only. Production must move this to the Flask API +
 * Supabase with auth, RBAC and an audit trail. Nothing here is a real
 * Orynez record — GSTIN/PAN/bank values are labelled demo placeholders.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PayrollRules, SalaryComponent } from "./payroll";
import { employees as demoEmployees, type Employee } from "./demo-data";
import { defaultConnectors, type ConnectorDef } from "./connectors";
export type { ConnectorDef };
export type { Employee };
import {
  SUPER_ADMIN_ID,
  fullMatrix,
  normalizeMatrix,
  presetRoles,
  type RoleDef,
} from "./rbac";

export type { PayrollRules, SalaryComponent };
export type { RoleDef };

export interface CompanySettings {
  name: string;
  legalName: string;
  address: string;
  city: string;
  gstin: string;
  pan: string;
  email: string;
  phone: string;
  logoText: string;
  website: string;
}

export interface AttendanceSettings {
  officeName: string;
  lat: number;
  lng: number;
  radiusM: number;
  requireLocation: boolean;
  requirePin: boolean;
  allowBiometric: boolean;
  shiftStart: string;
  shiftEnd: string;
  graceMins: number;
}

export interface InvoiceSettings {
  prefix: string;
  payslipPrefix: string;
  nextNumber: number;
  taxRate: number; // GST %
  terms: string;
  bankName: string;
  bankAccountMasked: string;
  ifsc: string;
  signatory: string;
  signatoryTitle: string;
}

export interface LeaveType {
  id: string;
  name: string;
  daysPerYear: number;
  paid: boolean;
}

export interface EmployeeSalary {
  gross: number; // monthly gross ₹
  lopDays: number;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  clockIn: string; // ISO
  clockOut: string | null;
  lat: number | null;
  lng: number | null;
  distanceM: number | null;
  withinGeofence: boolean | null;
  method: "PIN" | "Biometric" | "Manual";
  status: "Present" | "Late" | "Outside geofence";
  pinHash?: string; // demo-only obfuscated hash, never the raw PIN
}

export interface LeaveRequestRecord {
  id: string; employeeId: string; employee: string; type: string;
  from: string; to: string; dates: string; days: number;
  status: "Pending" | "Approved" | "Rejected"; reason: string; color: string;
}
export interface AssistantNote { id: string; text: string; createdAt: string; }
export interface Holiday { date: string; name: string; }
export interface PayrollRun {
  id: string;
  month: string; // YYYY-MM
  ranAt: string; // ISO
  status: "Processed";
  headcount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
}

export interface MasterState {
  company: CompanySettings;
  payroll: PayrollRules;
  components: SalaryComponent[];
  departments: string[];
  designations: string[];
  leaveTypes: LeaveType[];
  attendance: AttendanceSettings;
  invoice: InvoiceSettings;
  /** RBAC role definitions (lib/rbac.ts). Replaces the old simple `roles` matrix. */
  rbacRoles: RoleDef[];
  /** employeeId -> assigned role ids. */
  employeeRoles: Record<string, string[]>;
  /** Role being previewed via "view as" (null = acting as Super Admin). */
  viewAsRoleId: string | null;
  salaries: Record<string, EmployeeSalary>;
  attendanceRecords: AttendanceRecord[];
  payrollRuns: PayrollRun[];
  /** Employees added via UI/assistant (merged with demo directory). */
  extraEmployees: Employee[];
  leaveRequests: LeaveRequestRecord[];
  assistantNotes: AssistantNote[];
  holidays: Holiday[];
  connectors: ConnectorDef[];
}

export function defaultMasterState(): MasterState {
  return {
    company: {
      name: "Orynez",
      legalName: "Orynez (demo legal name)",
      address: "Demo address, Anna Salai",
      city: "Chennai, Tamil Nadu",
      gstin: "33DEMO0000A1Z5 (demo)",
      pan: "DEMO0000A (demo)",
      email: "hello@orynez.example",
      phone: "+91 ••••• •••••",
      logoText: "Orynez",
      website: "orynez.com",
    },
    payroll: {
      basicPct: 50,
      hraPctOfBasic: 40,
      pfRate: 12,
      pfWageCap: 15000,
      pfMax: 1800,
      esiEmployee: 0.75,
      esiEmployer: 3.25,
      esiLimit: 21000,
      ptSlabs: [
        { upTo: 21000, amount: 0 },
        { upTo: 30000, amount: 17 },
        { upTo: 45000, amount: 39 },
        { upTo: 60000, amount: 85 },
        { upTo: 75000, amount: 127 },
        { upTo: null, amount: 183 },
      ],
      standardDays: 30,
      tdsEnabled: true,
    },
    components: [
      { id: "cmp-conveyance", name: "Conveyance allowance", type: "earning", calc: "flat", value: 1600, active: false },
      { id: "cmp-medical", name: "Medical allowance", type: "earning", calc: "flat", value: 1250, active: false },
      { id: "cmp-bonus", name: "Performance bonus", type: "earning", calc: "pct", value: 5, active: false },
      { id: "cmp-canteen", name: "Canteen deduction", type: "deduction", calc: "flat", value: 500, active: false },
      { id: "cmp-loan", name: "Loan recovery", type: "deduction", calc: "flat", value: 0, active: false },
    ],
    departments: ["Engineering", "Operations", "Finance", "Sales & HR", "Growth"],
    designations: [
      "Chief Executive Officer",
      "Chief Operating Officer",
      "Chief Technology Officer",
      "Head of Finance & Fundraising",
      "Head of Sales & HR",
      "Head of Customer Acquisition",
      "Business Consultant",
      "Full-stack Developer",
    ],
    leaveTypes: [
      { id: "lv-casual", name: "Casual leave", daysPerYear: 12, paid: true },
      { id: "lv-sick", name: "Sick leave", daysPerYear: 10, paid: true },
      { id: "lv-earned", name: "Earned leave", daysPerYear: 15, paid: true },
      { id: "lv-lop", name: "Loss of pay", daysPerYear: 0, paid: false },
    ],
    attendance: {
      officeName: "Orynez Chennai HQ (demo)",
      lat: 13.0827,
      lng: 80.2707,
      radiusM: 200,
      requireLocation: true,
      requirePin: true,
      allowBiometric: true,
      shiftStart: "09:30",
      shiftEnd: "18:30",
      graceMins: 15,
    },
    invoice: {
      prefix: "INV",
      payslipPrefix: "PAY",
      nextNumber: 1001,
      taxRate: 18,
      terms: "Payment due within 15 days. This is a computer-generated document (demo).",
      bankName: "Demo Bank",
      bankAccountMasked: "•••• •••• 4321",
      ifsc: "DEMO0001234 (demo)",
      signatory: "Mythu",
      signatoryTitle: "Head of Finance & Fundraising",
    },
    rbacRoles: presetRoles(),
    employeeRoles: {
      "emp-001": [SUPER_ADMIN_ID],
      "emp-002": ["manager"],
      "emp-003": ["manager"],
      "emp-004": ["finance"],
      "emp-005": ["hr"],
      "emp-006": ["manager"],
      "emp-007": ["employee"],
      "emp-008": ["employee"],
    },
    viewAsRoleId: null,
    // Demo monthly gross per employee id (lib/demo-data.ts).
    salaries: {
      "emp-001": { gross: 180000, lopDays: 0 },
      "emp-002": { gross: 140000, lopDays: 0 },
      "emp-003": { gross: 150000, lopDays: 0 },
      "emp-004": { gross: 90000, lopDays: 0 },
      "emp-005": { gross: 85000, lopDays: 1 },
      "emp-006": { gross: 80000, lopDays: 0 },
      "emp-007": { gross: 60000, lopDays: 0 },
      "emp-008": { gross: 20000, lopDays: 0 },
    },
    attendanceRecords: [],
    payrollRuns: [],
    extraEmployees: [],
    leaveRequests: [
      { id: "LV-1042", employeeId: "emp-005", employee: "Madhu", type: "Casual leave", from: "2026-12-22", to: "2026-12-24", dates: "22–24 Dec 2026", days: 3, status: "Pending", reason: "Family function", color: "#db2777" },
      { id: "LV-1041", employeeId: "emp-008", employee: "Demo Engineer", type: "Sick leave", from: "2026-12-18", to: "2026-12-18", dates: "18 Dec 2026", days: 1, status: "Approved", reason: "Fever", color: "#ea580c" },
      { id: "LV-1040", employeeId: "emp-006", employee: "Harish", type: "Earned leave", from: "2026-12-29", to: "2026-12-31", dates: "29–31 Dec 2026", days: 3, status: "Pending", reason: "Year-end break", color: "#0891b2" },
    ],
    assistantNotes: [],
    connectors: defaultConnectors(),
    holidays: [
      { date: "2026-12-25", name: "Christmas" },
      { date: "2027-01-01", name: "New Year" },
      { date: "2027-01-14", name: "Pongal" },
      { date: "2027-01-26", name: "Republic Day" },
    ],
  };
}

export const MASTER_STORAGE_KEY = "unifloq-master-v1";

/**
 * Validate/migrate stored RBAC state. Old saves carry the simple
 * `roles: RolePermission[]` matrix (no rbacRoles) — those migrate to
 * the preset roles. Presets are protected, so any missing preset is
 * restored; a stored Super Admin is always re-locked to full access.
 */
function migrateRbac(parsed: Record<string, unknown>): Pick<MasterState, "rbacRoles" | "employeeRoles" | "viewAsRoleId"> {
  const presets = presetRoles();
  let rbacRoles: RoleDef[] = presets;
  if (Array.isArray(parsed.rbacRoles)) {
    const cleaned: RoleDef[] = [];
    for (const raw of parsed.rbacRoles as unknown[]) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Partial<RoleDef>;
      if (typeof r.id !== "string" || typeof r.name !== "string" || !r.id || !r.name) continue;
      if (cleaned.some((x) => x.id === r.id)) continue;
      const preset = presets.find((x) => x.id === r.id);
      cleaned.push({
        id: r.id,
        name: r.name,
        description: typeof r.description === "string" ? r.description : "",
        colour: typeof r.colour === "string" && r.colour ? r.colour : "#2563eb",
        isPreset: preset ? true : r.isPreset === true,
        isSuperAdmin: r.id === SUPER_ADMIN_ID,
        permissions: r.id === SUPER_ADMIN_ID ? fullMatrix() : normalizeMatrix(r.permissions),
      });
    }
    // Restore any protected preset missing from storage, keep custom roles.
    rbacRoles = [
      ...presets.map((preset) => cleaned.find((x) => x.id === preset.id) ?? preset),
      ...cleaned.filter((x) => !presets.some((preset) => preset.id === x.id)),
    ];
  }
  const known = new Set(rbacRoles.map((r) => r.id));
  let employeeRoles: Record<string, string[]>;
  if (parsed.employeeRoles && typeof parsed.employeeRoles === "object" && !Array.isArray(parsed.employeeRoles)) {
    employeeRoles = {};
    for (const [empId, roleIds] of Object.entries(parsed.employeeRoles as Record<string, unknown>)) {
      employeeRoles[empId] = Array.isArray(roleIds)
        ? [...new Set(roleIds.filter((x): x is string => typeof x === "string" && known.has(x)))]
        : [];
    }
  } else {
    employeeRoles = defaultMasterState().employeeRoles;
  }
  const viewAsRoleId =
    typeof parsed.viewAsRoleId === "string" &&
    parsed.viewAsRoleId !== SUPER_ADMIN_ID &&
    known.has(parsed.viewAsRoleId)
      ? parsed.viewAsRoleId
      : null;
  return { rbacRoles, employeeRoles, viewAsRoleId };
}

function mergeLoaded(parsed: Partial<MasterState> & Record<string, unknown>): MasterState {
  const d = defaultMasterState();
  const { roles: _legacyRoles, ...rest } = parsed as Record<string, unknown>;
  void _legacyRoles;
  return {
    ...d,
    ...(rest as Partial<MasterState>),
    company: { ...d.company, ...parsed.company },
    payroll: { ...d.payroll, ...parsed.payroll },
    attendance: { ...d.attendance, ...parsed.attendance },
    invoice: { ...d.invoice, ...parsed.invoice },
    components: parsed.components ?? d.components,
    departments: parsed.departments ?? d.departments,
    designations: parsed.designations ?? d.designations,
    leaveTypes: parsed.leaveTypes ?? d.leaveTypes,
    ...migrateRbac(parsed),
    salaries: { ...d.salaries, ...parsed.salaries },
    attendanceRecords: parsed.attendanceRecords ?? [],
    payrollRuns: parsed.payrollRuns ?? [],
    extraEmployees: parsed.extraEmployees ?? [],
    leaveRequests: parsed.leaveRequests ?? d.leaveRequests,
    assistantNotes: parsed.assistantNotes ?? [],
    connectors: parsed.connectors ?? d.connectors,
    holidays: parsed.holidays ?? d.holidays,
  };
}

interface MasterContextValue {
  state: MasterState;
  ready: boolean;
  update: (patch: Partial<MasterState>) => void;
  reset: () => void;
  setSalary: (employeeId: string, patch: Partial<EmployeeSalary>) => void;
  addAttendance: (record: AttendanceRecord) => void;
  patchAttendance: (id: string, patch: Partial<AttendanceRecord>) => void;
  addPayrollRun: (run: PayrollRun) => void;
}

const MasterContext = createContext<MasterContextValue | null>(null);

export function MasterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<MasterState>(defaultMasterState);
  const [ready, setReady] = useState(false);
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(MASTER_STORAGE_KEY);
      if (raw) setState(mergeLoaded(JSON.parse(raw) as Partial<MasterState>));
    } catch {
      // Corrupt/blocked storage: fall back to defaults, demo still works.
    }
    hydrated.current = true;
    setReady(true);
  }, []);

  useEffect(() => {
    if (!hydrated.current) return;
    try {
      window.localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage full/blocked: keep in-memory state.
    }
  }, [state]);

  const update = useCallback((patch: Partial<MasterState>) => {
    setState((s) => ({ ...s, ...patch }));
  }, []);
  const reset = useCallback(() => setState(defaultMasterState()), []);
  const setSalary = useCallback((employeeId: string, patch: Partial<EmployeeSalary>) => {
    setState((s) => ({
      ...s,
      salaries: {
        ...s.salaries,
        [employeeId]: { ...(s.salaries[employeeId] ?? { gross: 0, lopDays: 0 }), ...patch },
      },
    }));
  }, []);
  const addAttendance = useCallback((record: AttendanceRecord) => {
    setState((s) => ({ ...s, attendanceRecords: [record, ...s.attendanceRecords] }));
  }, []);
  const patchAttendance = useCallback((id: string, patch: Partial<AttendanceRecord>) => {
    setState((s) => ({
      ...s,
      attendanceRecords: s.attendanceRecords.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  }, []);
  const addPayrollRun = useCallback((run: PayrollRun) => {
    setState((s) => ({
      ...s,
      payrollRuns: [run, ...s.payrollRuns.filter((r) => r.month !== run.month)],
    }));
  }, []);

  const value = useMemo(
    () => ({ state, ready, update, reset, setSalary, addAttendance, patchAttendance, addPayrollRun }),
    [state, ready, update, reset, setSalary, addAttendance, patchAttendance, addPayrollRun],
  );
  return <MasterContext.Provider value={value}>{children}</MasterContext.Provider>;
}

export function useMaster(): MasterContextValue {
  const ctx = useContext(MasterContext);
  if (!ctx) throw new Error("useMaster must be used inside <MasterProvider>");
  return ctx;
}

/** Demo-only PIN obfuscation (simple hash). Production: server-side salted hash + rate limiting. */
export function hashPinDemo(pin: string, employeeId: string): string {
  let h = 5381;
  const s = `${employeeId}:${pin}:unifloq-demo`;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `demo-hash-${h.toString(16)}`;
}

export const DEMO_PIN = "1234";

/** Demo directory + employees added in-app (assistant/forms). */
export function allEmployees(state: MasterState): Employee[] {
  const extra = state.extraEmployees.filter((e) => !demoEmployees.some((d) => d.id === e.id));
  return [...demoEmployees, ...extra];
}
