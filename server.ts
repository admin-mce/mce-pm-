import 'dotenv/config';
import path from 'node:path';
import process from 'node:process';
import express, { type Request, type Response } from 'express';
import {
  handleSheetsProxyRequest,
  handleSheetsStatusRequest,
  isServiceAccountConfigured,
} from './lib/sheetsBackend.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/sheets/status', async (req: Request, res: Response) => {
    await handleSheetsStatusRequest(req, res);
  });

  app.post('/api/sheets/proxy', async (req: Request, res: Response) => {
    await handleSheetsProxyRequest(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[PM Machine Flow] Server listening on port ${PORT} (Sheets mode: ${
        isServiceAccountConfigured() ? 'service_account' : 'client_oauth'
      })`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
