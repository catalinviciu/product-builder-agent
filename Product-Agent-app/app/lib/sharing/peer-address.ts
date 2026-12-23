import http, { type IncomingMessage } from "http";
import https from "https";

export const PEER_ADDRESS_HEADER = "x-pa-peer-address";

const PATCHED = Symbol.for("product-agent.peer-address");

/** Marks every incoming request with the address of the computer that sent it. */
export function stampPeerAddress(): void {
  for (const Server of [http.Server, https.Server]) {
    const proto = Server.prototype as unknown as {
      emit: (event: string, ...args: unknown[]) => boolean;
      [PATCHED]?: boolean;
    };
    if (proto[PATCHED]) continue;
    const emit = proto.emit;
    proto.emit = function (event, ...args) {
      if (event === "request") {
        const req = args[0] as IncomingMessage;
        req.headers[PEER_ADDRESS_HEADER] = req.socket.remoteAddress ?? "";
      }
      return emit.call(this, event, ...args);
    };
    proto[PATCHED] = true;
  }
}
