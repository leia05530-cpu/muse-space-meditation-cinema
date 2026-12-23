DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE movies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  mood TEXT NOT NULL DEFAULT '治愈',
  genre TEXT NOT NULL DEFAULT '',
  duration_min INTEGER,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'want',
  rating INTEGER,
  pick_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  watched_at INTEGER
);
--> statement-breakpoint
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pattern_name TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  cycles INTEGER NOT NULL DEFAULT 0,
  feeling TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
