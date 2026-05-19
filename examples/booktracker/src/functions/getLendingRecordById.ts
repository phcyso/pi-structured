import { LendingRecord, lendingStore } from "../index";

export function getLendingRecordById(id: string): LendingRecord | undefined {
  return lendingStore.get(id);
}
