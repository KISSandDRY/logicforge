import { createApp } from './app';
import { config } from './config';
import { initializeRepository, shutdownRepository } from './repositories';
import { logger } from './utils/logger';

async function bootstrap(): Promise<void> {
  await initializeRepository();
  const app = createApp();

  const server = app.listen(config.port, () => {
    logger.info(`Сервер LogicForge REST API запущено на http://localhost:${config.port}`);
  });

  let shuttingDown = false;
  const handleShutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Отримано сигнал ${signal}, завершення роботи сервера...`);

    const forceExitTimer = setTimeout(() => {
      logger.warn('Примусове завершення процесу після таймауту shutdown.');
      process.exit(1);
    }, 8000);
    forceExitTimer.unref();

    server.close((closeErr) => {
      if (closeErr) {
        logger.error('Помилка закриття HTTP-сервера', closeErr);
      }
      void shutdownRepository()
        .catch((err) => logger.error('Помилка відключення сховища БД', err))
        .finally(() => {
          clearTimeout(forceExitTimer);
          process.exit(closeErr ? 1 : 0);
        });
    });
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Критична помилка запуску сервера', err);
  process.exit(1);
});
