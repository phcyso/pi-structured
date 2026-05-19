import { Reservation, CreateReservationInput, Book, BookStatus, User, LendingRecord, bookStore, userStore, reservationStore, lendingStore, getBookById, getUserById } from "../index";

export function addReservation(input: CreateReservationInput): Reservation {
  const { bookId, userId } = input;

  // Validate user exists
  const user = getUserById(userId);
  if (!user) throw new Error(`User not found: ${userId}`);

  // Validate book exists
  const book = getBookById(bookId);
  if (!book) throw new Error(`Book not found: ${bookId}`);

  // Book must be LENT or RESERVED to accept a reservation
  if (book.status !== BookStatus.LENT && book.status !== BookStatus.RESERVED) {
    throw new Error(`Book ${bookId} is not available for reservation (current status: ${book.status})`);
  }

  // Check user doesn't already have an unfulfilled reservation for this book
  const existing = Array.from(reservationStore.values()).find(
    (r) => r.bookId === bookId && r.userId === userId && !r.fulfilled,
  );
  if (existing) throw new Error(`User ${userId} already has a pending reservation for book ${bookId}`);

  // Check user isn't the one currently borrowing this book
  const activeLending = Array.from(lendingStore.values()).find(
    (r) => r.bookId === bookId && r.userId === userId && r.returnDate === null,
  );
  if (activeLending) throw new Error(`User ${userId} is already borrowing book ${bookId}`);

  const reservation: Reservation = {
    id: crypto.randomUUID(),
    bookId,
    userId,
    reservedAt: new Date().toISOString(),
    fulfilled: false,
  };

  reservationStore.set(reservation.id, reservation);

  // Set book status to RESERVED if currently LENT
  if (book.status === BookStatus.LENT) {
    bookStore.set(bookId, { ...book, status: BookStatus.RESERVED });
  }

  return reservation;
}
