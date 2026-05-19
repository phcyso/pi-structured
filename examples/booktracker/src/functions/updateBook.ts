import { Book, CreateBookInput, bookStore } from "../index";

export function updateBook(id: string, updates: Partial<CreateBookInput>): Book | undefined {
  const book = bookStore.get(id);
  if (!book) return undefined;
  const updated: Book = { ...book, ...updates };
  bookStore.set(id, updated);
  return updated;
}
