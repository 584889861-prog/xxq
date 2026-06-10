import { z } from 'zod';

export const LOGIN_SCHEMA = z.object({
  username: z.string().min(1).max(80),
  password: z.string().min(1).max(200),
});
