import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { Env } from './config/env.js';
import type { DatabaseConnection } from './db/client.js';
import { registerAdminRoutes } from './modules/admin.js';
import { registerAiRoutes } from './modules/ai.js';
import { registerAuthRoutes } from './modules/auth.js';
import { registerCatalogRoutes } from './modules/catalog.js';
import { registerChurchRoutes } from './modules/churches.js';
import { registerOccurrenceRoutes } from './modules/occurrences.js';
import { registerSyncRoutes } from './modules/sync.js';
import { AppError } from './utils/authz.js';

export async function buildApp(conn: DatabaseConnection, env: Env): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.NODE_ENV === 'production' ? 'info' : 'debug',
            redact: [
              'req.headers.authorization',
              'body.password',
              'body.newPassword',
              'body.refreshToken',
              'body.token',
            ],
          },
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false, // Swagger UI assets
  });

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // curl / mobile apps / same-origin
      if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
        return cb(null, true);
      }
      return cb(new Error('Origem não autorizada pelo CORS'), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  if (env.NODE_ENV === 'test') {
    // Testes automatizados exercitam muitas chamadas de autenticação em sequência.
    app.addHook('onRoute', (routeOptions) => {
      routeOptions.config = { ...(routeOptions.config ?? {}), rateLimit: false };
    });
  }

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_TIME_WINDOW_MS,
  });

  await app.register(jwt, {
    secret: env.JWT_SECRET,
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'SOS Igreja API',
        description:
          'API REST offline-first para suporte técnico de igrejas, diagnósticos guiados, isolamento multi-igreja e sincronização idempotente.',
        version: '1.0.0',
      },
      servers: [{ url: `http://localhost:${env.PORT}`, description: 'Local' }],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
  });

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
      return reply.code(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dados inválidos na requisição.',
          details: err.flatten(),
        },
      });
    }
    const fastifyErr = err as { statusCode?: number; code?: string; message?: string };
    if (fastifyErr.statusCode && fastifyErr.statusCode < 500) {
      return reply.code(fastifyErr.statusCode).send({
        error: {
          code: fastifyErr.code ?? 'BAD_REQUEST',
          message: fastifyErr.message ?? 'Requisição inválida.',
        },
      });
    }

    app.log.error(err);
    return reply.code(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Erro interno no servidor. Tente novamente em instantes.',
      },
    });
  });

  app.get('/health', {
    schema: { tags: ['Saúde'], summary: 'Verificar disponibilidade da API e do banco de dados' },
  }, async (_request, reply) => {
    try {
      const dbOk = await conn.ping();
      return {
        status: dbOk ? 'ok' : 'degraded',
        service: 'sos-igreja-api',
        version: '1.0.0',
        database: { connected: dbOk, driver: conn.driver },
        timestamp: new Date().toISOString(),
      };
    } catch {
      return reply.code(503).send({
        status: 'error',
        service: 'sos-igreja-api',
        database: { connected: false },
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Keep-alive leve para monitores externos (cron-job.org, UptimeRobot, GitHub Actions).
  // Não consulta o banco, para que o Neon possa hibernar e não gastar as horas gratuitas de compute.
  app.route({
    method: ['GET', 'HEAD'],
    url: '/ping',
    schema: { tags: ['Saúde'], summary: 'Keep-alive leve da API (sem consultar o banco de dados)' },
    handler: async (_request, reply) => {
      reply.header('Cache-Control', 'no-store');
      return { ok: true, service: 'sos-igreja-api', timestamp: new Date().toISOString() };
    },
  });

  registerAuthRoutes(app, conn, env);
  registerChurchRoutes(app, conn);
  registerCatalogRoutes(app, conn);
  registerOccurrenceRoutes(app, conn, env);
  registerSyncRoutes(app, conn, env);
  registerAdminRoutes(app, conn);
  registerAiRoutes(app, conn, env);

  return app;
}
