import { Book, bookStore } from "../index";

export function addTag(bookId: string, tag: string): Book | undefined {
  const book = bookStore.get(bookId);
  if (!book) return undefined;
  if (!book.tags.includes(tag)) {
    book.tags.push(tag);
  }
  return book;
}
