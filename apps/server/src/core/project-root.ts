import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PROJECT_ROOT = new URL('../../../../', import.meta.url);
export const PROJECT_ROOT_PATH = path.resolve(fileURLToPath(PROJECT_ROOT));
