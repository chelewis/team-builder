import OpenAI from 'openai';
import { openaiClient } from '../lib/ai/structured';
import { AppError } from './errors';

export function aiClient() {
  if (!process.env.OPENAI_API_KEY) throw new AppError(503, 'AI features aren’t set up on this server.');
  return openaiClient(new OpenAI({ timeout: 60_000, maxRetries: 1 }));
}
