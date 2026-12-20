/**
 * DEMO DATA — honest placeholder for UI development only.
 * Replace with Flask API + Supabase data before production use.
 * Names/figures are illustrative, not real Orynez records.
 */
export type EmployeeStatus = "Active" | "On leave" | "Probation";
export interface Employee {
  id: string; empCode: string; name: string; role: string; designation: string;
  department: string; email: string; phone: string; location: string;
  status: EmployeeStatus; joined: string; manager: string; attendance: number;
  leaveBalance: number; color: string; initials: string;
}
export const departments = [
  { name: "Engineering", head: "Satheesh", members: 18, color: "#2563eb", focus: "Products & platform" },
  { name: "Operations", head: "Varshan", members: 9, color: "#0d9488", focus: "Delivery & coordination" },
  { name: "Finance", head: "Mythu", members: 5, color: "#d97706", focus: "Payroll & fundraising" },
  { name: "Sales & HR", head: "Madhu", members: 8, color: "#db2777", focus: "People & partnerships" },
  { name: "Growth", head: "Harish", members: 6, color: "#7c3aed", focus: "Acquisition & retention" },
];
export const employees: Employee[] = [
  ["emp-001","ORY-001","Karthik Raja","CEO","Chief Executive Officer","Operations","Chennai","Active","2024-01-08","Board",98,18,"#2563eb","KR"],
  ["emp-002","ORY-002","Varshan","COO","Chief Operating Officer","Operations","Chennai","Active","2024-02-01","Karthik Raja",96,16,"#0d9488","VA"],
  ["emp-003","ORY-003","Satheesh","CTO","Chief Technology Officer","Engineering","Chennai","Active","2024-02-12","Karthik Raja",97,15,"#7c3aed","SA"],
  ["emp-004","ORY-004","Mythu","Finance","Head of Finance & Fundraising","Finance","Chennai","Active","2024-03-04","Karthik Raja",95,17,"#d97706","MY"],
  ["emp-005","ORY-005","Madhu","Sales & HR","Head of Sales & HR","Sales & HR","Chennai","On leave","2024-03-18","Karthik Raja",94,12,"#db2777","MA"],
  ["emp-006","ORY-006","Harish","Growth","Head of Customer Acquisition","Growth","Chennai","Active","2024-04-02","Karthik Raja",93,14,"#0891b2","HA"],
  ["emp-007","ORY-007","Joe","Consultant","Business Consultant","Operations","Remote","Active","2024-01-20","Karthik Raja",92,20,"#65a30d","JO"],
  ["emp-008","ORY-008","Demo Engineer","Developer","Full-stack Developer","Engineering","Chennai","Probation","2026-11-03","Satheesh",91,10,"#ea580c","DE"],
].map(([id,empCode,name,role,designation,department,location,status,joined,manager,attendance,leaveBalance,color,initials]) => ({
  id, empCode, name, role, designation, department,
  email: `${String(name).toLowerCase().replace(/[^a-z]+/g,".")}@orynez.example`,
  phone: "+91 ••••• •••••", location, status: status as EmployeeStatus, joined, manager,
  attendance: Number(attendance), leaveBalance: Number(leaveBalance), color, initials,
} as Employee));
export const attendanceToday = [
  { label: "Present", value: 41, color: "#0d9488" }, { label: "Remote", value: 12, color: "#2563eb" },
  { label: "On leave", value: 4, color: "#d97706" }, { label: "Absent", value: 2, color: "#e11d48" },
];
export const leaveRequests = [
  { id: "LV-1042", employee: "Madhu", type: "Casual leave", dates: "22–24 Dec 2026", days: 3, status: "Pending", color: "#db2777" },
  { id: "LV-1041", employee: "Demo Engineer", type: "Sick leave", dates: "18 Dec 2026", days: 1, status: "Approved", color: "#ea580c" },
  { id: "LV-1040", employee: "Harish", type: "Earned leave", dates: "29–31 Dec 2026", days: 3, status: "Pending", color: "#0891b2" },
];
export const activity = [
  { title: "New employee onboarded", detail: "Engineering • profile 92% complete", time: "09:42", color: "#2563eb" },
  { title: "Leave request submitted", detail: "Casual leave • manager review pending", time: "10:15", color: "#db2777" },
  { title: "Attendance sync completed", detail: "59 records • no exceptions", time: "11:03", color: "#0d9488" },
  { title: "Department updated", detail: "Growth headcount plan revised", time: "12:20", color: "#7c3aed" },
];
