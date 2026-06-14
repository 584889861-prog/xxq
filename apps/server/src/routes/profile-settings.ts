import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { PROFILE_SETTINGS_SCHEMA } from '../schemas/profile-settings.schema.js';
import type { RouteDependencies } from './types.js';

export function createProfileSettingsRouter(input: RouteDependencies) {
  const router = Router();
  const auth = requireAuth(input.repository);

  router.get('/profile/settings', auth, async (request, response) => {
    const settings = await input.repository.getUserProfileSettings(request.user.id);
    response.json({ settings });
  });

  router.put('/profile/settings', auth, validateBody(PROFILE_SETTINGS_SCHEMA), async (request, response) => {
    const settings = await input.repository.upsertUserProfileSettings(request.user.id, request.body);
    response.json({ settings });
  });

  return router;
}
