import { LendingRecord, BookStatus, bookStore, lendingStore, userStore, reservationStore, getReservationsForBook } from "../index";

export function returnBook(lendingId: string): LendingRecord {
  const record = lendingStore.get(lendingId);
  if (!record) throw new Error(`Lending record not found: ${lendingId}`);
  if (record.returnDate !== null) throw new Error(`Book already returned: ${lendingId}`);

  const now = new Date().toISOString();
  const updated: LendingRecord = { ...record, returnDate: now };
  lendingStore.set(lendingId, updated);

  const book = bookStore.get(record.bookId);
  if (!book) return updated;

  // Check for pending reservations for this book
  const waitlist = getReservationsForBook(record.bookId);

  if (waitlist.length > 0) {
    // Auto-lend to first person in waitlist
    const firstReservation = waitlist[0];
    const dueDate = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

    const newRecord: LendingRecord = {
      id: crypto.randomUUID(),
      bookId: record.bookId,
      userId: firstReservation.userId,
      borrowDate: now,
      dueDate,
      returnDate: null,
    };

    lendingStore.set(newRecord.id, newRecord);

    // Mark reservation as fulfilled
    reservationStore.set(firstReservation.id, {
      ...firstReservation,
      fulfilled: true,
    });

    // Update book status: RESERVED if more waiters, otherwise LENT
    const remaining = waitlist.length > 1 ? BookStatus.RESERVED : BookStatus.LENT;
    bookStore.set(record.bookId, { ...book, status: remaining });
  } else {
    // No reservations — book becomes available
    bookStore.set(record.bookId, { ...book, status: BookStatus.AVAILABLE });
  }

  return updated;
}
