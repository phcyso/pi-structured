import { LendingRecord, lendingStore } from "../index";
export function sendOverdueNotification(lendingId: string): LendingRecord {
  const record = lendingStore.get(lendingId);
  if (!record) {
    throw new Error("Lending record not found");
  }
  const updated: LendingRecord = {
    ...record,
    notifiedAt: new Date().toISOString(),
  };
  lendingStore.set(lendingId, updated);
  return updated;
}
