/**
 * Core team seed - the only people records shipped with Unifloq.
 *
 * Exactly the 8 known Orynez core members (name + role only). Every
 * unknown field (email, phone, location, joined date, manager,
 * attendance, leave balance) is blank/0 - never invented - so the UI
 * can render "-" until real records arrive from the Flask API +
 * Supabase. Chennai is recorded for Karthik Raja only.
 *
 * The filename and the `employees` / `departments` / `attendanceToday`
 * / `leaveRequests` / `activity` exports are kept for import
 * compatibility with existing pages; they now carry core-team /
 * derived / honestly-empty data, not demo data.
 */
export type EmployeeStatus = "Active" | "On leave" | "Probation";
export interface Employee {
  id: string; empCode: string; name: string; role: string; designation: string;
  department: string; email: string; phone: string; location: string;
  status: EmployeeStatus; joined: string; manager: string; attendance: number;
  leaveBalance: number; color: string; initials: string;
  /** Profile image (data URL locally; Supabase Storage URL in production). Absent = initials avatar. */
  avatarUrl?: string;
}

type CoreMember = Pick<
  Employee,
  "id" | "empCode" | "name" | "role" | "designation" | "department" | "location" | "color" | "initials"
>;

/** The 8 core members. Department is the function their role owns. */
const CORE_MEMBERS: CoreMember[] = [
  { id: "emp-001", empCode: "ORY-001", name: "Karthik Raja", role: "CEO", designation: "CEO", department: "Leadership", location: "Chennai", color: "#2563eb", initials: "KR" },
  { id: "emp-002", empCode: "ORY-002", name: "Joe", role: "Business Consultant", designation: "Business Consultant", department: "Leadership", location: "", color: "#65a30d", initials: "JO" },
  { id: "emp-003", empCode: "ORY-003", name: "Varshan", role: "COO", designation: "COO", department: "Operations", location: "", color: "#0d9488", initials: "VA" },
  { id: "emp-004", empCode: "ORY-004", name: "Satheesh", role: "CTO", designation: "CTO", department: "Engineering", location: "", color: "#7c3aed", initials: "SA" },
  { id: "emp-005", empCode: "ORY-005", name: "Mythu", role: "Head of Finance & Fundraising", designation: "Head of Finance & Fundraising", department: "Finance", location: "", color: "#d97706", initials: "MY" },
  { id: "emp-006", empCode: "ORY-006", name: "Madhu", role: "Head of Sales & HR", designation: "Head of Sales & HR", department: "Sales & HR", location: "", color: "#db2777", initials: "MA" },
  { id: "emp-007", empCode: "ORY-007", name: "Harish", role: "Head of Customer Acquisition & Growth Strategy", designation: "Head of Customer Acquisition & Growth Strategy", department: "Growth", location: "", color: "#0891b2", initials: "HA" },
  { id: "emp-008", empCode: "ORY-008", name: "Kurru Dharshini D", role: "Head of Client and Customer Acquisition", designation: "Head of Client and Customer Acquisition", department: "Growth", location: "", color: "#e11d48", initials: "KD" },
];

export const coreTeam: Employee[] = CORE_MEMBERS.map((m) => ({
  ...m,
  email: "",
  phone: "",
  status: "Active" as EmployeeStatus,
  joined: "",
  manager: "",
  attendance: 0,
  leaveBalance: 0,
}));

/** Back-compat alias: the directory is the core team seed above. */
export const employees: Employee[] = coreTeam;

export interface Department {
  name: string; head: string; members: number; color: string; focus: string;
}

/**
 * Departments derived from the core team: one entry per function a
 * core member owns, `members` = actual headcount in the seed, `head`
 * = first (senior-most listed) member of that function. `focus` is
 * blank until a real department description is recorded.
 */
export const departments: Department[] = (() => {
  const byName = new Map<string, Department>();
  for (const e of coreTeam) {
    const existing = byName.get(e.department);
    if (existing) existing.members += 1;
    else byName.set(e.department, { name: e.department, head: e.name, members: 1, color: e.color, focus: "" });
  }
  return [...byName.values()];
})();

/** Department names only (Master settings / dropdowns stay in sync). */
export const departmentNames: string[] = departments.map((d) => d.name);

/** No attendance has been recorded yet - all buckets honestly zero. */
export const attendanceToday = [
  { label: "Present", value: 0, color: "#0d9488" },
  { label: "Remote", value: 0, color: "#2563eb" },
  { label: "On leave", value: 0, color: "#d97706" },
  { label: "Absent", value: 0, color: "#e11d48" },
];

/** No leave requests exist yet. Live requests live in the master store. */
export const leaveRequests: {
  id: string; employee: string; type: string; dates: string;
  days: number; status: string; color: string;
}[] = [];

/** No activity has been recorded yet. */
export const activity: { title: string; detail: string; time: string; color: string }[] = [];
