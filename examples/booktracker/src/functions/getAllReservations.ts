import { Reservation, reservationStore } from "../index";
import { PaginatedResponse } from "../types/PaginatedResponse";
export function getAllReservations(offset = 0, limit = 20): PaginatedResponse<Reservation> {
  const all = Array.from(reservationStore.values());
  return {
    data: all.slice(offset, offset + limit),
    total: all.length,
    offset,
    limit,
  };
}
