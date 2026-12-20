"use client";
/**
 * Master settings store — single source of truth for company, payroll,
 * attendance/geofence, invoice, leave, org and role configuration.
 *
 * PERSISTENCE: state is saved to localStorage (`unifloq-master-v2`)
 * in this browser only. Production must move this to the Flask API +
 * Supabase with auth, RBAC and an audit trail. Defaults are structural
 * only: known facts (company name Orynez, orynez.com, Chennai) plus
 * blank fields for everything not yet recorded (GSTIN/PAN/bank/…).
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
import { coreTeam, departmentNames, type Employee } from "./demo-data";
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
  pinHash?: string; // locally obfuscated hash, never the raw PIN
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
  /** Employees added via UI/assistant (merged with the core team seed). */
  extraEmployees: Employee[];
  leaveRequests: LeaveRequestRecord[];
  assistantNotes: AssistantNote[];
  holidays: Holiday[];
  /** employeeId -> profile image data URL (cropped 512px JPEG). Local
   *  persistence only; production moves this to Supabase Storage
   *  (private `avatars` bucket, signed URLs — see supabase/RUN-FIRST.md). */
  profileImages: Record<string, string>;
  connectors: ConnectorDef[];
}

export function defaultMasterState(): MasterState {
  return {
    company: {
      name: "Orynez",
      legalName: "",
      address: "",
      city: "Chennai",
      gstin: "",
      pan: "",
      email: "",
      phone: "",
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
      { id: "cmp-conveyance", name: "Conveyance allowance", type: "earning", calc: "flat", value: 0, active: false },
      { id: "cmp-medical", name: "Medical allowance", type: "earning", calc: "flat", value: 0, active: false },
      { id: "cmp-bonus", name: "Performance bonus", type: "earning", calc: "pct", value: 0, active: false },
      { id: "cmp-canteen", name: "Canteen deduction", type: "deduction", calc: "flat", value: 0, active: false },
      { id: "cmp-loan", name: "Loan recovery", type: "deduction", calc: "flat", value: 0, active: false },
    ],
    // Derived from the 7 core members (lib/demo-data.ts).
    departments: [...departmentNames],
    designations: [
      "CEO",
      "Business Consultant",
      "COO",
      "CTO",
      "Head of Finance & Fundraising",
      "Head of Sales & HR",
      "Head of Customer Acquisition & Growth Strategy",
    ],
    leaveTypes: [
      { id: "lv-casual", name: "Casual leave", daysPerYear: 12, paid: true },
      { id: "lv-sick", name: "Sick leave", daysPerYear: 10, paid: true },
      { id: "lv-earned", name: "Earned leave", daysPerYear: 15, paid: true },
      { id: "lv-lop", name: "Loss of pay", daysPerYear: 0, paid: false },
    ],
    attendance: {
      // Office location not configured yet: lat/lng unset (0) and
      // location not required until real coordinates are entered.
      officeName: "Not configured",
      lat: 0,
      lng: 0,
      radiusM: 200,
      requireLocation: false,
      requirePin: true,
      allowBiometric: true,
      shiftStart: "09:30",
      shiftEnd: "18:30",
      graceMins: 15,
    },
    invoice: {
      prefix: "INV",
      payslipPrefix: "PAY",
      nextNumber: 1,
      taxRate: 18,
      terms: "",
      bankName: "",
      bankAccountMasked: "",
      ifsc: "",
      signatory: "Mythu",
      signatoryTitle: "Head of Finance & Fundraising",
    },
    rbacRoles: presetRoles(),
    // Core team (emp-001 Karthik Raja … emp-007 Harish, lib/demo-data.ts).
    employeeRoles: {
      "emp-001": [SUPER_ADMIN_ID], // Karthik Raja, CEO
      "emp-002": ["employee"], // Joe, Business Consultant
      "emp-003": ["manager"], // Varshan, COO
      "emp-004": ["manager"], // Satheesh, CTO
      "emp-005": ["finance"], // Mythu, Head of Finance & Fundraising
      "emp-006": ["hr"], // Madhu, Head of Sales & HR
      "emp-007": ["manager"], // Harish, Head of Customer Acquisition & Growth Strategy
    },
    viewAsRoleId: null,
    // No salaries recorded yet — payroll starts honestly empty.
    salaries: {},
    attendanceRecords: [],
    payrollRuns: [],
    extraEmployees: [],
    leaveRequests: [],
    assistantNotes: [],
    connectors: defaultConnectors(),
    holidays: [],
    // No profile images yet — initials avatars until each member uploads one.
    profileImages: {},
  };
}

/** v2: browsers holding the old v1 demo state discard it and start clean. */
export const MASTER_STORAGE_KEY = "unifloq-master-v2";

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


/** Only small cropped raster data URLs may persist as profile images. */
function sanitizeProfileImages(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.length <= 400_000 &&
        /^data:image\/(png|jpeg|webp);base64,/.test(v)) out[id] = v;
  }
  return out;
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
    profileImages: sanitizeProfileImages(parsed.profileImages),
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
  /** Set (data URL) or clear (null) an employee's profile image. */
  setProfileImage: (employeeId: string, dataUrl: string | null) => void;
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
      // Corrupt/blocked storage: fall back to structural defaults.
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

  const setProfileImage = useCallback((employeeId: string, dataUrl: string | null) => {
    setState((s) => {
      const profileImages = { ...s.profileImages };
      if (dataUrl) profileImages[employeeId] = dataUrl;
      else delete profileImages[employeeId];
      return { ...s, profileImages };
    });
  }, []);

  const value = useMemo(
    () => ({ state, ready, update, reset, setSalary, addAttendance, patchAttendance, addPayrollRun, setProfileImage }),
    [state, ready, update, reset, setSalary, addAttendance, patchAttendance, addPayrollRun, setProfileImage],
  );
  return <MasterContext.Provider value={value}>{children}</MasterContext.Provider>;
}

export function useMaster(): MasterContextValue {
  const ctx = useContext(MasterContext);
  if (!ctx) throw new Error("useMaster must be used inside <MasterProvider>");
  return ctx;
}

/** Local PIN obfuscation (simple hash). Production: server-side salted hash + rate limiting. */
export function hashPinDemo(pin: string, employeeId: string): string {
  let h = 5381;
  const s = `${employeeId}:${pin}:unifloq-demo`;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `demo-hash-${h.toString(16)}`;
}

/** Local placeholder PIN until real per-employee PINs/auth exist. Name kept for UI compatibility. */
export const DEMO_PIN = "1234";

/** Core team seed + employees added in-app, with profile images merged in. */
export function allEmployees(state: MasterState): Employee[] {
  const extra = state.extraEmployees.filter((e) => !coreTeam.some((d) => d.id === e.id));
  return [...coreTeam, ...extra].map((e) => {
    const avatarUrl = state.profileImages[e.id] ?? e.avatarUrl;
    return avatarUrl ? { ...e, avatarUrl } : e;
  });
}
