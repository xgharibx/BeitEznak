import crypto from 'node:crypto';
import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { ZodType } from 'zod';
import type { VaultCrypto } from '../vault/crypto.js';

export const VEIL_SESSION_COOKIE_NAME = 'veil_session';

export interface RequestActor {
  role: 'buyer' | 'broker' | 'developer' | 'ops';
  actorId: string;
  source: 'signed_cookie' | 'demo_header';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      veilActor?: RequestActor;
      rawBody?: Buffer;
    }
  }
}

export function createHelmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });
}

export function timingSafeCompareSecret(provided: string, expected: string): boolean {
  const providedBuf = Buffer.from(provided, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedHash = crypto.createHash('sha256').update(providedBuf).digest();
  const expectedHash = crypto.createHash('sha256').update(expectedBuf).digest();
  const hashMatches = crypto.timingSafeEqual(providedHash, expectedHash);
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return hashMatches && crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export function requireAuthenticated(req: Request, res: Response, next: NextFunction): void {
  if (!req.veilActor) {
    res.status(401).json({
      error: 'Authentication required. Please sign in to BeitEznak.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: Array<RequestActor['role']>): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.veilActor) {
      res.status(401).json({
        error: 'Authentication required. Please sign in to BeitEznak.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (!allowedRoles.includes(req.veilActor.role)) {
      res.status(403).json({
        error: 'Forbidden. Your account role does not have permission for this action.',
        code: 'FORBIDDEN_ROLE',
      });
      return;
    }
    next();
  };
}

export function createRequireOpsAdmin(configuredAdminKey?: string): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    // 1. Allow authenticated Ops session (signed httpOnly cookie)
    if (req.veilActor?.role === 'ops') {
      next();
      return;
    }

    // 2. Allow machine-to-machine / strict X-Ops-Admin-Key header
    const providedKey = req.header('X-Ops-Admin-Key')?.trim();
    if (providedKey) {
      const expectedKey = (configuredAdminKey ?? process.env.VEIL_OPS_ADMIN_KEY)?.trim();
      if (expectedKey && timingSafeCompareSecret(providedKey, expectedKey)) {
        req.veilActor = {
          role: 'ops',
          actorId: 'OPS-ADMIN-KEY',
          source: 'signed_cookie',
        };
        next();
        return;
      }
      res.status(403).json({
        error: 'Forbidden. Invalid Ops admin credentials.',
        code: 'OPS_AUTH_FORBIDDEN',
      });
      return;
    }

    // 3. Reject non-ops signed-in actors with 403, unauthenticated visitors with 401
    if (req.veilActor) {
      res.status(403).json({
        error: 'Forbidden. Compliance Vault access is restricted to Ops officers.',
        code: 'OPS_AUTH_FORBIDDEN',
      });
      return;
    }

    res.status(401).json({
      error: 'Ops admin authentication required. Sign in as Compliance Officer or provide X-Ops-Admin-Key header.',
      code: 'OPS_AUTH_REQUIRED',
    });
  };
}

export const requireOpsAdmin: RequestHandler = createRequireOpsAdmin();

export function createApiRateLimiter(maxPerWindow = 400): RequestHandler {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: maxPerWindow,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many requests. Please slow down and try again shortly.',
      code: 'RATE_LIMIT_EXCEEDED',
    },
  });
}

export function createActorMiddleware(vaultCrypto: VaultCrypto): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const cookieToken = req.cookies?.[VEIL_SESSION_COOKIE_NAME];
    if (typeof cookieToken === 'string' && cookieToken.length > 0) {
      const verified = vaultCrypto.verifySessionToken(cookieToken);
      if (verified) {
        req.veilActor = {
          role: verified.role,
          actorId: verified.actorId,
          source: 'signed_cookie',
        };
        next();
        return;
      }
    }

    // Header demo persona switch strictly allowed ONLY outside production
    if (process.env.NODE_ENV !== 'production') {
      const demoHeader = req.header('X-Demo-Actor');
      if (demoHeader) {
        const [rolePart, actorIdPart] = demoHeader.split(':');
        if (
          (rolePart === 'buyer' ||
            rolePart === 'broker' ||
            rolePart === 'developer' ||
            rolePart === 'ops') &&
          actorIdPart &&
          /^[A-Za-z0-9_-]{2,40}$/.test(actorIdPart)
        ) {
          req.veilActor = {
            role: rolePart,
            actorId: actorIdPart,
            source: 'demo_header',
          };
        }
      }
    }

    next();
  };
}

export function setRoleSessionCookie(
  res: Response,
  vaultCrypto: VaultCrypto,
  role: RequestActor['role'],
  actorId: string
): void {
  const token = vaultCrypto.signSessionToken({
    role,
    actorId,
    issuedAt: Date.now(),
  });
  res.cookie(VEIL_SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(VEIL_SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export function setBuyerSessionCookie(
  res: Response,
  vaultCrypto: VaultCrypto,
  blindBuyerId: string
): void {
  setRoleSessionCookie(res, vaultCrypto, 'buyer', blindBuyerId);
}

export function parseWithSchema<T>(
  schema: ZodType<T>,
  payload: unknown,
  res: Response
): T | null {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid request payload.',
      code: 'VALIDATION_ERROR',
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return null;
  }
  return parsed.data;
}

export function zeroPiiRequestLogger(silent = false): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (silent) {
      next();
      return;
    }
    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      // Strictly log ONLY method, path (no query PII), status code, and latency
      const safePath = req.baseUrl + req.path;
      console.info(`[VEIL API] ${req.method} ${safePath} -> ${res.statusCode} (${durationMs}ms)`);
    });
    next();
  };
}

export const genericErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // Handle malformed JSON cleanly without leaking internal stack
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      error: 'Malformed JSON body.',
      code: 'INVALID_JSON',
    });
    return;
  }

  // Never log req.body or PII; log only sanitized error name/code
  const errName = err instanceof Error ? err.name : 'UnknownError';
  console.error(`[VEIL SERVER ERROR] ${errName}`);

  res.status(500).json({
    error: 'An internal server error occurred. Please try again later.',
    code: 'INTERNAL_ERROR',
  });
};
