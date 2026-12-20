"use client";
/**
 * Unifloq Assistant chat UI. Free in-house engine (lib/assistant/engine),
 * no API keys, no external calls, text-only output (never speaks).
 * Voice input uses browser SpeechRecognition when available.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccess } from "./access";
import { Avatar } from "./shell";
import { Icon } from "./icons";
import { Illustration } from "./illustrations";
import { allEmployees, useMaster, type MasterState } from "@/lib/master-store";
import {
  QUICK_ACTIONS,
  processAssistantMessage,
  type AssistantAction,
  type AssistantCard,
  type AssistantSession,
} from "@/lib/assistant/engine";
import { calculatePayroll } from "@/lib/payroll";

interface ChatMessage {
  id: number;
  from: "user" | "assistant";
  text: string;
  card?: AssistantCard;
  quickReplies?: string[];
  confirmed?: boolean;
  undo?: () => void;
  undone?: boolean;
}

let msgId = 1;

export function Assistant() {
  const router = useRouter();
  const pathname = usePathname();
  const { state, update, addPayrollRun } = useMaster();
  const { can, role, isViewAs } = useAccess();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [listening, setListening] = useState(false);
  const [session, setSession] = useState<AssistantSession>({ turns: 0 });
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 0,
      from: "assistant",
      text: "Hi Karthik! I'm the Unifloq Assistant — free, in-house, no API keys. Say “I need to take leave”, “add employee”, or ask “who is on leave today?”",
      quickReplies: QUICK_ACTIONS.slice(0, 5),
    },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const employees = useMemo(() => allEmployees(state), [state]);
  // View-as preview acts as a representative employee holding that role,
  // so confidentiality checks behave like that person (not the CEO).
  const me = isViewAs
    ? employees.find((e) => (state.employeeRoles[e.id] ?? []).includes(role.id)) ?? employees[1]
    : employees[0];

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, typing, open]);

  const push = (m: Omit<ChatMessage, "id">) =>
    setMessages((list) => [...list, { ...m, id: msgId++ }]);

  const execute = (action: AssistantAction): (() => void) | undefined => {
    switch (action.type) {
      case "navigate":
        router.push(action.href);
        return undefined;
      case "addLeave": {
        const prev = state.leaveRequests;
        update({ leaveRequests: [action.leave, ...prev] });
        return () => update({ leaveRequests: prev });
      }
      case "addEmployee": {
        const prev = state.extraEmployees;
        update({ extraEmployees: [...prev, action.employee] });
        return () => update({ extraEmployees: prev });
      }
      case "addDepartment": {
        const prev = state.departments;
        update({ departments: [...prev, action.name] });
        return () => update({ departments: prev });
      }
      case "addNote": {
        const prev = state.assistantNotes;
        update({ assistantNotes: [{ id: `note-${Date.now()}`, text: action.text, createdAt: new Date().toISOString() }, ...prev] });
        return () => update({ assistantNotes: prev });
      }
      case "updateMaster": {
        const prev: Partial<MasterState> = {};
        (Object.keys(action.patch) as (keyof MasterState)[]).forEach((k) => {
          (prev as Record<string, unknown>)[k] = state[k];
        });
        update(action.patch);
        return () => update(prev);
      }
      case "decideLeave": {
        const prev = state.leaveRequests;
        update({ leaveRequests: prev.map((r) => (r.id === action.id ? { ...r, status: action.status } : r)) });
        return () => update({ leaveRequests: prev });
      }
      case "runPayroll": {
        const rows = employees.map((e) => {
          const sal = state.salaries[e.id] ?? { gross: 0, lopDays: 0 };
          return calculatePayroll(sal.gross, sal.lopDays, state.payroll, state.components);
        });
        addPayrollRun({
          id: `run-${action.month}`, month: action.month, ranAt: new Date().toISOString(),
          status: "Processed", headcount: employees.length,
          totalGross: rows.reduce((s, r) => s + r.totalEarnings, 0),
          totalDeductions: rows.reduce((s, r) => s + r.totalDeductions, 0),
          totalNet: rows.reduce((s, r) => s + r.net, 0),
        });
        return undefined;
      }
    }
  };

  const send = (raw: string) => {
    const text = raw.trim();
    if (!text || typing) return;
    setInput("");
    push({ from: "user", text });
    setTyping(true);
    window.setTimeout(() => {
      const reply = processAssistantMessage(text, {
        state, employees, can, roleName: role.name, roleId: role.id, me, today: new Date(),
      }, session);
      setSession(reply.session);
      setTyping(false);
      if (reply.action?.type === "navigate") execute(reply.action);
      push({ from: "assistant", text: reply.text, card: reply.card, quickReplies: reply.quickReplies });
    }, 450);
  };

  const confirm = (msg: ChatMessage) => {
    const action = msg.card?.action;
    if (!action || msg.confirmed) return;
    const undo = execute(action);
    setMessages((list) => list.map((m) => (m.id === msg.id ? { ...m, confirmed: true } : m)));
    push({ from: "assistant", text: action.successText, undo, quickReplies: ["My leave balance", "Pending approvals", "Help"] });
  };

  const voice = () => {
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as
      (new () => { lang: string; onresult: (e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void; onend: () => void; start: () => void }) | undefined;
    if (!Ctor) {
      push({ from: "assistant", text: "Voice input isn't supported in this browser — type instead. (I always reply in text, never speak.)" });
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    setListening(true);
    rec.onresult = (e) => { setListening(false); send(e.results[0][0].transcript); };
    rec.onend = () => setListening(false);
    rec.start();
  };

  // Team Chat has its own full-height composer bottom-right; the FAB/panel
  // would cover its Send button, so the assistant steps aside there.
  if (pathname === "/chat") return null;

  if (!open) {
    return (
      <button className="assistant-fab" data-testid="assistant-open" onClick={() => setOpen(true)}
        aria-label="Open Unifloq Assistant">
        <Icon name="message" size={24} />
        <span>Ask Unifloq</span>
      </button>
    );
  }

  return (
    <section className="assistant-panel" data-testid="assistant-panel" aria-label="Unifloq Assistant">
      <header className="assistant-head">
        <span className="assistant-avatar"><Illustration variant="chat" /></span>
        <div>
          <strong>Unifloq Assistant</strong>
          <small>Free · in-house · no API keys · {role.name}</small>
        </div>
        <button className="icon-button" aria-label="Close assistant" data-testid="assistant-close" onClick={() => setOpen(false)}>
          <Icon name="x" size={19} />
        </button>
      </header>

      <div className="assistant-messages" ref={scrollRef} data-testid="assistant-messages">
        {messages.map((m) => (
          <div key={m.id} className={`assistant-msg ${m.from}`}>
            {m.from === "user" && me && (
              <span className="assistant-user-avatar">
                <Avatar initials={me.initials} color={me.color} src={me.avatarUrl} name={me.name} />
              </span>
            )}
            <div className="assistant-bubble">
              {m.text.split("\n").map((line, i) => <p key={i}>{line}</p>)}
              {m.card && (
                <div className="assistant-card" data-testid="assistant-card">
                  <strong>{m.card.title}</strong>
                  <dl>
                    {m.card.rows.map(([k, v]) => (
                      <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                    ))}
                  </dl>
                  {m.card.href && (
                    <Link className="button secondary small" href={m.card.href} onClick={() => setOpen(false)}>
                      {m.card.hrefLabel ?? "Open"} <Icon name="arrow-right" size={15} />
                    </Link>
                  )}
                  {m.card.action && (
                    <button className="button small" data-testid="assistant-confirm" disabled={m.confirmed}
                      onClick={() => confirm(m)}>
                      <Icon name="check" size={16} /> {m.confirmed ? "Done" : "Confirm"}
                    </button>
                  )}
                </div>
              )}
              {m.undo && !m.undone && (
                <button className="button secondary small" data-testid="assistant-undo"
                  onClick={() => {
                    m.undo?.();
                    setMessages((list) => list.map((x) => (x.id === m.id ? { ...x, undone: true } : x)));
                    push({ from: "assistant", text: "Undone. The change was reversed." });
                  }}>
                  Undo
                </button>
              )}
              {m.undone && <small className="muted">Undone</small>}
            </div>
            {m.quickReplies && m.id === messages[messages.length - 1]?.id && (
              <div className="assistant-chips">
                {m.quickReplies.map((q) => (
                  <button key={q} data-testid="assistant-chip" onClick={() => send(q)}>{q}</button>
                ))}
              </div>
            )}
          </div>
        ))}
        {typing && <div className="assistant-msg assistant"><div className="assistant-bubble typing" aria-label="Assistant is typing"><span /><span /><span /></div></div>}
      </div>

      <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <button type="button" className={`icon-button ${listening ? "listening" : ""}`} aria-label="Voice input"
          data-testid="assistant-voice" onClick={voice}>
          <Icon name="mic" size={19} />
        </button>
        <input data-testid="assistant-input" aria-label="Message Unifloq Assistant"
          placeholder="I need to take leave…" value={input}
          onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="button assistant-send" data-testid="assistant-send" aria-label="Send message">
          <Icon name="send" size={18} />
        </button>
      </form>
    </section>
  );
}
