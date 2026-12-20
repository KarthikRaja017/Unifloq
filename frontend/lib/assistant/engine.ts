/**
 * Unifloq Assistant engine — our own, completely free, NO API keys,
 * NO external LLM and NO network calls. Rule-based intent scoring +
 * entity extraction + multi-turn slot filling over live app data.
 * Honest limit: it understands trained intents below, not free-form
 * reasoning. Add intents by extending the matchers in this file.
 */
import type { Employee } from "../demo-data";
import type { LeaveRequestRecord, MasterState } from "../master-store";
import { calculatePayroll } from "../payroll";
import { PAGES, type ActionId, type PageId } from "../rbac";
import { CONNECTOR_EMPTY_DATA } from "../connectors";

export interface AssistantContext {
  state: MasterState;
  employees: Employee[];
  can: (page: PageId, action: ActionId) => boolean;
  roleName: string;
  roleId: string;
  me: Employee;
  today: Date;
}

export type AssistantAction =
  | { type: "addLeave"; leave: LeaveRequestRecord; successText: string }
  | { type: "addEmployee"; employee: Employee; successText: string }
  | { type: "addDepartment"; name: string; successText: string }
  | { type: "addNote"; text: string; successText: string }
  | { type: "updateMaster"; label: string; patch: Partial<MasterState>; successText: string }
  | { type: "decideLeave"; id: string; status: "Approved" | "Rejected"; successText: string }
  | { type: "runPayroll"; month: string; successText: string }
  | { type: "navigate"; href: string; successText: string };

export interface AssistantCard {
  kind: "confirm" | "info" | "employee" | "payslip" | "leave";
  title: string;
  rows: [string, string][];
  action?: AssistantAction;
  href?: string;
  hrefLabel?: string;
}

export interface FlowState {
  kind: "leave" | "employee" | "department" | "note";
  slots: Record<string, string>;
}

export interface AssistantSession {
  flow?: FlowState;
  lastEmployeeId?: string;
  turns: number;
}

export interface AssistantReply {
  text: string;
  card?: AssistantCard;
  quickReplies?: string[];
  action?: AssistantAction; // execute immediately (navigation)
  session: AssistantSession;
}

export const QUICK_ACTIONS = [
  "Apply leave", "My leave balance", "Who is on leave today?",
  "Attendance today", "Pending approvals", "My payslip",
  "Add employee", "Open payroll", "Help",
];

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};
const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};
const MONTH_NAMES = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fmtDate = (isoDate: string) => {
  if (!isoDate) return "—";
  const d = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(d.getTime()) ? isoDate : `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
};
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Parse one date mention. Returns ISO date or null. */
export function parseDate(text: string, today: Date): string | null {
  const t = ` ${text.toLowerCase()} `;
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (/\bday after tomorrow\b/.test(t)) return iso(addDays(base, 2));
  if (/\btomorrow\b/.test(t)) return iso(addDays(base, 1));
  if (/\btoday\b/.test(t)) return iso(base);
  let m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return iso(new Date(+m[1], +m[2] - 1, +m[3]));
  m = t.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (m) {
    const year = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : base.getFullYear();
    let d = new Date(year, +m[2] - 1, +m[1]);
    if (!m[3] && d < base) d = new Date(year + 1, +m[2] - 1, +m[1]);
    return iso(d);
  }
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?\b/);
  if (m) {
    const year = m[3] ? +m[3] : base.getFullYear();
    let d = new Date(year, MONTHS[m[2]], +m[1]);
    if (!m[3] && d < base) d = new Date(year + 1, MONTHS[m[2]], +m[1]);
    return iso(d);
  }
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?\b/);
  if (m) {
    const year = m[3] ? +m[3] : base.getFullYear();
    let d = new Date(year, MONTHS[m[1]], +m[2]);
    if (!m[3] && d < base) d = new Date(year + 1, MONTHS[m[1]], +m[2]);
    return iso(d);
  }
  m = t.match(/\b(next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) {
    let diff = (WEEKDAYS[m[2]] - base.getDay() + 7) % 7;
    if (diff === 0 || m[1]) diff += diff === 0 ? 7 : 0;
    if (m[1] && diff <= 7 && WEEKDAYS[m[2]] <= base.getDay()) diff += 0;
    return iso(addDays(base, diff === 0 ? 7 : diff));
  }
  return null;
}

/** Parse a date range: "24 to 26 Dec", "from 24 Dec to 26 Dec", single date. */
export function parseDateRange(text: string, today: Date): { from: string; to: string } | null {
  const t = text.toLowerCase();
  const range = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*(?:to|-|–|through|till|until)\s*(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)/);
  if (range) {
    const from = parseDate(`${range[1]} ${range[3]}`, today);
    const to = parseDate(`${range[2]} ${range[3]}`, today);
    if (from && to) return { from, to: to < from ? from : to };
  }
  const parts = t.split(/\b(?:to|till|until|through)\b/);
  if (parts.length >= 2) {
    const from = parseDate(parts[0], today);
    const to = parseDate(parts.slice(1).join(" to "), today);
    if (from && to) return { from, to: to < from ? from : to };
  }
  const single = parseDate(text, today);
  if (!single) return null;
  const daysMatch = t.match(/\bfor\s+(\d+)\s+days?\b/);
  if (daysMatch) {
    const start = new Date(`${single}T00:00:00`);
    return { from: single, to: iso(addDays(start, Math.max(1, +daysMatch[1]) - 1)) };
  }
  return { from: single, to: single };
}

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").trim();
/** Unknown/unrecorded fields display as an em dash, never invented. */
const orDash = (v: string) => (v && v.trim() ? v : "—");
const has = (t: string, ...words: string[]) => words.some((w) => t.includes(w));

function findEmployee(text: string, ctx: AssistantContext): Employee | undefined {
  const t = norm(text);
  return [...ctx.employees]
    .sort((a, b) => b.name.length - a.name.length)
    .find((e) => t.includes(e.name.toLowerCase()) || t.includes(e.empCode.toLowerCase())
      || e.name.toLowerCase().split(" ").some((part) => part.length > 3 && new RegExp(`\\b${part}\\b`).test(t)));
}

function leaveTypeIn(text: string, ctx: AssistantContext): string | undefined {
  const t = norm(text);
  if (has(t, "casual")) return "Casual leave";
  if (has(t, "sick", "medical", "fever")) return "Sick leave";
  if (has(t, "earned", "annual", "privilege")) return "Earned leave";
  if (has(t, "loss of pay", "lop", "unpaid")) return "Loss of pay";
  return ctx.state.leaveTypes.find((l) => t.includes(l.name.toLowerCase()))?.name;
}

function reasonIn(text: string): string | undefined {
  const m = text.match(/\b(?:for|because|due to|reason[:\s]+)\s+(.+)$/i);
  if (!m) return undefined;
  const r = m[1].replace(/\b(tomorrow|today)\b/gi, "").trim().replace(/[.!]$/, "");
  return r.length > 2 && !/^\d+\s+days?$/.test(r) ? r[0].toUpperCase() + r.slice(1) : undefined;
}

function dayCount(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00`).getTime();
  const b = new Date(`${to}T00:00:00`).getTime();
  return Math.max(1, Math.round((b - a) / 86400000) + 1);
}

function deny(ctx: AssistantContext, page: PageId, action: ActionId, what: string): AssistantReply | null {
  if (ctx.can(page, action)) return null;
  return {
    text: `Your ${ctx.roleName} role doesn't have ${action} permission for ${what}, so I can't do that. Ask a Super Admin to update the role in Master → Roles & Permissions.`,
    quickReplies: ["Help", "My leave balance"],
    session: { turns: 0 },
  };
}

/** Field-level confidentiality: who may see another person's sensitive data. */
export function canSeeOthersSensitive(ctx: AssistantContext): boolean {
  return ctx.roleId === "super-admin" || ctx.roleId === "hr" || ctx.roleId === "finance"
    || ctx.can("payroll", "approve") || ctx.can("payroll", "edit");
}
function confidential(what: string): AssistantReply {
  return {
    text: `🔒 That's confidential. I can't share ${what} in chat. You can ask about your own records; Finance, HR or Super Admin can view others' through their permitted pages.`,
    quickReplies: ["My payslip", "My leave balance", "Help"],
    session: { turns: 0 },
  };
}

function leaveConfirm(ctx: AssistantContext, slots: Record<string, string>): AssistantReply {
  const days = dayCount(slots.from, slots.to);
  const balance = ctx.me.leaveBalance;
  const overlap = ctx.state.leaveRequests.find((r) =>
    r.employeeId === ctx.me.id && r.status !== "Rejected" && slots.from <= r.to && slots.to >= r.from);
  const warnings: string[] = [];
  if (overlap) warnings.push(`⚠️ Overlaps ${overlap.id} (${overlap.dates}, ${overlap.status}).`);
  if (slots.type !== "Loss of pay" && balance === 0) warnings.push("⚠️ No leave balance recorded yet — the approver will need to confirm your entitlement.");
  else if (slots.type !== "Loss of pay" && days > balance) warnings.push(`⚠️ Only ${balance} day(s) balance — this needs ${days}. Consider Loss of pay for the extra.`);
  const id = `LV-${1001 + ctx.state.leaveRequests.length}`;
  const leave: LeaveRequestRecord = {
    id, employeeId: ctx.me.id, employee: ctx.me.name, type: slots.type,
    from: slots.from, to: slots.to,
    dates: slots.from === slots.to ? fmtDate(slots.from) : `${fmtDate(slots.from)} – ${fmtDate(slots.to)}`,
    days, status: "Pending", reason: slots.reason, color: ctx.me.color,
  };
  return {
    text: `Here's your leave request. ${balance > 0 ? `Balance ${balance} → ${Math.max(0, balance - days)} day(s) if approved.` : "No leave balance recorded yet."}${warnings.length ? `\n${warnings.join("\n")}` : ""}\nConfirm to submit?`,
    card: {
      kind: "confirm", title: `Leave request ${id}`,
      rows: [["Type", slots.type], ["Dates", leave.dates], ["Days", String(days)], ["Reason", slots.reason], ["Status", "Pending approval"]],
      action: { type: "addLeave", leave, successText: `✅ Leave ${id} submitted: ${slots.type}, ${leave.dates} (${days} day${days > 1 ? "s" : ""}). It's Pending approval — track it in Leaves.` },
    },
    quickReplies: ["Cancel"],
    session: { turns: 0 },
  };
}

function continueFlow(text: string, ctx: AssistantContext, session: AssistantSession): AssistantReply | null {
  const flow = session.flow;
  if (!flow) return null;
  const t = norm(text);
  if (has(t, "cancel", "stop", "never mind", "nevermind")) {
    return { text: "Cancelled. Nothing was saved.", quickReplies: QUICK_ACTIONS.slice(0, 4), session: { turns: session.turns } };
  }
  const slots = { ...flow.slots };
  const reply = (r: AssistantReply): AssistantReply => ({ ...r, session: { ...r.session, turns: session.turns, lastEmployeeId: session.lastEmployeeId } });

  if (flow.kind === "leave") {
    if (!slots.type) slots.type = leaveTypeIn(text, ctx) ?? "";
    if (!slots.from) {
      const range = parseDateRange(text, ctx.today);
      if (range) { slots.from = range.from; slots.to = range.to; }
    }
    if (!slots.reason && slots.type && slots.from) slots.reason = reasonIn(text) ?? (text.trim().length > 2 && !parseDate(text, ctx.today) ? text.trim() : "");
    if (!slots.type) return reply({ text: "Which leave type?", quickReplies: ctx.state.leaveTypes.map((l) => l.name), session: { flow: { kind: "leave", slots }, turns: 0 } });
    if (!slots.from) return reply({ text: "Which date(s)? Try “tomorrow”, “next Monday” or “24 to 26 Dec”.", quickReplies: ["Tomorrow", "Next Monday"], session: { flow: { kind: "leave", slots }, turns: 0 } });
    if (!slots.reason) return reply({ text: "What's the reason? (e.g. family function, fever, personal work)", session: { flow: { kind: "leave", slots }, turns: 0 } });
    return reply(leaveConfirm(ctx, slots));
  }

  if (flow.kind === "employee") {
    const order: [string, string][] = [
      ["name", "What's the employee's full name?"],
      ["email", "What's their work email?"],
      ["phone", "What's their phone number?"],
      ["department", `Which department? (${ctx.state.departments.join(", ")})`],
      ["designation", "What's their designation / job title?"],
      ["joined", "Joining date? (e.g. today, 1 Jan)"],
    ];
    for (const [key] of order) {
      if (slots[key]) continue;
      const value = text.trim();
      // The message that started the flow is not an answer; component passes
      // follow-ups only, so any non-empty text here answers current slot.
      if (key === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        return reply({ text: "That doesn't look like a valid email. Try again, e.g. name@orynez.com", session: { flow: { kind: "employee", slots }, turns: 0 } });
      }
      if (key === "department") {
        const dept = ctx.state.departments.find((d) => norm(value).includes(d.toLowerCase()) || d.toLowerCase().includes(norm(value)));
        if (!dept) return reply({ text: `Pick one of: ${ctx.state.departments.join(", ")}. Or say “add department ${value}” first.`, quickReplies: ctx.state.departments, session: { flow: { kind: "employee", slots }, turns: 0 } });
        slots[key] = dept;
      } else if (key === "joined") {
        slots[key] = parseDate(value, ctx.today) ?? iso(ctx.today);
      } else {
        slots[key] = value;
      }
      const next = order.find(([k]) => !slots[k]);
      if (next) return reply({ text: next[1], quickReplies: next[0] === "department" ? ctx.state.departments : next[0] === "joined" ? ["Today"] : undefined, session: { flow: { kind: "employee", slots }, turns: 0 } });
      break;
    }
    const initials = slots.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    const employee: Employee = {
      id: `emp-${Date.now().toString(36)}`,
      empCode: `ORY-${String(ctx.employees.length + 1).padStart(3, "0")}`,
      name: slots.name, role: slots.designation, designation: slots.designation,
      department: slots.department, email: slots.email, phone: slots.phone,
      location: "", status: "Probation", joined: slots.joined,
      manager: "", attendance: 0, leaveBalance: 0,
      color: "#2563eb", initials,
    };
    return reply({
      text: "Review the new employee, then confirm to add them to the directory:",
      card: {
        kind: "confirm", title: `Add ${slots.name}`,
        rows: [["Email", slots.email], ["Phone", slots.phone], ["Department", slots.department], ["Designation", slots.designation], ["Joined", fmtDate(slots.joined)]],
        action: { type: "addEmployee", employee, successText: `✅ ${slots.name} added (${employee.empCode}, ${slots.department}). Find them in Employees.` },
      },
      quickReplies: ["Cancel"],
      session: { turns: 0 },
    });
  }

  if (flow.kind === "department") {
    const name = text.trim().replace(/^add department\s+/i, "");
    if (ctx.state.departments.some((d) => d.toLowerCase() === name.toLowerCase())) {
      return reply({ text: `${name} already exists in Master departments.`, session: { turns: 0 } });
    }
    return reply({
      text: `Add department “${name}” to Master?`,
      card: { kind: "confirm", title: "New department", rows: [["Department", name]],
        action: { type: "addDepartment", name, successText: `✅ Department ${name} added in Master and available across the app.` } },
      quickReplies: ["Cancel"], session: { turns: 0 },
    });
  }
  if (flow.kind === "note") {
    const note = text.trim();
    return reply({
      text: `Save this note/task: “${note}”?`,
      card: { kind: "confirm", title: "Note / task", rows: [["Text", note]],
        action: { type: "addNote", text: note, successText: `✅ Saved: “${note}”.` } },
      quickReplies: ["Cancel"], session: { turns: 0 },
    });
  }
  return null;
}

export function processAssistantMessage(raw: string, ctx: AssistantContext, sessionIn: AssistantSession): AssistantReply {
  const text = raw.trim();
  const t = norm(text);
  const session: AssistantSession = { ...sessionIn, turns: sessionIn.turns + 1 };
  const done = (r: Omit<AssistantReply, "session"> & { session?: AssistantSession }): AssistantReply =>
    ({ ...r, session: r.session ? { ...r.session, turns: session.turns, lastEmployeeId: r.session.lastEmployeeId ?? session.lastEmployeeId } : session });

  if (session.flow) {
    const r = continueFlow(text, ctx, session);
    if (r) return { ...r, session: { ...r.session, turns: session.turns } };
  }
  if (!t) return done({ text: "Ask me something — try “apply leave tomorrow” or “who is on leave today?”", quickReplies: QUICK_ACTIONS.slice(0, 4) });

  // Greeting / help
  if (/^(hi|hello|hey|namaste|good (morning|afternoon|evening))\b/.test(t)) {
    return done({ text: `Hi ${ctx.me.name.split(" ")[0]}! I'm the Unifloq Assistant — free, in-house, no API keys. I can apply leave, fill forms, and answer from live app data. What do you need?`, quickReplies: QUICK_ACTIONS.slice(0, 5) });
  }
  if (has(t, "help", "what can you do", "commands")) {
    return done({
      text: "Try:\n• “Apply casual leave tomorrow for family function”\n• “Leave from 24 to 26 Dec”\n• “My leave balance” / “Who is on leave today?”\n• “Attendance today” / “Clock in”\n• “Add employee” (I'll fill the form by chat)\n• “Satheesh phone number” / “Engineering headcount”\n• “My payslip” / “Payroll net for Mythu”\n• “Pending approvals” / “Approve <request ID>”\n• “Set invoice prefix to ORY-INV” (admin)\n• “Open payroll” / “Holidays” / “Add note: …”",
      quickReplies: QUICK_ACTIONS.slice(0, 5),
    });
  }

  // Confidential fields: never disclose in chat, for anyone.
  if (has(t, "pan card", "pan number", "aadhaar", "aadhar", "bank account", "account number", "ifsc", "documents of", "document of")) {
    return done(confidential("PAN/Aadhaar/bank/document details"));
  }
  if (has(t, "location history", "where was", "where is") && findEmployee(text, ctx) && findEmployee(text, ctx)!.id !== ctx.me.id && !canSeeOthersSensitive(ctx)) {
    return done(confidential("another employee's attendance location history"));
  }

  // Cross-product connectors (permission-checked per connector + role)
  const connector = ctx.state.connectors.find((c) =>
    t.includes(c.product.toLowerCase()) || t.includes(c.id) || (c.id === "learn" && t.includes("learn")));
  if (connector && connector.id !== "unifloq") {
    if (!connector.enabled) {
      return done({ text: `${connector.product} isn't connected yet. A Super Admin can enable it in Master → Connectors, then grant your role access.`, quickReplies: ["Help"] });
    }
    const allowed = ctx.roleId === "super-admin" || connector.allowedRoleIds.includes(ctx.roleId);
    if (!allowed) {
      return done({ text: `🔒 Your ${ctx.roleName} role doesn't have ${connector.product} connector permission. Ask a Super Admin to grant it in Master → Connectors.`, quickReplies: ["Help"] });
    }
    const scopes = connector.roleScopes?.[ctx.roleId];
    if (ctx.roleId !== "super-admin" && scopes && scopes.length) {
      const wanted = connector.scopes.find((sc) => t.includes(sc.replace(/s$/, "")) || t.includes(sc));
      if (wanted && !scopes.includes(wanted)) {
        return done({ text: `🔒 Your ${ctx.roleName} role can access ${connector.product}, but not its ${wanted} data scope. Ask a Super Admin to grant it in Connected Apps.`, quickReplies: ["Help"] });
      }
    }
    // Enabled but no live figures are available to the assistant yet:
    // never invent KPI numbers for a product.
    const empty = CONNECTOR_EMPTY_DATA[connector.id];
    return done({
      text: connector.status === "Connected" && connector.endpoint
        ? `${connector.product} is connected, but I can't fetch live numbers in chat yet — open Connected Apps for its data. No figures are shown until then.`
        : `${empty?.headline ?? `${connector.product} is not connected yet — no data to show.`} It's enabled, but no live API data is available yet.`,
      card: { kind: "info", title: `${connector.product} · ${connector.status}`, rows: [["Status", connector.status], ["Live data", "Not available yet"]] },
      quickReplies: ["Help"],
    });
  }

  // Navigate
  const nav = t.match(/^(open|go to|show|take me to)\s+(.+)$/);
  if (nav) {
    const page = PAGES.find((p) => nav[2].includes(p.label.toLowerCase()) || nav[2].includes(p.id)
      || (p.id === "dashboard" && has(nav[2], "home", "dashboard")));
    if (page) {
      const blocked = deny(ctx, page.id, "view", page.label);
      if (blocked) return done(blocked);
      return done({ text: `Opening ${page.label}…`, action: { type: "navigate", href: page.href, successText: "" } });
    }
  }

  // Apply leave (start flow, prefill from sentence)
  if (has(t, "take leave", "apply leave", "apply for leave", "need leave", "want leave", "leave from", "casual leave", "sick leave", "earned leave") && !has(t, "balance", "who", "approve", "reject", "pending", "policy")) {
    const blocked = deny(ctx, "leaves", "create", "Leaves");
    if (blocked) return done(blocked);
    const slots: Record<string, string> = {};
    const type = leaveTypeIn(text, ctx); if (type) slots.type = type;
    const range = parseDateRange(text, ctx.today);
    if (range) { slots.from = range.from; slots.to = range.to; }
    const reason = reasonIn(text); if (reason && !/leave/i.test(reason)) slots.reason = reason;
    const flowSession: AssistantSession = { flow: { kind: "leave", slots }, turns: session.turns };
    // Ask first missing slot without consuming this message as an answer.
    if (!slots.type) return done({ text: `Sure — I'll apply leave for you. ${ctx.me.leaveBalance > 0 ? `Balance: ${ctx.me.leaveBalance} day(s).` : "No leave balance recorded yet."} Which leave type?`, quickReplies: ctx.state.leaveTypes.map((l) => l.name), session: flowSession });
    if (!slots.from) return done({ text: `${slots.type}, noted. Which date(s)? Try “tomorrow” or “24 to 26 Dec”.`, quickReplies: ["Tomorrow", "Next Monday"], session: flowSession });
    if (!slots.reason) return done({ text: `${slots.type}, ${fmtDate(slots.from)}${slots.to !== slots.from ? ` – ${fmtDate(slots.to)}` : ""}. What's the reason?`, session: flowSession });
    return done(leaveConfirm(ctx, slots));
  }

  // Leave balance
  if (has(t, "leave balance", "how many leaves", "balance left", "remaining leave")) {
    const emp = findEmployee(text, ctx) ?? ctx.me;
    const used = ctx.state.leaveRequests.filter((r) => r.employeeId === emp.id && r.status === "Approved").reduce((s, r) => s + r.days, 0);
    return done({
      text: emp.leaveBalance > 0 || used > 0
        ? `${emp.name} has ${emp.leaveBalance} day(s) leave balance. ${used} approved day(s) in current records.`
        : `No leave balance recorded yet for ${emp.name} — balances haven't been set up, and there are no approved leave records. Leave types are configured in Master.`,
      card: { kind: "leave", title: "Leave balance", rows: [["Employee", emp.name], ["Balance", emp.leaveBalance > 0 ? `${emp.leaveBalance} days` : "— (not recorded yet)"], ...ctx.state.leaveTypes.map((l) => [l.name, `${l.daysPerYear}/year${l.paid ? "" : " (unpaid)"}`] as [string, string])] },
      quickReplies: ["Apply leave", "Who is on leave today?"],
      session: { ...session, lastEmployeeId: emp.id },
    });
  }

  // Who on leave / pending approvals
  if (has(t, "who is on leave", "on leave today", "who's on leave")) {
    const todayIso = iso(ctx.today);
    const onLeave = ctx.state.leaveRequests.filter((r) => r.status === "Approved" && r.from <= todayIso && r.to >= todayIso);
    const pending = ctx.state.leaveRequests.filter((r) => r.status === "Pending");
    return done({
      text: onLeave.length ? `On approved leave today: ${onLeave.map((r) => `${r.employee} (${r.type})`).join(", ")}.` : "No approved leave covering today in current records.",
      card: pending.length ? { kind: "info", title: "Pending approvals", rows: pending.map((r) => [r.id, `${r.employee} · ${r.type} · ${r.dates}`]) } : undefined,
      quickReplies: ["Pending approvals", "Apply leave"],
    });
  }
  if (has(t, "pending approval", "pending leaves", "approvals pending")) {
    const pending = ctx.state.leaveRequests.filter((r) => r.status === "Pending");
    return done({
      text: pending.length ? `${pending.length} leave request(s) pending. Say “approve <request ID>” or “reject <request ID>”.` : "No pending leave approvals. 🎉",
      card: pending.length ? { kind: "info", title: "Pending approvals", rows: pending.map((r) => [r.id, `${r.employee} · ${r.type} · ${r.dates}${ctx.can("leaves", "approve") ? ` · ${r.reason}` : ""}`]) } : undefined,
    });
  }

  // Approve / reject leave
  const decide = t.match(/\b(approve|reject)\b.*\b(lv-\d+)\b/) ?? t.match(/\b(lv-\d+)\b.*\b(approve|reject)\b/);
  if (decide || has(t, "approve leave", "reject leave")) {
    const blocked = deny(ctx, "leaves", "approve", "Leaves");
    if (blocked) return done(blocked);
    const id = (t.match(/lv-\d+/)?.[0] ?? "").toUpperCase();
    const req = ctx.state.leaveRequests.find((r) => r.id === id);
    if (!req) return done({ text: ctx.state.leaveRequests.some((r) => r.status === "Pending") ? "Which request? Say its ID, e.g. “approve LV-1001”." : "There are no leave requests yet — nothing to approve or reject.", quickReplies: ctx.state.leaveRequests.filter((r) => r.status === "Pending").map((r) => `Approve ${r.id}`) });
    if (req.employeeId === ctx.me.id) return done({ text: "No self-approval — your own leave needs your manager to approve it." });
    const status = t.includes("reject") ? "Rejected" : "Approved";
    return done({
      text: `${status === "Approved" ? "Approve" : "Reject"} ${req.id} — ${req.employee}, ${req.type}, ${req.dates}?`,
      card: { kind: "confirm", title: `${status} leave ${req.id}`, rows: [["Employee", req.employee], ["Type", req.type], ["Dates", req.dates], ["Reason", req.reason]],
        action: { type: "decideLeave", id: req.id, status, successText: `✅ ${req.id} ${status.toLowerCase()} for ${req.employee}.` } },
      quickReplies: ["Cancel"],
    });
  }

  // Attendance today / clock
  if (has(t, "attendance today", "who is present", "who came", "absent today", "late today")) {
    const todayIso = iso(ctx.today);
    const records = ctx.state.attendanceRecords.filter((r) => r.date === todayIso);
    const present = records.filter((r) => r.status !== "Outside geofence");
    const late = records.filter((r) => r.status === "Late");
    const outside = records.filter((r) => r.status === "Outside geofence");
    return done({
      text: records.length
        ? `Today: ${present.length} clocked in (${late.length} late), ${outside.length} outside geofence, ${ctx.employees.length - records.length} not clocked in yet (of ${ctx.employees.length} in directory).`
        : `No attendance recorded yet today — no clock-ins. Shift ${ctx.state.attendance.shiftStart}–${ctx.state.attendance.shiftEnd}${ctx.state.attendance.lat === 0 && ctx.state.attendance.lng === 0 ? "; office location not configured yet in Master" : ` at ${ctx.state.attendance.officeName}, geofence ${ctx.state.attendance.radiusM} m`}.`,
      quickReplies: ["Clock in", "Who is on leave today?"],
    });
  }
  if (has(t, "clock in", "clock out", "check in", "check out", "punch")) {
    const blocked = deny(ctx, "attendance", "create", "Attendance");
    if (blocked) return done(blocked);
    return done({
      text: ctx.state.attendance.lat === 0 && ctx.state.attendance.lng === 0
        ? "Opening Attendance — use PIN or fingerprint (phone passkey). Office location isn't configured yet in Master, so no geofence check applies."
        : `Opening Attendance — use PIN or fingerprint (phone passkey) with location. Geofence: ${ctx.state.attendance.officeName}, ${ctx.state.attendance.radiusM} m radius.`,
      action: { type: "navigate", href: "/attendance", successText: "" },
    });
  }

  // Add employee form by chat
  if (has(t, "add employee", "new employee", "create employee", "onboard")) {
    const blocked = deny(ctx, "employees", "create", "Employees");
    if (blocked) return done(blocked);
    return done({
      text: "I'll fill the add-employee form with you. What's the employee's full name?",
      session: { flow: { kind: "employee", slots: {} }, turns: session.turns },
    });
  }
  if (has(t, "add department", "new department", "create department")) {
    const blocked = deny(ctx, "master", "edit", "Master");
    if (blocked) return done(blocked);
    const name = text.replace(/.*(?:add|new|create)\s+department\s*/i, "").trim();
    if (!name) return done({ text: "What's the department name?", session: { flow: { kind: "department", slots: {} }, turns: session.turns } });
    return continueFlow(name, ctx, { flow: { kind: "department", slots: {} }, turns: session.turns }) ?? done({ text: "Tell me the department name." });
  }
  if (has(t, "add note", "create task", "add task", "remind me")) {
    const note = text.replace(/.*(?:add note|create task|add task|remind me(?: to)?)[:\s]*/i, "").trim();
    if (!note) return done({ text: "What should the note/task say?", session: { flow: { kind: "note", slots: {} }, turns: session.turns } });
    return done({
      text: `Save this note/task: “${note}”?`,
      card: { kind: "confirm", title: "Note / task", rows: [["Text", note]],
        action: { type: "addNote", text: note, successText: `✅ Saved: “${note}”. ${ctx.state.assistantNotes.length + 1} note(s) stored.` } },
      quickReplies: ["Cancel"],
    });
  }

  // Master update by chat
  const masterMatch =
    t.match(/(?:set|change|update)\s+(invoice prefix|payslip prefix|geofence radius|radius|gst|tax rate|shift start|shift end|office name|company name)\s+(?:to\s+)?(.+)$/);
  if (masterMatch) {
    const blocked = deny(ctx, "master", "edit", "Master");
    if (blocked) return done(blocked);
    const field = masterMatch[1];
    const value = masterMatch[2].trim().replace(/[.!]$/, "");
    const num = parseFloat(value.replace(/[^0-9.]/g, ""));
    let patch: Partial<MasterState> | null = null;
    let label = "";
    if (field === "invoice prefix") { patch = { invoice: { ...ctx.state.invoice, prefix: value.toUpperCase() } }; label = `Invoice prefix → ${value.toUpperCase()}`; }
    else if (field === "payslip prefix") { patch = { invoice: { ...ctx.state.invoice, payslipPrefix: value.toUpperCase() } }; label = `Payslip prefix → ${value.toUpperCase()}`; }
    else if (field.includes("radius")) { if (!num) return done({ text: "Give radius in metres, e.g. “set geofence radius to 300”." }); patch = { attendance: { ...ctx.state.attendance, radiusM: num } }; label = `Geofence radius → ${num} m`; }
    else if (field === "gst" || field === "tax rate") { if (!num) return done({ text: "Give GST %, e.g. “set GST to 18”." }); patch = { invoice: { ...ctx.state.invoice, taxRate: num } }; label = `Invoice GST → ${num}%`; }
    else if (field === "shift start") { patch = { attendance: { ...ctx.state.attendance, shiftStart: value } }; label = `Shift start → ${value}`; }
    else if (field === "shift end") { patch = { attendance: { ...ctx.state.attendance, shiftEnd: value } }; label = `Shift end → ${value}`; }
    else if (field === "office name") { patch = { attendance: { ...ctx.state.attendance, officeName: value } }; label = `Office → ${value}`; }
    else if (field === "company name") { patch = { company: { ...ctx.state.company, name: value } }; label = `Company name → ${value}`; }
    if (patch) {
      return done({
        text: `Update Master: ${label}? This flows into payroll, invoices and attendance immediately.`,
        card: { kind: "confirm", title: "Master change", rows: [["Change", label]],
          action: { type: "updateMaster", label, patch, successText: `✅ Master updated: ${label}.` } },
        quickReplies: ["Cancel"],
      });
    }
  }

  // Payroll / payslip
  if (has(t, "payslip", "payroll", "salary", "net pay")) {
    const emp = findEmployee(text, ctx) ?? ctx.me;
    if (emp.id !== ctx.me.id && !canSeeOthersSensitive(ctx)) {
      return done(confidential(`${emp.name}'s salary/payroll`));
    }
    const blocked = deny(ctx, "payroll", "view", "Payroll");
    if (blocked && emp.id !== ctx.me.id) return done(blocked);
    const salary = ctx.state.salaries[emp.id];
    if (has(t, "run payroll", "process payroll")) {
      const blockedEdit = deny(ctx, "payroll", "edit", "Payroll");
      if (blockedEdit) return done(blockedEdit);
      const withSalary = ctx.employees.filter((e) => (ctx.state.salaries[e.id]?.gross ?? 0) > 0);
      if (!withSalary.length) {
        return done({
          text: "No payroll data yet — no salaries are recorded, so there's nothing to run. Add salary structures in Payroll first.",
          quickReplies: ["Open payroll", "Help"],
        });
      }
      const month = iso(ctx.today).slice(0, 7);
      const totalNet = withSalary.reduce((sum, e) => {
        const sal = ctx.state.salaries[e.id];
        return sum + calculatePayroll(sal.gross, sal.lopDays, ctx.state.payroll, ctx.state.components).net;
      }, 0);
      return done({
        text: `Payroll preview for ${month}: ${withSalary.length} employee(s) with recorded salaries, total net ${inr(totalNet)}. Run it?`,
        card: { kind: "confirm", title: "Run payroll", rows: [["Month", month], ["Employees", String(withSalary.length)], ["Total net", inr(totalNet)]],
          action: { type: "runPayroll", month, successText: `✅ Payroll processed for ${month}: net ${inr(totalNet)} for ${withSalary.length} employee(s).` } },
        quickReplies: ["Cancel"],
      });
    }
    if (!salary || salary.gross <= 0) {
      return done({
        text: `No payroll data yet for ${emp.name} — no salary is recorded. Add a salary structure in Payroll to generate a payslip.`,
        quickReplies: ["Open payroll", "Help"],
        session: { ...session, lastEmployeeId: emp.id },
      });
    }
    const calc = calculatePayroll(salary.gross, salary.lopDays, ctx.state.payroll, ctx.state.components);
    return done({
      text: `${emp.name}: gross ${inr(calc.gross)}, deductions ${inr(calc.totalDeductions)}, net ${inr(calc.net)}${salary.lopDays ? ` (incl. ${salary.lopDays} LOP day)` : ""}.`,
      card: {
        kind: "payslip", title: `Payslip summary — ${emp.name}`,
        rows: [["Basic", inr(calc.basic)], ["HRA", inr(calc.hra)], ["PF", inr(calc.pf)], ["ESI", inr(calc.esiEmployeeAmt)], ["PT", inr(calc.pt)], ["TDS (est.)", inr(calc.tds)], ["Net pay", inr(calc.net)]],
        href: `/payroll/payslip/${emp.id}`, hrefLabel: "Open full payslip / invoice",
      },
      quickReplies: ["Run payroll", "Open payroll"],
      session: { ...session, lastEmployeeId: emp.id },
    });
  }

  // Holidays / policy
  if (has(t, "holiday", "holidays")) {
    const upcoming = ctx.state.holidays.filter((h) => h.date >= iso(ctx.today));
    return done({
      text: upcoming.length ? `Upcoming holidays: ${upcoming.map((h) => `${h.name} (${fmtDate(h.date)})`).join(", ")}.` : ctx.state.holidays.length ? "No upcoming holidays in Master calendar." : "No holidays configured yet — the Master holiday calendar is empty.",
      card: ctx.state.holidays.length ? { kind: "info", title: "Holiday calendar", rows: ctx.state.holidays.map((h) => [fmtDate(h.date), h.name]) } : undefined,
    });
  }
  if (has(t, "policy", "policies", "shift timing", "office location", "geofence")) {
    const a = ctx.state.attendance;
    return done({
      text: `Shift ${a.shiftStart}–${a.shiftEnd} (grace ${a.graceMins} min). ${a.lat === 0 && a.lng === 0 ? "Office location not configured yet in Master (no geofence)." : `Office: ${a.officeName}, geofence ${a.radiusM} m.`} Location ${a.requireLocation ? "required" : "optional"}, PIN ${a.requirePin ? "required" : "optional"}, biometric ${a.allowBiometric ? "allowed" : "off"}. Leave: ${ctx.state.leaveTypes.map((l) => `${l.name} ${l.daysPerYear}/yr`).join(", ")}.`,
      quickReplies: ["Apply leave", "Clock in"],
    });
  }

  // Department headcount
  const dept = ctx.state.departments.find((d) => t.includes(d.toLowerCase()));
  if (dept && has(t, "headcount", "how many", "members", "people", "team size", "count")) {
    const members = ctx.employees.filter((e) => e.department === dept);
    return done({
      text: members.length ? `${dept}: ${members.length} in directory (${members.map((e) => e.name).join(", ")}).` : `${dept}: no members recorded yet.`,
      card: members.length ? { kind: "info", title: dept, rows: members.map((e) => [e.name, e.designation]) } : undefined,
    });
  }

  // Employee lookup
  const emp = findEmployee(text, ctx);
  if (emp && has(t, "phone", "email", "contact", "department", "manager", "who is", "details", "profile", "joined", "designation", "role")) {
    if (emp.id !== ctx.me.id && has(t, "phone") && !canSeeOthersSensitive(ctx) && !ctx.can("employees", "edit")) {
      return done(confidential(`${emp.name}'s personal phone number`));
    }
    const blocked = deny(ctx, "employees", "view", "Employees");
    if (blocked) return done(blocked);
    return done({
      text: `${emp.name} — ${emp.designation}, ${emp.department}. Email: ${orDash(emp.email)} · Phone: ${orDash(emp.phone)}. Manager: ${orDash(emp.manager)}. Status: ${emp.status}.`,
      card: { kind: "employee", title: emp.name, rows: [["Code", emp.empCode], ["Designation", emp.designation], ["Department", emp.department], ["Email", orDash(emp.email)], ["Phone", orDash(emp.phone)], ["Location", orDash(emp.location)], ["Joined", fmtDate(emp.joined)], ["Leave balance", emp.leaveBalance > 0 ? `${emp.leaveBalance} days` : "— (not recorded yet)"]],
        href: `/employees/${emp.id}`, hrefLabel: "Open profile" },
      session: { ...session, lastEmployeeId: emp.id },
    });
  }
  if (has(t, "how many employees", "total employees", "headcount", "team size")) {
    const byDept = ctx.state.departments.map((d) => `${d} ${ctx.employees.filter((e) => e.department === d).length}`).join(", ");
    return done({ text: `${ctx.employees.length} people in directory. ${byDept}.`, quickReplies: ["Add employee", "Open employees"] });
  }
  if (has(t, "thank")) return done({ text: "Anytime! Anything else — leave, payroll, people?", quickReplies: QUICK_ACTIONS.slice(0, 4) });
  if (has(t, "undo")) return done({ text: "Use the Undo button on my last action card, if shown. Destructive actions always ask first.", quickReplies: ["Help"] });

  return done({
    text: "I didn't catch that — I'm a trained in-house assistant, not a general LLM. Try “apply leave tomorrow”, “my leave balance”, “add employee”, “Satheesh phone”, or “help”.",
    quickReplies: QUICK_ACTIONS.slice(0, 5),
  });
}
