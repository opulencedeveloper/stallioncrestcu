import net from "node:net";

// No test ever reaches the network (D48): every connection
// starts in fetch or in net.Socket.connect. One that isn't to this computer is stopped
// before its name is even looked up, and fails the test that tried it
// (vitest.setup.ts), also if the code under test swallowed the error.
const LOCAL = /^(localhost|127(\.\d{1,3}){3}|::1|\[::1\]|0\.0\.0\.0)$/i;
const tried: string[] = [];

type Connect = (this: net.Socket, ...args: unknown[]) => net.Socket;
const original = net.Socket.prototype.connect as unknown as Connect;

export function installNetworkGuard() {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const { hostname, port, protocol } = new URL(input instanceof Request ? input.url : String(input));
    if (!LOCAL.test(hostname)) {
      tried.push(`${hostname}:${port || (protocol === "https:" ? 443 : 80)}`);
      throw new TypeError(`A test tried to reach the network: ${hostname}`);
    }
    return originalFetch(input, init);
  };
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    const first = Array.isArray(args[0]) ? (args[0] as unknown[])[0] : args[0];
    const options = (typeof first === "object" && first !== null ? first : { port: first, host: args[1] }) as { host?: unknown; path?: unknown; port?: unknown };
    const host = typeof options.host === "string" ? options.host : "localhost";
    // https.request says path: null when it isn't a local socket file.
    if (typeof options.path !== "string" && !LOCAL.test(host)) {
      tried.push(`${host}:${String(options.port)}`);
      // A port nobody listens on, so the caller sees a refused connection.
      return original.call(this, { host: "127.0.0.1", port: 1 });
    }
    return original.apply(this, args);
  } as typeof net.Socket.prototype.connect;
}

// What was tried since the last look.
export const blockedConnections = () => tried.splice(0);
