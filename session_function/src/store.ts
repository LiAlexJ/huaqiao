import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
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

const TableName = process.env.SESSIONS_TABLE ?? "sessions";
const db = DynamoDBDocumentClient.from(new DynamoDBClient());

export async function insertSession(record: SessionRecord): Promise<void> {
  const { sessionId, inviteToken } = record;
  await db.send(new PutCommand({ TableName, Item: sessionItem(record) }));
  await db.send(new PutCommand({ TableName, Item: { id: inviteId(inviteToken), sessionId, ttl: ttl(record) } }));
}

export async function findSession(sessionId: string): Promise<SessionRecord | null> {
  const key = { id: sessionItemId(sessionId) };
  const { Item } = await db.send(new GetCommand({ TableName, Key: key, ConsistentRead: true }));
  return (Item as SessionRecord | undefined) ?? null;
}

export async function findInvite(inviteToken: string): Promise<string | null> {
  const key = { id: inviteId(inviteToken) };
  const { Item } = await db.send(new GetCommand({ TableName, Key: key, ConsistentRead: true }));
  return (Item?.sessionId as string | undefined) ?? null;
}

export async function saveJoined(record: SessionRecord): Promise<boolean> {
  return applied(
    db.send(
      new PutCommand({
        TableName,
        Item: sessionItem(record),
        ConditionExpression: "#status = :waiting",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: { ":waiting": "waiting" },
      }),
    ),
  );
}

export async function markEnded(sessionId: string): Promise<void> {
  await applied(
    db.send(
      new UpdateCommand({
        TableName,
        Key: { id: sessionItemId(sessionId) },
        UpdateExpression: "SET #status = :ended",
        ConditionExpression: "attribute_exists(id)",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: { ":ended": "ended" },
      }),
    ),
  );
}

async function applied(write: Promise<unknown>): Promise<boolean> {
  try {
    await write;
    return true;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) return false;
    throw error;
  }
}

function sessionItem(record: SessionRecord) {
  return { ...record, id: sessionItemId(record.sessionId), ttl: ttl(record) };
}

function sessionItemId(sessionId: string): string {
  return `session#${sessionId}`;
}

function inviteId(inviteToken: string): string {
  return `invite#${inviteToken}`;
}

function ttl(record: SessionRecord): number {
  return Math.ceil(Date.parse(record.expiresAt) / 1000);
}
