import { odata, RestError, TableClient } from "@azure/data-tables";
import type { Lang, SessionStatus } from "./contract.ts";

export interface SessionRecord {
  sessionId: string;
  inviteToken: string;
  status: SessionStatus;
  hostName: string;
  hostLang: Lang;
  hostKeyHash: string;
  guestName?: string;
  guestLang?: Lang;
  guestKeyHash?: string;
  expiresAt: string;
}

type SessionFields = Omit<SessionRecord, "sessionId">;

interface InviteFields {
  sessionId: string;
  expiresAt: string;
}

const TABLE = "sessions";
const SESSION_ROW = "session";
const INVITE_ROW = "invite";

let client: Promise<TableClient> | undefined;

function table(): Promise<TableClient> {
  client ??= connect().catch((error: unknown) => {
    client = undefined;
    throw error;
  });
  return client;
}

async function connect(): Promise<TableClient> {
  const connection = process.env.SESSION_STORAGE_CONNECTION_STRING;
  if (!connection) throw new Error("SESSION_STORAGE_CONNECTION_STRING is not set");
  const tableClient = TableClient.fromConnectionString(connection, TABLE, {
    allowInsecureConnection: connection.includes("UseDevelopmentStorage=true"),
  });
  await tableClient.createTable();
  return tableClient;
}

function isStatus(error: unknown, ...codes: number[]): boolean {
  return error instanceof RestError && error.statusCode !== undefined && codes.includes(error.statusCode);
}

function defined<T extends object>(fields: T): T {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;
}

export async function insertSession(record: SessionRecord): Promise<void> {
  const tableClient = await table();
  const { sessionId, ...fields } = record;
  await tableClient.createEntity<SessionFields>({ partitionKey: sessionId, rowKey: SESSION_ROW, ...defined(fields) });
  await tableClient.createEntity<InviteFields>({
    partitionKey: record.inviteToken,
    rowKey: INVITE_ROW,
    sessionId,
    expiresAt: record.expiresAt,
  });
}

export async function findSession(sessionId: string): Promise<{ record: SessionRecord; etag: string } | null> {
  const tableClient = await table();
  try {
    const entity = await tableClient.getEntity<SessionFields>(sessionId, SESSION_ROW);
    return {
      etag: entity.etag,
      record: {
        sessionId,
        inviteToken: entity.inviteToken,
        status: entity.status,
        hostName: entity.hostName,
        hostLang: entity.hostLang,
        hostKeyHash: entity.hostKeyHash,
        guestName: entity.guestName,
        guestLang: entity.guestLang,
        guestKeyHash: entity.guestKeyHash,
        expiresAt: entity.expiresAt,
      },
    };
  } catch (error) {
    if (isStatus(error, 404)) return null;
    throw error;
  }
}

export async function findInvite(inviteToken: string): Promise<string | null> {
  const tableClient = await table();
  try {
    const entity = await tableClient.getEntity<InviteFields>(inviteToken, INVITE_ROW);
    return entity.sessionId;
  } catch (error) {
    if (isStatus(error, 404)) return null;
    throw error;
  }
}

export async function replaceSession(record: SessionRecord, etag: string): Promise<boolean> {
  const tableClient = await table();
  const { sessionId, ...fields } = record;
  try {
    await tableClient.updateEntity<SessionFields>(
      { partitionKey: sessionId, rowKey: SESSION_ROW, ...defined(fields) },
      "Replace",
      { etag },
    );
    return true;
  } catch (error) {
    if (isStatus(error, 404, 412)) return false;
    throw error;
  }
}

export async function markEnded(sessionId: string): Promise<void> {
  const tableClient = await table();
  try {
    await tableClient.updateEntity({ partitionKey: sessionId, rowKey: SESSION_ROW, status: "ended" }, "Merge");
  } catch (error) {
    if (!isStatus(error, 404)) throw error;
  }
}

export async function deleteExpired(limit: number): Promise<number> {
  const tableClient = await table();
  const now = new Date().toISOString();
  let deleted = 0;
  for await (const entity of tableClient.listEntities({ queryOptions: { filter: odata`expiresAt lt ${now}` } })) {
    if (!entity.partitionKey || !entity.rowKey) continue;
    try {
      await tableClient.deleteEntity(entity.partitionKey, entity.rowKey);
    } catch (error) {
      if (!isStatus(error, 404)) throw error;
    }
    if (++deleted >= limit) break;
  }
  return deleted;
}
