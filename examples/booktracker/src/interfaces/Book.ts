import { BookStatus } from "../enums/BookStatus";

export interface Book {
  id: string;
  title: string;
  author: string;
  isbn: string;
  genre: string;
  tags: string[];
  status: BookStatus;
  averageRating: number;
  reviewCount: number;
  createdAt: string;
}
