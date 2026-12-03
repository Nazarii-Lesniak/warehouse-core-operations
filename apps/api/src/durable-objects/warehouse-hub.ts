import { API_ERROR_CODES } from "@wco/shared";
import type { WorkerBindings } from "../env";

const DEFAULT_TICKET_TTL_SECONDS = 60;
const MAX_TICKET_TTL_SECONDS = 300;
const TICKET_KEY_PREFIX = "ticket:";

export interface WsTicketRecord {
  readonly organizationId: string;
  readonly warehouseId: string;
  readonly userId: string;
  readonly expiresAt: number;
}

export interface IssueWsTicketInput {
  readonly organizationId: string;
  readonly warehouseId: string;
  readonly userId: string;
  readonly ttlSeconds?: number;
}

export interface IssuedWsTicket {
  readonly ticket: string;
  readonly expiresAt: string;
}

export interface WarehouseHubOptions {
  readonly createWebSocketPair?: () => readonly [WebSocket, WebSocket];
  readonly createUpgradeResponse?: (clientSocket: WebSocket) => Response;
}

export interface WarehouseHubStub {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface WarehouseHubNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): WarehouseHubStub;
}

function generateTicketToken(): string {
  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  let token = "";
  for (const byte of randomBytes) {
    token += byte.toString(16).padStart(2, "0");
  }
  return token;
}

function jsonResponse(
  payload: unknown,
  status: number,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function defaultCreateWebSocketPair(): readonly [WebSocket, WebSocket] {
  if (typeof WebSocketPair === "undefined") {
    throw new Error("WebSocketPair is unavailable in this runtime");
  }
  const pair = new WebSocketPair();
  return [pair[0], pair[1]];
}

function defaultCreateUpgradeResponse(clientSocket: WebSocket): Response {
  const init: ResponseInit & { webSocket: WebSocket } = {
    status: 101,
    webSocket: clientSocket,
  };
  return new Response(null, init);
}

/**
 * Per-warehouse Cloudflare Durable Object using the Workers Hibernation WebSocket API.
 * Validates and consumes single-use short-lived tickets before accepting WebSocket upgrades.
 */
export class WarehouseHub {
  private readonly ctx: DurableObjectState;
  private readonly createWebSocketPairFn: () => readonly [WebSocket, WebSocket];
  private readonly createUpgradeResponseFn: (
    clientSocket: WebSocket,
  ) => Response;

  constructor(
    ctx: DurableObjectState,
    env: WorkerBindings,
    options?: WarehouseHubOptions,
  ) {
    this.ctx = ctx;
    void env;
    this.createWebSocketPairFn =
      options?.createWebSocketPair ?? defaultCreateWebSocketPair;
    this.createUpgradeResponseFn =
      options?.createUpgradeResponse ?? defaultCreateUpgradeResponse;
  }

  /**
   * Issues and persists a short-lived, single-use WebSocket connection ticket.
   */
  async issueTicket(input: IssueWsTicketInput): Promise<IssuedWsTicket> {
    const requestedTtl =
      typeof input.ttlSeconds === "number" && Number.isFinite(input.ttlSeconds)
        ? input.ttlSeconds
        : DEFAULT_TICKET_TTL_SECONDS;
    const clampedTtlSeconds = Math.min(
      Math.max(1, Math.floor(requestedTtl)),
      MAX_TICKET_TTL_SECONDS,
    );
    const expiresAtMs = Date.now() + clampedTtlSeconds * 1000;
    const ticket = generateTicketToken();

    const record: WsTicketRecord = {
      organizationId: input.organizationId,
      warehouseId: input.warehouseId,
      userId: input.userId,
      expiresAt: expiresAtMs,
    };

    await this.ctx.storage.put(`${TICKET_KEY_PREFIX}${ticket}`, record);

    return {
      ticket,
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
  }

  /**
   * Atomically validates and consumes a ticket so it can never be replayed.
   */
  async consumeTicket(ticket: string): Promise<WsTicketRecord | null> {
    if (!ticket) {
      return null;
    }

    return this.ctx.blockConcurrencyWhile(async () => {
      const storageKey = `${TICKET_KEY_PREFIX}${ticket}`;
      const record = await this.ctx.storage.get<WsTicketRecord>(storageKey);
      if (!record) {
        return null;
      }

      await this.ctx.storage.delete(storageKey);

      if (Date.now() > record.expiresAt) {
        return null;
      }

      return record;
    });
  }

  /**
   * Fans out a realtime event payload to all connected hibernatable WebSockets.
   */
  broadcast(event: unknown): number {
    const serialized =
      typeof event === "string" ? event : JSON.stringify(event);
    const sockets = this.ctx.getWebSockets();
    let deliveredCount = 0;

    for (const socket of sockets) {
      try {
        socket.send(serialized);
        deliveredCount += 1;
      } catch {
        // Closed or errored sockets are ignored during fan-out.
      }
    }

    return deliveredCount;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/internal/tickets") {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(
          {
            code: API_ERROR_CODES.VALIDATION_ERROR,
            message: "Invalid ticket issuance payload",
          },
          400,
        );
      }

      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse(
          {
            code: API_ERROR_CODES.VALIDATION_ERROR,
            message: "organizationId, warehouseId, and userId are required",
          },
          400,
        );
      }

      const candidate = body as Record<string, unknown>;
      if (
        typeof candidate.organizationId !== "string" ||
        typeof candidate.warehouseId !== "string" ||
        typeof candidate.userId !== "string"
      ) {
        return jsonResponse(
          {
            code: API_ERROR_CODES.VALIDATION_ERROR,
            message: "organizationId, warehouseId, and userId are required",
          },
          400,
        );
      }

      if (
        candidate.ttlSeconds !== undefined &&
        (typeof candidate.ttlSeconds !== "number" ||
          !Number.isFinite(candidate.ttlSeconds))
      ) {
        return jsonResponse(
          {
            code: API_ERROR_CODES.VALIDATION_ERROR,
            message: "ttlSeconds must be a finite number when provided",
          },
          400,
        );
      }

      const payload = candidate as {
        organizationId: string;
        warehouseId: string;
        userId: string;
        ttlSeconds?: number;
      };
      const issued = await this.issueTicket({
        organizationId: payload.organizationId,
        warehouseId: payload.warehouseId,
        userId: payload.userId,
        ttlSeconds: payload.ttlSeconds,
      });
      return jsonResponse(issued, 201);
    }

    if (request.method === "POST" && url.pathname === "/internal/broadcast") {
      let event: unknown;
      try {
        event = await request.json();
      } catch {
        return jsonResponse(
          {
            code: API_ERROR_CODES.VALIDATION_ERROR,
            message: "Invalid broadcast event payload",
          },
          400,
        );
      }
      const delivered = this.broadcast(event);
      return jsonResponse({ delivered }, 200);
    }

    const upgradeHeader = request.headers.get("upgrade");
    if (!upgradeHeader || upgradeHeader.toLowerCase() !== "websocket") {
      return jsonResponse(
        {
          code: API_ERROR_CODES.VALIDATION_ERROR,
          message: "WebSocket upgrade header required",
        },
        426,
      );
    }

    const ticket = url.searchParams.get("ticket")?.trim() ?? "";
    const ticketRecord = await this.consumeTicket(ticket);
    if (!ticketRecord) {
      return jsonResponse(
        {
          code: API_ERROR_CODES.INVALID_WS_TICKET,
          message: "Invalid, expired, or already consumed WebSocket ticket",
        },
        401,
      );
    }

    const [clientSocket, serverSocket] = this.createWebSocketPairFn();
    this.ctx.acceptWebSocket(serverSocket, [
      ticketRecord.organizationId,
      ticketRecord.warehouseId,
      ticketRecord.userId,
    ]);

    return this.createUpgradeResponseFn(clientSocket);
  }

  async webSocketMessage(
    socket: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    if (message === "ping") {
      socket.send("pong");
    }
  }

  async webSocketClose(
    socket: WebSocket,
    code: number,
    reason: string,
  ): Promise<void> {
    try {
      socket.close(code, reason);
    } catch {
      // Socket may already be closed.
    }
  }

  async webSocketError(socket: WebSocket): Promise<void> {
    try {
      socket.close(1011, "WebSocket error");
    } catch {
      // Socket may already be closed.
    }
  }
}

/**
 * In-memory DurableObjectNamespace backed by real `WarehouseHub` instances
 * for local Node development server (`dev-server.ts`) ticket issuance.
 */
export function createLocalWarehouseHubNamespace(
  env: Omit<WorkerBindings, "WAREHOUSE_HUB">,
): WarehouseHubNamespace {
  const instances = new Map<string, WarehouseHub>();

  const namespace: WarehouseHubNamespace = {
    idFromName(name: string): DurableObjectId {
      return {
        toString: () => name,
        equals: (other: DurableObjectId) => other.toString() === name,
        name,
      } as DurableObjectId;
    },
    get(id: DurableObjectId): WarehouseHubStub {
      const key = id.toString();
      let instance = instances.get(key);
      if (!instance) {
        const storageMap = new Map<string, unknown>();
        const state = {
          id,
          storage: {
            get: async <T = unknown>(storageKey: string) =>
              storageMap.get(storageKey) as T | undefined,
            put: async <T>(storageKey: string, value: T) => {
              storageMap.set(storageKey, value);
            },
            delete: async (storageKey: string) =>
              storageMap.delete(storageKey),
          } as unknown as DurableObjectStorage,
          blockConcurrencyWhile: async <T>(callback: () => Promise<T>) =>
            callback(),
          acceptWebSocket: () => {},
          getWebSockets: () => [],
          waitUntil: () => {},
        } as unknown as DurableObjectState;

        instance = new WarehouseHub(state, {
          ...env,
          WAREHOUSE_HUB: namespace as unknown as DurableObjectNamespace,
        });
        instances.set(key, instance);
      }

      return {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const request =
            input instanceof Request ? input : new Request(input, init);
          return instance.fetch(request);
        },
      };
    },
  };

  return namespace;
}
