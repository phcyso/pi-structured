import { Book, bookStore, lendingStore, reviewStore, userStore } from "../index";

export interface Stats {
  totalBooks: number;
  totalUsers: number;
  booksCurrentlyLent: number;
  mostReviewedBooks: { id: string; title: string; author: string; reviewCount: number }[];
  topRatedBooks: { id: string; title: string; author: string; averageRating: number; reviewCount: number }[];
  mostActiveUsers: { id: string; name: string; email: string; totalBorrows: number }[];
}

export function getStats(): Stats {
  const totalBooks = bookStore.size;
  const totalUsers = userStore.size;

  const booksCurrentlyLent = Array.from(lendingStore.values()).filter(
    (r) => r.returnDate === null,
  ).length;

  // Most reviewed books (top 5 by review count)
  const reviewCounts = new Map<string, number>();
  for (const review of reviewStore.values()) {
    reviewCounts.set(review.bookId, (reviewCounts.get(review.bookId) || 0) + 1);
  }
  const mostReviewedBooks = Array.from(reviewCounts.entries())
    .map(([bookId, count]) => {
      const book = bookStore.get(bookId);
      return { id: bookId, title: book?.title ?? "Unknown", author: book?.author ?? "Unknown", reviewCount: count };
    })
    .sort((a, b) => b.reviewCount - a.reviewCount)
    .slice(0, 5);

  // Top rated books (top 5 by average rating, minimum 1 review)
  const topRatedBooks = Array.from(bookStore.values())
    .filter((b) => b.reviewCount >= 1)
    .map((b) => ({ id: b.id, title: b.title, author: b.author, averageRating: b.averageRating, reviewCount: b.reviewCount }))
    .sort((a, b) => b.averageRating - a.averageRating)
    .slice(0, 5);

  // Most active users (top 5 by total borrows)
  const borrowCounts = new Map<string, number>();
  for (const record of lendingStore.values()) {
    borrowCounts.set(record.userId, (borrowCounts.get(record.userId) || 0) + 1);
  }
  const mostActiveUsers = Array.from(borrowCounts.entries())
    .map(([userId, count]) => {
      const user = userStore.get(userId);
      return { id: userId, name: user?.name ?? "Unknown", email: user?.email ?? "Unknown", totalBorrows: count };
    })
    .sort((a, b) => b.totalBorrows - a.totalBorrows)
    .slice(0, 5);

  return { totalBooks, totalUsers, booksCurrentlyLent, mostReviewedBooks, topRatedBooks, mostActiveUsers };
}
