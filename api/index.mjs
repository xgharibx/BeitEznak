import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../app/server/dist/app.js';

let cachedInstance = null;

function getInstance() {
  if (!cachedInstance) {
    const dataDir = process.env.DATA_DIR || path.join(os.tmpdir(), 'beiteznak_data');
    fs.mkdirSync(dataDir, { recursive: true });

    // On Vercel preview/demo deployments, enable DEMO_MODE unless explicitly disabled in project env vars
    if (process.env.VERCEL === '1' && process.env.DEMO_MODE === undefined) {
      process.env.DEMO_MODE = 'true';
    }

    cachedInstance = createApp({
      dataDir,
      serveClient: false,
      silentLogs: true,
    });
  }
  return cachedInstance;
}

export default function handler(req, res) {
  if (typeof req.url === 'string' && !req.url.startsWith('/api')) {
    req.url = req.url === '/' ? '/api/health' : `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return getInstance().app(req, res);
}
