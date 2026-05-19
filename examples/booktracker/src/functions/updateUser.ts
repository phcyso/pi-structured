import { User, CreateUserInput, userStore } from "../index";
export function updateUser(id: string, updates: Partial<CreateUserInput>): User | undefined {
  const user = userStore.get(id);
  if (!user) return undefined;
  const updated: User = { ...user, ...updates };
  userStore.set(id, updated);
  return updated;
}
