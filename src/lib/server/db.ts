import { env } from "node:process"
import { DatabaseSync } from "node:sqlite"
import { mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"

const databasePath = resolve(env.WISH_DB_PATH?.trim() || "wishes.sqlite")
mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 })
export const db = new DatabaseSync(databasePath)
db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;")
db.exec("BEGIN IMMEDIATE")
try {
	const old = db
		.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'wishes'")
		.get()
	if (
		old &&
		!db
			.prepare("PRAGMA table_info(wishes)")
			.all()
			.some((column) => (column as { name: string }).name === "owner_id")
	) {
		db.exec("ALTER TABLE wishes RENAME TO wishes_legacy")
	}
	db.exec(`CREATE TABLE IF NOT EXISTS wishes (
  owner_id TEXT NOT NULL,
  media_id TEXT NOT NULL,
  media_json TEXT NOT NULL,
  seasons_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (owner_id, media_id)
 );
 CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  server_url TEXT NOT NULL,
  server_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  access_token TEXT NOT NULL,
  device_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS login_attempts (
  address TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
 );
 CREATE TABLE IF NOT EXISTS title_progress (
 server_id TEXT NOT NULL, media_id TEXT NOT NULL, status TEXT NOT NULL,
 PRIMARY KEY(server_id,media_id)
 );
 CREATE TRIGGER IF NOT EXISTS clear_title_progress AFTER DELETE ON wishes
 BEGIN
 DELETE FROM title_progress WHERE media_id=OLD.media_id AND server_id=json_extract(OLD.owner_id,'$[0]')
 AND NOT EXISTS (SELECT 1 FROM wishes WHERE media_id=OLD.media_id
 AND json_extract(owner_id,'$[0]')=json_extract(OLD.owner_id,'$[0]'));
 END;`)
	if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='progress'").get()) {
		db.exec(`INSERT OR IGNORE INTO title_progress
 SELECT json_extract(owner_id,'$[0]'), media_id,
 CASE MAX(CASE status WHEN 'Downloading' THEN 2 WHEN 'Approved' THEN 1 ELSE 0 END)
 WHEN 2 THEN 'Downloading' WHEN 1 THEN 'Approved' ELSE 'Pending' END
 FROM progress GROUP BY 1,2;
 ALTER TABLE progress RENAME TO progress_legacy;`)
	}
	db.exec(`CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 owner_id TEXT NOT NULL, media_id TEXT NOT NULL, status TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
 unread INTEGER NOT NULL DEFAULT 1,
 FOREIGN KEY(owner_id,media_id) REFERENCES wishes(owner_id,media_id) ON DELETE CASCADE
 );
 CREATE INDEX IF NOT EXISTS notification_inbox ON notifications(owner_id,id DESC);
 CREATE TABLE IF NOT EXISTS available_wishes (
 owner_id TEXT NOT NULL, media_id TEXT NOT NULL,
 PRIMARY KEY(owner_id,media_id),
 FOREIGN KEY(owner_id,media_id) REFERENCES wishes(owner_id,media_id) ON DELETE CASCADE
 );
 CREATE TRIGGER IF NOT EXISTS notify_available AFTER INSERT ON available_wishes
 BEGIN
 INSERT INTO notifications(owner_id,media_id,status) VALUES(NEW.owner_id,NEW.media_id,'Available');
 END;
 `)
	if (
		!db
			.prepare("PRAGMA table_info(wishes)")
			.all()
			.some((column) => (column as { name: string }).name === "requester_name")
	) {
		db.exec("ALTER TABLE wishes ADD COLUMN requester_name TEXT")
	}
	db.exec(`CREATE TABLE IF NOT EXISTS admin_notification_reads (
 admin_owner TEXT NOT NULL, notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
 PRIMARY KEY(admin_owner,notification_id)
 );
 CREATE TRIGGER IF NOT EXISTS notify_request AFTER INSERT ON wishes
 BEGIN
 INSERT INTO notifications(owner_id,media_id,status) VALUES(NEW.owner_id,NEW.media_id,'Requested');
 END;
 CREATE TABLE IF NOT EXISTS season_cache (
 media_id TEXT PRIMARY KEY, seasons TEXT, next_check INTEGER NOT NULL
 );`)
	if (
		!db
			.prepare("PRAGMA table_info(wishes)")
			.all()
			.some((column) => column.name === "priority")
	) {
		db.exec(
			"ALTER TABLE wishes ADD COLUMN priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Low','Normal','High'))"
		)
	}
	for (const table of ["notifications", "title_progress"]) {
		if (
			!db
				.prepare(`PRAGMA table_info(${table})`)
				.all()
				.some((column) => (column as { name: string }).name === "actor")
		) {
			db.exec(`ALTER TABLE ${table} ADD COLUMN actor TEXT`)
		}
		if (
			!db
				.prepare(`PRAGMA table_info(${table})`)
				.all()
				.some((column) => (column as { name: string }).name === "reason")
		) {
			db.exec(`ALTER TABLE ${table} ADD COLUMN reason TEXT`)
		}
	}
	db.exec(`DROP TRIGGER IF EXISTS notify_tracking;
 CREATE TRIGGER notify_tracking BEFORE INSERT ON title_progress
 WHEN NEW.status != COALESCE((SELECT status FROM title_progress WHERE server_id=NEW.server_id AND media_id=NEW.media_id),'Pending')
 OR NEW.reason IS NOT (SELECT reason FROM title_progress WHERE server_id=NEW.server_id AND media_id=NEW.media_id)
 BEGIN
 INSERT INTO notifications(owner_id,media_id,status,reason,actor,actor_owner)
 SELECT owner_id,media_id,NEW.status,NEW.reason,NEW.actor,NEW.actor_owner FROM wishes
 WHERE media_id=NEW.media_id AND json_extract(owner_id,'$[0]')=NEW.server_id;
 END;
 CREATE TABLE IF NOT EXISTS request_comments (
 id INTEGER PRIMARY KEY, owner_id TEXT NOT NULL, media_id TEXT NOT NULL,
 author TEXT NOT NULL, admin INTEGER NOT NULL, body TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 FOREIGN KEY(owner_id,media_id) REFERENCES wishes(owner_id,media_id) ON DELETE CASCADE
 );
 CREATE INDEX IF NOT EXISTS comments_by_request ON request_comments(owner_id,media_id);
 `)
	for (const table of ["notifications", "request_comments", "title_progress"]) {
		if (
			!db
				.prepare(`PRAGMA table_info(${table})`)
				.all()
				.some((column) => (column as { name: string }).name === "actor_owner")
		) {
			db.exec(`ALTER TABLE ${table} ADD COLUMN actor_owner TEXT`)
		}
	}
	db.exec(`CREATE TRIGGER IF NOT EXISTS notify_comment AFTER INSERT ON request_comments
 BEGIN
 INSERT INTO notifications(owner_id,media_id,status,actor,actor_owner)
 VALUES(NEW.owner_id,NEW.media_id,'Discussion',NEW.author,NEW.actor_owner);
 END;
 PRAGMA user_version = 11; COMMIT;`)
} catch (cause) {
	db.exec("ROLLBACK")
	throw cause
}
