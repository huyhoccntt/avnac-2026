import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { ANVA_CONFIG } from '../src/config/anvaConfig';
import type { BoardDocument } from '../src/types/board';
import {
  deletePrivateRoomDraft,
  hasMeaningfulBoardContent,
  loadPrivateRoomDraft,
  savePrivateRoomDraft,
} from '../src/services/privateRoomDrafts';
import {
  PublicRoomPersistenceManager,
  type PublicRoomPersistableState,
} from './publicRoomPersistence';
import { hashPassword, PrivateRoomQuotaError, AccountDatabase } from './accountDatabase';

function createSampleBoardDoc(title: string, marker: string): BoardDocument {
  return {
    version: 1,
    title,
    updatedAt: '2026-12-28T10:00:00.000Z',
    worldWidth: 5000,
    worldHeight: 5000,
    strokes: [
      {
        id: `str_${marker}`,
        authorId: 'u_test',
        tool: 'pen',
        color: '#2563EB',
        baseWidth: 4,
        opacity: 1,
        isPenInput: false,
        points: [
          { x: 100, y: 120, pressure: 0.5, timestamp: 1700000000000 },
          { x: 240, y: 180, pressure: 0.6, timestamp: 1700000000050 },
        ],
      },
    ],
    texts: [
      {
        id: `txt_${marker}`,
        authorId: 'u_test',
        x: 320,
        y: 260,
        text: `Ghi chú ${marker}`,
        fontSize: 22,
        fontFamily: 'harmony',
        color: '#111827',
        fontWeight: 'bold',
        fontStyle: 'normal',
        align: 'left',
        background: 'none',
        width: 240,
      },
    ],
    images: [],
    shapes: [
      {
        id: `shp_${marker}`,
        authorId: 'u_test',
        kind: 'rect',
        x: 400,
        y: 300,
        width: 140,
        height: 90,
        color: '#10B981',
        strokeWidth: 3,
      },
    ],
    barriers: [],
  };
}

test('Stage 2 migration backs up Stage-1 SQLite DB and adds persistence tables + default quota 1', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stage2-mig-'));
  const dbFile = path.join(tmpDir, 'stage1.db');
  try {
    // Seed a Stage-1 database (has users without max_saved_private_rooms + private_room_passwords)
    const stage1 = new DatabaseSync(dbFile);
    stage1.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        avatar_id TEXT NOT NULL DEFAULT 'nian',
        role TEXT NOT NULL DEFAULT 'student',
        firebase_uid TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE private_room_passwords (
        room_id TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        owner_client_id TEXT,
        updated_at TEXT NOT NULL
      );
    `);
    stage1
      .prepare(
        `INSERT INTO users (id, username, email, password_hash, display_name, avatar_id, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'u_stage1',
        'stage1user',
        'stage1@example.com',
        hashPassword('Stage1Pass!'),
        'Stage 1 User',
        'nian',
        'student',
        '2026-12-01T00:00:00.000Z',
        '2026-12-01T00:00:00.000Z'
      );
    stage1.close();

    const migrated = new AccountDatabase({ dbPath: dbFile, tokenPepper: 'test-pepper' });
    assert.ok(migrated.lastBackupPath, 'Stage 2 migration must back up existing SQLite DB');
    assert.equal(fs.existsSync(migrated.lastBackupPath!), true);

    const login = migrated.loginUser({ identifier: 'stage1user', password: 'Stage1Pass!' });
    assert.equal(login.user.id, 'u_stage1');
    assert.equal(
      migrated.getUserPrivateRoomQuota('u_stage1'),
      ANVA_CONFIG.persistence.maxSavedPrivateRooms
    );
    assert.equal(migrated.getUserPrivateRoomQuota('u_stage1'), 1);

    migrated.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('PublicRoomPersistenceManager auto-saves ANVA-PUBLIC & ANVA-STUDY across restarts and ignores Private rooms', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'anva-stage2-pub-'));
  const dbFile = path.join(tmpDir, 'public.db');
  try {
    const db1 = new AccountDatabase({ dbPath: dbFile, tokenPepper: 'test-pepper' });
    const manager1 = new PublicRoomPersistenceManager(db1, { debounceMs: 50 });

    const pubRoom: PublicRoomPersistableState = {
      roomId: 'ANVA-PUBLIC',
      title: 'Phòng Công Khai Chính',
      strokes: createSampleBoardDoc('Phòng Công Khai Chính', 'pub').strokes,
      texts: createSampleBoardDoc('Phòng Công Khai Chính', 'pub').texts,
      images: [],
      shapes: createSampleBoardDoc('Phòng Công Khai Chính', 'pub').shapes,
      barriers: [
        {
          id: 'bar_1',
          authorId: 'u_test',
          x: 20,
          y: 30,
          width: 220,
          height: 150,
          label: 'Kết giới',
        },
      ],
      infoCenter: {
        layout: 'banner',
        stationLabel: 'THÔNG BÁO CHUNG',
        leftTitle: 'Chào mừng tới phòng Công Khai',
        leftBody: 'Giữ không gian học tập lịch sự và thân thiện nhé!',
        tickerItems: ['Admin đã cập nhật lịch sự kiện cuối tuần.'],
        updatedByName: 'Admin',
        updatedAt: 1735660800000,
      },
    };

    const studyRoom: PublicRoomPersistableState = {
      roomId: 'ANVA-STUDY',
      title: 'Phòng Tự Học',
      strokes: [],
      texts: createSampleBoardDoc('Phòng Tự Học', 'study').texts,
      images: [],
      shapes: [],
      barriers: [],
    };

    const privateRoom: PublicRoomPersistableState = {
      roomId: 'PRIV-99',
      title: 'Phòng Riêng 99',
      strokes: createSampleBoardDoc('Phòng Riêng 99', 'priv').strokes,
      texts: [],
      images: [],
      shapes: [],
      barriers: [],
    };

    manager1.scheduleSave(pubRoom);
    manager1.scheduleSave(studyRoom);
    manager1.scheduleSave(privateRoom);

    assert.equal(manager1.hasPendingSave('ANVA-PUBLIC'), true);
    assert.equal(manager1.hasPendingSave('ANVA-STUDY'), true);
    assert.equal(manager1.hasPendingSave('PRIV-99'), false, 'Private rooms must NEVER be scheduled for public auto-save');

    const flushedCount = manager1.flushAll();
    assert.equal(flushedCount, 2);
    assert.equal(manager1.hasPendingSave('ANVA-PUBLIC'), false);

    // Direct savePublicRoomBoard must also reject Private rooms
    assert.throws(() => db1.savePublicRoomBoard('PRIV-99', 'Bad', '{}'));
    db1.close();

    // Simulate full server restart by creating a brand new AccountDatabase & manager on the same file
    const db2 = new AccountDatabase({ dbPath: dbFile, tokenPepper: 'test-pepper' });
    const manager2 = new PublicRoomPersistenceManager(db2);

    const freshPublic: PublicRoomPersistableState = {
      roomId: 'ANVA-PUBLIC',
      title: 'Anva World',
      strokes: [],
      texts: [],
      images: [],
      shapes: [],
      barriers: [],
      infoCenter: null,
    };
    const hydratedPub = manager2.hydrateRoom(freshPublic);
    assert.equal(hydratedPub, true);
    assert.equal(freshPublic.title, 'Phòng Công Khai Chính');
    assert.equal(freshPublic.strokes.length, 1);
    assert.equal(freshPublic.texts[0]?.text, 'Ghi chú pub');
    assert.equal(freshPublic.shapes.length, 1);
    assert.equal(freshPublic.barriers.length, 1);
    assert.equal(freshPublic.infoCenter?.layout, 'banner');
    assert.equal(freshPublic.infoCenter?.stationLabel, 'THÔNG BÁO CHUNG');
    assert.equal(freshPublic.infoCenter?.leftTitle, 'Chào mừng tới phòng Công Khai');
    assert.deepEqual(freshPublic.infoCenter?.tickerItems, ['Admin đã cập nhật lịch sự kiện cuối tuần.']);

    const freshStudy: PublicRoomPersistableState = {
      roomId: 'ANVA-STUDY',
      title: 'Anva World',
      strokes: [],
      texts: [],
      images: [],
      shapes: [],
      barriers: [],
    };
    assert.equal(manager2.hydrateRoom(freshStudy), true);
    assert.equal(freshStudy.texts[0]?.text, 'Ghi chú study');

    const freshPrivate: PublicRoomPersistableState = {
      roomId: 'PRIV-99',
      title: 'Empty',
      strokes: [],
      texts: [],
      images: [],
      shapes: [],
      barriers: [],
    };
    assert.equal(manager2.hydrateRoom(freshPrivate), false);
    assert.equal(freshPrivate.strokes.length, 0);

    db2.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('savePrivateRoomAtomic enforces quota=1, rolls back safely on mid-save error (save-before-delete), and supports paid-tier quota', () => {
  const db = new AccountDatabase({ dbPath: ':memory:', tokenPepper: 'test-pepper' });
  try {
    const userA = db.registerUser({
      username: 'alice_p2',
      email: 'alice_p2@example.com',
      password: 'Password123',
      displayName: 'Alice',
    }).user;
    const userB = db.registerUser({
      username: 'bob_p2',
      email: 'bob_p2@example.com',
      password: 'Password123',
      displayName: 'Bob',
    }).user;

    // Public room cannot be manually saved as a private room
    assert.throws(() =>
      db.savePrivateRoomAtomic({
        userId: userA.id,
        roomId: 'ANVA-PUBLIC',
        title: 'Nope',
        payloadJson: JSON.stringify(createSampleBoardDoc('Nope', '0')),
      })
    );

    // 1. Save first private room succeeds
    const docA = createSampleBoardDoc('Bảng Nhóm A', 'A');
    const first = db.savePrivateRoomAtomic({
      userId: userA.id,
      roomId: 'PRIV-A',
      title: 'Bảng Nhóm A',
      payloadJson: JSON.stringify(docA),
    });
    assert.equal(first.quota, 1);
    assert.equal(first.replacedIds.length, 0);
    assert.equal(first.saved.roomId, 'PRIV-A');
    assert.equal(db.listSavedPrivateRooms(userA.id).length, 1);

    // Cross-user isolation: userB cannot read or delete userA's saved room
    assert.equal(db.getSavedPrivateRoom(userB.id, first.saved.id), null);
    assert.equal(db.deleteSavedPrivateRoom(userB.id, first.saved.id), false);
    assert.ok(db.getSavedPrivateRoom(userA.id, first.saved.id));

    // 2. Saving a second private room without replaceExisting triggers PrivateRoomQuotaError
    const docB = createSampleBoardDoc('Bảng Nhóm B', 'B');
    let quotaErr: unknown = null;
    try {
      db.savePrivateRoomAtomic({
        userId: userA.id,
        roomId: 'PRIV-B',
        title: 'Bảng Nhóm B',
        payloadJson: JSON.stringify(docB),
        replaceExisting: false,
      });
    } catch (err) {
      quotaErr = err;
    }
    assert.ok(quotaErr instanceof PrivateRoomQuotaError);
    assert.equal(quotaErr.code, 'PRIVATE_ROOM_QUOTA_REACHED');
    assert.equal(quotaErr.quota, 1);
    assert.equal(quotaErr.existingRooms.length, 1);
    assert.equal(quotaErr.existingRooms[0].roomId, 'PRIV-A');

    // 3. ATOMICITY & SAVE-BEFORE-DELETE TEST:
    // Inject a failure right after inserting the new row and before deleting the old row.
    // The SQLite transaction MUST roll back so PRIV-A remains completely intact!
    assert.throws(
      () =>
        db.savePrivateRoomAtomic(
          {
            userId: userA.id,
            roomId: 'PRIV-B',
            title: 'Bảng Nhóm B',
            payloadJson: JSON.stringify(docB),
            replaceExisting: true,
          },
          {
            beforeDeleteOld: () => {
              throw new Error('Simulated disk write failure');
            },
          }
        ),
      /Simulated disk write failure/
    );

    const afterRollback = db.listSavedPrivateRooms(userA.id);
    assert.equal(afterRollback.length, 1, 'Rollback must leave exactly the old saved room');
    assert.equal(afterRollback[0].id, first.saved.id);
    assert.equal(afterRollback[0].roomId, 'PRIV-A');
    const intactDetail = db.getSavedPrivateRoom(userA.id, first.saved.id);
    assert.ok(intactDetail);
    assert.equal(JSON.parse(intactDetail!.payloadJson).title, 'Bảng Nhóm A');

    // 4. Successful overwrite with replaceExisting: true replaces PRIV-A with PRIV-B
    const overwrite = db.savePrivateRoomAtomic({
      userId: userA.id,
      roomId: 'PRIV-B',
      title: 'Bảng Nhóm B',
      payloadJson: JSON.stringify(docB),
      replaceExisting: true,
    });
    assert.deepEqual(overwrite.replacedIds, [first.saved.id]);
    const listAfterOverwrite = db.listSavedPrivateRooms(userA.id);
    assert.equal(listAfterOverwrite.length, 1);
    assert.equal(listAfterOverwrite[0].roomId, 'PRIV-B');
    assert.equal(db.getSavedPrivateRoom(userA.id, first.saved.id), null);

    // 5. Configurable quota for future paid tier (e.g., quota = 2) allows 2 saved rooms
    db.setUserPrivateRoomQuota(userA.id, 2);
    assert.equal(db.getUserPrivateRoomQuota(userA.id), 2);
    const secondAllowed = db.savePrivateRoomAtomic({
      userId: userA.id,
      roomId: 'PRIV-C',
      title: 'Bảng Nhóm C',
      payloadJson: JSON.stringify(createSampleBoardDoc('Bảng Nhóm C', 'C')),
      replaceExisting: false,
    });
    assert.equal(secondAllowed.quota, 2);
    assert.equal(db.listSavedPrivateRooms(userA.id).length, 2);
  } finally {
    db.close();
  }
});

test('privateRoomDrafts local storage helper excludes Public rooms, enforces size cap, and round-trips drafts', async () => {
  const sampleDoc = createSampleBoardDoc('Nháp Riêng', 'draft1');
  assert.equal(hasMeaningfulBoardContent({ strokes: [], texts: [], images: [], shapes: [], barriers: [] }), false);
  assert.equal(hasMeaningfulBoardContent(sampleDoc), true);

  // Public rooms must be rejected
  const pubRes = await savePrivateRoomDraft('ANVA-PUBLIC', {
    title: 'Public',
    document: sampleDoc,
  });
  assert.equal(pubRes.ok, false);
  assert.equal(pubRes.reason, 'public_room');
  assert.equal(await loadPrivateRoomDraft('ANVA-PUBLIC'), null);

  // Oversized payload (> 12MB) rejected cleanly
  const hugeDoc = createSampleBoardDoc('Huge', 'big');
  hugeDoc.texts[0].text = 'X'.repeat(ANVA_CONFIG.persistence.privateDraftMaxBytes + 1024);
  const bigRes = await savePrivateRoomDraft('PRIV-BIG', {
    title: 'Huge',
    document: hugeDoc,
  });
  assert.equal(bigRes.ok, false);
  assert.equal(bigRes.reason, 'too_large');

  // Normal private room draft saves, loads, and deletes cleanly
  const okRes = await savePrivateRoomDraft('priv-draft-1', {
    title: 'Nháp Riêng',
    document: sampleDoc,
  });
  assert.equal(okRes.ok, true);

  const loaded = await loadPrivateRoomDraft('PRIV-DRAFT-1');
  assert.ok(loaded);
  assert.equal(loaded!.roomId, 'PRIV-DRAFT-1');
  assert.equal(loaded!.title, 'Nháp Riêng');
  assert.equal(loaded!.document.texts[0]?.text, 'Ghi chú draft1');

  await deletePrivateRoomDraft('PRIV-DRAFT-1');
  assert.equal(await loadPrivateRoomDraft('PRIV-DRAFT-1'), null);
});
