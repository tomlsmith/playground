import type { AnalysisResult, FormatResult, WorkbenchResult } from "./contracts";
import type { TomlVersion } from "./session";

export interface EngineRequest {
  id: number;
  operation: "analyze" | "format" | "analyzeAndFormat";
  source: string;
  version: TomlVersion;
}

export type EngineResult = AnalysisResult | FormatResult | WorkbenchResult;
export type EngineResponse =
  | { id: number; result: EngineResult }
  | { id: number; error: string };

// The browser transport is injectable without importing Worker into UI tests.
export interface EngineWorker {
  onmessage: ((event: MessageEvent<EngineResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(request: EngineRequest): void;
  terminate(): void;
}
