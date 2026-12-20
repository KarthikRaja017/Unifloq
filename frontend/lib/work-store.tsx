"use client";
/**
 * Projects + Team Chat store.
 *
 * PERSISTENCE: state is saved to localStorage (`unifloq-work-v2`) in
 * this browser only — there is no backend, no Socket.io and no
 * real-time sync yet. The seed is structural only: no projects, no
 * tasks, no messages — just the default channels and a DM thread per
 * core team member. Production must move this to the Flask API +
 * Supabase (and Socket.io for chat) with server-side RBAC.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { employees } from "./demo-data";

/** The signed-in user (Karthik Raja, matches the shell profile). */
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
  "Leadership", "Engineering", "Operations", "Finance", "Sales & HR", "Growth",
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
  /** emoji -> employee ids who reacted (ME_ID for the signed-in user). */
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
/**
 * No live presence signal exists yet, so nobody is claimed online:
 * everyone reads "away" (unknown) until real presence is connected.
 */
export const presenceOf = (id: string): "online" | "away" | "busy" => { void id; return "away"; };

export const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/**
 * Structural seed only: default channels + one DM per other core
 * team member. No projects, tasks, messages or unread counts.
 */
export function seedWork(): WorkState {
  const channels: Channel[] = [
    { id: "ch-general", name: "general", kind: "channel", topic: "Company-wide updates for all of Orynez", color: "#2563eb" },
    { id: "ch-announcements", name: "announcements", kind: "channel", topic: "Official announcements from leadership", color: "#db2777" },
    { id: "ch-engineering", name: "engineering", kind: "channel", topic: "Builds, reviews and releases", color: "#7c3aed" },
    { id: "ch-nahiq", name: "nahiq", kind: "channel", topic: "NahiQ", color: "#ea580c" },
    ...employees
      .filter((e) => e.id !== ME_ID)
      .map((e): Channel => ({
        id: `dm-${e.id}`, name: e.name, kind: "dm",
        topic: e.designation, color: e.color, memberId: e.id,
      })),
  ];
  return { projects: [], tasks: [], channels, messages: [], unread: {} };
}

/** Alias: the seed is an empty structural state, not demo content. */
export const emptyWorkState = seedWork;

/** v2: browsers holding the old v1 demo seed discard it and start empty. */
export const WORK_STORAGE_KEY = "unifloq-work-v2";
const STORAGE_KEY = WORK_STORAGE_KEY;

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
  /** Reset to the empty structural seed. Name kept for UI compatibility. */
  resetDemo: () => void;
  resetWork: () => void;
}

/** Shared Projects/Chat state, persisted to localStorage. */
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
    } catch { /* corrupted storage — keep the empty seed */ }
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
  const resetWork = useCallback(() => setState(seedWork()), []);

  return { state, ready, update, resetDemo: resetWork, resetWork };
}
