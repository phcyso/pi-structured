import { Book, bookStore } from "../index";

export function getBookById(id: string): Book | undefined {
  return bookStore.get(id);
}
