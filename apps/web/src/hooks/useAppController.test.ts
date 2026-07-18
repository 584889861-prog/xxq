import { ACTIVE_PRODUCT_CONTEXT, type PublicAppConfig } from '@xqq-study/shared';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '../api/client';
import * as appControllerModule from './useAppController';

type AppControllerModule = typeof appControllerModule & {
  loadBootstrapAppSnapshot?: (input: {
    loadPublicConfig: () => Promise<unknown>;
    loadSession: () => Promise<{ user: User | null }>;
    loadProfileSettings: () => Promise<unknown>;
    loadDashboard: (publicConfig: PublicAppConfig) => Promise<unknown>;
  }) => Promise<{
    publicConfig: PublicAppConfig | null;
    publicConfigErrorMessage: string;
    profileSettings: unknown | null;
    user: User | null;
    stats: unknown | null;
    categories: unknown | null;
  }>;
  completeLoginSession?: (input: {
    authenticate: () => Promise<{ user: User }>;
    loadPublicConfig: () => Promise<unknown>;
    loadProfileSettings: () => Promise<unknown>;
    loadDashboard: (publicConfig: PublicAppConfig) => Promise<unknown>;
    publish: (snapshot: { user: User }) => void;
  }) => Promise<void>;
};

const { loadBootstrapAppSnapshot, completeLoginSession } = appControllerModule as AppControllerModule;

function createInvalidPublicConfig(): unknown {
  return {
    product: ACTIVE_PRODUCT_CONTEXT,
    practice: {
      questionBanks: [],
    },
  };
}

describe('application configuration boundaries', () => {
  it('retains an authenticated bootstrap session and skips business requests for invalid config', async () => {
    expect(loadBootstrapAppSnapshot).toBeTypeOf('function');
    if (!loadBootstrapAppSnapshot) {
      return;
    }
    const existingUser = { id: 7, username: 'existing-user' };
    const loadProfileSettings = vi.fn().mockRejectedValue(new Error('不应请求个人设置'));
    const loadDashboard = vi.fn().mockRejectedValue(new Error('不应请求工作台或分类'));

    const snapshot = await loadBootstrapAppSnapshot({
      loadPublicConfig: vi.fn().mockResolvedValue(createInvalidPublicConfig()),
      loadSession: vi.fn().mockResolvedValue({ user: existingUser }),
      loadProfileSettings,
      loadDashboard,
    });

    expect(snapshot).toEqual(expect.objectContaining({
      publicConfig: null,
      profileSettings: null,
      user: existingUser,
      stats: null,
      categories: null,
    }));
    expect(snapshot.publicConfigErrorMessage).toContain('活动人工智能题库未出现在公开配置中');
    expect(loadProfileSettings).not.toHaveBeenCalled();
    expect(loadDashboard).not.toHaveBeenCalled();
  });

  it('does not publish a new user or clear the current one when login config refresh fails', async () => {
    expect(completeLoginSession).toBeTypeOf('function');
    if (!completeLoginSession) {
      return;
    }
    const existingUser = { id: 7, username: 'existing-user' };
    const nextUser = { id: 8, username: 'next-user' };
    let publishedUser = existingUser;
    const publish = vi.fn((snapshot: { user: User }) => {
      publishedUser = snapshot.user;
    });
    const loadProfileSettings = vi.fn();
    const loadDashboard = vi.fn();

    await expect(completeLoginSession({
      authenticate: vi.fn().mockResolvedValue({ user: nextUser }),
      loadPublicConfig: vi.fn().mockRejectedValue(new Error('配置刷新失败')),
      loadProfileSettings,
      loadDashboard,
      publish,
    })).rejects.toThrowError('配置刷新失败');

    expect(publish).not.toHaveBeenCalled();
    expect(publishedUser).toBe(existingUser);
    expect(loadProfileSettings).not.toHaveBeenCalled();
    expect(loadDashboard).not.toHaveBeenCalled();
  });
});
