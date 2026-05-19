import { User } from "../interfaces/User";
export type CreateUserInput = Omit<User, "id" | "joinDate">;
