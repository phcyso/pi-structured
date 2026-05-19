import { bookStore } from "../index";

export function deleteBook(id: string): boolean {
  return bookStore.delete(id);
}
