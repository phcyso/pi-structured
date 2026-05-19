import { Book, BookStatus, CreateBookInput, bookStore } from "../index";

export function addBook(input: CreateBookInput): Book {
  const book: Book = {
    id: crypto.randomUUID(),
    ...input,
    tags: input.tags ?? [],
    status: BookStatus.AVAILABLE,
    averageRating: 0,
    reviewCount: 0,
    createdAt: new Date().toISOString(),
  };
  bookStore.set(book.id, book);
  return book;
}
