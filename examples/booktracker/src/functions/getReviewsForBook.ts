import { Review, reviewStore } from "../index";
import { PaginatedResponse } from "../types/PaginatedResponse";
export function getReviewsForBook(bookId: string, offset = 0, limit = 20): PaginatedResponse<Review> {
  const filtered = Array.from(reviewStore.values())
    .filter((r) => r.bookId === bookId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    data: filtered.slice(offset, offset + limit),
    total: filtered.length,
    offset,
    limit,
  };
}
