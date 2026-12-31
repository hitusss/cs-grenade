/// <reference types="@cloudflare/workers-types" />

import type { UserId } from "@cs-grenade/contracts/auth";

import { Array, Number, Option, pipe } from "effect";

const maxConnections = 30;
const maxQueuedBytes = 32 * 1024 * 1024;

interface Connection {
  upstream: Option.Option<WebSocket>;
}

export interface ConnectionSlot {
  readonly attach: (upstream: WebSocket) => void;
  readonly isQueueFull: () => boolean;
  readonly release: () => void;
}

const queuedBytesOf = ({ upstream }: Connection) =>
  Option.match(upstream, { onNone: () => 0, onSome: (socket) => socket.bufferedAmount });

export class ConnectionLimits {
  private readonly connectionsByUser = new globalThis.Map<UserId, globalThis.Set<Connection>>();

  reserve(userId: UserId): Option.Option<ConnectionSlot> {
    const connections = this.connectionsByUser.get(userId) ?? new globalThis.Set<Connection>();
    if (connections.size >= maxConnections) {
      return Option.none();
    }

    const connection: Connection = { upstream: Option.none() };
    connections.add(connection);
    this.connectionsByUser.set(userId, connections);

    return Option.some({
      attach: (upstream) => {
        connection.upstream = Option.some(upstream);
      },
      isQueueFull: () => {
        const queuedBytes = pipe(
          Array.fromIterable(connections),
          Array.map(queuedBytesOf),
          Number.sumAll,
        );

        return queuedBytes > maxQueuedBytes;
      },
      release: () => {
        const released = connections.delete(connection);
        if (released && connections.size === 0) {
          this.connectionsByUser.delete(userId);
        }
      },
    });
  }
}
