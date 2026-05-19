import { User, lendingStore, reviewStore, userStore, bookStore } from "../index";

export function getUserById(id: string): (User & { reviewCount: number; totalBorrows: number; favoriteGenres: string[]; averageRating: number }) | undefined {
  const user = userStore.get(id);
  if (!user) return undefined;

  const reviewCount = Array.from(reviewStore.values()).filter((r) => r.userId === id).length;
  const totalBorrows = Array.from(lendingStore.values()).filter((r) => r.userId === id).length;

  // Favorite genres: most-read genres from borrowing history
  const borrowedBookIds = Array.from(lendingStore.values())
    .filter((r) => r.userId === id)
    .map((r) => r.bookId);
  const genreCounts = new Map<string, number>();
  for (const bookId of borrowedBookIds) {
    const book = bookStore.get(bookId);
    if (book) {
      genreCounts.set(book.genre, (genreCounts.get(book.genre) ?? 0) + 1);
    }
  }
  const favoriteGenres = Array.from(genreCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([genre]) => genre);

  // Average rating the user gives
  const userReviews = Array.from(reviewStore.values()).filter((r) => r.userId === id);
  const averageRating = userReviews.length > 0
    ? userReviews.reduce((sum, r) => sum + r.rating, 0) / userReviews.length
    : 0;

  return { ...user, reviewCount, totalBorrows, favoriteGenres, averageRating };
}
