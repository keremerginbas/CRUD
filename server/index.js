'use strict';
const path = require('node:path');
const { openDb } = require('./db');
const { liveClient, testClient } = require('./netgsm');
const { createWorker } = require('./worker');
const { createApp } = require('./app');
const env = process.env, root = path.join(__dirname, '..');

const db = openDb(env.DB_FILE || path.join(root, 'data', 'sms.db'));
const client = env.NETGSM_MODE === 'live'
  ? liveClient({ username: env.NETGSM_USERNAME, password: env.NETGSM_PASSWORD, header: env.NETGSM_HEADER }) : testClient();
if (!db.prepare('SELECT 1 FROM users').get()) console.log('Henüz kullanıcı yok. Eklemek için: npm run user:add');
const worker = createWorker(db, client);
const stop = worker.start();
const port = Number(env.PORT) || 4000, host = env.HOST || '127.0.0.1';
const server = createApp(db, client, worker, { secure: env.COOKIE_SECURE === '1', trustProxy: env.TRUST_PROXY === '1', staticDir: path.join(root, 'build') })
  .listen(port, host, () => console.log(`SMS paneli http://${host}:${port} (${client.mode === 'live' ? 'CANLI: gerçek SMS gider' : 'TEST: gerçek SMS gitmez'})`));
let closing = false;
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => {
  if (closing) return;
  closing = true;
  server.close();
  await stop();
  db.close();
  process.exit(0);
});
