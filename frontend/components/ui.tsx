"use client";
/**
 * Shared UI primitives: custom Dropdown (replaces every native <select>)
 * and EmptyState. Premium light, compact, keyboard accessible.
 * Dropdown API mirrors select semantics: value + onChange(value).
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { Illustration } from "./illustrations";

export interface DropdownOption {
  value: string;
  label: string;
  detail?: string;
  group?: string;
  disabled?: boolean;
}

export interface DropdownProps {
  value: string;
  onChange: (value: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  ariaLabel?: string;
  /** data-testid passthrough on the trigger button. */
  testId?: string;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "md";
  align?: "left" | "right";
  /** Force search box; defaults to on when there are more than 6 options. */
  searchable?: boolean;
  emptyText?: string;
}

interface PopPos { top: number; left: number; width: number; up: boolean }

export function Dropdown({
  value, onChange, options, placeholder = "Select…", ariaLabel, testId,
  disabled = false, className = "", size = "md", align = "left",
  searchable, emptyText = "No options yet",
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<PopPos | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const showSearch = searchable ?? options.length > 6;

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => `${o.label} ${o.detail ?? ""} ${o.group ?? ""}`.toLowerCase().includes(q));
  }, [options, query]);

  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, 208), window.innerWidth - 16);
    const estHeight = Math.min(320, 44 + filtered.length * 38 + (showSearch ? 46 : 0));
    const up = r.bottom + estHeight + 8 > window.innerHeight && r.top > estHeight;
    const left = align === "right"
      ? Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))
      : Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos({ top: up ? r.top - 6 : r.bottom + 6, left, width, up });
  };

  const openMenu = () => {
    if (disabled) return;
    setQuery("");
    const idx = Math.max(0, options.findIndex((o) => o.value === value && !o.disabled));
    setActive(idx);
    setOpen(true);
  };
  const close = (refocus = false) => {
    setOpen(false);
    setQuery("");
    if (refocus) triggerRef.current?.focus();
  };
  const choose = (opt: DropdownOption | undefined) => {
    if (!opt || opt.disabled) return;
    onChange(opt.value);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    place();
    if (showSearch) searchRef.current?.focus();
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    const onResize = () => place();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active, open, filtered.length]);

  const move = (dir: 1 | -1) => {
    if (!filtered.length) return;
    setActive((cur) => {
      let next = cur;
      for (let i = 0; i < filtered.length; i += 1) {
        next = (next + dir + filtered.length) % filtered.length;
        if (!filtered[next].disabled) return next;
      }
      return cur;
    });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        openMenu();
      }
      return;
    }
    if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(Math.max(0, filtered.length - 1)); }
    else if (e.key === "Enter") {
      // Let the trigger button's native click toggle when focus is on it
      // and no search is filtering; otherwise pick the active option.
      if (showSearch || document.activeElement !== triggerRef.current) {
        e.preventDefault();
        choose(filtered[active]);
      }
    } else if (e.key === "Tab") close();
  };

  return (
    <div ref={rootRef} className={`dd dd-${size} ${className}`} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        data-testid={testId}
        className={`dd-trigger${open ? " open" : ""}${selected ? "" : " placeholder"}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
      >
        <span className="dd-trigger-label">{selected ? selected.label : placeholder}</span>
        <Icon name="chevron-down" size={15} className="dd-chevron" />
      </button>
      {open && pos && (
        <div
          className="dd-pop"
          style={{
            top: pos.up ? undefined : pos.top,
            bottom: pos.up ? window.innerHeight - pos.top : undefined,
            left: pos.left,
            width: pos.width,
          }}
        >
          {showSearch && (
            <label className="dd-search">
              <Icon name="search" size={14} />
              <input
                ref={searchRef}
                value={query}
                placeholder="Search…"
                aria-label={ariaLabel ? `Search ${ariaLabel}` : "Search options"}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
              />
            </label>
          )}
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
            className="dd-list"
          >
            {filtered.length === 0 ? (
              <p className="dd-empty">{options.length === 0 ? emptyText : `No matches for “${query.trim()}”`}</p>
            ) : (
              filtered.map((opt, i) => (
                <span key={`${opt.value}-${i}`}>
                  {opt.group && (i === 0 || filtered[i - 1].group !== opt.group) && (
                    <p className="dd-group">{opt.group}</p>
                  )}
                  <button
                    type="button"
                    id={`${listId}-${i}`}
                    data-idx={i}
                    data-testid={testId ? `${testId}-option-${opt.value}` : undefined}
                    role="option"
                    aria-selected={opt.value === value}
                    disabled={opt.disabled}
                    className={`dd-option${i === active ? " active" : ""}${opt.value === value ? " selected" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(opt)}
                  >
                    <span className="dd-option-text">
                      <span>{opt.label}</span>
                      {opt.detail && <small>{opt.detail}</small>}
                    </span>
                    {opt.value === value && <Icon name="check" size={15} className="dd-check" />}
                  </button>
                </span>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Honest professional empty state — never demo numbers. */
export function EmptyState({
  title, text, action, icon, testId, compact = false,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
  icon?: IconName;
  testId?: string;
  compact?: boolean;
}) {
  return (
    <div className={`empty-state${compact ? " compact" : ""}`} data-testid={testId} role="status">
      {compact
        ? <span className="empty-state-icon"><Icon name={icon ?? "layers"} size={20} /></span>
        : <Illustration variant="empty" className="empty-state-art" />}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

/** Display helper: blank/unknown values render as an em dash. */
export const dash = (v: string | number | null | undefined): string =>
  v === null || v === undefined || (typeof v === "string" && !v.trim()) ? "—" : String(v);
