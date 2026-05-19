export interface Reservation {
  id: string;
  bookId: string;
  userId: string;
  reservedAt: string;
  fulfilled: boolean;
}
