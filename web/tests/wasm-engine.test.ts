import { describe, expect, it, vi } from "vitest";
import { BrowserWasmEngine } from "../src/wasm-engine";
import type { EngineRequest, EngineResponse, EngineWorker } from "../src/worker-protocol";

class FakeWorker implements EngineWorker {
  onmessage: ((event: MessageEvent<EngineResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: ((event: MessageEvent) => void) | null = null;
  postMessage = vi.fn<(request: EngineRequest) => void>();
  terminate = vi.fn();
  respond(response: EngineResponse) {
    this.onmessage?.({ data: response } as MessageEvent<EngineResponse>);
  }
}
function harness() {
  const workers: FakeWorker[] = [];
  const engine = new BrowserWasmEngine(() => {
    const worker = new FakeWorker();
    workers.push(worker);
    return worker;
  });
  return { engine, workers };
}
describe("BrowserWasmEngine worker transport", () => {
  it("sends combined work to the worker and reuses a healthy worker", async () => {
    const { engine, workers } = harness();
    const pending = engine.analyzeAndFormat("answer=42\n", "1.0");
    const worker = workers[0]!;
    const request = worker.postMessage.mock.calls[0]![0];
    expect(request).toMatchObject({ operation: "analyzeAndFormat", source: "answer=42\n", version: "1.0" });
    const result = { analysis: { valid: true }, format: { status: "changed" }, formatted_analysis: null };
    worker.respond({ id: request.id, result } as EngineResponse);
    await expect(pending).resolves.toEqual(result);
    const next = engine.format("a = 1\n", "1.1");
    expect(workers).toHaveLength(1);
    worker.respond({ id: worker.postMessage.mock.calls[1]![0].id, result: { status: "unchanged" } } as EngineResponse);
    await expect(next).resolves.toMatchObject({ status: "unchanged" });
  });
  it("terminates stale work and ignores its late response", async () => {
    const { engine, workers } = harness();
    const stale = engine.analyze("old=1", "1.1");
    const rejected = expect(stale).rejects.toMatchObject({ name: "AbortError" });
    const old = workers[0]!;
    const id = old.postMessage.mock.calls[0]![0].id;
    const lateMessage = old.onmessage;
    engine.cancelPending();
    await rejected;
    expect(old.terminate).toHaveBeenCalledOnce();
    const fresh = engine.analyze("fresh=1", "1.1");
    const current = workers[1]!;
    let settled = false;
    void fresh.then(() => { settled = true; });
    lateMessage?.({ data: { id, result: { valid: false } } } as MessageEvent<EngineResponse>);
    await Promise.resolve();
    expect(settled).toBe(false);
    current.respond({ id: current.postMessage.mock.calls[0]![0].id, result: { valid: true } } as EngineResponse);
    await expect(fresh).resolves.toMatchObject({ valid: true });
  });
  it.each(["operation", "crash", "message"])("recreates the worker after a %s failure", async (failure) => {
    const { engine, workers } = harness();
    const pending = engine.analyze("a=1", "1.1");
    const rejected = expect(pending).rejects.toThrow();
    const worker = workers[0]!;
    if (failure === "operation") worker.respond({ id: worker.postMessage.mock.calls[0]![0].id, error: "unreachable executed" });
    else if (failure === "crash") worker.onerror?.({ message: "worker crashed", preventDefault() {} } as ErrorEvent);
    else worker.onmessageerror?.({} as MessageEvent);
    await rejected;
    expect(worker.terminate).toHaveBeenCalledOnce();
    const next = engine.format("a=1", "1.1");
    expect(workers).toHaveLength(2);
    const current = workers[1]!;
    current.respond({ id: current.postMessage.mock.calls[0]![0].id, result: { status: "changed" } } as EngineResponse);
    await expect(next).resolves.toMatchObject({ status: "changed" });
    engine.dispose();
    expect(current.terminate).toHaveBeenCalledOnce();
  });
  it("retries after worker creation fails", async () => {
    const worker = new FakeWorker();
    const factory = vi.fn().mockImplementationOnce(() => { throw new Error("blocked worker"); }).mockReturnValue(worker);
    const engine = new BrowserWasmEngine(factory);
    await expect(engine.analyze("a=1", "1.1")).rejects.toThrow("blocked worker");
    const retry = engine.analyze("a=1", "1.1");
    worker.respond({ id: worker.postMessage.mock.calls[0]![0].id, result: { valid: true } } as EngineResponse);
    await expect(retry).resolves.toMatchObject({ valid: true });
  });
});
