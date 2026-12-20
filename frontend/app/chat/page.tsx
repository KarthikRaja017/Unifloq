"use client";
import "@/components/work.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Shell } from "@/components/shell";
import { Icon } from "@/components/icons";
import { useAccess } from "@/components/access";
import { employees } from "@/lib/demo-data";
import {
  ME_ID, PROJECT_COLORS, employeeById, presenceOf, uid, useWorkStore,
  type Channel, type Message,
} from "@/lib/work-store";

const QUICK_REACTIONS = ["👍", "🎉", "🔥", "❤️"];
const SIMULATED_REPLIES = [
  "Got it — noted, thanks!",
  "On it. Will update here shortly.",
  "Sounds good, let me check and confirm.",
  "Thanks for flagging — picking this up now.",
];

const fmtTime = (ts: number) => {
  const d = new Date(ts);
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
  const today = new Date().toDateString() === d.toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString() === d.toDateString();
  return today ? time : yesterday ? `Yesterday ${time}` : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} ${time}`;
};

function Avatar({ id, presence = false }: { id: string; presence?: boolean }) {
  const e = employeeById(id);
  return (
    <span className="wk-avatar" style={{ background: e.color }} title={`${e.name} — ${e.designation}`}>
      {e.initials}
      {presence && <i className={`wk-presence ${presenceOf(id)}`} aria-label={presenceOf(id)} />}
    </span>
  );
}

export default function ChatPage() {
  const { state, update } = useWorkStore();
  const { can, ready: accessReady } = useAccess();
  const canCreate = !accessReady || can("chat", "create");
  const canEdit = !accessReady || can("chat", "edit");
  const canDelete = !accessReady || can("chat", "delete");

  const [activeId, setActiveId] = useState("ch-general");
  const [showConvo, setShowConvo] = useState(false);
  const [draft, setDraft] = useState("");
  const [threadDraft, setThreadDraft] = useState("");
  const [threadId, setThreadId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [channelName, setChannelName] = useState("");
  const [typing, setTyping] = useState<string | null>(null);
  const timers = useRef<number[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyIndex = useRef(0);

  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); }, []);

  const active: Channel | undefined =
    state.channels.find((c) => c.id === activeId) ?? state.channels[0];
  const channelList = state.channels.filter((c) => c.kind === "channel");
  const dmList = state.channels.filter((c) => c.kind === "dm");

  const convoMessages = useMemo(
    () => (active ? state.messages.filter((m) => m.channelId === active.id && !m.parentId) : [])
      .sort((a, b) => a.ts - b.ts),
    [state.messages, active],
  );
  const pinned = convoMessages.filter((m) => m.pinned);
  const repliesOf = (id: string) =>
    state.messages.filter((m) => m.parentId === id).sort((a, b) => a.ts - b.ts);
  const threadParent = threadId ? state.messages.find((m) => m.id === threadId) : undefined;

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return null;
    return state.messages
      .filter((m) => m.text.toLowerCase().includes(q) || employeeById(m.authorId).name.toLowerCase().includes(q))
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 30);
  }, [search, state.messages]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && !searchResults) el.scrollTop = el.scrollHeight;
  }, [convoMessages.length, activeId, searchResults]);

  const openChannel = (id: string) => {
    setActiveId(id);
    setShowConvo(true);
    setThreadId(null);
    update((s) => (s.unread[id] ? { ...s, unread: { ...s.unread, [id]: 0 } } : s));
  };

  /** Honest demo: a clearly-labelled simulated reply, not real-time chat. */
  const simulateReply = (channel: Channel) => {
    const others = employees.filter((e) => e.id !== ME_ID);
    const author = channel.kind === "dm" && channel.memberId
      ? employeeById(channel.memberId)
      : others[replyIndex.current % others.length];
    const text = SIMULATED_REPLIES[replyIndex.current % SIMULATED_REPLIES.length];
    replyIndex.current += 1;
    timers.current.push(window.setTimeout(() => setTyping(`${author.name} is typing… (simulated demo reply)`), 900));
    timers.current.push(window.setTimeout(() => {
      setTyping(null);
      update((s) => ({
        ...s,
        messages: [...s.messages, {
          id: uid("msg"), channelId: channel.id, authorId: author.id, text,
          ts: Date.now(), pinned: false, reactions: {},
        }],
        unread: channel.id === activeId ? s.unread : { ...s.unread, [channel.id]: (s.unread[channel.id] ?? 0) + 1 },
      }));
    }, 2600));
  };

  const send = () => {
    const text = draft.trim();
    if (!text || !active || !canCreate) return;
    update((s) => ({
      ...s,
      messages: [...s.messages, {
        id: uid("msg"), channelId: active.id, authorId: ME_ID, text,
        ts: Date.now(), pinned: false, reactions: {},
      }],
    }));
    setDraft("");
    simulateReply(active);
  };

  const sendThreadReply = () => {
    const text = threadDraft.trim();
    if (!text || !threadParent || !canCreate) return;
    update((s) => ({
      ...s,
      messages: [...s.messages, {
        id: uid("msg"), channelId: threadParent.channelId, authorId: ME_ID, text,
        ts: Date.now(), pinned: false, reactions: {}, parentId: threadParent.id,
      }],
    }));
    setThreadDraft("");
  };

  const toggleReaction = (msg: Message, emoji: string) => {
    if (!canCreate) return;
    update((s) => ({
      ...s,
      messages: s.messages.map((m) => {
        if (m.id !== msg.id) return m;
        const who = m.reactions[emoji] ?? [];
        const next = who.includes(ME_ID) ? who.filter((id) => id !== ME_ID) : [...who, ME_ID];
        const reactions = { ...m.reactions };
        if (next.length) reactions[emoji] = next; else delete reactions[emoji];
        return { ...m, reactions };
      }),
    }));
  };

  const togglePin = (msg: Message) => {
    if (!canEdit) return;
    update((s) => ({ ...s, messages: s.messages.map((m) => (m.id === msg.id ? { ...m, pinned: !m.pinned } : m)) }));
  };

  const deleteMessage = (msg: Message) => {
    if (!canDelete || msg.authorId !== ME_ID) return;
    if (!window.confirm("Delete this message?")) return;
    update((s) => ({ ...s, messages: s.messages.filter((m) => m.id !== msg.id && m.parentId !== msg.id) }));
    if (threadId === msg.id) setThreadId(null);
  };

  const createChannel = () => {
    const name = channelName.trim().toLowerCase().replace(/^#/, "").replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
    if (!name || !canCreate) return;
    if (state.channels.some((c) => c.kind === "channel" && c.name === name)) {
      window.alert(`#${name} already exists.`);
      return;
    }
    const channel: Channel = {
      id: uid("ch"), name, kind: "channel", topic: "New channel",
      color: PROJECT_COLORS[state.channels.length % PROJECT_COLORS.length],
    };
    update((s) => ({ ...s, channels: [...s.channels, channel] }));
    setChannelName("");
    setShowChannelForm(false);
    openChannel(channel.id);
  };

  const renderMessage = (m: Message, inThread = false) => {
    const author = employeeById(m.authorId);
    const replies = repliesOf(m.id);
    return (
      <div key={m.id} className="wk-msg" data-testid={`message-${m.id}`}>
        <Avatar id={m.authorId} presence />
        <div className="wk-msg-body">
          <div className="wk-msg-head">
            <strong>{m.authorId === ME_ID ? `${author.name} (you)` : author.name}</strong>
            <time>{fmtTime(m.ts)}</time>
            {m.pinned && <span className="wk-badge" style={{ background: "#fef3c7", color: "#92400e" }}>Pinned</span>}
          </div>
          <p className="wk-msg-text">{m.text}</p>
          <div className="wk-msg-tools">
            {Object.entries(m.reactions).map(([emoji, who]) => (
              <button key={emoji} type="button" data-testid={`reaction-${m.id}-${emoji}`}
                className={`wk-react${who.includes(ME_ID) ? " mine" : ""}`}
                title={who.map((id) => employeeById(id).name).join(", ")}
                aria-pressed={who.includes(ME_ID)} disabled={!canCreate}
                onClick={() => toggleReaction(m, emoji)}>
                {emoji} {who.length}
              </button>
            ))}
            {canCreate && QUICK_REACTIONS.filter((e) => !m.reactions[e]).slice(0, 2).map((emoji) => (
              <button key={emoji} type="button" className="wk-tool-btn" aria-label={`React ${emoji}`}
                onClick={() => toggleReaction(m, emoji)}>{emoji}</button>
            ))}
            {!inThread && (
              <button type="button" className="wk-tool-btn" data-testid={`thread-open-${m.id}`}
                onClick={() => setThreadId(m.id)}>
                <Icon name="message" size={12} /> {replies.length ? `${replies.length} repl${replies.length === 1 ? "y" : "ies"}` : "Reply"}
              </button>
            )}
            {canEdit && (
              <button type="button" className={`wk-tool-btn${m.pinned ? " on" : ""}`}
                data-testid={`pin-${m.id}`} aria-pressed={m.pinned} onClick={() => togglePin(m)}>
                {m.pinned ? "Unpin" : "Pin"}
              </button>
            )}
            {canDelete && m.authorId === ME_ID && (
              <button type="button" className="wk-tool-btn" data-testid={`message-delete-${m.id}`}
                onClick={() => deleteMessage(m)}>
                <Icon name="trash" size={12} /> Delete
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const channelButton = (c: Channel) => {
    const unread = state.unread[c.id] ?? 0;
    const last = [...state.messages].filter((m) => m.channelId === c.id).sort((a, b) => b.ts - a.ts)[0];
    return (
      <button key={c.id} type="button" data-testid={`channel-${c.id}`}
        className={`wk-chan${active?.id === c.id ? " active" : ""}`} onClick={() => openChannel(c.id)}>
        {c.kind === "channel"
          ? <span className="wk-chan-hash" style={{ background: c.color }}>#</span>
          : c.memberId && <Avatar id={c.memberId} presence />}
        <span className="wk-chan-name">
          {c.kind === "channel" ? `#${c.name}` : c.name}
          <small>{last ? last.text : c.topic}</small>
        </span>
        {unread > 0 && <span className="wk-unread" data-testid={`unread-${c.id}`}>{unread}</span>}
      </button>
    );
  };

  return (
    <Shell>
      <div className="wk">
        <div className="wk-head">
          <div>
            <p className="eyebrow">Module 4 · Team chat</p>
            <h1><span className="wk-head-icon" style={{ background: "linear-gradient(135deg,#2563eb,#db2777)" }}><Icon name="message" size={20} /></span>Team Chat</h1>
            <p>Channels and direct messages for Orynez. Demo only — messages persist in this browser; there is no real-time sync or Socket.io connection yet, and replies are simulated.</p>
          </div>
          <div className="wk-head-actions">
            <span className="wk-demo">Demo data · saved in this browser only</span>
            {canCreate && (
              <button className="wk-btn" data-testid="channel-new" onClick={() => setShowChannelForm(!showChannelForm)}>
                <Icon name="plus" size={16} /> New channel</button>
            )}
          </div>
        </div>

        {!canCreate && (
          <div className="wk-notice" role="status"><Icon name="lock" size={16} />
            <span>Your current role can read chat but not send messages or create channels.</span></div>
        )}

        {showChannelForm && canCreate && (
          <form className="wk-card wk-form" data-testid="channel-form"
            onSubmit={(e) => { e.preventDefault(); createChannel(); }}>
            <h2>Create channel</h2>
            <div className="wk-form-grid">
              <label className="wk-field">Channel name *
                <input data-testid="channel-name" required value={channelName} placeholder="e.g. easybillz"
                  onChange={(e) => setChannelName(e.target.value)} /></label>
            </div>
            <div className="wk-form-actions">
              <button type="button" className="wk-btn secondary" onClick={() => setShowChannelForm(false)}>Cancel</button>
              <button type="submit" className="wk-btn" data-testid="channel-create"><Icon name="plus" size={15} /> Create channel</button>
            </div>
          </form>
        )}

        <section className={`wk-chat${threadParent ? " with-thread" : ""}${showConvo ? " show-convo" : ""}`} aria-label="Team chat">
          <aside className="wk-chat-side">
            <div className="wk-chat-side-head">
              <h2>Conversations</h2>
              <label className="wk-search"><Icon name="search" size={15} />
                <input data-testid="chat-search" placeholder="Search messages…" value={search}
                  onChange={(e) => setSearch(e.target.value)} aria-label="Search messages" /></label>
            </div>
            <div className="wk-chat-list">
              <p className="wk-chat-label">Channels
                {canCreate && <button className="wk-tool-btn" aria-label="Create channel" onClick={() => setShowChannelForm(true)}><Icon name="plus" size={13} /></button>}
              </p>
              {channelList.map(channelButton)}
              <p className="wk-chat-label">Direct messages</p>
              {dmList.map(channelButton)}
            </div>
          </aside>

          <div className="wk-chat-main">
            {active && (
              <>
                <div className="wk-chat-top">
                  <button className="wk-icon-btn wk-back" aria-label="Back to conversations" onClick={() => setShowConvo(false)}>
                    <Icon name="arrow-left" size={16} /></button>
                  {active.kind === "channel"
                    ? <span className="wk-chan-hash" style={{ background: active.color }}>#</span>
                    : active.memberId && <Avatar id={active.memberId} presence />}
                  <div style={{ minWidth: 0 }}>
                    <h2>{active.kind === "channel" ? `#${active.name}` : active.name}</h2>
                    <p>{active.kind === "dm" && active.memberId
                      ? `${active.topic} · ${presenceOf(active.memberId)} (demo presence)`
                      : active.topic}</p>
                  </div>
                  <span className="wk-demo" style={{ marginLeft: "auto" }}>Demo · not real-time</span>
                </div>

                {pinned.length > 0 && !searchResults && (
                  <div className="wk-pinned" data-testid="pinned-bar">
                    <Icon name="clipboard-check" size={14} />
                    <span><strong>Pinned:</strong> {pinned[pinned.length - 1].text}
                      {pinned.length > 1 ? ` (+${pinned.length - 1} more)` : ""}</span>
                  </div>
                )}

                <div className="wk-messages" ref={scrollRef} data-testid="chat-messages">
                  {searchResults ? (
                    searchResults.length === 0
                      ? <div className="wk-empty"><h3>No messages match “{search}”</h3><p>Try another word or a teammate&apos;s name.</p></div>
                      : <>
                          <p className="wk-muted">{searchResults.length} result{searchResults.length === 1 ? "" : "s"} for “{search}” across all conversations</p>
                          {searchResults.map((m) => {
                            const ch = state.channels.find((c) => c.id === m.channelId);
                            return (
                              <div key={m.id}>
                                <button type="button" className="wk-tool-btn" onClick={() => { if (ch) { openChannel(ch.id); setSearch(""); } }}>
                                  in {ch?.kind === "channel" ? `#${ch.name}` : ch?.name ?? "chat"} →
                                </button>
                                {renderMessage(m)}
                              </div>
                            );
                          })}
                        </>
                  ) : convoMessages.length === 0 ? (
                    <div className="wk-empty">
                      <h3>No messages yet</h3>
                      <p>{canCreate ? "Send the first message below." : "Messages will appear here."}</p>
                    </div>
                  ) : convoMessages.map((m) => renderMessage(m))}
                </div>

                <div className="wk-typing" aria-live="polite">{typing ?? ""}</div>
                <form className="wk-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
                  <textarea data-testid="chat-input" rows={1} value={draft} disabled={!canCreate}
                    placeholder={canCreate ? `Message ${active.kind === "channel" ? `#${active.name}` : active.name}… (Enter to send)` : "Read-only for your role"}
                    aria-label="Message text"
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} />
                  <button type="submit" className="wk-btn" data-testid="chat-send" disabled={!canCreate || !draft.trim()}>
                    <Icon name="send" size={15} /> Send</button>
                </form>
              </>
            )}
          </div>

          {threadParent && (
            <aside className="wk-thread" data-testid="thread-panel" aria-label="Thread">
              <div className="wk-thread-head">
                <h3>Thread</h3>
                <span className="wk-muted">{repliesOf(threadParent.id).length} repl{repliesOf(threadParent.id).length === 1 ? "y" : "ies"}</span>
                <button className="wk-icon-btn" aria-label="Close thread" onClick={() => setThreadId(null)}>
                  <Icon name="x" size={15} /></button>
              </div>
              <div className="wk-thread-msgs">
                <div className="wk-thread-parent">{renderMessage(threadParent, true)}</div>
                {repliesOf(threadParent.id).length === 0
                  ? <p className="wk-muted">No replies yet.</p>
                  : repliesOf(threadParent.id).map((m) => renderMessage(m, true))}
              </div>
              <form className="wk-composer" onSubmit={(e) => { e.preventDefault(); sendThreadReply(); }}>
                <textarea data-testid="thread-input" rows={1} value={threadDraft} disabled={!canCreate}
                  placeholder="Reply in thread…" aria-label="Thread reply"
                  onChange={(e) => setThreadDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendThreadReply(); } }} />
                <button type="submit" className="wk-btn small" data-testid="thread-send" disabled={!canCreate || !threadDraft.trim()}>
                  <Icon name="send" size={14} /> Reply</button>
              </form>
            </aside>
          )}
        </section>
        <p className="wk-muted" style={{ marginTop: 10 }}>
          Presence dots and replies are simulated for this demo. Production chat will run on Socket.io with the Flask API — nothing here leaves this browser.
        </p>
      </div>
    </Shell>
  );
}
