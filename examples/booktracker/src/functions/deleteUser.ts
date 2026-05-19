import { userStore } from "../index";
export function deleteUser(id: string): boolean {
  return userStore.delete(id);
}
