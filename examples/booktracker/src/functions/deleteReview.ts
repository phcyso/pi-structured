import { Review, reviewStore } from "../index";
import { recalculateBookRating } from "./recalculateBookRating";

export function deleteReview(reviewId: string): boolean {
  const review = reviewStore.get(reviewId);
  if (!review) return false;

  reviewStore.delete(reviewId);
  recalculateBookRating(review.bookId);
  return true;
}
