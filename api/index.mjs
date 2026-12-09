import { handleApi } from '../server/handler.mjs';
import { loadDotEnv } from '../server/env.mjs';

loadDotEnv([process.cwd()]);

export const config = { runtime: 'nodejs' };

async function app(request) {
  return handleApi(request, {});
}

// Vercel Node runtime: named fetch opt-in (documented).
export async function fetch(request) {
  return app(request);
}

// Vercel Node runtime: default object with fetch (documented).
export default { fetch: app };

// Vercel Node runtime: named HTTP method exports (documented).
export async function GET(request) { return app(request); }
export async function POST(request) { return app(request); }
export async function PUT(request) { return app(request); }
export async function PATCH(request) { return app(request); }
export async function DELETE(request) { return app(request); }
export async function OPTIONS(request) { return app(request); }
export async function HEAD(request) { return app(request); }
