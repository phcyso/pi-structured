import { bookStore } from "../index";

export function getAllTags(): { tag: string; count: number }[] {
  const tagCounts = new Map<string, number>();
  for (const book of bookStore.values()) {
    for (const tag of book.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(tagCounts, ([tag, count]) => ({ tag, count }));
}
