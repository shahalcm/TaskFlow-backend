import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Task } from "../src/models/Task.model";
import {
  app,
  clearTestDb,
  closeTestDb,
  connectTestDb,
  seedUser,
} from "./helpers/testSetup";

describe("Project Management & Authorization API", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it("allows project_manager to create project, blocks team_member from creating, and enforces project visibility", async () => {
    const pm = await seedUser({
      fullName: "PM Lead",
      email: "pm@taskflow.io",
      role: "project_manager",
    });
    const member = await seedUser({
      fullName: "Dev Member",
      email: "dev@taskflow.io",
      role: "team_member",
    });
    const outsider = await seedUser({
      fullName: "Outsider User",
      email: "outsider@taskflow.io",
      role: "team_member",
    });

    // Team member cannot create projects
    const forbiddenCreate = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${member.token}`)
      .send({
        name: "Unauthorized Project",
        description: "Should fail",
        startDate: "2026-12-01",
        endDate: "2026-12-20",
        status: "active",
      });
    expect(forbiddenCreate.status).toBe(403);

    // PM creates project with member included
    const createRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        name: "TaskFlow Launch",
        description: "Core SaaS launch roadmap",
        startDate: "2026-12-01",
        endDate: "2026-12-30",
        status: "active",
        managerId: pm.id,
        memberIds: [member.id],
      });
    expect(createRes.status).toBe(201);
    const projectId = createRes.body.data.id as string;
    expect(createRes.body.data.owner.id).toBe(pm.id);
    expect(createRes.body.data.members.length).toBeGreaterThanOrEqual(2);

    // Member can view the project
    const memberView = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Authorization", `Bearer ${member.token}`);
    expect(memberView.status).toBe(200);

    // Outsider cannot view the project (IDOR check)
    const outsiderView = await request(app)
      .get(`/api/projects/${projectId}`)
      .set("Authorization", `Bearer ${outsider.token}`);
    expect(outsiderView.status).toBe(403);

    // Team member cannot update project
    const memberUpdate = await request(app)
      .put(`/api/projects/${projectId}`)
      .set("Authorization", `Bearer ${member.token}`)
      .send({ name: "Hijacked" });
    expect(memberUpdate.status).toBe(403);

    // PM updates project
    const pmUpdate = await request(app)
      .patch(`/api/projects/${projectId}`)
      .set("Authorization", `Bearer ${pm.token}`)
      .send({ status: "on_hold", name: "TaskFlow Launch v2" });
    expect(pmUpdate.status).toBe(200);
    expect(pmUpdate.body.data.name).toBe("TaskFlow Launch v2");
    expect(pmUpdate.body.data.status).toBe("on_hold");
  });

  it("supports adding/removing members, validates dates, and cascades task cleanup on delete", async () => {
    const admin = await seedUser({
      fullName: "Admin User",
      email: "admin@taskflow.io",
      role: "admin",
    });
    const dev1 = await seedUser({
      fullName: "Dev One",
      email: "dev1@taskflow.io",
      role: "team_member",
    });
    const dev2 = await seedUser({
      fullName: "Dev Two",
      email: "dev2@taskflow.io",
      role: "team_member",
    });

    // Reject invalid end date < start date
    const invalidDateRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: "Invalid Dates",
        description: "End date before start date",
        startDate: "2026-12-20",
        endDate: "2026-12-10",
        managerId: admin.id,
      });
    expect(invalidDateRes.status).toBe(400);

    const createRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: "API Modernization",
        description: "Upgrade API layer",
        startDate: "2026-12-01",
        endDate: "2026-12-31",
        managerId: admin.id,
        memberIds: [dev1.id],
      });
    const projectId = createRes.body.data.id as string;

    // Add member
    const addMemberRes = await request(app)
      .post(`/api/projects/${projectId}/members`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ userId: dev2.id });
    expect(addMemberRes.status).toBe(200);
    expect(
      addMemberRes.body.data.members.some((m: { id: string }) => m.id === dev2.id)
    ).toBe(true);

    // Create task inside project
    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        title: "Write migrations",
        description: "DB indexes",
        projectId,
        assigneeId: dev1.id,
        priority: "high",
        status: "pending",
        dueDate: "2026-12-25",
      });

    // Remove member
    const removeRes = await request(app)
      .delete(`/api/projects/${projectId}/members/${dev2.id}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(removeRes.status).toBe(200);
    expect(
      removeRes.body.data.members.some((m: { id: string }) => m.id === dev2.id)
    ).toBe(false);

    // Delete project cascades tasks
    const deleteRes = await request(app)
      .delete(`/api/projects/${projectId}`)
      .set("Authorization", `Bearer ${admin.token}`);
    expect(deleteRes.status).toBe(200);

    const remainingTasks = await Task.countDocuments({ project: projectId });
    expect(remainingTasks).toBe(0);
  });

  it("rejects invalid ObjectIds cleanly with 400", async () => {
    const admin = await seedUser({
      fullName: "Admin",
      email: "admin2@taskflow.io",
      role: "admin",
    });

    const res = await request(app)
      .get("/api/projects/not-a-valid-objectid")
      .set("Authorization", `Bearer ${admin.token}`);

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
