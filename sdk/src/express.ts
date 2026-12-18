import { PulseClient, type PulseConfig } from "./index.js";

export type { PulseConfig, MonitorConfig } from "./index.js";
export { PulseClient, Monitor } from "./index.js";

/**
 * Express/Connect middleware for Pulse monitoring.
 * Accepts either a `PulseConfig` / `MonitorConfig` (with `apiKey` and optional `endpoint`)
 * or an existing `PulseClient` / `Monitor` instance.
 */
export function expressPulseMiddleware(configOrClient: PulseConfig | PulseClient) {
  const client = configOrClient instanceof PulseClient ? configOrClient : new PulseClient(configOrClient);
  return client.middleware();
}
