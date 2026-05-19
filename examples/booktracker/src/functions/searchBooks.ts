import { Book, SearchBooksParams, getAllBooks } from "../index";

export function searchBooks(params: SearchBooksParams): Book[] {
  const all = getAllBooks().data;
  return all.filter((book) => {
    if (params.title && !book.title.toLowerCase().includes(params.title.toLowerCase())) return false;
    if (params.author && !book.author.toLowerCase().includes(params.author.toLowerCase())) return false;
    if (params.genre && !book.genre.toLowerCase().includes(params.genre.toLowerCase())) return false;
    return true;
  });
}
