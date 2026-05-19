import { Book, bookStore } from "../index";

export function getBooksByTag(tag: string): Book[] {
  return Array.from(bookStore.values()).filter(book => book.tags.includes(tag));
}
