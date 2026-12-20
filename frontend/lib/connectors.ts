/**
 * Orynez product connectors. Demo mode: sample metrics are clearly
 * labelled until a real REST endpoint + API key is connected in
 * Master → Connectors. Real integration contract: GET {endpoint}/summary
 * with Authorization: Bearer <key> returning { metrics: {...} }.
 * Keys are stored masked only — never shown in chat or UI after entry.
 */
export interface ConnectorDef {
  id: string;
  product: string;
  tagline: string;
  colour: string;
  enabled: boolean;
  endpoint: string;
  apiKeyMasked: string;
  status: "Connected (demo)" | "Not connected" | "Connected";
  lastSync: string | null;
  allowedRoleIds: string[];
  scopes: string[];
  /** roleId -> data scopes that role may access (empty = all scopes). */
  roleScopes?: Record<string, string[]>;
}

export const CONNECTOR_PRODUCTS: Omit<ConnectorDef, "enabled" | "endpoint" | "apiKeyMasked" | "status" | "lastSync" | "allowedRoleIds">[] = [
  { id: "nahiq", product: "NahiQ", tagline: "Pickup-first restaurant ordering", colour: "#7c3aed", scopes: ["restaurants", "orders", "settlements"] },
  { id: "easybillz", product: "EasyBillz", tagline: "Restaurant billing SaaS", colour: "#0d9488", scopes: ["orders", "revenue", "menu"] },
  { id: "trivon", product: "Trivon", tagline: "Smart PG management", colour: "#2563eb", scopes: ["occupancy", "residents", "payments"] },
  { id: "rivaa", product: "Rivaa", tagline: "Salon ERP", colour: "#db2777", scopes: ["appointments", "billing", "revenue"] },
  { id: "learn", product: "ORYNEZ LEARN", tagline: "Courses & certificates", colour: "#d97706", scopes: ["students", "courses", "progress"] },
  { id: "unifloq", product: "Unifloq", tagline: "This platform (internal)", colour: "#0891b2", scopes: ["employees", "payroll"] },
];

export function defaultConnectors(): ConnectorDef[] {
  return CONNECTOR_PRODUCTS.map((p) => ({
    ...p,
    enabled: p.id === "unifloq",
    endpoint: "",
    apiKeyMasked: "",
    status: p.id === "unifloq" ? "Connected (demo)" : "Not connected",
    lastSync: null,
    allowedRoleIds: ["super-admin"],
  }));
}

/** DEMO sample metrics — labelled demo until real API is connected. */
export const CONNECTOR_DEMO_DATA: Record<string, { headline: string; rows: [string, string][] }> = {
  easybillz: {
    headline: "EasyBillz today (demo data): 463 orders in demo set, revenue ₹48,250 today.",
    rows: [["Orders today", "127 (demo)"], ["Revenue today", "₹48,250 (demo)"], ["Active restaurants", "12 (demo)"]],
  },
  trivon: {
    headline: "Trivon (demo data): Sunrise PG 15 of 18 beds occupied (83%).",
    rows: [["Occupancy", "83% (demo)"], ["Residents", "15 (demo)"], ["Vacant beds", "3 (demo)"]],
  },
  nahiq: {
    headline: "NahiQ (demo data): 38 restaurants onboarded, 214 pickup orders this week.",
    rows: [["Restaurants", "38 (demo)"], ["Orders this week", "214 (demo)"], ["Avg pickup wait", "6 min (demo)"]],
  },
  rivaa: {
    headline: "Rivaa (demo data): 26 appointments today, revenue ₹31,400.",
    rows: [["Appointments today", "26 (demo)"], ["Revenue today", "₹31,400 (demo)"]],
  },
  learn: {
    headline: "ORYNEZ LEARN (demo data): 1,240 students, 18 courses.",
    rows: [["Students", "1,240 (demo)"], ["Courses", "18 (demo)"], ["Certificates issued", "312 (demo)"]],
  },
  unifloq: {
    headline: "Unifloq internal data is live in this workspace.",
    rows: [["Source", "This app"]],
  },
};

export function maskKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  return `••••••••${k.slice(-4)}`;
}
