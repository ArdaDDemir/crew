import { watchPayload, type Host } from "./host";
import { messageOf } from "./http";
import type { Viewer } from "./humans";

/** Server-sent events: one line whenever posted counts or the roster change. */
export function watchStream(host: Host, req: Request, me: Viewer): Response {
  const encoder = new TextEncoder();
  let last = "";
  let timer: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream({
    start(controller) {
      const send = () => {
        const payload = JSON.stringify(watchPayload(host, me));
        if (payload === last) return;
        last = payload;
        controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
      };
      send();
      timer = setInterval(() => {
        try {
          send();
        } catch {
          clearInterval(timer);
        }
      }, 1000);
      req.signal.addEventListener("abort", () => {
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    },
  });
}

/** Newline-delimited JSON for one turn. Pings keep a silent tool phase from timing out. */
export function ndjsonStream(
  write: (push: (row: unknown) => void) => Promise<void>,
  pingMs = 5000,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const pushIfOpen = (row: unknown) => {
        const line = encoder.encode(`${JSON.stringify(row)}\n`);
        try {
          controller.enqueue(line);
        } catch {
          /* the reader is gone */
        }
      };
      const timer = pingMs > 0 ? setInterval(() => pushIfOpen({ type: "ping" }), pingMs) : undefined;
      try {
        // the window may close during a turn; the turn still has to finish and reach the log
        await write(pushIfOpen);
      } catch (err) {
        pushIfOpen({ type: "error", message: messageOf(err) });
      } finally {
        clearInterval(timer);
      }
      try {
        controller.close();
      } catch {
        /* the reader is gone */
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
