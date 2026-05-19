import { LendingRecord, lendingStore } from "../index";
import { PaginatedResponse } from "../types/PaginatedResponse";
export function getAllLendingRecords(offset = 0, limit = 20): PaginatedResponse<LendingRecord> {
  const all = Array.from(lendingStore.values());
  return {
    data: all.slice(offset, offset + limit),
    total: all.length,
    offset,
    limit,
  };
}
