import express from "express";
import { searchBooks, getAllBooks, getBookById, addBook, updateBook, deleteBook, getAllLendingRecords, getActiveLendings, getLendingRecordById, lendBook, returnBook, addUser, getAllUsers, getUserById, updateUser, deleteUser, addReservation, getAllReservations, getReservationById, deleteReservation, getUserHistory, getStats, addReview, deleteReview, getReviewsForBook, getRecommendations, getSimilarBooks, getOverdueLendings, sendOverdueNotification, addToWishlist, removeFromWishlist, getWishlist, exportAllData, exportLendingHistory } from "../index";

export function main(): void {
  const app = express();
  const port = process.env.PORT ?? 3000;

  app.use(express.json());

  // Health check
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // ── Books CRUD ──

  // List / search books
  app.get("/api/books", (req, res) => {
    const { title, author, genre } = req.query as Record<string, string | undefined>;
    if (title || author || genre) {
      const results = searchBooks({ title, author, genre });
      res.json(results);
    } else {
      const offset = parseInt(req.query.offset as string, 10) || 0;
      const limit = parseInt(req.query.limit as string, 10) || 20;
      res.json(getAllBooks(offset, limit));
    }
  });

  // Get single book
  app.get("/api/books/:id", (req, res) => {
    const book = getBookById(req.params.id);
    if (!book) {
      res.status(404).json({ error: "Book not found" });
      return;
    }
    res.json(book);
  });

  // Create book
  app.post("/api/books", (req, res) => {
    const book = addBook(req.body);
    res.status(201).json(book);
  });

  // Update book
  app.put("/api/books/:id", (req, res) => {
    const updated = updateBook(req.params.id, req.body);
    if (!updated) {
      res.status(404).json({ error: "Book not found" });
      return;
    }
    res.json(updated);
  });

  // Delete book
  app.delete("/api/books/:id", (req, res) => {
    const deleted = deleteBook(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Book not found" });
      return;
    }
    res.status(204).send();
  });

  // ── Recommendations ──

  // Get recommendations for a user
  app.get("/api/users/:id/recommendations", (req, res) => {
    const recommendations = getRecommendations(req.params.id);
    if (recommendations === undefined) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json(recommendations);
  });

  // Get similar books for a given book
  app.get("/api/books/:id/similar", (req, res) => {
    const similar = getSimilarBooks(req.params.id);
    if (similar === undefined) {
      res.status(404).json({ error: "Book not found" });
      return;
    }
    res.json(similar);
  });

  // ── Users CRUD ──

  app.get("/api/users", (req, res) => {
    const offset = parseInt(req.query.offset as string, 10) || 0;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    res.json(getAllUsers(offset, limit));
  });

  app.get("/api/users/:id", (req, res) => {
    const user = getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json(user);
  });

  app.post("/api/users", (req, res) => {
    const user = addUser(req.body);
    res.status(201).json(user);
  });

  app.put("/api/users/:id", (req, res) => {
    const updated = updateUser(req.params.id, req.body);
    if (!updated) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json(updated);
  });

  app.delete("/api/users/:id", (req, res) => {
    const deleted = deleteUser(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.status(204).send();
  });

  // ── User borrowing history ──

  app.get("/api/users/:id/history", (req, res) => {
    const user = getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json(getUserHistory(req.params.id));
  });

  // ── Wishlist ──

  app.post("/api/wishlist", (req, res) => {
    try {
      const { bookId, userId } = req.body;
      const entry = addToWishlist(bookId, userId);
      res.status(201).json(entry);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/wishlist", (req, res) => {
    const { bookId, userId } = req.body;
    const removed = removeFromWishlist(bookId, userId);
    if (!removed) {
      res.status(404).json({ error: "Wishlist entry not found" });
      return;
    }
    res.status(204).send();
  });

  app.get("/api/users/:id/wishlist", (req, res) => {
    const user = getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    res.json(getWishlist(req.params.id));
  });

  // ── Lending CRUD ──

  app.get("/api/lendings", (req, res) => {
    const offset = parseInt(req.query.offset as string, 10) || 0;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    res.json(getAllLendingRecords(offset, limit));
  });

  app.get("/api/lendings/active", (_req, res) => {
    res.json(getActiveLendings());
  });

  app.get("/api/lendings/overdue", (_req, res) => {
    res.json(getOverdueLendings());
  });

  app.get("/api/lendings/:id", (req, res) => {
    const record = getLendingRecordById(req.params.id);
    if (!record) {
      res.status(404).json({ error: "Lending record not found" });
      return;
    }
    res.json(record);
  });

  app.post("/api/lendings", (req, res) => {
    try {
      const { bookId, ...input } = req.body;
      const record = lendBook(bookId, input);
      res.status(201).json(record);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/lendings/:id/return", (req, res) => {
    try {
      const record = returnBook(req.params.id);
      res.json(record);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/lendings/:id/notify", (req, res) => {
    try {
      const record = sendOverdueNotification(req.params.id);
      res.json(record);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // ── Reservation CRUD ──

  app.get("/api/reservations", (req, res) => {
    const offset = parseInt(req.query.offset as string, 10) || 0;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    res.json(getAllReservations(offset, limit));
  });

  app.get("/api/reservations/:id", (req, res) => {
    const reservation = getReservationById(req.params.id);
    if (!reservation) {
      res.status(404).json({ error: "Reservation not found" });
      return;
    }
    res.json(reservation);
  });

  app.post("/api/reservations", (req, res) => {
    try {
      const reservation = addReservation(req.body);
      res.status(201).json(reservation);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/reservations/:id", (req, res) => {
    const deleted = deleteReservation(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Reservation not found" });
      return;
    }
    res.status(204).send();
  });

  // ── Review CRUD ──

  app.post("/api/reviews", (req, res) => {
    try {
      const review = addReview(req.body);
      res.status(201).json(review);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/books/:bookId/reviews", (req, res) => {
    const book = getBookById(req.params.bookId);
    if (!book) {
      res.status(404).json({ error: "Book not found" });
      return;
    }
    const offset = parseInt(req.query.offset as string, 10) || 0;
    const limit = parseInt(req.query.limit as string, 10) || 20;
    res.json(getReviewsForBook(req.params.bookId, offset, limit));
  });

  app.delete("/api/reviews/:id", (req, res) => {
    const deleted = deleteReview(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Review not found" });
      return;
    }
    res.status(204).send();
  });

  // ── Data Export ──

  // Export all data
  app.get("/api/export", (_req, res) => {
    res.json(exportAllData());
  });

  // Export lending history with book details for a specific user
  app.get("/api/export/:userId", (req, res) => {
    try {
      const history = exportLendingHistory(req.params.userId);
      res.json(history);
    } catch (err: any) {
      res.status(404).json({ error: err.message });
    }
  });

  // ── Stats Dashboard ──

  app.get("/api/stats", (_req, res) => {
    res.json(getStats());
  });

  app.listen(port, () => {
    console.log(`BookTracker API listening on port ${port}`);
  });
}
