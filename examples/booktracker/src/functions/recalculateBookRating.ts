import { Book, bookStore, reviewStore } from "../index";

export function recalculateBookRating(bookId: string): void {
  const reviews = Array.from(reviewStore.values()).filter((r) => r.bookId === bookId);
  const count = reviews.length;
  const avg = count === 0 ? 0 : reviews.reduce((sum, r) => sum + r.rating, 0) / count;

  const book = bookStore.get(bookId);
  if (book) {
    bookStore.set(bookId, { ...book, averageRating: Math.round(avg * 10) / 10, reviewCount: count });
  }
}
