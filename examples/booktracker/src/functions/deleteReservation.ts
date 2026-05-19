import { reservationStore } from "../index";
export function deleteReservation(id: string): boolean {
  return reservationStore.delete(id);
}
