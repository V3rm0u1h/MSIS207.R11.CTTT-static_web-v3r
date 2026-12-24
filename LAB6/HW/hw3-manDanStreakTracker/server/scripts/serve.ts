// Production API entry: npm run api (reads the server half of .env.example).
import * as z from 'zod';
import { start } from '../server';

const Env = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URI must be a mongodb:// or mongodb+srv:// URI'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4241),
});
const env = Env.parse(process.env);
await start({ uri: env.MONGODB_URI, port: env.PORT });
