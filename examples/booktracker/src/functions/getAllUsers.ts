import { User, userStore } from "../index";
import { PaginatedResponse } from "../types/PaginatedResponse";
export function getAllUsers(offset = 0, limit = 20): PaginatedResponse<User> {
  const all = Array.from(userStore.values());
  return {
    data: all.slice(offset, offset + limit),
    total: all.length,
    offset,
    limit,
  };
}
