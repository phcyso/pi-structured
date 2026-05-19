import { LendingRecord } from "../interfaces/LendingRecord";

export type CreateLendingInput = Omit<LendingRecord, "id" | "bookId" | "borrowDate" | "returnDate">;
