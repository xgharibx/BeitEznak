import { createApp } from './app.js';

const { app, coreDb, vaultDb, adapters, env, clientServingActive, close } = createApp();

const server = app.listen(env.port, () => {
  console.info(`[VEIL SERVER] Listening on http://localhost:${env.port} (${env.nodeEnv})`);
  console.info(`[VEIL SPLIT-BRAIN] Core Zero-PII DB : ${coreDb.dbPath}`);
  console.info(`[VEIL SPLIT-BRAIN] Encrypted Vault DB: ${vaultDb.dbPath}`);
  console.info(
    `[VEIL ADAPTERS] telecom=${adapters.telecom.provider} payment=${adapters.payment.provider} kyc=${adapters.kyc.provider}`
  );
  console.info(
    `[VEIL SECURITY] strictProd=${env.strictProduction} demoMode=${env.demoMode} spaStatic=${clientServingActive}`
  );
});

function shutdown(signal: string) {
  console.info(`[VEIL SERVER] Received ${signal}, shutting down cleanly...`);
  server.close(() => {
    close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
