import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import {
  assertSameOrigin, createSession, hashPassword, requireUser, SESSION_COOKIE,
  sessionCookieOptions, toAccount, verifyPassword,
} from "@/src/lib/server-auth";

export const runtime = "nodejs";

function json(body, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request) {
  try {
    const user = await requireUser(request);
    return json({ account: toAccount(user) });
  } catch (error) {
    if (error.status === 401) return json({ account: null });
    return json({ error: "Could not load your account." }, error.status || 500);
  }
}

export async function POST(request) {
  try {
    assertSameOrigin(request);
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (body.action === "register") {
      const accountType = body.role;
      const fullName = typeof body.name === "string" ? body.name.trim() : "";
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400);
      if (password.length < 12 || password.length > 128) return json({ error: "Use a password with at least 12 characters." }, 400);
      if (!["consumer", "merchant"].includes(accountType)) return json({ error: "Choose a valid account type." }, 400);
      if (fullName.length < 2 || fullName.length > 120 || phone.length > 40) return json({ error: "Check your name and phone number." }, 400);

      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) return json({ error: "An account with this email already exists." }, 409);

      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: await hashPassword(password),
          accountType,
          fullName,
          phone,
        },
        include: { merchantProfile: true, staffRoles: true },
      });
      const session = await createSession(user.id);
      const response = json({ account: toAccount(user) }, 201);
      response.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions(session.expiresAt));
      return response;
    }

    if (body.action === "login") {
      if (!email || !password) return json({ error: "Enter your email and password." }, 400);
      const user = await prisma.user.findUnique({
        where: { email },
        include: { merchantProfile: true, staffRoles: true },
      });
      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        return json({ error: "The email or password is incorrect." }, 401);
      }
      if (user.accountStatus !== "active") {
        return json({ error: "This account is suspended. Contact Kasua support." }, 403);
      }

      const isStaff = body.staff === true;
      if (isStaff ? user.staffRoles.length === 0 : user.accountType !== body.role) {
        const message = isStaff
          ? "This account has no assigned staff role. Contact your administrator."
          : `This email is registered as a ${user.accountType}. Choose that role to continue.`;
        return json({ error: message }, 403);
      }

      const session = await createSession(user.id);
      const response = json({ account: toAccount(user) });
      response.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions(session.expiresAt));
      return response;
    }

    if (body.action === "logout") {
      const token = request.cookies.get(SESSION_COOKIE)?.value;
      if (token) {
        const tokenHash = createHash("sha256").update(token).digest("hex");
        await prisma.authSession.deleteMany({ where: { tokenHash } });
      }
      const response = json({ signedOut: true });
      response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(new Date(0)), maxAge: 0 });
      return response;
    }

    return json({ error: "Unsupported authentication action." }, 400);
  } catch (error) {
    if (error.status) return json({ error: error.message }, error.status);
    console.error("Authentication request failed:", error);
    return json({ error: "Authentication is temporarily unavailable." }, 500);
  }
}
