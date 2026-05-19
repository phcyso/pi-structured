import { LendingRecord, lendingStore } from "../index";

export function getActiveLendings(): LendingRecord[] {
  return Array.from(lendingStore.values()).filter((r) => r.returnDate === null);
}
