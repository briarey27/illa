import fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";

export function buildApp(options: FastifyServerOptions = {}): FastifyInstance {
  const app = fastify(options);

  app.get("/health", async () => ({
    service: "illa-api",
    status: "ok"
  }));

  return app;
}
