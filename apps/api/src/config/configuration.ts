import Joi from 'joi';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiUrl: string;
  webUrl: string;
  appSecret: string;
  database: { url: string };
  redis: { host: string; port: number; password: string };
  encryption: { key: string };
  jwt: { secret: string; expiresIn: string; refreshExpiresIn: string };
  google: { clientId: string; clientSecret: string; callbackUrl: string };
  openai: { apiKey: string; model: string; maxRetries: number; timeoutMs: number };
  asana: { clientId: string; clientSecret: string; redirectUri: string };
  zoom: { clientId: string; clientSecret: string; redirectUri: string; webhookSecret: string };
  slack: { clientId: string; clientSecret: string; redirectUri: string };
  jira: { clientId: string; clientSecret: string; redirectUri: string };
  googleCalendar: { callbackUrl: string };
  aws: { region: string; accessKeyId: string; secretAccessKey: string; s3Bucket: string; s3Endpoint?: string };
  email: { provider: string; sendgridApiKey: string; fromAddress: string; fromName: string };
  throttle: { ttl: number; limit: number };
  log: { level: string };
}

export const configurationFactory = (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.API_PORT || '3001', 10),
  apiUrl: process.env.API_URL || 'http://localhost:3001',
  webUrl: process.env.WEB_URL || 'http://localhost:3000',
  appSecret: process.env.APP_SECRET!,
  database: {
    url: process.env.DATABASE_URL!,
  },
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD!,
  },
  encryption: {
    key: process.env.ENCRYPTION_KEY!,
  },
  jwt: {
    secret: process.env.JWT_SECRET!,
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID!,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    callbackUrl: process.env.GOOGLE_CALLBACK_URL!,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY!,
    model: process.env.OPENAI_MODEL || 'gpt-4o',
    maxRetries: parseInt(process.env.OPENAI_MAX_RETRIES || '3', 10),
    timeoutMs: parseInt(process.env.OPENAI_TIMEOUT_MS || '60000', 10),
  },
  asana: {
    clientId: process.env.ASANA_CLIENT_ID!,
    clientSecret: process.env.ASANA_CLIENT_SECRET!,
    redirectUri: process.env.ASANA_REDIRECT_URI!,
  },
  zoom: {
    clientId: process.env.ZOOM_CLIENT_ID!,
    clientSecret: process.env.ZOOM_CLIENT_SECRET!,
    redirectUri: process.env.ZOOM_REDIRECT_URI!,
    webhookSecret: process.env.ZOOM_WEBHOOK_SECRET!,
  },
  slack: {
    clientId: process.env.SLACK_CLIENT_ID || '',
    clientSecret: process.env.SLACK_CLIENT_SECRET || '',
    redirectUri: process.env.SLACK_REDIRECT_URI || '',
  },
  jira: {
    clientId: process.env.JIRA_CLIENT_ID || '',
    clientSecret: process.env.JIRA_CLIENT_SECRET || '',
    redirectUri: process.env.JIRA_REDIRECT_URI || '',
  },
  googleCalendar: {
    callbackUrl: process.env.GOOGLE_CALENDAR_CALLBACK_URL || 'http://localhost:3001/api/v1/integrations/google-calendar/callback',
  },
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    s3Bucket: process.env.AWS_S3_BUCKET!,
    s3Endpoint: process.env.AWS_S3_ENDPOINT || undefined,
  },
  email: {
    provider: process.env.EMAIL_PROVIDER || 'sendgrid',
    sendgridApiKey: process.env.SENDGRID_API_KEY!,
    fromAddress: process.env.EMAIL_FROM_ADDRESS!,
    fromName: process.env.EMAIL_FROM_NAME || 'Commitly',
  },
  throttle: {
    ttl: parseInt(process.env.THROTTLE_TTL || '60', 10),
    limit: parseInt(process.env.THROTTLE_LIMIT || '100', 10),
  },
  log: {
    level: process.env.LOG_LEVEL || 'info',
  },
});

export const validationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  API_PORT: Joi.number().default(3001),
  API_URL: Joi.string().uri().required(),
  WEB_URL: Joi.string().uri().required(),
  APP_SECRET: Joi.string().min(32).required(),
  DATABASE_URL: Joi.string().required(),
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().required(),
  ENCRYPTION_KEY: Joi.string().min(64).required(),
  JWT_SECRET: Joi.string().min(32).required(),
  GOOGLE_CLIENT_ID: Joi.string().required(),
  GOOGLE_CLIENT_SECRET: Joi.string().required(),
  GOOGLE_CALLBACK_URL: Joi.string().uri().required(),
  OPENAI_API_KEY: Joi.string().required(),
  ASANA_CLIENT_ID: Joi.string().required(),
  ASANA_CLIENT_SECRET: Joi.string().required(),
  ASANA_REDIRECT_URI: Joi.string().uri().required(),
  ZOOM_CLIENT_ID: Joi.string().required(),
  ZOOM_CLIENT_SECRET: Joi.string().required(),
  ZOOM_REDIRECT_URI: Joi.string().uri().required(),
  ZOOM_WEBHOOK_SECRET: Joi.string().required(),
  SLACK_CLIENT_ID: Joi.string().optional().allow(''),
  SLACK_CLIENT_SECRET: Joi.string().optional().allow(''),
  SLACK_REDIRECT_URI: Joi.string().uri().optional().allow(''),
  JIRA_CLIENT_ID: Joi.string().optional().allow(''),
  JIRA_CLIENT_SECRET: Joi.string().optional().allow(''),
  JIRA_REDIRECT_URI: Joi.string().uri().optional().allow(''),
  GOOGLE_CALENDAR_CALLBACK_URL: Joi.string().uri().optional().allow(''),
  AWS_REGION: Joi.string().default('us-east-1'),
  AWS_ACCESS_KEY_ID: Joi.string().required(),
  AWS_SECRET_ACCESS_KEY: Joi.string().required(),
  AWS_S3_BUCKET: Joi.string().required(),
  SENDGRID_API_KEY: Joi.string().required(),
  EMAIL_FROM_ADDRESS: Joi.string().email().required(),
});
