import type { AppUser, UpsertUserProfileSettingsInput, UserProfileSettings } from '../repository.js';

export interface UserRepository {
  verifyLogin(username: string, password: string): Promise<AppUser | null>;
  getUserById(userId: number): Promise<AppUser | null>;
  getUserProfileSettings(userId: number): Promise<UserProfileSettings>;
  upsertUserProfileSettings(userId: number, input: UpsertUserProfileSettingsInput): Promise<UserProfileSettings>;
}
