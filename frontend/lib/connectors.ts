/**
 * Orynez product connectors. Product definitions and data scopes only —
 * every connector starts disconnected and there are no sample/KPI
 * numbers anywhere: a product shows data only after a real REST
 * endpoint + API key is connected in Master → Connectors.
 * Real integration contract: GET {endpoint}/summary with
 * Authorization: Bearer <key> returning { metrics: {...} }.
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
  status: "Connected" | "Not connected" | "Connected";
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

/** All connectors start disconnected — no endpoint, no key, no data. */
export function defaultConnectors(): ConnectorDef[] {
  return CONNECTOR_PRODUCTS.map((p) => ({
    ...p,
    enabled: false,
    endpoint: "",
    apiKeyMasked: "",
    status: "Not connected",
    lastSync: null,
    allowedRoleIds: ["super-admin"],
  }));
}

/**
 * Honest empty state per product: no KPI numbers exist until the real
 * API is connected, so rows are empty and the headline says so.
 */
export const CONNECTOR_EMPTY_DATA: Record<string, { headline: string; rows: [string, string][] }> =
  Object.fromEntries(
    CONNECTOR_PRODUCTS.map((p): [string, { headline: string; rows: [string, string][] }] => [
      p.id,
      {
        headline: `${p.product} is not connected yet — no data to show. Connect its API in Master → Connectors.`,
        rows: [],
      },
    ]),
  );

/**
 * Back-compat alias for existing pages. Despite the name this carries
 * NO demo numbers — it is the empty state above.
 */
export const CONNECTOR_DEMO_DATA = CONNECTOR_EMPTY_DATA;

export function maskKey(key: string): string {
  const k = key.trim();
  if (!k) return "";
  return `••••••••${k.slice(-4)}`;
}
