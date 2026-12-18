import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { hasStaffRole } from "./admin-workflow-utils.js";
import { prisma } from "./prisma.js";

const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = "smart-kas-session";
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export class AuthenticationError extends Error {
  constructor(message = "Sign in to continue.", status = 401) {
    super(message);
    this.name = "AuthenticationError";
    this.status = status;
  }
}

export function assertSameOrigin(request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim()
    || request.nextUrl.protocol.replace(/:$/, "");

  if (origin) {
    let originMatchesRequest = false;
    try {
      originMatchesRequest = Boolean(host)
        && new URL(origin).origin === new URL(`${protocol}://${host}`).origin;
    } catch {
      originMatchesRequest = false;
    }

    if (!originMatchesRequest) {
      throw new AuthenticationError("Cross-origin requests are not allowed.", 403);
    }
  }
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    throw new AuthenticationError("Cross-origin requests are not allowed.", 403);
  }
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derivedKey = await scrypt(password, salt, 64);
  return `${salt.toString("hex")}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  const [saltHex, keyHex] = storedHash.split(":");
  if (!saltHex || !keyHex || !/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(keyHex)) {
    return false;
  }
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), 64);
  const expected = Buffer.from(keyHex, "hex");
  return timingSafeEqual(actual, expected);
}

export async function requireUser(request) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token || token.length !== 64) throw new AuthenticationError();

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const session = await prisma.authSession.findUnique({
    where: { tokenHash },
    include: { user: { include: { merchantProfile: true, staffRoles: true } } },
  });
  if (!session || session.expiresAt <= new Date()) {
    if (session) await prisma.authSession.delete({ where: { id: session.id } });
    throw new AuthenticationError("Your session has expired. Sign in again.");
  }
  if (session.user.accountStatus !== "active") {
    throw new AuthenticationError("This account is suspended. Contact Kasua support.", 403);
  }
  return session.user;
}

export function requireAccountType(user, accountType) {
  if (user.accountType !== accountType) {
    throw new AuthenticationError(`${accountType === "consumer" ? "Customer" : "Merchant"} account required.`, 403);
  }
}

export function requireStaffRole(user, ...roles) {
  const assignedRoles = user.staffRoles.map(item => item.role);
  if (!roles.some(role => hasStaffRole(assignedRoles, role))) {
    throw new AuthenticationError("You do not have permission to perform this action.", 403);
  }
}

export function toAccount(user) {
  const merchant = user.merchantProfile;
  const account = {
    id: user.id,
    role: user.staffRoles.length ? "staff" : user.accountType,
    name: user.fullName,
    email: user.email,
    phone: user.phone,
    accountStatus: user.accountStatus,
    staffRoles: user.staffRoles.map(item => item.role),
    verificationStatus: merchant?.verificationStatus || (user.accountType === "merchant" ? "pending" : "active"),
    reviewFeedback: merchant?.reviewFeedback || "",
    application: merchant ? {
      stall: merchant.storeName,
      market: merchant.marketName,
      stallNumber: merchant.stallNumber,
      landmark: merchant.landmark,
      submittedAt: merchant.submittedAt,
      identityDocumentType: merchant.identityDocumentType,
      identityDocumentPath: merchant.identityDocumentPath,
      identityDocumentAssetId: merchant.identityDocumentAssetId,
      businessEvidenceType: merchant.businessEvidenceType,
      businessDocumentPath: merchant.businessDocumentPath,
      businessDocumentAssetId: merchant.businessDocumentAssetId,
      acceptedPolicyVersion: merchant.acceptedPolicyVersion,
      acceptedPolicyAt: merchant.acceptedPolicyAt,
    } : null,
  };
  return account;
}

export async function createSession(userId) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
  await prisma.authSession.create({ data: { tokenHash, userId, expiresAt } });
  return { token, expiresAt };
}

export function sessionCookieOptions(expiresAt) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  };
}
