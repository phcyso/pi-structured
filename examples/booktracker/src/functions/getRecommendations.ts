import { Book, userStore, lendingStore, bookStore, reviewStore } from "../index";

export interface Recommendation {
  book: Book;
  score: number;
  reasons: string[];
}

export function getRecommendations(userId: string): Recommendation[] | undefined {
  const user = userStore.get(userId);
  if (!user) return undefined;

  // Books the user has already borrowed
  const borrowedBookIds = new Set(
    Array.from(lendingStore.values())
      .filter((r) => r.userId === userId)
      .map((r) => r.bookId)
  );

  // User's favorite genres (by borrow count)
  const genreCounts = new Map<string, number>();
  for (const bookId of borrowedBookIds) {
    const book = bookStore.get(bookId);
    if (book) {
      genreCounts.set(book.genre, (genreCounts.get(book.genre) ?? 0) + 1);
    }
  }
  const topGenres = new Set(
    Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([genre]) => genre)
  );

  // Books the user has rated highly (4+ stars)
  const userReviews = Array.from(reviewStore.values()).filter((r) => r.userId === userId);
  const highlyRatedBookIds = new Set(
    userReviews.filter((r) => r.rating >= 4).map((r) => r.bookId)
  );

  // All reviews for computing similar-user ratings
  const allReviews = Array.from(reviewStore.values());

  // Build map: bookId -> average rating
  const bookAvgRatings = new Map<string, number>();
  for (const review of allReviews) {
    const key = review.bookId;
    const existing = bookAvgRatings.get(key);
    if (existing !== undefined) {
      bookAvgRatings.set(key, (existing + review.rating) / 2); // approximate running avg
    } else {
      bookAvgRatings.set(key, review.rating);
    }
  }

  // Find "similar users": users who rated at least one book the same way as our user
  // (both gave 4+ stars to the same book)
  const similarUserIds = new Set<string>();
  for (const bookId of highlyRatedBookIds) {
    for (const review of allReviews) {
      if (review.bookId === bookId && review.userId !== userId && review.rating >= 4) {
        similarUserIds.add(review.userId);
      }
    }
  }

  // Books highly rated by similar users
  const similarUserFavorites = new Map<string, number>(); // bookId -> sum of ratings
  for (const review of allReviews) {
    if (similarUserIds.has(review.userId)) {
      similarUserFavorites.set(
        review.bookId,
        (similarUserFavorites.get(review.bookId) ?? 0) + review.rating
      );
    }
  }

  // Max values for normalization
  const maxGenreCount = Math.max(1, ...genreCounts.values());
  const maxSimilarUserScore = Math.max(1, ...similarUserFavorites.values());

  // Score all unread books
  const candidates: Recommendation[] = [];

  for (const book of bookStore.values()) {
    if (borrowedBookIds.has(book.id)) continue;

    let score = 0;
    const reasons: string[] = [];

    // 1. Genre match (up to 40 points)
    if (topGenres.has(book.genre)) {
      const genreWeight = (genreCounts.get(book.genre) ?? 1) / maxGenreCount;
      score += 40 * genreWeight;
      reasons.push(`Matches your interest in ${book.genre}`);
    }

    // 2. Similar users (up to 30 points)
    const suScore = similarUserFavorites.get(book.id) ?? 0;
    if (suScore > 0) {
      score += 30 * (suScore / maxSimilarUserScore);
      reasons.push("Loved by readers with similar taste");
    }

    // 3. Popularity: high average rating (up to 20 points)
    if (book.averageRating >= 4) {
      score += 20 * (book.averageRating / 5);
      reasons.push("Highly rated by the community");
    } else if (book.averageRating >= 3) {
      score += 10 * (book.averageRating / 5);
    }

    // 4. Review count bonus: more reviews = more popular (up to 10 points)
    if (book.reviewCount > 0) {
      score += Math.min(10, book.reviewCount);
    }

    if (score > 0) {
      candidates.push({ book, score, reasons });
    }
  }

  // Sort by score descending, return top 10
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 10);
}
