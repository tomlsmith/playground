import type { AnalysisResult, FormatResult, PlaygroundEngine, WorkbenchResult } from "./contracts";
import type { TomlVersion } from "./session";
import type { EngineRequest, EngineResult, EngineWorker } from "./worker-protocol";

interface PendingCall {
  resolve(result: EngineResult): void;
  reject(error: Error): void;
}

export class BrowserWasmEngine implements PlaygroundEngine {
  readonly #createWorker: () => EngineWorker;
  readonly #pending = new Map<number, PendingCall>();
  #worker: EngineWorker | null = null;
  #nextId = 0;

  constructor(createWorker: () => EngineWorker = createBrowserWorker) {
    this.#createWorker = createWorker;
  }

  analyze(source: string, version: TomlVersion): Promise<AnalysisResult> {
    return this.#call("analyze", source, version) as Promise<AnalysisResult>;
  }

  format(source: string, version: TomlVersion): Promise<FormatResult> {
    return this.#call("format", source, version) as Promise<FormatResult>;
  }

  analyzeAndFormat(source: string, version: TomlVersion): Promise<WorkbenchResult> {
    return this.#call("analyzeAndFormat", source, version) as Promise<WorkbenchResult>;
  }

  cancelPending(): void {
    if (this.#pending.size > 0) this.dispose();
  }

  // Reusable after disposal so React StrictMode can mount the same service again.
  dispose(): void {
    this.#reset(new DOMException("Operation superseded", "AbortError"));
  }

  #call(operation: EngineRequest["operation"], source: string, version: TomlVersion): Promise<EngineResult> {
    return new Promise((resolve, reject) => {
      try {
        const worker = this.#worker ?? this.#startWorker();
        const id = ++this.#nextId;
        this.#pending.set(id, { resolve, reject });
        worker.postMessage({ id, operation, source, version });
      } catch (error: unknown) {
        const failure = error instanceof Error ? error : new Error(String(error));
        this.#reset(failure);
        reject(failure);
      }
    });
  }

  #startWorker(): EngineWorker {
    const worker = this.#createWorker();
    this.#worker = worker;
    worker.onmessage = ({ data }) => {
      if (this.#worker !== worker) return;
      const call = this.#pending.get(data.id);
      if (call === undefined) return;
      if ("error" in data) {
        this.#reset(new Error(data.error));
      } else {
        this.#pending.delete(data.id);
        call.resolve(data.result);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      if (this.#worker === worker) this.#reset(new Error(event.message || "WebAssembly worker failed"));
    };
    worker.onmessageerror = () => {
      if (this.#worker === worker) this.#reset(new Error("Could not read WebAssembly worker response"));
    };
    return worker;
  }

  #reset(error: Error): void {
    const worker = this.#worker;
    this.#worker = null;
    if (worker !== null) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
    }
    for (const call of this.#pending.values()) call.reject(error);
    this.#pending.clear();
  }
}

function createBrowserWorker(): EngineWorker {
  return new Worker(new URL("./wasm-worker.ts", import.meta.url), { type: "module" });
}
