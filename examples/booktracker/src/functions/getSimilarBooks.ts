import { Book, bookStore, reviewStore } from "../index";

export interface SimilarBook {
  book: Book;
  score: number;
  sharedGenres: string[];
  commonRaters: number;
}

export function getSimilarBooks(bookId: string): SimilarBook[] | undefined {
  const sourceBook = bookStore.get(bookId);
  if (!sourceBook) return undefined;

  const sourceGenres = sourceBook.genre
    .split(",")
    .map((g) => g.trim().toLowerCase())
    .filter((g) => g.length > 0);

  const allReviews = Array.from(reviewStore.values());

  // Users who rated the source book highly (4+ stars)
  const sourceFans = new Set(
    allReviews
      .filter((r) => r.bookId === bookId && r.rating >= 4)
      .map((r) => r.userId)
  );

  // For each candidate book, compute shared genres and common rater overlap
  const candidates: SimilarBook[] = [];

  for (const book of bookStore.values()) {
    if (book.id === bookId) continue;

    const bookGenres = book.genre
      .split(",")
      .map((g) => g.trim().toLowerCase())
      .filter((g) => g.length > 0);

    // Shared genres
    const sharedGenres = sourceGenres.filter((g) => bookGenres.includes(g));
    if (sharedGenres.length === 0) continue; // must share at least one genre

    // Common raters: users who rated BOTH the source book and this book highly
    const bookFans = new Set(
      allReviews
        .filter((r) => r.bookId === book.id && r.rating >= 4)
        .map((r) => r.userId)
    );

    let commonRaters = 0;
    for (const userId of sourceFans) {
      if (bookFans.has(userId)) commonRaters++;
    }

    // Score: genre overlap (50%) + common raters (30%) + average rating (20%)
    const genreScore = sharedGenres.length / Math.max(sourceGenres.length, 1);
    const raterScore = sourceFans.size > 0 ? commonRaters / sourceFans.size : 0;
    const ratingScore = book.averageRating / 5;

    const score = (genreScore * 50) + (raterScore * 30) + (ratingScore * 20);

    if (score > 0) {
      candidates.push({ book, score, sharedGenres, commonRaters });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 10);
}
