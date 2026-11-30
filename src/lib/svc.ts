import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";

/** One error type for every service: `code` is shown to people as a translated message, never the raw text. */
export class AppError extends Error {
  constructor(public code: string, public detail?: string) {
    super(code);
  }
}

export type Tx = Prisma.TransactionClient;
export const inTx = <T>(fn: (tx: Tx) => Promise<T>) => db.$transaction(fn, { maxWait: 15_000, timeout: 30_000 });
export const log = (tx: Tx | typeof db, actor: string, action: string, entity: string, entityId?: string, detail?: string) => tx.activityLog.create({ data: { actor, action, entity, entityId, detail } });
export const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
/** Per-key advisory lock held until the transaction ends: simultaneous requests for one key run one after the other. */
export const lock = (tx: Tx, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
export const text = (min: number, max: number) => z.string().trim().min(min).max(max);
export const lines = (s: string) => s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

/** Runs a service call and returns its AppError code ("OK" when it worked): handy in tests. */
export async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "OK";
  } catch (e) {
    return e instanceof AppError ? e.code : String(e);
  }
}
