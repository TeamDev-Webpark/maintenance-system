import { readBrowserStorage, writeBrowserStorage } from "./browserStorage";
import { getSessionUser, scopedDemoKey } from "./demoAccounts";
import { MOCK_SPARE_PARTS_EXTENDED, MOCK_SPARE_PART_TRANSACTIONS, type SparePartExtended, type SparePartTransaction } from "./mockData";

export type Inventory = { parts: SparePartExtended[]; transactions: SparePartTransaction[] };

const key = "fixflow:inventory";
export const initialInventory: Inventory = { parts: MOCK_SPARE_PARTS_EXTENDED, transactions: MOCK_SPARE_PART_TRANSACTIONS };

export function readInventory(): Inventory {
  const stored = readBrowserStorage(scopedDemoKey(key), initialInventory);
  return Array.isArray(stored.parts) && Array.isArray(stored.transactions) ? stored : initialInventory;
}

export function saveInventory(inventory: Inventory): boolean {
  return writeBrowserStorage(scopedDemoKey(key), inventory);
}

export function inventoryTransaction(part: SparePartExtended, type: SparePartTransaction["type"], quantity: number, note: string, requestId?: string): SparePartTransaction {
  return {
    tx_id: crypto.randomUUID(), part_id: part.part_id, part_name: part.name, type, quantity, note,
    related_request_id: requestId || undefined,
    performed_by: getSessionUser()?.name || "ผู้ดูแลระบบ",
    timestamp: new Date().toISOString(),
  };
}
