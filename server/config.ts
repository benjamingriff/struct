import { createPublicKey } from 'node:crypto';
import { z } from 'zod';
import type { plannerApi } from './api.ts';

type Env = Record<string, string | undefined>;
// `publicUrl` is optional until plannerApi accepts it; extra fields pass through untouched.
type ApiConfig = Parameters<typeof plannerApi>[1] & { publicUrl?: string };

const origin = z
  .url({ protocol: /^https?$/ })
  .refine((value) => URL.canParse(value) && new URL(value).origin === value, 'Use a bare origin');

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/ });

const serverEnv = z.object({
  DATABASE_URL: databaseUrl,
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  CLERK_PUBLISHABLE_KEY: z.string().regex(/^pk_(test|live)_[A-Za-z0-9+/=]+$/),
  CLERK_SECRET_KEY: z.string().regex(/^sk_(test|live)_\S+$/),
  // The PEM from Clerk's JWKS. Sessions and OAuth tokens verify locally against it.
  CLERK_JWT_KEY: z.string().refine((pem) => {
    try {
      return createPublicKey(pem).type === 'public';
    } catch {
      return false;
    }
  }),
  CLERK_AUTHORIZED_PARTIES: z
    .string()
    .default('')
    .transform((list) =>
      list
        .split(',')
        .map((party) => party.trim())
        .filter(Boolean),
    )
    .pipe(z.array(origin)),
  PUBLIC_URL: z
    .string()
    .optional()
    .transform((value) => value || undefined)
    .pipe(origin.refine((value) => value.startsWith('https://'), 'Use https').optional()),
});

/** The Clerk Frontend API origin encoded in a publishable key, which is also its token issuer. */
export function clerkIssuer(publishableKey: string) {
  const host = Buffer.from(publishableKey.replace(/^pk_(test|live)_/, ''), 'base64').toString();
  if (!/^[a-z0-9.-]+\$$/i.test(host)) throw new Error('CLERK_PUBLISHABLE_KEY does not encode a Frontend API host');
  return 'https://' + host.slice(0, -1);
}

// Name failing variables only. Values may be secrets.
function parse<T extends z.ZodType>(schema: T, env: Env): z.infer<T> {
  const result = schema.safeParse(env);
  if (result.success) return result.data;
  const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))];
  throw new Error('Invalid or missing environment variables: ' + names.join(', '));
}

/** Only migrations need this. They run before the API starts and never need Clerk. */
export function migrationConfig(env: Env) {
  return { databaseUrl: parse(z.object({ DATABASE_URL: databaseUrl }), env).DATABASE_URL };
}

/** Everything the deployed API needs. docs/deploy.md lists the variables. */
export function serverConfig(env: Env) {
  const value = parse(serverEnv, env);
  const api: ApiConfig = {
    jwtKey: value.CLERK_JWT_KEY,
    publishableKey: value.CLERK_PUBLISHABLE_KEY,
    secretKey: value.CLERK_SECRET_KEY,
    issuer: clerkIssuer(value.CLERK_PUBLISHABLE_KEY),
    authorizedParties: value.CLERK_AUTHORIZED_PARTIES,
    ...(value.PUBLIC_URL && { publicUrl: value.PUBLIC_URL }),
  };
  return { databaseUrl: value.DATABASE_URL, port: value.PORT, api };
}
