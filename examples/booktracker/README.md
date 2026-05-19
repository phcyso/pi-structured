# Booktracker — Example pi-structured App

A home book tracking & lending API built entirely by AI agents using the
[pi-structured](../) extension. No human wrote any code in this directory.

## What it does

- **Books CRUD** — add, search, update, delete books with title/author/ISBN/genre
- **Users** — user management with borrowing history
- **Lending** — lend books, return books, overdue tracking, notifications
- **Reservations** — reserve lent books, auto-assign waitlist on return
- **Reviews** — rate and review books, collaborative filtering recommendations
- **Tags** — categorize books with tags
- **Wishlist** — save books for later
- **Stats** — dashboard with top books, most active users
- **Export** — export full data or per-user lending history

## Architecture

```
64 TypeScript source files
1 dependency (express)
All in-memory storage (Maps)
Entrypoint: main() — Express server on port 3000
```

### Route Tree

```
Books (6 routes)
  GET    /api/books              → searchBooks, getAllBooks
  POST   /api/books              → addBook
  GET    /api/books/:id          → getBookById
  PUT    /api/books/:id          → updateBook
  DELETE /api/books/:id          → deleteBook
  GET    /api/books/:tag         → getBooksByTag

Users (6 routes)
  GET    /api/users              → getAllUsers
  POST   /api/users              → addUser
  GET    /api/users/:id          → getUserById
  PUT    /api/users/:id          → updateUser
  DELETE /api/users/:id          → deleteUser
  GET    /api/users/:id/history  → getUserHistory

Lending (7 routes)
  GET    /api/lendings           → getAllLendingRecords
  GET    /api/lendings/active    → getActiveLendings
  GET    /api/lendings/overdue   → getOverdueLendings
  POST   /api/lendings           → lendBook
  POST   /api/lendings/:id/return → returnBook
  POST   /api/lendings/:id/notify → sendOverdueNotification
  GET    /api/lendings/:id       → getLendingRecordById

Reviews (3 routes)
  POST   /api/reviews            → addReview
  GET    /api/books/:id/reviews  → getReviewsForBook
  DELETE /api/reviews/:id        → deleteReview

Reservations (4 routes)
  GET    /api/reservations       → getAllReservations
  POST   /api/reservations       → addReservation
  GET    /api/reservations/:id   → getReservationById
  DELETE /api/reservations/:id   → deleteReservation

Wishlist (3 routes)
  POST   /api/wishlist           → addToWishlist
  DELETE /api/wishlist           → removeFromWishlist
  GET    /api/users/:id/wishlist → getWishlist

Tags (3 routes)
  POST   /api/books/:id/tags     → addTag
  DELETE /api/books/:id/tags/:tag → removeTag
  GET    /api/tags               → getAllTags

Recommendations (2 routes)
  GET    /api/users/:id/recommendations → getRecommendations
  GET    /api/books/:id/similar  → getSimilarBooks

Stats (1 route)
  GET    /api/stats              → getStats

Export (2 routes)
  GET    /api/export             → exportAllData
  GET    /api/export/:userId     → exportLendingHistory
```

## How it was built

4 separate AI agent sessions, each using only pi-structured semantic tools
(`get_symbol`, `create_symbol`, `update_symbol`, `plan`, `batch`, etc.):

| Session | Feature | Tools used | Cost |
|---------|---------|-----------|------|
| 1 | Initial CRUD (books, lending) | 131 calls | $0.07 |
| 2 | Users + Reservations + Waitlist | 188 calls | $0.16 |
| 3 | Reviews + Stats + Recommendations | 196 calls | $0.08 |
| 4+ | Tags, Wishlist, Overdue, Export, Pagination | various | ~$0.10 |

**Zero raw file access** across all sessions. Every change went through semantic tools.
No agent ever used `read`, `edit`, `write`, or `grep` on source files.

## Running

```bash
cd examples/booktracker
npm install
npx tsx src/functions/main.ts
# Server starts on port 3000
```

## File Layout

```
src/
├── index.ts              # Barrel — re-exports all symbols
├── enums/                # BookStatus
├── interfaces/           # Book, User, LendingRecord, Reservation, Review, WishlistEntry, SearchBooksParams
├── types/                # CreateBookInput, CreateLendingInput, CreateReservationInput, CreateUserInput, PaginatedResponse
├── consts/               # bookStore, userStore, lendingStore, reservationStore, reviewStore, wishlistStore
└── functions/            # 36 business logic functions (one per file)
```
