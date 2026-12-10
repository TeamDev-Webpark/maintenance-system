import { toast } from "sonner";
import { readBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { trialApi, TrialApiError, useServerTrial } from "./trialApi";
import { getSessionUser, scopedDemoKey } from "./demoAccounts";
import { MOCK_SPARE_PARTS_EXTENDED, MOCK_SPARE_PART_TRANSACTIONS, type SparePart, type SparePartExtended, type SparePartTransaction } from "./mockData";

export type Inventory = { parts: SparePartExtended[]; transactions: SparePartTransaction[] };

const key = "fixflow:inventory";
export const initialInventory: Inventory = { parts: MOCK_SPARE_PARTS_EXTENDED, transactions: MOCK_SPARE_PART_TRANSACTIONS };

export function readInventory(): Inventory {
  const stored = readBrowserStorage(scopedDemoKey(key), initialInventory);
  return Array.isArray(stored.parts) && Array.isArray(stored.transactions) ? stored : initialInventory;
}

// Stock of the parts the database knows, as last loaded or sent.
let databaseStock = new Map<string, number>();
let pending: Promise<unknown> = Promise.resolve();

/** Brings database stock into the browser copy; parts the database lacks are left as they are. */
export async function syncInventory(): Promise<void> {
  const role = getSessionUser()?.role;
  if (!useServerTrial || !role || !["admin", "executive", "superadmin"].includes(role)) return;
  await pending;
  const { parts, transactions } = await trialApi<{ parts: SparePart[]; transactions: SparePartTransaction[] }>("spare-parts");
  databaseStock = new Map(parts.map((part) => [part.part_id, part.stock]));
  const current = readInventory();
  const known = new Set(current.parts.map((part) => part.part_id));
  writeBrowserStorage(scopedDemoKey(key), {
    parts: [
      ...current.parts.map((part) => (databaseStock.has(part.part_id) ? { ...part, stock: databaseStock.get(part.part_id)! } : part)),
      ...parts.filter((part) => !known.has(part.part_id)).map((part): SparePartExtended => ({
        ...part, category: "other", min_stock: null, max_stock: null, location: "",
        unit_price: null, supplier: "", last_updated: "", compatible_assets: [],
      })),
    ],
    transactions: [...transactions, ...current.transactions.filter((tx) => !databaseStock.has(tx.part_id))]
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp)),
  });
}

async function sendMovement(body: Record<string, unknown>) {
  try {
    await trialApi("spare-parts/movement", { body });
  } catch (error) {
    // A reference to a request the database does not hold must not lose the stock change.
    if (!(error instanceof TrialApiError) || error.code !== "work_order_not_found") throw error;
    await trialApi("spare-parts/movement", { body: { ...body, request_id: "" } });
  }
}

export function saveInventory(inventory: Inventory): boolean {
  const saved = writeBrowserStorage(scopedDemoKey(key), inventory);
  if (!saved || !useServerTrial) return saved;
  for (const part of inventory.parts) {
    const before = databaseStock.get(part.part_id);
    if (before === undefined || before === part.stock) continue;
    databaseStock.set(part.part_id, part.stock);
    const tx = inventory.transactions.find((item) => item.part_id === part.part_id);
    const type = part.stock > before ? "receive" : "issue";
    const body = {
      part_id: part.part_id, type, quantity: Math.abs(part.stock - before), note: (tx?.note ?? "").slice(0, 500),
      request_id: type === "issue" ? tx?.related_request_id ?? "" : "", idempotency_key: crypto.randomUUID(),
    };
    pending = pending.then(() => sendMovement(body)).catch((error: Error) => {
      toast.error(error.message);
      databaseStock.set(part.part_id, before);
    });
  }
  return saved;
}

export function inventoryTransaction(part: SparePartExtended, type: SparePartTransaction["type"], quantity: number, note: string, requestId?: string): SparePartTransaction {
  return {
    tx_id: crypto.randomUUID(), part_id: part.part_id, part_name: part.name, type, quantity, note,
    related_request_id: requestId || undefined,
    performed_by: getSessionUser()?.name || "ผู้ดูแลระบบ",
    timestamp: new Date().toISOString(),
  };
}
