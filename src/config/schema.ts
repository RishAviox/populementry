import { z } from 'zod';

// Helper to parse connection URLs
export const parseDatabaseUrl = (connectionUrl?: string): Record<string, any> => {
  if (!connectionUrl) return {};
  try {
    const dbUrl = new URL(connectionUrl);
    const params = Object.fromEntries(dbUrl.searchParams.entries());
    return {
      DB_HOST: dbUrl.hostname,
      DB_USERNAME: dbUrl.username || null,
      DB_PASSWORD: dbUrl.password || null,
      DB_NAME: dbUrl.pathname.substring(1) || null, // remove leading '/'
      DB_PORT: Number(dbUrl.port) || 5432,
      DB_OPTIONS: params,
    };
  } catch {
    throw new Error(`Invalid POSTGRESQL_CONNECTION_URL: ${connectionUrl}`);
  }
};

// Helper to parse Redis URL
export const parseRedisUrl = (connectionUrl?: string) => {
  if (!connectionUrl) return {};
  try {
    const redisUrl = new URL(connectionUrl);
    return {
      REDIS_HOST: redisUrl.hostname,
      REDIS_PORT: Number(redisUrl.port) || 6379,
      REDIS_USERNAME: redisUrl.username || null,
      REDIS_PASSWORD: redisUrl.password || null,
    };
  } catch {
    throw new Error(`Invalid REDIS_CONNECTION_URL: ${connectionUrl}`);
  }
};

const dbDefaults = parseDatabaseUrl(process.env.POSTGRESQL_CONNECTION_URL);
const redisDefaults = parseRedisUrl(process.env.REDIS_CONNECTION_URL);

export const EnvSchema = z
    .object({
        // FRONTEND_URL reads from .env file (process.env.FRONTEND_URL)
        // Set FRONTEND_URL=https://app.populemetry.com in your .env file
        // Defaults to localhost only for local development if not set in .env
        FRONTEND_URL: z.string().default("http://localhost:5173"),

        TOKEN_VALUE_BYTE_SIZE: z.coerce.number().default(32),
        CONFIRMATION_TOKEN_EXPIRATION_TIME: z.coerce.number().default(1440), // 24 hours
        ACCESS_TOKEN_EXPIRATION_TIME: z.coerce.number().default(1440), // 24 hours (was 43200 = 30 days)
        INVITE_TOKEN_EXPIRATION_TIME: z.coerce.number().default(10080), // 7 days

        PORT: z.coerce.number().default(8000),

        // Database
        DB_PORT: z.coerce.number().default(dbDefaults.DB_PORT ?? 5432),
        DB_HOST: z.string().default(dbDefaults.DB_HOST ?? "localhost"),
        DB_NAME: z.string().default(dbDefaults.DB_NAME ?? "database"),
        DB_USERNAME: z.string().default(dbDefaults.DB_USERNAME ?? "testuser"),
        DB_PASSWORD: z.string().default(dbDefaults.DB_PASSWORD ?? "password"),

        // Redis
        REDIS_PORT: z.coerce.number().default(redisDefaults.REDIS_PORT ?? 6379),
        REDIS_HOST: z.string().default(redisDefaults.REDIS_HOST ?? "localhost"),
        REDIS_USERNAME: z.string().nullable().default(redisDefaults.REDIS_USERNAME ?? "testuser"),
        REDIS_PASSWORD: z.string().nullable().default(redisDefaults.REDIS_PASSWORD ?? "password"),

        // Stripe
        STRIPE_API_KEY: z.string().min(1, "STRIPE_API_KEY is required"),
        STRIPE_WEBHOOK_SECRET: z.string().min(1, "STRIPE_WEBHOOK_SECRET is required"),

        // PayPal
        PAYPAL_CLIENT_ID: z.string().min(1, "PAYPAL_CLIENT_ID is required"),
        PAYPAL_CLIENT_SECRET: z.string().min(1, "PAYPAL_CLIENT_SECRET is required"),
        PAYPAL_API_BASE_URL: z.string().default("https://api-m.sandbox.paypal.com"),
        PAYPAL_RETURN_URL: z.string().default("http://localhost:3000/funding/paypal/success"),
        PAYPAL_CANCEL_URL: z.string().default("http://localhost:3000/funding/paypal/cancel"),

        // SendGrid
        SENDGRID_API_KEY: z.string().min(1, "SENDGRID_API_KEY is required"),
        SENDGRID_FROM_EMAIL: z.string().min(1, "SENDGRID_FROM_EMAIL is required"),
        SENDGRID_CONFIRMATION_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_INVITATION_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_MAGIC_LINK_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_REFERRAL_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_REFERRAL_PROGRESS_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_REFERRAL_RESET_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_REFERRAL_DOWNGRADED_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_WAITLIST_ACCESS_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_FUNDING_STARTED_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_FUNDING_COMPLETED_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_FUNDING_FAILED_EMAIL_TEMPLATE_ID: z.string().min(1),
        SENDGRID_FUNDING_REFUNDED_EMAIL_TEMPLATE_ID: z.string().min(1),

        NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    }).loose(); // allow extra vars

export type Env = z.infer<typeof EnvSchema>;

/** Utility to parse and throw a concise, multi-line error if invalid */
export function parseEnv(source: Record<string, unknown> = process.env): Env {
    const parsed = EnvSchema.safeParse(source);
    if (parsed.success) return parsed.data;

    const issues = parsed.error.issues
        .map(i => ` • ${i.path.join(".")}: ${i.message}`)
        .join("\n");
    throw new Error(`Environment variable validation error:\n${issues}`);
}
