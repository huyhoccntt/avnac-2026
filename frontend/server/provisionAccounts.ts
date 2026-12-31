import fs from 'node:fs';
import { AccountDatabase } from './accountDatabase.ts';

const inputPath = process.argv[2];
const input = JSON.parse(fs.readFileSync(inputPath || 0, 'utf8')) as unknown;
if (!Array.isArray(input) || !input.every((entry) =>
  entry && typeof entry.username === 'string' && typeof entry.password === 'string')) {
  throw new Error('Expected an array of account records.');
}
const db = new AccountDatabase();
try {
  for (const entry of input) db.provisionAdmin(entry.username, entry.password);
  console.log(`Processed ${input.length} account records.`);
} finally {
  db.close();
}
