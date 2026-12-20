"use client";
/**
 * Projects + Team Chat demo store.
 *
 * DEMO PERSISTENCE: state is saved to localStorage (`unifloq-work-v1`)
 * in this browser only — there is no backend, no Socket.io and no
 * real-time sync yet. Seed projects/messages are illustrative Orynez
 * examples, not real records. Production must move this to the Flask
 * API + Supabase (and Socket.io for chat) with server-side RBAC.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { employees } from "./demo-data";

/** The signed-in demo user (matches the shell profile). */
export const ME_ID = "emp-001";

export type TaskStatus = "todo" | "in-progress" | "review" | "done";
export type Priority = "Low" | "Medium" | "High" | "Urgent";

export const STATUSES: { id: TaskStatus; label: string; color: string }[] = [
  { id: "todo", label: "To do", color: "#2563eb" },
  { id: "in-progress", label: "In progress", color: "#d97706" },
  { id: "review", label: "Review", color: "#7c3aed" },
  { id: "done", label: "Done", color: "#0d9488" },
];
export const PRIORITIES: Priority[] = ["Low", "Medium", "High", "Urgent"];
export const PRIORITY_COLORS: Record<Priority, string> = {
  Low: "#64748b", Medium: "#2563eb", High: "#d97706", Urgent: "#e11d48",
};
/** Product / department options for a project. */
export const PROJECT_AREAS = [
  "NahiQ", "Unifloq", "EasyBillz", "Trivon", "Rivaa", "ORYNEZ LEARN",
  "Engineering", "Operations", "Finance", "Sales & HR", "Growth",
];
export const PROJECT_COLORS = [
  "#ea580c", "#2563eb", "#0d9488", "#7c3aed", "#db2777", "#d97706", "#0891b2", "#65a30d",
];

export interface Project {
  id: string; name: string; area: string; leadId: string;
  due: string; color: string; description: string;
}
export interface Task {
  id: string; projectId: string; title: string; assigneeId: string;
  priority: Priority; status: TaskStatus; due: string;
}
export interface Channel {
  id: string; name: string; kind: "channel" | "dm";
  topic: string; color: string; memberId?: string;
}
export interface Message {
  id: string; channelId: string; authorId: string; text: string;
  ts: number; pinned: boolean;
  /** emoji -> employee ids who reacted (ME_ID for the demo user). */
  reactions: Record<string, string[]>;
  /** Set when this message is a thread reply to another message. */
  parentId?: string;
}
export interface WorkState {
  projects: Project[]; tasks: Task[];
  channels: Channel[]; messages: Message[];
  unread: Record<string, number>;
}

export const employeeById = (id: string) =>
  employees.find((e) => e.id === id) ?? employees[0];
/** Demo presence derived from employee status — not a live signal. */
export const presenceOf = (id: string): "online" | "away" | "busy" => {
  const s = employeeById(id).status;
  return s === "Active" ? "online" : s === "On leave" ? "away" : "busy";
};

export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** ISO date (yyyy-mm-dd) offset from today, so seeds stay realistic. */
function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}
function ago(minutes: number): number {
  return Date.now() - minutes * 60_000;
}

export function seedWork(): WorkState {
  const projects: Project[] = [
    { id: "prj-nahiq", name: "NahiQ public launch", area: "NahiQ", leadId: "emp-001", due: day(12), color: "#ea580c", description: "Pickup-first discovery + advance ordering. Website, app and restaurant onboarding for launch." },
    { id: "prj-unifloq", name: "Unifloq internal platform", area: "Unifloq", leadId: "emp-003", due: day(30), color: "#2563eb", description: "Employee management, payroll, projects and team chat for Orynez." },
    { id: "prj-easybillz", name: "EasyBillz billing MVP", area: "EasyBillz", leadId: "emp-004", due: day(21), color: "#0d9488", description: "GST invoices, payment links and reminders for small businesses." },
    { id: "prj-trivon", name: "Trivon discovery & prototype", area: "Trivon", leadId: "emp-002", due: day(45), color: "#7c3aed", description: "Problem validation, prototype and pilot customer interviews." },
  ];
  const t = (
    id: string, projectId: string, title: string, assigneeId: string,
    priority: Priority, status: TaskStatus, dueOffset: number,
  ): Task => ({ id, projectId, title, assigneeId, priority, status, due: day(dueOffset) });
  const tasks: Task[] = [
    t("tsk-01", "prj-nahiq", "Finalise restaurant onboarding checklist", "emp-002", "High", "in-progress", 2),
    t("tsk-02", "prj-nahiq", "Advance-order payment flow QA", "emp-003", "Urgent", "review", 1),
    t("tsk-03", "prj-nahiq", "Launch announcement creative pack", "emp-006", "High", "todo", 4),
    t("tsk-04", "prj-nahiq", "Menu import template for partners", "emp-008", "Medium", "todo", -2),
    t("tsk-05", "prj-nahiq", "Pickup slot capacity rules", "emp-003", "High", "done", -3),
    t("tsk-06", "prj-nahiq", "Support macros for launch week", "emp-005", "Medium", "todo", 6),
    t("tsk-07", "prj-nahiq", "CEO sign-off on launch pricing", "emp-001", "Urgent", "in-progress", 0),
    t("tsk-08", "prj-unifloq", "Projects kanban + task assignment", "emp-008", "High", "in-progress", 3),
    t("tsk-09", "prj-unifloq", "Team chat channels and DMs", "emp-003", "High", "review", 2),
    t("tsk-10", "prj-unifloq", "Payslip PDF polish", "emp-004", "Medium", "done", -5),
    t("tsk-11", "prj-unifloq", "Role permissions matrix review", "emp-001", "Medium", "todo", 7),
    t("tsk-12", "prj-unifloq", "Attendance geofence edge cases", "emp-008", "Low", "todo", -1),
    t("tsk-13", "prj-easybillz", "GST invoice PDF template", "emp-004", "High", "in-progress", 5),
    t("tsk-14", "prj-easybillz", "Payment link integration spike", "emp-003", "Medium", "todo", 9),
    t("tsk-15", "prj-easybillz", "Pricing page copy review", "emp-007", "Low", "review", 3),
    t("tsk-16", "prj-easybillz", "Reminder schedule defaults", "emp-001", "Medium", "done", -4),
    t("tsk-17", "prj-trivon", "Pilot customer interview script", "emp-007", "Medium", "in-progress", 8),
    t("tsk-18", "prj-trivon", "Clickable prototype v1", "emp-008", "High", "todo", 14),
    t("tsk-19", "prj-trivon", "Competitor teardown notes", "emp-006", "Low", "done", -6),
  ];
  const channels: Channel[] = [
    { id: "ch-general", name: "general", kind: "channel", topic: "Company-wide updates for all of Orynez", color: "#2563eb" },
    { id: "ch-nahiq", name: "nahiq", kind: "channel", topic: "NahiQ launch — Cravings On. Queues Gone.", color: "#ea580c" },
    { id: "ch-engineering", name: "engineering", kind: "channel", topic: "Builds, reviews and releases", color: "#7c3aed" },
    { id: "ch-announcements", name: "announcements", kind: "channel", topic: "Official announcements from leadership", color: "#db2777" },
    ...employees
      .filter((e) => e.id !== ME_ID)
      .map((e): Channel => ({
        id: `dm-${e.id}`, name: e.name, kind: "dm",
        topic: e.designation, color: e.color, memberId: e.id,
      })),
  ];
  const m = (
    id: string, channelId: string, authorId: string, text: string,
    minsAgo: number, extra: Partial<Message> = {},
  ): Message => ({ id, channelId, authorId, text, ts: ago(minsAgo), pinned: false, reactions: {}, ...extra });
  const messages: Message[] = [
    m("msg-01", "ch-announcements", "emp-001", "Team — NahiQ public launch is locked. Website first, then the app. Daily standup moves to 10:00 until launch week ends.", 60 * 26, { pinned: true, reactions: { "🎉": ["emp-002", "emp-003", "emp-006"], "👍": ["emp-004", "emp-005"] } }),
    m("msg-02", "ch-general", "emp-002", "Morning all. Operations sync at 11:30 — please drop blockers here before then.", 60 * 5),
    m("msg-03", "ch-general", "emp-005", "Reminder: leave requests for the last week of December go in by Friday so cover can be planned.", 60 * 4, { reactions: { "👍": ["emp-002"] } }),
    m("msg-04", "ch-general", "emp-007", "Sharing the customer interview notes from yesterday in the Trivon project shortly.", 95),
    m("msg-05", "ch-nahiq", "emp-006", "Launch creative pack is in review — hero copy uses “Cravings On. Queues Gone.” throughout.", 60 * 3),
    m("msg-06", "ch-nahiq", "emp-002", "Restaurant onboarding checklist is nearly there. Two partner menus still pending photos.", 130, { reactions: { "🔥": ["emp-006"] } }),
    m("msg-07", "ch-nahiq", "emp-003", "Advance-order payment QA found one retry edge case. Fix is up for review now.", 70),
    m("msg-08", "ch-nahiq", "emp-001", "Good. No launch date moves — flag risks early, not late.", 55, { parentId: "msg-07" }),
    m("msg-09", "ch-engineering", "emp-003", "Unifloq projects + chat modules are in build. Please review the kanban flow when you get a slot.", 60 * 6, { pinned: true }),
    m("msg-10", "ch-engineering", "emp-008", "On it — task drag-and-drop and filters first, then chat threads.", 60 * 5, { parentId: "msg-09", reactions: { "👍": ["emp-003"] } }),
    m("msg-11", "ch-engineering", "emp-003", "Remember: demo data only until the Flask API lands. Label anything persisted as demo.", 240),
    m("msg-12", "dm-emp-003", "emp-003", "Karthik, payment QA fix needs your sign-off on the retry copy.", 45),
    m("msg-13", "dm-emp-002", "emp-002", "Ops checklist shared. Two restaurants need a follow-up call today.", 180),
    m("msg-14", "dm-emp-006", "emp-006", "Growth plan for launch week is ready for your review.", 60 * 8),
  ];
  return {
    projects, tasks, channels, messages,
    unread: { "ch-nahiq": 3, "ch-engineering": 2, "dm-emp-003": 1, "dm-emp-002": 1 },
  };
}

const STORAGE_KEY = "unifloq-work-v1";

function isWorkState(v: unknown): v is WorkState {
  if (!v || typeof v !== "object") return false;
  const s = v as Record<string, unknown>;
  return ["projects", "tasks", "channels", "messages"].every((k) => Array.isArray(s[k]))
    && typeof s.unread === "object" && s.unread !== null;
}

export interface WorkStore {
  state: WorkState;
  /** False until localStorage has loaded — seed is shown meanwhile. */
  ready: boolean;
  update: (fn: (prev: WorkState) => WorkState) => void;
  resetDemo: () => void;
}

/** Shared Projects/Chat state, persisted to localStorage (demo only). */
export function useWorkStore(): WorkStore {
  const [state, setState] = useState<WorkState>(seedWork);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isWorkState(parsed)) setState(parsed);
      }
    } catch { /* corrupted demo storage — keep the seed */ }
    readyRef.current = true;
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full/blocked */ }
  }, [state, ready]);

  const update = useCallback((fn: (prev: WorkState) => WorkState) => {
    setState((prev) => fn(prev));
  }, []);
  const resetDemo = useCallback(() => setState(seedWork()), []);

  return { state, ready, update, resetDemo };
}
