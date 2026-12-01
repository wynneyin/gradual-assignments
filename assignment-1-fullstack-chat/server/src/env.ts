import dotenv from 'dotenv';

dotenv.config();

function splitOrigins(value: string | undefined): string[] {
  return (value ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  mongoUri: process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/gradual_chat',
  jwtSecret: process.env.JWT_SECRET ?? 'gradual-dev-secret-change-me',
  clientOrigins: splitOrigins(process.env.CLIENT_ORIGIN),
};
