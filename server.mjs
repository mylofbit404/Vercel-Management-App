import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApi } from './server/handler.mjs';
import { loadDotEnv } from './server/env.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const rootDir = __dirname;
const staticDir = resolve(rootDir, 'dist');
loadDotEnv([__dirname, process.cwd()]);

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';

const server = createServer(async (req, res) => {
  try {
    const protocol = req.socket.encrypted ? 'https' : (req.headers['x-forwarded-proto'] ?? 'http');
    const host = req.headers.host ?? `${HOST}:${PORT}`;
    const url = `${protocol}://${host}${req.url ?? '/'}`;

    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(key, value);
      else if (Array.isArray(value)) headers.set(key, value.join(', '));
    }

    const method = req.method ?? 'GET';
    let body;
    if (method !== 'GET' && method !== 'HEAD') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      body = Buffer.concat(chunks);
    }

    const request = new Request(url, { method, headers, body });
    const response = await handleApi(request, { staticDir });

    res.statusCode = response.status;
    response.headers.forEach((value, key) => res.setHeader(key, value));
    const buffer = Buffer.from(await response.arrayBuffer());
    res.end(buffer);
  } catch {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Internal server error');
  }
});

server.listen(PORT, HOST, () => {
  const shownHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
  process.stdout.write(`Vercel Management App listening on http://${shownHost}:${PORT}\n`);
  if (!process.env.APP_PASSWORD && !process.env.APP_USERS) {
    process.stdout.write('WARNING: app login is not configured. Set APP_USERNAME and APP_PASSWORD in .env. Login will fail until then.\n');
  }
});
