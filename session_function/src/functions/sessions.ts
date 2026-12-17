import { app } from "@azure/functions";
import { routes } from "../handlers.ts";

for (const { name, methods, route, handler } of routes) {
  app.http(name, { methods, route, authLevel: "anonymous", handler });
}
