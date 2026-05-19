import { LendingRecord, lendingStore } from "../index";
export function getUserHistory(userId: string): LendingRecord[] {
  return Array.from(lendingStore.values())
    .filter((r) => r.userId === userId)
    .sort((a, b) => b.borrowDate.localeCompare(a.borrowDate));
}
