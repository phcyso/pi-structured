import { Book, bookStore } from "../index";
import { PaginatedResponse } from "../types/PaginatedResponse";
export function getAllBooks(offset = 0, limit = 20): PaginatedResponse<Book> {
  const all = Array.from(bookStore.values());
  return {
    data: all.slice(offset, offset + limit),
    total: all.length,
    offset,
    limit,
  };
}
