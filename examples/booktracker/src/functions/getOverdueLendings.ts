import { LendingRecord, lendingStore } from "../index";
export function getOverdueLendings(): LendingRecord[] {
  const now = new Date().toISOString();
  return Array.from(lendingStore.values()).filter(
    (r) => r.returnDate === null && r.dueDate < now
  );
}
