import { Reservation, reservationStore } from "../index";
export function getReservationsForBook(bookId: string): Reservation[] {
  return Array.from(reservationStore.values())
    .filter((r) => r.bookId === bookId && !r.fulfilled)
    .sort((a, b) => a.reservedAt.localeCompare(b.reservedAt));
}
