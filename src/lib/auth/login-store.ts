import "server-only";
import { db } from "@/lib/db";
import type { LoginAttemptStore } from "./rate-limit";

export const prismaLoginAttemptStore: LoginAttemptStore = {
  countFailuresSince: (ip, since) =>
    db.loginAttempt.count({ where: { ip, success: false, createdAt: { gte: since } } }),
  record: async (ip, success) => {
    await db.loginAttempt.create({ data: { ip, success } });
  },
};
