import { WishlistEntry, getUserById, getBookById, wishlistStore } from "../index";

export function addToWishlist(bookId: string, userId: string): WishlistEntry {
  const user = getUserById(userId);
  if (!user) throw new Error(`User not found: ${userId}`);

  const book = getBookById(bookId);
  if (!book) throw new Error(`Book not found: ${bookId}`);

  // Check if already in wishlist
  const existing = Array.from(wishlistStore.values()).find(
    (e) => e.bookId === bookId && e.userId === userId,
  );
  if (existing) throw new Error(`Book ${bookId} is already in user ${userId}'s wishlist`);

  const entry: WishlistEntry = {
    id: crypto.randomUUID(),
    bookId,
    userId,
    addedAt: new Date().toISOString(),
  };

  wishlistStore.set(entry.id, entry);
  return entry;
}
