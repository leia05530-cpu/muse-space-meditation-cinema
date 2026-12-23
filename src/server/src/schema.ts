import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const movies = sqliteTable("movies", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  mood: text("mood").notNull().default("治愈"),
  genre: text("genre").notNull().default(""),
  durationMin: integer("duration_min"),
  note: text("note").notNull().default(""),
  status: text("status", { enum: ["want", "watched"] }).notNull().default("want"),
  rating: integer("rating"),
  pickCount: integer("pick_count").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  watchedAt: integer("watched_at", { mode: "timestamp_ms" }),
});

export const sessions = sqliteTable("sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  patternName: text("pattern_name").notNull(),
  seconds: integer("seconds").notNull(),
  cycles: integer("cycles").notNull().default(0),
  feeling: text("feeling").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
