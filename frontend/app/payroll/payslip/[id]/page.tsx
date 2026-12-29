import { Suspense } from "react";
import PayslipPage from "./payslip-client";
export function generateStaticParams() { return [{ id: "demo" }]; }
export default function Page() { return <Suspense><PayslipPage /></Suspense>; }
