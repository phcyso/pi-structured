import { Book, bookStore, LendingRecord, lendingStore, Reservation, reservationStore, Review, reviewStore, User, userStore } from "../index";
export interface ExportAllData {
  books: Book[];
  users: User[];
  lendings: LendingRecord[];
  reviews: Review[];
  reservations: Reservation[];
}

export function exportAllData(): ExportAllData {
  return {
    books: Array.from(bookStore.values()),
    users: Array.from(userStore.values()),
    lendings: Array.from(lendingStore.values()),
    reviews: Array.from(reviewStore.values()),
    reservations: Array.from(reservationStore.values()),
  };
}
