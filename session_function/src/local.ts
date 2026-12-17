import { createServer, type IncomingMessage } from "node:http";
import { HttpRequest, InvocationContext } from "@azure/functions";
import { routes } from "./handlers.ts";

process.env.SESSION_STORAGE_CONNECTION_STRING ??= "UseDevelopmentStorage=true";
const port = Number(process.env.PORT ?? 7071);

const matchers = routes.map((route) => ({
  route,
  pattern: new RegExp(`^/api/${route.route.replace(/\{(\w+)\}/g, "(?<$1>[^/]+)")}$`),
}));

function match(method: string, pathname: string) {
  for (const { route, pattern } of matchers) {
    const found = pattern.exec(pathname);
    if (!found || !route.methods.some((allowed) => allowed === method)) continue;
    const params = Object.fromEntries(
      Object.entries(found.groups ?? {}).map(([name, value]) => [name, decodeURIComponent(value)]),
    );
    return { route, params };
  }
  return null;
}

async function readBody(message: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of message) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

createServer(async (message, reply) => {
  const url = new URL(message.url ?? "/", "http://localhost");
  const method = message.method ?? "GET";
  const found = match(method, url.pathname);
  if (!found) {
    reply.writeHead(404).end();
    return;
  }
  try {
    const body = await readBody(message);
    const headers = Object.fromEntries(
      Object.entries(message.headers).flatMap(([name, value]) =>
        value === undefined ? [] : [[name, Array.isArray(value) ? value.join(", ") : value]],
      ),
    );
    const request = new HttpRequest({
      method,
      url: url.href,
      headers,
      params: found.params,
      body: body ? { string: body } : undefined,
    });
    const response = await found.route.handler(request, new InvocationContext({ functionName: found.route.name }));
    const json = response.jsonBody === undefined ? undefined : JSON.stringify(response.jsonBody);
    reply.writeHead(response.status ?? 200, json === undefined ? {} : { "content-type": "application/json" }).end(json);
  } catch (error) {
    console.error(error);
    reply.writeHead(500).end();
  }
}).listen(port, "127.0.0.1", () => console.log(`Session API on http://127.0.0.1:${port}/api`));
