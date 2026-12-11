import type { ClockDto, NoticeDto } from "@vr/core";
import { ApiError, errorEnvelope } from "./api";
import { createSseParser } from "./sse";

/** `speed`/`epoch` are present when the server sends them (it always does since M4 PR 2). */
export type LiveStreamEvent =
  | { type: "notice"; notice: NoticeDto }
  | { type: "heartbeat"; now: string; speed?: number; epoch?: string }
  | { type: "clock"; clock: ClockDto };

function toEvent(name: string, raw: string): LiveStreamEvent | null {
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (name === "notice")
    return typeof o.id === "string"
      ? { type: "notice", notice: v as NoticeDto }
      : null;
  if (name === "heartbeat") {
    if (typeof o.now !== "string") return null;
    const ev: LiveStreamEvent = { type: "heartbeat", now: o.now };
    if (typeof o.speed === "number") ev.speed = o.speed;
    if (typeof o.epoch === "string") ev.epoch = o.epoch;
    return ev;
  }
  if (name === "clock") {
    const ok =
      typeof o.now === "string" &&
      typeof o.demo === "boolean" &&
      typeof o.speed === "number" &&
      typeof o.epoch === "string";
    return ok
      ? {
          type: "clock",
          clock: {
            now: o.now as string,
            demo: o.demo as boolean,
            speed: o.speed as number,
            epoch: o.epoch as string,
          },
        }
      : null;
  }
  return null;
}

/**
 * GET {baseUrl}/live/stream. Yields notices, clock events and heartbeats; completes when the
 * body ends or `signal` aborts (the caller reconnects). Throws ApiError when
 * the connection cannot be made or the server answers non-2xx.
 */
export async function* streamLive(
  baseUrl: string,
  opts: { fetchImpl: typeof fetch; signal?: AbortSignal },
): AsyncGenerator<LiveStreamEvent> {
  const { fetchImpl, signal } = opts;
  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/live/stream`, {
      headers: { accept: "text/event-stream" },
      signal,
    });
  } catch {
    if (signal?.aborted) return;
    throw new ApiError(0, "NETWORK", "Network request failed");
  }

  if (res.status < 200 || res.status >= 300) {
    let envelope: ReturnType<typeof errorEnvelope> = null;
    try {
      envelope = errorEnvelope(JSON.parse(await res.text()));
    } catch {
      // not JSON
    }
    if (!envelope)
      throw new ApiError(
        res.status,
        "BAD_RESPONSE",
        `Unexpected response (HTTP ${res.status})`,
      );
    throw new ApiError(
      res.status,
      envelope.code,
      envelope.message,
      envelope.candidates,
    );
  }
  if (!res.body)
    throw new ApiError(res.status, "BAD_RESPONSE", "Response had no body");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser();
  try {
    for (;;) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch {
        return; // dropped or aborted: the caller reconnects
      }
      if (chunk.done) return;
      for (const m of parser.feed(
        decoder.decode(chunk.value, { stream: true }),
      )) {
        const ev = toEvent(m.event, m.data);
        if (ev) yield ev;
      }
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

const BACKOFF_MS = [1000, 2000, 5000] as const;

/** Reconnect delay for the (0-based) attempt: 1s, 2s, 5s, then 10s forever. */
export function nextBackoffMs(attempt: number): number {
  return BACKOFF_MS[Math.max(0, Math.floor(attempt))] ?? 10_000;
}
