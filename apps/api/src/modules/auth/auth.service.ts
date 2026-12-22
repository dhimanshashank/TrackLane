import type { Database } from "@tracklane/db";
import type { ChangePasswordBody, LoginBody, SignupBody, UpdateMeBody } from "./auth.schemas";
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
import { badRequest, conflict, forbidden, unauthorized } from "../../lib/errors";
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

const wrongPassword = () => forbidden("The current password is not right", "WRONG_PASSWORD");

// Name and email (U3). A new email needs the current password: a stolen session alone must not
// be enough to take the account over.
export async function updateMe(db: Database, userId: string, patch: UpdateMeBody) {
  const current = await authRepo.findUserWithPasswordById(db, userId);

  const emailChanges = patch.email !== undefined && patch.email !== current.email;
  if (emailChanges) {
    if (patch.current_password === undefined) {
      throw badRequest("Enter your current password to change your email", "PASSWORD_REQUIRED");
    }
    if (!(await verifyPassword(current.password_hash, patch.current_password))) {
      throw wrongPassword();
    }
  }

  const changes = {
    ...(patch.first_name !== undefined ? { first_name: patch.first_name } : {}),
    ...(patch.last_name !== undefined ? { last_name: patch.last_name } : {}),
    ...(emailChanges ? { email: patch.email } : {}),
  };
  if (Object.keys(changes).length === 0) {
    const { password_hash: _, ...publicUser } = current;
    return publicUser;
  }

  try {
    return await authRepo.updateUser(db, userId, changes);
  } catch (err) {
    if (isUniqueViolation(err, "users_email_key")) {
      throw conflict("An account with this email already exists", "EMAIL_TAKEN");
    }
    throw err;
  }
}

// A new password signs out every other device. This device keeps its session.
export async function changePassword(
  db: Database,
  userId: string,
  currentToken: string,
  input: ChangePasswordBody,
) {
  const current = await authRepo.findUserWithPasswordById(db, userId);
  if (!(await verifyPassword(current.password_hash, input.current_password))) {
    throw wrongPassword();
  }
  if (input.new_password === input.current_password) {
    throw badRequest("Choose a password you have not used here", "PASSWORD_UNCHANGED");
  }

  const hashed = await hashPassword(input.new_password);
  return db.transaction().execute(async (trx) => {
    await authRepo.updateUser(trx, userId, { password_hash: hashed });
    const signedOut = await authRepo.deleteOtherSessions(
      trx,
      userId,
      hashSessionToken(currentToken),
    );
    return { signed_out: signedOut };
  });
}

export async function listSessions(db: Database, userId: string, currentToken: string) {
  const currentHash = hashSessionToken(currentToken);
  const rows = await authRepo.listLiveSessions(db, userId);

  return rows.map(({ token_hash, ...session }) => ({
    ...session,
    current: token_hash === currentHash,
  }));
}

export async function signOutOtherDevices(db: Database, userId: string, currentToken: string) {
  const signedOut = await authRepo.deleteOtherSessions(db, userId, hashSessionToken(currentToken));
  return { signed_out: signedOut };
}
