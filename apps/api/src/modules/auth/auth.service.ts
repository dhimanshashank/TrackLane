import type { Database } from "@tracklane/db";
import type { LoginBody, SignupBody } from "./auth.schemas";
import {
  generateSessionToken,
  hashSessionToken,
  SESSION_TTL_SECONDS,
  sessionExpiresAt,
  SHORT_SESSION_TTL_SECONDS,
} from "./session-token";
import * as authRepo from "./auth.repository";
import * as workspaceRepo from "../workspaces/workspaces.repository";
import { hashPassword, verifyPassword } from "./password";
import { conflict, unauthorized } from "../../lib/errors";
import { isUniqueViolation } from "../../lib/db-errors";

const dummyHash = hashPassword("dummy-password-for-timing-only");

const invalidCredentials = () => unauthorized("Invalid email or password", "INVALID_CREDENTIALS");

export interface SessionMeta {
  userAgent: string | null;
  ip: string | null;
}

async function createSession(
  db: Database,
  userId: string,
  meta: SessionMeta,
  ttlSeconds: number = SESSION_TTL_SECONDS,
) {
  const token = generateSessionToken();

  await authRepo.insertSession(db, {
    user_id: userId,
    token_hash: hashSessionToken(token),
    user_agent: meta.userAgent,
    ip: meta.ip,
    expires_at: sessionExpiresAt(new Date(), ttlSeconds),
  });

  return token;
}

export async function signup(db: Database, input: SignupBody, meta: SessionMeta) {
  const hashedPassword = await hashPassword(input.password);

  // one transaction for user and workspace creation
  try {
    return await db.transaction().execute(async (trx) => {
      const user = await authRepo.insertUser(trx, {
        email: input.email,
        first_name: input.first_name,
        last_name: input.last_name ?? null,
        password_hash: hashedPassword,
      });

      const workspace = await workspaceRepo.insertWorkspace(trx, {
        name: `${input.first_name}'s workspace`,
        key_prefix: "TL",
        created_by: user.id,
      });

      await workspaceRepo.insertMember(trx, {
        workspace_id: workspace.id,
        user_id: user.id,
        role: "owner",
      });

      const token = await createSession(trx, user.id, meta);

      return { user, token };
    });
  } catch (err) {
    if (isUniqueViolation(err, "users_email_key")) {
      throw conflict("An account with this email already exists", "EMAIL_TAKEN");
    }
    throw err;
  }
}

export async function login(db: Database, input: LoginBody, meta: SessionMeta) {
  const user = await authRepo.findUserByEmail(db, input.email);

  if (!user) {
    await verifyPassword(await dummyHash, input.password);
    throw invalidCredentials();
  }

  if (!(await verifyPassword(user.password_hash, input.password))) {
    throw invalidCredentials();
  }

  const ttl = input.stay_signed_in ? SESSION_TTL_SECONDS : SHORT_SESSION_TTL_SECONDS;
  const token = await createSession(db, user.id, meta, ttl);
  const { password_hash: _, ...publicUser } = user;

  return { user: publicUser, token };
}

export async function logout(db: Database, token: string) {
  await authRepo.deleteSessionsByTokenHash(db, hashSessionToken(token));
}

export async function getUserBySessionToken(db: Database, token: string) {
  // hashSessionToken is synchronous (sha256 is fast), so no await here.
  const hashedToken = hashSessionToken(token);

  // The DB call is the async part: without await, `user` is a Promise, and `?? null` never runs.
  const user = await authRepo.findSessionUser(db, hashedToken);
  return user ?? null;
}
