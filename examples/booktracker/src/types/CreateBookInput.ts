import { Book } from "../interfaces/Book";
export type CreateBookInput = Omit<Book, "id" | "status" | "averageRating" | "reviewCount" | "createdAt" | "tags"> & { tags?: string[] };
