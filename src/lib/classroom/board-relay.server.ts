/**
 * Shared classroom board. The position lives in the database so both browsers
 * stay in sync even when a direct voice connection cannot form. Voice itself
 * still travels peer-to-peer.
 */
import { Chess } from "chess.js";
import { z } from "zod";
import { EMPTY_SCORE } from "@/lib/classroom/desk";
import { getSql, type Sql } from "@/lib/db";

const ROOM = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const square = z.string().regex(/^[a-h][1-8]$/);

const seat = z.union([z.literal(0), z.literal(1)]);
const result = z.enum(["1-0", "0-1", "1/2-1/2"]);
const scoreSchema = z.object({
  names: z.tuple([z.string().max(40), z.string().max(40)]),
  whiteSeat: seat,
  games: z
    .array(
      z.object({
        whiteSeat: seat,
        result,
        reason: z.string().max(40),
        moves: z.string().max(4000),
      }),
    )
    .max(30),
  carried: z.tuple([z.number().min(0), z.number().min(0)]),
  ended: z.object({ result, reason: z.string().max(40), counted: z.boolean() }).nullable(),
});

const payloadSchema = z.object({
  fen: z.string().min(15).max(120),
  rootFen: z.string().min(15).max(120),
  history: z
    .array(
      z.object({
        san: z.string().min(1).max(12),
        from: square,
        to: square,
      }),
    )
    .max(400),
  marks: z.array(square).max(64),
  arrows: z.array(z.object({ from: square, to: square })).max(32),
  note: z.string().max(280),
  updatedBy: z.string().max(40),
  // Classrooms saved before the scoreboard existed have no score yet.
  score: scoreSchema.default(EMPTY_SCORE),
});

export type BoardPayload = z.infer<typeof payloadSchema>;

const globalRef = globalThis as typeof globalThis & {
  __classroomSchemaPromise__?: Promise<void>;
};

function ensureSchema(sql: Sql): Promise<void> {
  globalRef.__classroomSchemaPromise__ ??= (async () => {
    await sql.query(
      `CREATE TABLE IF NOT EXISTS classroom_boards (
         room TEXT PRIMARY KEY,
         seq BIGINT NOT NULL,
         payload JSONB NOT NULL,
         updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
       )`,
    );
  })().catch((err) => {
    globalRef.__classroomSchemaPromise__ = undefined;
    throw err;
  });
  return globalRef.__classroomSchemaPromise__;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function parsePayload(value: unknown): BoardPayload | null {
  const raw = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  const parsed = payloadSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

async function readBoard(
  sql: Sql,
  room: string,
): Promise<{ seq: number; payload: BoardPayload | null }> {
  const rows = await sql.query<{ seq: number | string; payload: unknown }>(
    `SELECT seq, payload FROM classroom_boards WHERE room = $1`,
    [room],
  );
  const row = rows[0];
  if (!row) return { seq: 0, payload: null };
  return { seq: Number(row.seq), payload: parsePayload(row.payload) };
}

async function maybePrune(sql: Sql) {
  if (Math.random() > 0.02) return;
  await sql.query(`DELETE FROM classroom_boards WHERE updated_at < now() - interval '12 hours'`);
}

function fenOk(fen: string): boolean {
  try {
    const chess = new Chess(fen);
    return chess.fen().length > 0;
  } catch {
    return false;
  }
}

async function handleGet(url: URL): Promise<Response> {
  const room = url.searchParams.get("room") ?? "";
  if (!ROOM.safeParse(room).success) return json({ error: "invalid room" }, 400);
  const sql = await getSql();
  await ensureSchema(sql);
  await maybePrune(sql);
  return json(await readBoard(sql, room));
}

async function handlePost(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  const parsed = z
    .object({
      room: ROOM,
      expected: z.number().int().min(0),
      payload: payloadSchema,
    })
    .safeParse(body);
  if (!parsed.success) return json({ error: "invalid request" }, 400);
  const { room, expected, payload } = parsed.data;
  if (!fenOk(payload.fen) || !fenOk(payload.rootFen))
    return json({ error: "invalid position" }, 400);

  const sql = await getSql();
  await ensureSchema(sql);
  const encoded = JSON.stringify(payload);

  if (expected === 0) {
    const inserted = await sql.query<{ seq: number | string; payload: unknown }>(
      `INSERT INTO classroom_boards (room, seq, payload)
       VALUES ($1, 1, $2::jsonb)
       ON CONFLICT (room) DO NOTHING
       RETURNING seq, payload`,
      [room, encoded],
    );
    if (inserted[0]) {
      return json({ seq: Number(inserted[0].seq), payload: parsePayload(inserted[0].payload) });
    }
    const current = await readBoard(sql, room);
    return json(current, 409);
  }

  const updated = await sql.query<{ seq: number | string; payload: unknown }>(
    `UPDATE classroom_boards
     SET seq = seq + 1, payload = $3::jsonb, updated_at = now()
     WHERE room = $1 AND seq = $2
     RETURNING seq, payload`,
    [room, expected, encoded],
  );
  if (updated[0]) {
    return json({ seq: Number(updated[0].seq), payload: parsePayload(updated[0].payload) });
  }
  const current = await readBoard(sql, room);
  return json(current, 409);
}

export async function handleBoard(request: Request): Promise<Response> {
  try {
    if (request.method === "GET") return await handleGet(new URL(request.url));
    if (request.method === "POST") return await handlePost(request);
    return json({ error: "method not allowed" }, 405);
  } catch (error) {
    console.error("[board] relay error:", error);
    return json({ error: "board failed" }, 500);
  }
}
