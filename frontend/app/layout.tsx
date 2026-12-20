import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { MasterProvider } from "@/lib/master-store";
import { Assistant } from "@/components/assistant";
import "./globals.css";
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
export const metadata: Metadata = {
  title: "Unifloq — Orynez internal platform",
  description: "People, payroll, projects and team chat in one flow.",
  icons: { icon: "/icon.svg" },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className={jakarta.variable}><MasterProvider>{children}<Assistant /></MasterProvider></body></html>;
}
