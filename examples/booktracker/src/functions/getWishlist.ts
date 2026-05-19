import { WishlistEntry, wishlistStore } from "../index";

export function getWishlist(userId: string): WishlistEntry[] {
  return Array.from(wishlistStore.values())
    .filter((e) => e.userId === userId)
    .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}
