import { Reservation } from "../interfaces/Reservation";
export type CreateReservationInput = Omit<Reservation, "id" | "reservedAt" | "fulfilled">;
