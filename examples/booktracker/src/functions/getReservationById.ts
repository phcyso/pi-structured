import { Reservation, reservationStore } from "../index";
export function getReservationById(id: string): Reservation | undefined {
  return reservationStore.get(id);
}
