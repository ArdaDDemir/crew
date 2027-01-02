/**
 * Windows closes the network of one program only for an administrator. So a command gets a proxy that says no
 * (ADR-0087). npm, Git, curl, pip, Bun, and Node ask it. A program that does not want to can go around it.
 */
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";

const NO = "HTTP/1.1 403 The network is off for this command\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";

export async function networkOff(): Promise<{ env: Record<string, string>; wanted: () => boolean; close: () => void }> {
  let wanted = false;
  const server = createServer((socket) => {
    wanted = true;
    socket.on("error", () => {});
    socket.once("data", () => socket.end(NO));
  });
  await new Promise<void>((ready, failed) => server.once("error", failed).listen(0, "127.0.0.1", ready));
  const proxy = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    env: {
      HTTP_PROXY: proxy,
      HTTPS_PROXY: proxy,
      ALL_PROXY: proxy,
      NO_PROXY: "localhost,127.0.0.1,::1", // tests start servers of their own
      NODE_USE_ENV_PROXY: "1",
    },
    wanted: () => wanted,
    close: () => void server.close(),
  };
}
