import { buildApp } from "./app.js";

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const host = process.env.HOST ?? "0.0.0.0";

const app = buildApp({
  logger: true
});

try {
  await app.listen({
    host,
    port
  });
} catch (error) {
  app.log.error(error, "Failed to start API server");
  process.exit(1);
}
