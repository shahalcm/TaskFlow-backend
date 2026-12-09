import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  app,
  clearTestDb,
  closeTestDb,
  connectTestDb,
  seedUser,
} from "./helpers/testSetup";

describe("Users, Profile, Preferences, Notifications & Admin RBAC", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it("allows profile and preferences updates and restricts admin role endpoints", async () => {
    const admin = await seedUser({
      fullName: "System Admin",
      email: "sysadmin@taskflow.io",
      role: "admin",
    });
    const member = await seedUser({
      fullName: "Member User",
      email: "member@taskflow.io",
      role: "team_member",
    });

    // Team member updates own profile
    const profileRes = await request(app)
      .patch("/api/users/profile")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        fullName: "Member Updated",
        jobTitle: "Frontend Developer",
        department: "Engineering",
      });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.fullName).toBe("Member Updated");
    expect(profileRes.body.data.jobTitle).toBe("Frontend Developer");

    // Reject unsafe avatar URL schemes (XSS protection)
    const unsafeAvatarRes = await request(app)
      .patch("/api/users/profile")
      .set("Authorization", `Bearer ${member.token}`)
      .send({ avatarUrl: "javascript:alert(1)" });
    expect(unsafeAvatarRes.status).toBe(400);

    // Team member updates preferences
    const prefsRes = await request(app)
      .patch("/api/users/preferences")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        theme: "dark",
        compactMode: true,
        notifications: { weeklyDigest: true },
      });
    expect(prefsRes.status).toBe(200);
    expect(prefsRes.body.data.theme).toBe("dark");
    expect(prefsRes.body.data.compactMode).toBe(true);
    expect(prefsRes.body.data.notifications.weeklyDigest).toBe(true);

    // Team member cannot escalate their own or others' role
    const escalateRes = await request(app)
      .patch(`/api/users/${member.id}/role`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ role: "admin" });
    expect(escalateRes.status).toBe(403);

    // Admin can promote member to project_manager
    const promoteRes = await request(app)
      .patch(`/api/users/${member.id}/role`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ role: "project_manager" });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.role).toBe("project_manager");

    // Team search & role filter
    const listRes = await request(app)
      .get("/api/users?search=Updated&role=project_manager")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(member.id);
  });

  it("prevents IDOR on notifications and supports mark-read & mark-all-read", async () => {
    const admin = await seedUser({
      fullName: "Admin Lead",
      email: "adminlead@taskflow.io",
      role: "admin",
    });
    const devA = await seedUser({
      fullName: "Dev Alpha",
      email: "alpha@taskflow.io",
      role: "team_member",
    });
    const devB = await seedUser({
      fullName: "Dev Beta",
      email: "beta@taskflow.io",
      role: "team_member",
    });

    const projRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: "Notification Test Project",
        description: "Verify notification ownership",
        startDate: "2026-12-01",
        endDate: "2026-12-30",
        managerId: admin.id,
        memberIds: [devA.id],
      });
    const projectId = projRes.body.data.id as string;

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        title: "Review PR",
        description: "Check notifications",
        projectId,
        assigneeId: devA.id,
        priority: "medium",
        status: "pending",
        dueDate: "2026-12-22",
      });

    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${devA.token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.length).toBeGreaterThanOrEqual(2);
    const firstNotifId = notifRes.body.data[0].id as string;

    // DevB cannot read/mark/delete DevA's notification
    const idorRead = await request(app)
      .patch(`/api/notifications/${firstNotifId}/read`)
      .set("Authorization", `Bearer ${devB.token}`);
    expect(idorRead.status).toBe(403);

    const idorDelete = await request(app)
      .delete(`/api/notifications/${firstNotifId}`)
      .set("Authorization", `Bearer ${devB.token}`);
    expect(idorDelete.status).toBe(403);

    // DevA marks all read -> unread count becomes 0
    const markAll = await request(app)
      .patch("/api/notifications/read-all")
      .set("Authorization", `Bearer ${devA.token}`);
    expect(markAll.status).toBe(200);

    const unreadCount = await request(app)
      .get("/api/notifications/unread-count")
      .set("Authorization", `Bearer ${devA.token}`);
    expect(unreadCount.status).toBe(200);
    expect(unreadCount.body.data.unreadCount).toBe(0);
  });
});
