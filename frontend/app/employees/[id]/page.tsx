import { Suspense } from "react";
import EmployeePage from "./employee-client";
export function generateStaticParams() {
  return ["emp-001","emp-002","emp-003","emp-004","emp-005","emp-006","emp-007","emp-008"].map((id) => ({ id }));
}
export default function Page() { return <Suspense><EmployeePage /></Suspense>; }
