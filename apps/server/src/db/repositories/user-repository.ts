import type { AppUser } from '../repository.js';

export interface UserRepository {
  verifyLogin(username: string, password: string): Promise<AppUser | null>;
  getUserById(userId: number): Promise<AppUser | null>;
}
