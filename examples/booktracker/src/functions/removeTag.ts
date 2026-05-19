import { Book, bookStore } from "../index";

export function removeTag(bookId: string, tag: string): Book | undefined {
  const book = bookStore.get(bookId);
  if (!book) return undefined;
  book.tags = book.tags.filter(t => t !== tag);
  return book;
}
