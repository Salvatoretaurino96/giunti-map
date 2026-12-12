import { storage } from "@/src/utils/storage";

export const API_URL = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;
export const TOKEN_KEY = "auth_token";

let memToken: string | null = null;

export async function loadToken(): Promise<string | null> {
  memToken = (await storage.secureGet(TOKEN_KEY, null)) as string | null;
  return memToken;
}
export async function saveToken(t: string | null) {
  memToken = t;
  if (t) await storage.secureSet(TOKEN_KEY, t);
  else await storage.secureRemove(TOKEN_KEY);
}
export function getToken() {
  return memToken;
}

export class ApiError extends Error {
  status: number;
  constructor(msg: string, status: number) {
    super(msg);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const sentToken = memToken;
  if (memToken) headers.Authorization = `Bearer ${memToken}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError("Connessione assente. Controlla la rete.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && sentToken && sentToken === memToken && onUnauthorized) onUnauthorized();
    let msg = `Errore ${res.status}`;
    if (typeof data?.detail === "string") msg = data.detail;
    else if (Array.isArray(data?.detail)) msg = "Controlla i campi inseriti";
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export function fileUrl(path: string) {
  return `${API_URL}/files/${path}`;
}

export type UserStatus = "pending" | "approved" | "rejected";
export type User = { id: string; name: string; email: string; company: string; is_admin: boolean; status: UserStatus };

export type Proposal = {
  id: string;
  kind: "new" | "edit";
  cabinet_id?: string | null;
  code: string;
  type: CabinetType;
  operator: Operator;
  address: string;
  city: string;
  ring: string;
  lat: number;
  lng: number;
  accuracy_m?: number | null;
  notes: string;
  status: UserStatus;
  photos: string[];
  original?: { code: string; type: string; operator: string; address: string; city: string; ring: string; lat: number; lng: number } | null;
  created_by: string;
  created_by_name: string;
  created_at: string;
  reviewed_by_name: string;
  reviewed_at: string;
  review_note: string;
};

export const DONATION_URL = "https://www.paypal.me/SalvatoreTaurino901";
export type CabinetType = "ROE" | "PFP" | "PFS" | "MUFFOLA" | "PTE" | "ARMADIO" | "CRO" | "CNO" | "POP" | "PCN";
export type Operator = "Open Fiber" | "FiberCop" | "Non indicato";
export type CabStatus = "attivo" | "in_lavorazione" | "guasto" | "pianificato";

export type Splice = {
  id: string;
  in_tube: number;
  in_fiber: number;
  out_tube: number;
  out_fiber: number;
  loss_db?: number | null;
  note: string;
};

export type CabinetInput = {
  code: string;
  type: CabinetType;
  operator: Operator;
  status: CabStatus;
  address: string;
  city: string;
  region: string;
  ring: string;
  province?: string;
  source?: string;
  lat: number;
  lng: number;
  fiber_count: number;
  tubes: number;
  cable_in: string;
  cable_out: string;
  access_notes: string;
  notes: string;
};

export type Cabinet = CabinetInput & {
  id: string;
  photos: string[];
  splices: Splice[];
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
};

export type InterventionKind = "giunzione" | "manutenzione" | "collaudo" | "sopralluogo" | "guasto" | "attivazione";

export type Intervention = {
  id: string;
  cabinet_id: string;
  cabinet_code: string;
  cabinet_type: string;
  kind: InterventionKind;
  description: string;
  fibers_spliced: number;
  measured_loss_db?: number | null;
  wavelength_nm?: number | null;
  user_id: string;
  user_name: string;
  date: string;
};

export const CABINET_TYPES: CabinetType[] = ["ROE", "PFP", "PFS", "MUFFOLA", "PTE", "ARMADIO", "CRO", "CNO", "POP", "PCN"];
// every point belongs to one network: FiberCop and Open Fiber have separate maps
export const OPERATORS: Operator[] = ["FiberCop", "Open Fiber"];
export const STATUSES: { key: CabStatus; label: string }[] = [
  { key: "attivo", label: "Attivo" },
  { key: "in_lavorazione", label: "In lavorazione" },
  { key: "guasto", label: "Guasto" },
  { key: "pianificato", label: "Pianificato" },
];
export const KINDS: { key: InterventionKind; label: string; icon: string }[] = [
  { key: "giunzione", label: "Giunzione", icon: "connection" },
  { key: "manutenzione", label: "Manutenzione", icon: "wrench" },
  { key: "collaudo", label: "Collaudo", icon: "chart-line" },
  { key: "sopralluogo", label: "Sopralluogo", icon: "eye" },
  { key: "guasto", label: "Guasto", icon: "alert" },
  { key: "attivazione", label: "Attivazione", icon: "flash" },
];

export const TYPE_LABEL: Record<CabinetType, string> = {
  ROE: "Ripartilinea Ottico Edificio",
  PFP: "Punto Flessibilità Primario",
  PFS: "Punto Flessibilità Secondario",
  MUFFOLA: "Muffola di giunzione",
  PTE: "Punto Terminazione Edificio",
  ARMADIO: "Armadio stradale",
  CRO: "Centro Ripartilinea Ottico (FiberCop)",
  CNO: "Centro Nodale Ottico (FiberCop)",
  POP: "POP Open Fiber",
  PCN: "PCN Open Fiber",
};

// Marker/type colors: kept identical regardless of theme (map legend semantics).
export const TYPE_COLOR: Record<CabinetType, string> = {
  ROE: "#FF5252",
  PFP: "#FFB300",
  PFS: "#26C6DA",
  MUFFOLA: "#AB47BC",
  PTE: "#66BB6A",
  ARMADIO: "#F5F5F5",
  CRO: "#FF7043",
  CNO: "#5C6BC0",
  POP: "#26A69A",
  PCN: "#AB47BC",
};

export function statusLabel(s: CabStatus) {
  return STATUSES.find((x) => x.key === s)?.label ?? s;
}

export function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString("it-IT", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return iso;
  }
}
