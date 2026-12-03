"use server";

import { headers } from "next/headers";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { z } from "zod";
import { env } from "@/env";
import { verifyCredentials } from "@/lib/auth/credentials";
import { prismaLoginAttemptStore } from "@/lib/auth/login-store";
import { clientIpFromHeaders, hashIp, isLoginBlocked } from "@/lib/auth/rate-limit";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { clearSessionCookie, createSessionCookie } from "@/lib/auth/session";
import { logger } from "@/lib/logger";
import { t } from "@/i18n";

export interface LoginState {
  error?: string;
  username?: string;
}

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(200),
  next: z.string().max(500).optional(),
});

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
    next: formData.get("next") ?? undefined,
  });
  if (!parsed.success) return { error: t.login.errors.missingFields };
  const { username, password, next } = parsed.data;

  const ipKey = hashIp(clientIpFromHeaders(await headers()), env.AUTH_SECRET);
  if (await isLoginBlocked(prismaLoginAttemptStore, ipKey)) {
    logger.warn("login_blocked", { ipKey });
    return { error: t.login.errors.tooManyAttempts, username };
  }

  const user = await verifyCredentials(env.AUTH_USERS, username, password);
  await prismaLoginAttemptStore.record(ipKey, user !== null);
  if (!user) {
    logger.info("login_failed", { ipKey });
    return { error: t.login.errors.invalidCredentials, username };
  }

  await createSessionCookie(user);
  logger.info("login_succeeded", { ipKey });
  // Validated same-origin path; typed routes cannot know it statically.
  redirect(safeRedirectPath(next) as Route);
}

export async function logoutAction(): Promise<void> {
  await clearSessionCookie();
  redirect("/login");
}
