type Variant = "dashboard" | "people" | "payroll" | "projects" | "chat" | "calendar" | "empty" | "login";
const palettes: Record<Variant, [string, string, string]> = {
  dashboard: ["#2563eb", "#0d9488", "#f59e0b"], people: ["#7c3aed", "#db2777", "#2563eb"],
  payroll: ["#d97706", "#0d9488", "#2563eb"], projects: ["#0891b2", "#7c3aed", "#f97316"],
  chat: ["#2563eb", "#db2777", "#0d9488"], calendar: ["#db2777", "#f59e0b", "#0891b2"],
  empty: ["#64748b", "#2563eb", "#0d9488"], login: ["#1d4ed8", "#0d9488", "#f59e0b"],
};
/** Reusable enterprise flat-vector illustration. Decorative; labelled by surrounding copy. */
export function Illustration({ variant, className = "" }: { variant: Variant; className?: string }) {
  const [a, b, c] = palettes[variant];
  return (
    <svg className={className} viewBox="0 0 520 360" role="img" aria-label={`${variant} illustration`}>
      <defs><linearGradient id={`g-${variant}`} x1="0" x2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient></defs>
      <rect x="18" y="18" width="484" height="324" rx="36" fill="#eef6ff" />
      <circle cx="452" cy="58" r="44" fill={c} opacity=".28" /><circle cx="58" cy="312" r="54" fill={b} opacity=".18" />
      <rect x="72" y="58" width="376" height="244" rx="24" fill="white" stroke="#dbeafe" strokeWidth="2" />
      <rect x="72" y="58" width="376" height="48" rx="24" fill={`url(#g-${variant})`} />
      <circle cx="104" cy="82" r="8" fill="white" opacity=".9" /><rect x="126" y="74" width="112" height="16" rx="8" fill="white" opacity=".85" />
      <rect x="348" y="72" width="68" height="20" rx="10" fill="white" opacity=".35" />
      {variant === "chat" ? <>
        <rect x="104" y="132" width="190" height="48" rx="18" fill="#dbeafe" /><rect x="228" y="196" width="190" height="48" rx="18" fill={a} />
        <rect x="104" y="260" width="132" height="28" rx="14" fill="#ccfbf1" /><circle cx="390" cy="132" r="22" fill={c} /><circle cx="126" cy="276" r="0" fill={b} />
      </> : variant === "projects" ? <>
        {[104, 224, 344].map((x, i) => <g key={x}><rect x={x} y="130" width="92" height="142" rx="16" fill={["#dbeafe", "#ede9fe", "#ffedd5"][i]} /><rect x={x + 14} y="148" width="64" height="14" rx="7" fill={[a, b, c][i]} /><rect x={x + 14} y="180" width="64" height="38" rx="10" fill="white" /><rect x={x + 14} y="230" width="64" height="28" rx="10" fill="white" opacity=".75" /></g>)}
      </> : variant === "calendar" ? <>
        <rect x="118" y="128" width="284" height="150" rx="18" fill="#fff7ed" stroke="#fed7aa" />
        {[0,1,2,3].map(r => [0,1,2,3,4,5,6].map(col => <rect key={`${r}-${col}`} x={140 + col * 36} y={150 + r * 30} width="24" height="18" rx="6" fill={(r + col) % 5 === 0 ? a : "#e2e8f0"} />))}
      </> : <>
        <rect x="100" y="132" width="150" height="92" rx="18" fill="#eff6ff" />
        <polyline points="118,202 152,176 184,188 228,148" fill="none" stroke={a} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        {[0,1,2,3].map(i => <rect key={i} x={282 + i * 38} y={196 - i * 18} width="24" height={42 + i * 18} rx="8" fill={[a,b,c,"#db2777"][i]} />)}
        <circle cx="142" cy="264" r="24" fill={c} /><circle cx="142" cy="256" r="10" fill="white" /><path d="M124 282c6-14 30-14 36 0" fill="white" />
        <rect x="182" y="248" width="150" height="14" rx="7" fill="#cbd5e1" /><rect x="182" y="274" width="104" height="14" rx="7" fill="#e2e8f0" />
        <circle cx="392" cy="264" r="27" fill="none" stroke={b} strokeWidth="12" strokeDasharray="118 52" strokeLinecap="round" />
      </>}
      <circle cx="84" cy="92" r="7" fill={c} /><circle cx="466" cy="282" r="9" fill={a} opacity=".7" />
      <path d="M54 150h28M68 136v28" stroke={b} strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}
export function EmptyState({ title, text, variant = "empty" }: { title: string; text: string; variant?: Variant }) {
  return <section className="empty-state"><Illustration variant={variant} /><h3>{title}</h3><p>{text}</p></section>;
}
