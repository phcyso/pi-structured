import { LendingRecord, CreateLendingInput, BookStatus, bookStore, lendingStore, userStore, getBookById, getUserById } from "../index";

export function lendBook(bookId: string, input: CreateLendingInput): LendingRecord {
  // Validate book exists and is available
  const book = getBookById(bookId);
  if (!book) throw new Error(`Book not found: ${bookId}`);
  if (book.status !== BookStatus.AVAILABLE) {
    throw new Error(`Book is not available: ${bookId} (status: ${book.status})`);
  }

  // Validate user exists
  const user = getUserById(input.userId);
  if (!user) throw new Error(`User not found: ${input.userId}`);

  // Check for overdue books (not returned, past dueDate)
  const now = new Date();
  const overdueCount = Array.from(lendingStore.values()).filter((r) => {
    if (r.userId !== input.userId) return false;
    if (r.returnDate !== null) return false;
    return new Date(r.dueDate) < now;
  }).length;

  if (overdueCount >= 2) {
    throw new Error(
      `User ${input.userId} has ${overdueCount} overdue book(s). Cannot lend until overdue books are returned.`,
    );
  }

  const record: LendingRecord = {
    id: crypto.randomUUID(),
    bookId,
    ...input,
    borrowDate: now.toISOString(),
    returnDate: null,
  };

  lendingStore.set(record.id, record);
  bookStore.set(bookId, { ...book, status: BookStatus.LENT });
  return record;
}
