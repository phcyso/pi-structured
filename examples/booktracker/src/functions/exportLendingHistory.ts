import { Book, bookStore, LendingRecord, lendingStore, userStore } from "../index";
export function exportLendingHistory(userId: string): (LendingRecord & { book: Book | undefined })[] {
  const user = userStore.get(userId);
  if (!user) {
    throw new Error("User not found");
  }

  const records = Array.from(lendingStore.values())
    .filter((r) => r.userId === userId)
    .sort((a, b) => b.borrowDate.localeCompare(a.borrowDate));

  return records.map((record) => ({
    ...record,
    book: bookStore.get(record.bookId),
  }));
}
