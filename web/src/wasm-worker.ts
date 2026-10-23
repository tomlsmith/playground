import init, {
  analyze_and_format_toml,
  analyze_toml,
  format_toml,
} from "./generated/tomlsmith_playground.js";
import type { EngineRequest, EngineResponse, EngineResult } from "./worker-protocol";

let ready: Promise<unknown> | undefined;

self.addEventListener("message", async (event: MessageEvent<EngineRequest>) => {
  const { id, operation, source, version } = event.data;
  let response: EngineResponse;
  try {
    await (ready ??= init());
    let result: EngineResult;
    switch (operation) {
      case "analyze": result = analyze_toml(source, version); break;
      case "format": result = format_toml(source, version); break;
      case "analyzeAndFormat": result = analyze_and_format_toml(source, version); break;
    }
    response = { id, result };
  } catch (error: unknown) {
    // The host terminates this worker on failure, discarding trapped WASM state.
    response = { id, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
});
