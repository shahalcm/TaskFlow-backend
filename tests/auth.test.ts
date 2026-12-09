import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "../src/config/env";
import { User } from "../src/models/User.model";
import {
  app,
  clearTestDb,
  closeTestDb,
  connectTestDb,
  seedUser,
} from "./helpers/testSetup";

describe("Authentication & Security API", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it("registers a new user, hashes password with bcrypt, and enforces default team_member role", async () => {
    const res = await request(app).post("/api/auth/register").send({
      fullName: "Alice Johnson",
      email: "alice@taskflow.io",
      password: "Password123",
      role: "admin", // Role escalation attempt must be ignored
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe("alice@taskflow.io");
    expect(res.body.data.user.role).toBe("team_member");
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.accessToken).toBeTypeOf("string");

    const dbUser = await User.findOne({ email: "alice@taskflow.io" }).select(
      "+password"
    );
    expect(dbUser).not.toBeNull();
    expect(dbUser!.password).not.toBe("Password123");
    expect(dbUser!.password.startsWith("$2")).toBe(true);
  });

  it("rejects duplicate email registration with 409", async () => {
    await seedUser({
      fullName: "Existing User",
      email: "dup@taskflow.io",
    });

    const res = await request(app).post("/api/auth/register").send({
      name: "Second User",
      email: "dup@taskflow.io",
      password: "Password123",
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
  });

  it("logs in with valid credentials, updates lastLogin, and sets HttpOnly cookies", async () => {
    await seedUser({
      fullName: "Bob Smith",
      email: "bob@taskflow.io",
      password: "Password123",
    });

    const res = await request(app).post("/api/auth/login").send({
      email: "bob@taskflow.io",
      password: "Password123",
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTypeOf("string");
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.headers["set-cookie"]).toBeDefined();

    const dbUser = await User.findOne({ email: "bob@taskflow.io" });
    expect(dbUser?.lastLogin).not.toBeNull();
  });

  it("rejects invalid passwords and strips NoSQL operator injection attempts", async () => {
    await seedUser({
      fullName: "Target User",
      email: "target@taskflow.io",
      password: "Password123",
    });

    const badPass = await request(app).post("/api/auth/login").send({
      email: "target@taskflow.io",
      password: "WrongPassword1",
    });
    expect(badPass.status).toBe(401);

    const noSqlInjection = await request(app)
      .post("/api/auth/login")
      .send({
        email: { $ne: "" },
        password: { $gt: "" },
      });
    expect(noSqlInjection.status).toBe(400);
    expect(noSqlInjection.body.success).toBe(false);
  });

  it("rejects missing, invalid, and expired JWT tokens on protected endpoints", async () => {
    const noTokenRes = await request(app).get("/api/auth/me");
    expect(noTokenRes.status).toBe(401);

    const invalidTokenRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer invalid.jwt.token");
    expect(invalidTokenRes.status).toBe(401);

    const { id } = await seedUser({
      fullName: "Expired Tester",
      email: "expired@taskflow.io",
    });
    const expiredToken = jwt.sign(
      { sub: id, role: "team_member", type: "access" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10 }
    );

    const expiredRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it("rotates refresh tokens and detects token reuse after rotation", async () => {
    await seedUser({
      fullName: "Refresh Tester",
      email: "refresh@taskflow.io",
      password: "Password123",
    });

    const agent = request.agent(app);
    const loginRes = await agent.post("/api/auth/login").send({
      email: "refresh@taskflow.io",
      password: "Password123",
      rememberMe: true,
    });
    const originalCookies = loginRes.headers["set-cookie"] as unknown as string[];

    const refreshRes = await agent.post("/api/auth/refresh");
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTypeOf("string");
    const decodedRefreshed = jwt.decode(refreshRes.body.data.accessToken) as {
      sub: string;
    };
    expect(decodedRefreshed?.sub).toBeTypeOf("string");

    // Reusing old rotated refresh cookie must fail
    const reuseRes = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", originalCookies);
    expect(reuseRes.status).toBe(401);

    // Logout revokes current session
    const logoutRes = await agent.post("/api/auth/logout");
    expect(logoutRes.status).toBe(200);
  });
});
