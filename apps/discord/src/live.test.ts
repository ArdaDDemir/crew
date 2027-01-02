import { expect, test } from "bun:test";
import { startDiscordGateway } from "./live";

test("a heartbeat interval that makes no sense does not flood the gateway", async () => {
  const heard: number[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    fetch: (req, self) => (self.upgrade(req) ? undefined : new Response(null, { status: 400 })),
    websocket: {
      open: (ws) => void ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 0 } })),
      message: (_ws, text) => void heard.push(JSON.parse(String(text)).op),
    },
  });
  const fetchFn = (async () => Response.json({ url: `ws://127.0.0.1:${server.port}` })) as unknown as typeof fetch;
  void startDiscordGateway({ token: "sample", onMessage: async () => {}, fetchFn });
  await Bun.sleep(300);
  server.stop(true);
  expect(heard).toEqual([2]); // it said who it is, and nothing more
});
