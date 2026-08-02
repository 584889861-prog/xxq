import { describe, expect, it } from 'vitest';
import {
  beginScopedRequest,
  isScopedRequestCurrent,
  RequestGenerationTracker,
} from './requestGeneration';

describe('request generation tracking', () => {
  it('rejects an account A request after the user session changes to account B', () => {
    const userSessionTracker = new RequestGenerationTracker();
    const practiceRequestTracker = new RequestGenerationTracker();
    const accountARequest = beginScopedRequest(userSessionTracker, practiceRequestTracker);

    userSessionTracker.advanceGeneration();
    const accountBRequest = beginScopedRequest(userSessionTracker, practiceRequestTracker);

    expect(isScopedRequestCurrent(accountARequest, userSessionTracker, practiceRequestTracker)).toBe(false);
    expect(isScopedRequestCurrent(accountBRequest, userSessionTracker, practiceRequestTracker)).toBe(true);
  });

  it('only accepts the latest practice request within one account session', () => {
    const userSessionTracker = new RequestGenerationTracker();
    const practiceRequestTracker = new RequestGenerationTracker();
    const earlierRequest = beginScopedRequest(userSessionTracker, practiceRequestTracker);
    const latestRequest = beginScopedRequest(userSessionTracker, practiceRequestTracker);

    expect(isScopedRequestCurrent(earlierRequest, userSessionTracker, practiceRequestTracker)).toBe(false);
    expect(isScopedRequestCurrent(latestRequest, userSessionTracker, practiceRequestTracker)).toBe(true);
  });
});
