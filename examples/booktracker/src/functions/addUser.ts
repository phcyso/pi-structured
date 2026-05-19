import { User, CreateUserInput, userStore } from "../index";
export function addUser(input: CreateUserInput): User {
  const user: User = {
    id: crypto.randomUUID(),
    ...input,
    joinDate: new Date().toISOString(),
  };
  userStore.set(user.id, user);
  return user;
}
