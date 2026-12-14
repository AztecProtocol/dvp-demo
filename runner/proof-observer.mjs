import {
  addLogDataHandler,
  createLogger,
  getLogLevel,
  setLogLevel,
} from '@aztec-labs/foundation/log';

export function createProofObserver(name) {
  const base = createLogger('pxe:prover', { actor: name });
  let report;
  const appLogger = createLogger('simulator:private_execution');
  addLogDataHandler((event) => {
    if (
      event?.eventName === 'circuit-witness-generation' &&
      event.appCircuitName
    )
      report?.witness(event.appCircuitName, event.duration, 'app');
    return event;
  });
  const logger = {
    ...base,
    debug(message, event) {
      if (event?.eventName === 'circuit-witness-generation')
        report?.witness(event.circuitName, event.duration, 'kernel');
      else if (message.startsWith('Generating witness for '))
        report?.running(message.slice('Generating witness for '.length));
      base.debug(message, event);
    },
    info(message, event) {
      if (message === 'Generating ClientIVC proof...') report?.proving();
      base.info(message, event);
    },
  };
  return {
    logger,
    async observe(prove, update) {
      const circuits = [];
      const previousLevel = getLogLevel();
      const enableAppEvents = !appLogger.isLevelEnabled('debug');
      report = {
        running(activeKernel) {
          update('Generating kernel witnesses', {
            circuits: circuits.slice(),
            activeKernel,
          });
        },
        witness(name, ms, kind) {
          circuits.push({ name, ms, kind });
          update(
            kind === 'app'
              ? 'Executing private functions'
              : 'Generating kernel witnesses',
            { circuits: circuits.slice() },
          );
        },
        proving() {
          update('Generating ClientIVC proof', { circuits: circuits.slice() });
        },
      };
      try {
        if (enableAppEvents)
          setLogLevel(previousLevel + ';debug:^simulator:private_execution$');
        update('Executing private functions', { circuits: [] });
        const result = await prove();
        const timing = result.stats?.timings;
        update('Verifying', {
          circuits:
            timing?.perFunction && circuits.length !== timing.perFunction.length
              ? timing.perFunction.map(({ functionName, time }) => ({
                  name: functionName,
                  ms: time,
                }))
              : circuits.slice(),
          provingMs: timing?.proving,
        });
        return result;
      } finally {
        report = undefined;
        if (enableAppEvents) setLogLevel(previousLevel);
      }
    },
  };
}
