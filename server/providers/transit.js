import { createTransitService } from '../../src/sources/transitService.js';
import { installTransitCircuit } from './transit-circuit.js';
export { fetchTransitFeed } from '../../src/sources/transitService.js';

/** Connect the reusable transit request service to development and preview. */
export function transitProxy(options = {}) {
  const service = createTransitService(options);
  // The circuit layer caps each feed request at 9 s and parks a failing
  // feed in cooldown, answering 200 + available:false instead of letting
  // every poll wait on (and log) a dead operator's 504. It was written for
  // this service but never installed; healthy responses pass through
  // untouched, and 5xx cooldowns still honor the service's Retry-After.
  const handleWithCircuit = installTransitCircuit(service);
  function install(server) {
    server.middlewares.use('/api/transit', handleWithCircuit);
    server.httpServer?.once('close', service.close);
  }
  return {
    name: 'transit-proxy',
    closeBundle: service.close,
    configureServer: install,
    configurePreviewServer: install,
  };
}
