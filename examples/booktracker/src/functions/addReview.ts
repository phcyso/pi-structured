import { Review, bookStore, lendingStore, reviewStore, userStore } from "../index";
import { recalculateBookRating } from "./recalculateBookRating";
export function addReview(input: { bookId: string; userId: string; rating: number; text: string }): Review {
  // Validate book exists
  const book = bookStore.get(input.bookId);
  if (!book) throw new Error(`Book not found: ${input.bookId}`);

  // Validate user exists
  const user = userStore.get(input.userId);
  if (!user) throw new Error(`User not found: ${input.userId}`);

  // Validate rating range
  if (input.rating < 1 || input.rating > 5) {
    throw new Error("Rating must be between 1 and 5");
  }

  // Check user has borrowed AND returned this book
  const hasReturned = Array.from(lendingStore.values()).some(
    (r) => r.bookId === input.bookId && r.userId === input.userId && r.returnDate !== null,
  );
  if (!hasReturned) {
    throw new Error(`User ${input.userId} has not borrowed and returned book ${input.bookId}`);
  }

  // Check no duplicate review
  const existing = Array.from(reviewStore.values()).find(
    (r) => r.bookId === input.bookId && r.userId === input.userId,
  );
  if (existing) throw new Error(`User ${input.userId} has already reviewed book ${input.bookId}`);

  const review: Review = {
    id: crypto.randomUUID(),
    bookId: input.bookId,
    userId: input.userId,
    rating: input.rating,
    text: input.text,
    createdAt: new Date().toISOString(),
  };

  reviewStore.set(review.id, review);

  // Recalculate book rating
  recalculateBookRating(input.bookId);

  return review;
}
