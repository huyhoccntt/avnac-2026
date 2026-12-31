import { createServer } from 'vite';

const port = Number(process.argv[2] ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid port');
const server = await createServer({
  server: { host: '127.0.0.1', port, strictPort: true },
});
await server.listen();
console.log(`2d-walk-engine · http://127.0.0.1:${port}/2d-walk-engine/`);
