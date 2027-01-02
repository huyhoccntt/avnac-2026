import type { DatabaseSync } from 'node:sqlite';

export interface StoredGmailReceipt {
  messageId: string;
  transactionId: string;
  sender: string;
  subject: string;
  receivedAt: number;
  bookedAt: number;
  amount: number;
  description: string;
  orderCode: string;
  authPass: boolean;
}

export interface PendingGmailReceipt extends StoredGmailReceipt {
  username: string;
  displayName: string;
  tier: 'notri' | 'notri_pro';
  expectedAmount: number;
  orderCreatedAt: number;
  expiresAt: number;
  validUntil: number | null;
}

export interface GmailMailboxConnection {
  email: string;
  refreshTokenCiphertext: string;
  refreshTokenIv: string;
  refreshTokenTag: string;
  connectedAt: number;
  lastCheckedAt: number | null;
}

export class NotriGmailStore {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`
      CREATE TABLE IF NOT EXISTS notri_gmail_connection (
        singleton INTEGER PRIMARY KEY CHECK(singleton=1),
        email TEXT NOT NULL,
        refresh_token_ciphertext TEXT NOT NULL,
        refresh_token_iv TEXT NOT NULL,
        refresh_token_tag TEXT NOT NULL,
        connected_at INTEGER NOT NULL,
        last_checked_at INTEGER
      );
      CREATE TABLE IF NOT EXISTS notri_gmail_receipts (
        message_id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL,
        sender TEXT NOT NULL,
        subject TEXT NOT NULL,
        received_at INTEGER NOT NULL,
        booked_at INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        description TEXT NOT NULL,
        order_code TEXT NOT NULL,
        auth_pass INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notri_gmail_pending
        ON notri_gmail_receipts(status, received_at DESC);
    `);
  }

  connection(): GmailMailboxConnection | null {
    return (this.db.prepare(`SELECT email,
      refresh_token_ciphertext AS refreshTokenCiphertext,
      refresh_token_iv AS refreshTokenIv,
      refresh_token_tag AS refreshTokenTag,
      connected_at AS connectedAt,
      last_checked_at AS lastCheckedAt
      FROM notri_gmail_connection WHERE singleton=1`).get() as GmailMailboxConnection | undefined) ?? null;
  }

  saveConnection(connection: Omit<GmailMailboxConnection, 'lastCheckedAt'>): void {
    this.db.prepare(`INSERT INTO notri_gmail_connection
      (singleton,email,refresh_token_ciphertext,refresh_token_iv,refresh_token_tag,connected_at,last_checked_at)
      VALUES(1,?,?,?,?,?,NULL)
      ON CONFLICT(singleton) DO UPDATE SET email=excluded.email,
        refresh_token_ciphertext=excluded.refresh_token_ciphertext,
        refresh_token_iv=excluded.refresh_token_iv,refresh_token_tag=excluded.refresh_token_tag,
        connected_at=excluded.connected_at,last_checked_at=NULL`).run(
      connection.email, connection.refreshTokenCiphertext, connection.refreshTokenIv,
      connection.refreshTokenTag, connection.connectedAt
    );
  }

  disconnect(): void {
    this.db.prepare('DELETE FROM notri_gmail_connection WHERE singleton=1').run();
  }

  setLastCheckedAt(at: number): void {
    this.db.prepare('UPDATE notri_gmail_connection SET last_checked_at=? WHERE singleton=1').run(at);
  }

  queueReceipt(receipt: StoredGmailReceipt, destination: string): boolean {
    const order = this.db.prepare(`SELECT code FROM notri_orders
      WHERE code=? AND destination=?`).get(receipt.orderCode, destination);
    if (!order) return false;
    const result = this.db.prepare(`INSERT OR IGNORE INTO notri_gmail_receipts
      (message_id,transaction_id,sender,subject,received_at,booked_at,amount,description,order_code,auth_pass,status,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?, 'pending',?)`).run(
      receipt.messageId, receipt.transactionId, receipt.sender, receipt.subject.slice(0, 256),
      receipt.receivedAt, receipt.bookedAt, receipt.amount, receipt.description.slice(0, 1024),
      receipt.orderCode, receipt.authPass ? 1 : 0, Date.now()
    );
    return Number(result.changes) === 1;
  }

  hasReceipt(messageId: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM notri_gmail_receipts WHERE message_id=?').get(messageId));
  }

  pending(): PendingGmailReceipt[] {
    return this.db.prepare(`SELECT r.message_id AS messageId,r.transaction_id AS transactionId,
      r.sender,r.subject,r.received_at AS receivedAt,r.booked_at AS bookedAt,r.amount,
      r.description,r.order_code AS orderCode, r.auth_pass AS authPass,
      u.username,u.display_name AS displayName,o.tier,o.amount AS expectedAmount,
      o.created_at AS orderCreatedAt,o.expires_at AS expiresAt,o.valid_until AS validUntil
      FROM notri_gmail_receipts r
      JOIN notri_orders o ON o.code=r.order_code
      JOIN users u ON u.id=o.user_id
      WHERE r.status='pending' AND o.valid_until IS NULL
      ORDER BY r.received_at DESC LIMIT 100`).all().map((row) => {
        const value = row as Omit<PendingGmailReceipt, 'authPass' | 'tier'> & { authPass: number; tier: string };
        return { ...value, authPass: Boolean(value.authPass), tier: value.tier === 'notri_pro' ? 'notri_pro' : 'notri' };
      });
  }

  pendingById(messageId: string): PendingGmailReceipt | null {
    return this.pending().find((receipt) => receipt.messageId === messageId) ?? null;
  }

  markReviewed(messageId: string, status: 'approved' | 'dismissed' | 'rejected'): boolean {
    const result = this.db.prepare("UPDATE notri_gmail_receipts SET status=? WHERE message_id=? AND status='pending'")
      .run(status, messageId);
    return Number(result.changes) === 1;
  }
}
