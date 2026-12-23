import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const movieShape = z.object({
  id: z.number(), title: z.string(), mood: z.string(), genre: z.string(),
  durationMin: z.number().nullable(), note: z.string(),
  status: z.enum(["want", "watched"]), rating: z.number().nullable(),
  pickCount: z.number(), createdAt: z.string(), watchedAt: z.string().nullable(),
});
const sessionShape = z.object({
  id: z.number(), patternName: z.string(), seconds: z.number(),
  cycles: z.number(), feeling: z.string(), createdAt: z.string(),
});
const ok = z.object({ ok: z.literal(true) });

export const Actions = {
  getState: defineAction({
    description: "读取片单、冥想记录与统计。",
    request: z.object({}),
    response: z.object({ movies: z.array(movieShape), sessions: z.array(sessionShape) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const movies = await db.select().from(schema.movies).orderBy(desc(schema.movies.id));
      const sessions = await db.select().from(schema.sessions).orderBy(desc(schema.sessions.id)).limit(50);
      return {
        movies: movies.map((m) => ({ ...m, createdAt: m.createdAt.toISOString(), watchedAt: m.watchedAt?.toISOString() ?? null })),
        sessions: sessions.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
      };
    },
  }),
  addMovie: defineAction({
    description: "往待看片单里加一部电影。",
    request: z.object({
      title: z.string().trim().min(1, "先写片名").max(80),
      mood: z.string().trim().min(1).max(12),
      genre: z.string().trim().max(30).default(""),
      durationMin: z.number().int().min(1).max(600).nullable().default(null),
      note: z.string().trim().max(200).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.movies).values(args).returning();
      if (!row) throw new Error("添加失败，请重试");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),
  updateMovie: defineAction({
    description: "修改一部电影的片名、氛围、类型、时长或备注。",
    request: z.object({
      id: z.number().int(),
      title: z.string().trim().min(1, "先写片名").max(80),
      mood: z.string().trim().min(1).max(12),
      genre: z.string().trim().max(30),
      durationMin: z.number().int().min(1).max(600).nullable(),
      note: z.string().trim().max(200),
    }),
    response: ok,
    async handler(ctx, args): Promise<z.infer<typeof ok>> {
      const { id, ...rest } = args;
      await ctx.db<typeof schema>().update(schema.movies).set(rest).where(eq(schema.movies.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  deleteMovie: defineAction({
    description: "从片单删除一部电影。",
    request: z.object({ id: z.number().int() }),
    response: ok,
    async handler(ctx, args): Promise<z.infer<typeof ok>> {
      await ctx.db<typeof schema>().delete(schema.movies).where(eq(schema.movies.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  setWatched: defineAction({
    description: "标记电影已看或移回待看，并可评分。",
    request: z.object({
      id: z.number().int(),
      watched: z.boolean(),
      rating: z.number().int().min(1).max(5).nullable().default(null),
    }),
    response: ok,
    async handler(ctx, args): Promise<z.infer<typeof ok>> {
      await ctx.db<typeof schema>().update(schema.movies).set({
        status: args.watched ? "watched" : "want",
        watchedAt: args.watched ? new Date() : null,
        rating: args.watched ? args.rating : null,
      }).where(eq(schema.movies.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  recordPick: defineAction({
    description: "记录转盘选中了这部电影一次。",
    request: z.object({ id: z.number().int() }),
    response: ok,
    async handler(ctx, args): Promise<z.infer<typeof ok>> {
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.movies).where(eq(schema.movies.id, args.id));
      if (row) await db.update(schema.movies).set({ pickCount: row.pickCount + 1 }).where(eq(schema.movies.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
  logSession: defineAction({
    description: "保存一次完成的冥想呼吸记录。",
    request: z.object({
      patternName: z.string().trim().min(1).max(30),
      seconds: z.number().int().min(1).max(7200),
      cycles: z.number().int().min(0).max(500),
      feeling: z.string().trim().max(60).default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.sessions).values(args).returning();
      if (!row) throw new Error("保存失败，请重试");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),
  deleteSession: defineAction({
    description: "删除一条冥想记录。",
    request: z.object({ id: z.number().int() }),
    response: ok,
    async handler(ctx, args): Promise<z.infer<typeof ok>> {
      await ctx.db<typeof schema>().delete(schema.sessions).where(eq(schema.sessions.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
