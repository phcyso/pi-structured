import { wishlistStore } from "../index";

export function removeFromWishlist(bookId: string, userId: string): boolean {
  const entry = Array.from(wishlistStore.values()).find(
    (e) => e.bookId === bookId && e.userId === userId,
  );
  if (!entry) return false;
  wishlistStore.delete(entry.id);
  return true;
}
