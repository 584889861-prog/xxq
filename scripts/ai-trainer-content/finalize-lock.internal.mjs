import { createHash } from 'node:crypto';
import {
  lstat,
  mkdir,
  rmdir,
} from 'node:fs/promises';

import properLockfile from 'proper-lockfile';

const ACQUISITION_GUARD_SUFFIX = '.acquisition';
const MAXIMUM_RECOVERY_MARKER_GENERATIONS = 4;
const MINIMUM_STALE_MILLISECONDS = 2_000;
const MINIMUM_HEARTBEAT_MILLISECONDS = 1_000;
const LOCK_RETRY_INTERVAL_MILLISECONDS = 50;
const DEFAULT_ACQUISITION_TIMEOUT_MILLISECONDS = 5_000;

function createFinalizationLockError(code, message, cause) {
  const error = new Error(`${code}: ${message}`);
  error.code = code;
  if (cause !== undefined) error.cause = cause;
  return error;
}

function validateLockConfiguration({
  heartbeatMilliseconds,
  staleMilliseconds,
  acquisitionTimeoutMilliseconds,
  lockImplementation,
}) {
  if (!Number.isInteger(staleMilliseconds)
    || staleMilliseconds < MINIMUM_STALE_MILLISECONDS
    || !Number.isInteger(heartbeatMilliseconds)
    || heartbeatMilliseconds < MINIMUM_HEARTBEAT_MILLISECONDS
    || heartbeatMilliseconds > staleMilliseconds / 2
    || !Number.isInteger(acquisitionTimeoutMilliseconds)
    || acquisitionTimeoutMilliseconds < 0
    || acquisitionTimeoutMilliseconds > 60_000
    || typeof lockImplementation !== 'function') {
    throw createFinalizationLockError(
      'INVALID_LOCK_TIMING',
      'finalization lock timing does not satisfy safety bounds',
    );
  }
}

function createLockNodeFingerprint(lockStatistics) {
  return createHash('sha256')
    .update([
      lockStatistics.dev,
      lockStatistics.ino,
      lockStatistics.birthtimeMs,
      lockStatistics.mtimeMs,
    ].join(':'))
    .digest('hex')
    .slice(0, 24);
}

function isLockNodeStale(lockStatistics, staleMilliseconds) {
  return lockStatistics.mtimeMs < Date.now() - staleMilliseconds;
}

async function inspectRecoveryLockDirectory(lockDirectoryPath) {
  try {
    const lockStatistics = await lstat(lockDirectoryPath);
    if (!lockStatistics.isDirectory() || lockStatistics.isSymbolicLink()) {
      throw createFinalizationLockError(
        'FINALIZATION_LOCK_FAILED',
        'finalization lock recovery node is unsafe',
      );
    }
    return lockStatistics;
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw error;
  }
}

async function claimStaleGuardRecovery({ lockTargetPath, staleMilliseconds }) {
  const acquisitionGuardDirectoryPath = `${lockTargetPath}${ACQUISITION_GUARD_SUFFIX}.lock`;
  const acquisitionGuardStatistics = await inspectRecoveryLockDirectory(
    acquisitionGuardDirectoryPath,
  );
  if (!acquisitionGuardStatistics
    || !isLockNodeStale(acquisitionGuardStatistics, staleMilliseconds)) {
    return undefined;
  }

  const acquisitionGuardFingerprint = createLockNodeFingerprint(acquisitionGuardStatistics);
  let recoveryMarkerPath = `${acquisitionGuardDirectoryPath}.recovery.${acquisitionGuardFingerprint}`;
  for (
    let generationNumber = 0;
    generationNumber < MAXIMUM_RECOVERY_MARKER_GENERATIONS;
    generationNumber += 1
  ) {
    try {
      await mkdir(recoveryMarkerPath, { mode: 0o700 });
      return {
        async release() {
          try {
            await rmdir(recoveryMarkerPath);
          } catch (error) {
            throw createFinalizationLockError(
              'FINALIZATION_LOCK_FAILED',
              'finalization lock recovery marker could not be released',
              error,
            );
          }
        },
      };
    } catch (error) {
      if (error?.code !== 'EEXIST') {
        throw createFinalizationLockError(
          'FINALIZATION_LOCK_FAILED',
          'finalization lock recovery marker could not be created',
          error,
        );
      }
    }

    const existingMarkerStatistics = await inspectRecoveryLockDirectory(recoveryMarkerPath);
    if (!existingMarkerStatistics) continue;
    if (!isLockNodeStale(existingMarkerStatistics, staleMilliseconds)) {
      throw createFinalizationLockError(
        'FINALIZATION_LOCKED',
        'another process is recovering this finalization lock',
      );
    }
    recoveryMarkerPath = `${recoveryMarkerPath}.${createLockNodeFingerprint(
      existingMarkerStatistics,
    )}`;
  }
  throw createFinalizationLockError(
    'FINALIZATION_LOCK_FAILED',
    'finalization lock recovery marker generation limit was exceeded',
  );
}

function createRetryOptions(acquisitionTimeoutMilliseconds) {
  const retries = Math.ceil(
    acquisitionTimeoutMilliseconds / LOCK_RETRY_INTERVAL_MILLISECONDS,
  );
  if (retries === 0) return 0;
  return {
    retries,
    factor: 1,
    minTimeout: LOCK_RETRY_INTERVAL_MILLISECONDS,
    maxTimeout: LOCK_RETRY_INTERVAL_MILLISECONDS,
    randomize: false,
  };
}

export function createQuestionFinalizationLockProvider({
  heartbeatMilliseconds,
  staleMilliseconds,
  acquisitionTimeoutMilliseconds = DEFAULT_ACQUISITION_TIMEOUT_MILLISECONDS,
  lockImplementation = properLockfile.lock,
}) {
  validateLockConfiguration({
    heartbeatMilliseconds,
    staleMilliseconds,
    acquisitionTimeoutMilliseconds,
    lockImplementation,
  });
  const createLockOptions = (onCompromised) => ({
    onCompromised,
    realpath: false,
    retries: createRetryOptions(acquisitionTimeoutMilliseconds),
    stale: staleMilliseconds,
    update: heartbeatMilliseconds,
  });
  const mapAcquisitionError = (error) => {
    if (error?.code === 'FINALIZATION_LOCK_COMPROMISED'
      || error?.code === 'FINALIZATION_LOCK_FAILED'
      || error?.code === 'FINALIZATION_LOCKED') {
      return error;
    }
    if (error?.code === 'ELOCKED') {
      return createFinalizationLockError(
        'FINALIZATION_LOCKED',
        'another process is finalizing this question',
        error,
      );
    }
    return createFinalizationLockError(
      'FINALIZATION_LOCK_FAILED',
      'question finalization lock is unavailable',
      error,
    );
  };

  async function acquireProperFinalizationLock(lockTargetPath) {
    let acquisitionGuardCompromisedError;
    let releaseAcquisitionGuard;
    try {
      releaseAcquisitionGuard = await lockImplementation(
        `${lockTargetPath}${ACQUISITION_GUARD_SUFFIX}`,
        createLockOptions((error) => {
          acquisitionGuardCompromisedError ??= createFinalizationLockError(
            'FINALIZATION_LOCK_COMPROMISED',
            'finalization acquisition guard heartbeat was compromised',
            error,
          );
        }),
      );
    } catch (error) {
      throw mapAcquisitionError(error);
    }

    let compromisedError;
    let releaseImplementation;
    let acquisitionError;
    try {
      if (acquisitionGuardCompromisedError) throw acquisitionGuardCompromisedError;
      releaseImplementation = await lockImplementation(
        lockTargetPath,
        createLockOptions((error) => {
          compromisedError ??= createFinalizationLockError(
            'FINALIZATION_LOCK_COMPROMISED',
            'finalization lock heartbeat was compromised',
            error,
          );
        }),
      );
      if (acquisitionGuardCompromisedError) throw acquisitionGuardCompromisedError;
    } catch (error) {
      acquisitionError = error;
    }

    let guardReleaseError;
    try {
      await releaseAcquisitionGuard();
    } catch (error) {
      guardReleaseError = acquisitionGuardCompromisedError ?? createFinalizationLockError(
        'FINALIZATION_LOCK_FAILED',
        'finalization acquisition guard could not be released',
        error,
      );
    }
    if (guardReleaseError) {
      acquisitionError = acquisitionError
        ? createFinalizationLockError(
          'FINALIZATION_LOCK_FAILED',
          'lock acquisition and guard release both failed',
          new AggregateError([acquisitionError, guardReleaseError]),
        )
        : guardReleaseError;
    }
    if (acquisitionError) {
      let acquiredLeaseReleaseError;
      if (releaseImplementation) {
        try {
          await releaseImplementation();
        } catch (error) {
          acquiredLeaseReleaseError = error;
        }
      }
      if (acquiredLeaseReleaseError) {
        throw createFinalizationLockError(
          'FINALIZATION_LOCK_FAILED',
          'finalization lease cleanup failed after acquisition failure',
          new AggregateError([acquisitionError, acquiredLeaseReleaseError]),
        );
      }
      throw mapAcquisitionError(acquisitionError);
    }

    return {
      assertHealthy() {
        if (compromisedError) throw compromisedError;
      },
      async release() {
        if (compromisedError) throw compromisedError;
        try {
          await releaseImplementation();
        } catch (error) {
          if (compromisedError) throw compromisedError;
          throw createFinalizationLockError(
            'FINALIZATION_LOCK_RELEASE_FAILED',
            'finalization lock could not be released',
            error,
          );
        }
        if (compromisedError) throw compromisedError;
      },
    };
  }

  return Object.freeze({
    async acquire({ lockTargetPath }) {
      if (typeof lockTargetPath !== 'string' || lockTargetPath.length === 0) {
        throw createFinalizationLockError(
          'FINALIZATION_LOCK_FAILED',
          'finalization lock target is invalid',
        );
      }
      let acquiredLease;
      let acquisitionError;
      let staleGuardRecoveryMarker;
      try {
        staleGuardRecoveryMarker = await claimStaleGuardRecovery({
          lockTargetPath,
          staleMilliseconds,
        });
        acquiredLease = await acquireProperFinalizationLock(lockTargetPath);
      } catch (error) {
        acquisitionError = error;
      }

      let recoveryMarkerReleaseError;
      if (staleGuardRecoveryMarker) {
        try {
          await staleGuardRecoveryMarker.release();
        } catch (error) {
          recoveryMarkerReleaseError = error;
        }
      }
      if (recoveryMarkerReleaseError) {
        let acquiredLeaseReleaseError;
        if (acquiredLease) {
          try {
            await acquiredLease.release();
          } catch (error) {
            acquiredLeaseReleaseError = error;
          }
        }
        const recoveryErrors = [recoveryMarkerReleaseError];
        if (acquisitionError) recoveryErrors.unshift(acquisitionError);
        if (acquiredLeaseReleaseError) recoveryErrors.push(acquiredLeaseReleaseError);
        throw createFinalizationLockError(
          'FINALIZATION_LOCK_FAILED',
          'finalization lock recovery cleanup failed',
          new AggregateError(recoveryErrors),
        );
      }
      if (acquisitionError) throw mapAcquisitionError(acquisitionError);
      return acquiredLease;
    },
  });
}
