import { LendingRecord, lendingStore } from "../index";

export function getOverdueBooks(): LendingRecord[] {
  return Array.from(lendingStore.values()).filter(
    (record) => record.returnDate === null && new Date(record.dueDate) < new Date()
  );
}
