import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { createApp } from './src/app.ts';
import { cacheService } from './src/services/cache.ts';
import { startDiscordBotIfConfigured, stopDiscordBot } from './src/services/discordBot.ts';
import { startNotificationScheduler, stopNotificationScheduler } from './src/services/scheduler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProd = process.env.NODE_ENV === 'production';
const PORT = isProd ? Number(process.env.PORT) || 3000 : 3000;

async function startServer() {
  const app = createApp();
  const httpServer = http.createServer(app);

  if (!isProd) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`CakePing server listening on http://0.0.0.0:${PORT}`);
    startNotificationScheduler();
    void startDiscordBotIfConfigured();
  });

  const shutdown = async () => {
    stopNotificationScheduler();
    await stopDiscordBot();
    await cacheService.close();
    httpServer.close(() => process.exit(0));
  };

  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}

void startServer();
