import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const logPath = path.join(process.cwd(), 'log', 'application.txt');

export function logServerError(message: string, error: unknown) {
  try {
    mkdirSync(path.dirname(logPath), { recursive: true });
    const detail = error instanceof Error ? error.stack || error.message : String(error);
    appendFileSync(logPath, `${new Date().toISOString()} | ERROR | nextjs | ${message}: ${detail}\n`, 'utf8');
  } catch (loggingError) {
    console.error('Não foi possível gravar no log da aplicação:', loggingError);
  }
}
