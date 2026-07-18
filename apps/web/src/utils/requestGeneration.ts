const INITIAL_REQUEST_GENERATION = 0;

export interface ScopedRequestGeneration {
  operationGeneration: number;
  userSessionGeneration: number;
}

export class RequestGenerationTracker {
  private currentGeneration = INITIAL_REQUEST_GENERATION;

  getCurrentGeneration(): number {
    return this.currentGeneration;
  }

  advanceGeneration(): number {
    this.currentGeneration += 1;
    return this.currentGeneration;
  }

  isCurrent(generation: number): boolean {
    return generation === this.currentGeneration;
  }
}

export function beginScopedRequest(
  userSessionTracker: RequestGenerationTracker,
  operationTracker: RequestGenerationTracker,
): ScopedRequestGeneration {
  return {
    operationGeneration: operationTracker.advanceGeneration(),
    userSessionGeneration: userSessionTracker.getCurrentGeneration(),
  };
}

export function isScopedRequestCurrent(
  requestGeneration: ScopedRequestGeneration,
  userSessionTracker: RequestGenerationTracker,
  operationTracker: RequestGenerationTracker,
): boolean {
  return userSessionTracker.isCurrent(requestGeneration.userSessionGeneration)
    && operationTracker.isCurrent(requestGeneration.operationGeneration);
}
