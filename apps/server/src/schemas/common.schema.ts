import { z } from 'zod';

export const ID_PARAM_SCHEMA = z.object({
  id: z.coerce.number().int().positive(),
});

export const CONTENT_SCHEMA = z.object({
  content: z.string().min(1).max(2000),
});
