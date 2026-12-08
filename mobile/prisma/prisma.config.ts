import { defineConfig } from '@prisma/config';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });
dotenv.config();

export default defineConfig({
  datasource: {
    // Use direct connection for CLI/migrations; fallback keeps `prisma generate` working offline
    url:
      process.env.DIRECT_URL ||
      process.env.DATABASE_URL ||
      'postgresql://placeholder:placeholder@localhost:5432/postgres',
  },
});
