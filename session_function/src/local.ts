import { createServer } from "node:http";
import { CreateTableCommand, DynamoDBClient, ResourceInUseException } from "@aws-sdk/client-dynamodb";

process.env.AWS_ENDPOINT_URL_DYNAMODB ??= "http://127.0.0.1:4567";
process.env.AWS_REGION = "local";
process.env.AWS_ACCESS_KEY_ID = "local";
process.env.AWS_SECRET_ACCESS_KEY = "local";

const { handler } = await import("./handlers.ts");
const port = Number(process.env.PORT ?? 7071);

try {
  await new DynamoDBClient({ maxAttempts: 10 }).send(
    new CreateTableCommand({
      TableName: "sessions",
      AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
      KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
      BillingMode: "PAY_PER_REQUEST",
    }),
  );
} catch (error) {
  if (!(error instanceof ResourceInUseException)) throw error;
}

createServer(async (message, reply) => {
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of message) chunks.push(chunk as Buffer);
    const { statusCode, headers, body } = await handler({
      rawPath: new URL(message.url ?? "/", "http://localhost").pathname,
      headers: message.headers as Record<string, string | undefined>,
      body: Buffer.concat(chunks).toString("utf8"),
      requestContext: { http: { method: message.method ?? "GET" } },
    });
    reply.writeHead(statusCode, headers).end(body);
  } catch (error) {
    console.error(error);
    reply.writeHead(500).end();
  }
}).listen(port, "127.0.0.1", () => console.log(`Session API on http://127.0.0.1:${port}/api`));
