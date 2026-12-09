import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  app,
  clearTestDb,
  closeTestDb,
  connectTestDb,
  seedUser,
} from "./helpers/testSetup";

describe("Tasks, Comments, Notifications & Dashboard Analytics API", () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it("creates, assigns, filters, transitions tasks and verifies project membership", async () => {
    const pm = await seedUser({
      fullName: "Manager Jane",
      email: "jane@taskflow.io",
      role: "project_manager",
    });
    const dev = await seedUser({
      fullName: "Dev Mark",
      email: "mark@taskflow.io",
      role: "team_member",
    });
    const outsider = await seedUser({
      fullName: "Outsider Sam",
      email: "sam@taskflow.io",
      role: "team_member",
    });

    const projectRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        name: "Platform Core",
        description: "Backend API services",
        startDate: "2026-12-01",
        endDate: "2026-12-30",
        managerId: pm.id,
        memberIds: [dev.id],
      });
    const projectId = projectRes.body.data.id as string;

    // Cannot assign to user not belonging to project
    const badAssigneeRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        title: "Invalid Assignee Task",
        description: "Should fail membership check",
        projectId,
        assigneeId: outsider.id,
        priority: "medium",
        status: "pending",
        dueDate: "2026-12-20",
      });
    expect(badAssigneeRes.status).toBe(400);

    // Create overdue task assigned to dev
    const overdueRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        title: "Fix Auth Interceptor",
        description: "Ensure 401 triggers refresh",
        projectId,
        assigneeId: dev.id,
        priority: "urgent",
        status: "pending",
        dueDate: "2020-01-15",
      });
    expect(overdueRes.status).toBe(201);
    const taskId = overdueRes.body.data.id as string;

    // Assigned user received a notification
    const notifRes = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${dev.token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.length).toBeGreaterThanOrEqual(2); // project_member_added + task_assigned

    // Filter tasks by priority & status
    const filterRes = await request(app)
      .get("/api/tasks?status=pending&priority=urgent")
      .set("Authorization", `Bearer ${dev.token}`);
    expect(filterRes.status).toBe(200);
    expect(filterRes.body.data.length).toBe(1);
    expect(filterRes.body.pagination.total).toBe(1);

    // Combined status=in_progress + deadline=overdue must NOT return pending overdue tasks
    const combinedFilter = await request(app)
      .get("/api/tasks?status=in_progress&deadline=overdue")
      .set("Authorization", `Bearer ${dev.token}`);
    expect(combinedFilter.status).toBe(200);
    expect(combinedFilter.body.data).toHaveLength(0);

    // Single-bound date range startDate/endDate filtering
    const rangeRes = await request(app)
      .get("/api/tasks?startDate=2020-01-01&endDate=2020-01-31")
      .set("Authorization", `Bearer ${dev.token}`);
    expect(rangeRes.status).toBe(200);
    expect(rangeRes.body.data).toHaveLength(1);

    // Dev can update their assigned task status to completed
    const statusRes = await request(app)
      .patch(`/api/tasks/${taskId}/status`)
      .set("Authorization", `Bearer ${dev.token}`)
      .send({ status: "completed" });
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.status).toBe("completed");
    expect(statusRes.body.data.completedAt).not.toBeNull();

    // Dev cannot delete task
    const forbiddenDelete = await request(app)
      .delete(`/api/tasks/${taskId}`)
      .set("Authorization", `Bearer ${dev.token}`);
    expect(forbiddenDelete.status).toBe(403);

    // Outsider cannot read task
    const outsiderRead = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set("Authorization", `Bearer ${outsider.token}`);
    expect(outsiderRead.status).toBe(403);
  });

  it("supports task comments with ownership checks and records activity history", async () => {
    const pm = await seedUser({
      fullName: "PM Leader",
      email: "pm2@taskflow.io",
      role: "project_manager",
    });
    const devA = await seedUser({
      fullName: "Dev A",
      email: "deva@taskflow.io",
      role: "team_member",
    });
    const devB = await seedUser({
      fullName: "Dev B",
      email: "devb@taskflow.io",
      role: "team_member",
    });

    const projectRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        name: "Collaboration App",
        description: "Team chat & comments",
        startDate: "2026-12-01",
        endDate: "2026-12-30",
        managerId: pm.id,
        memberIds: [devA.id, devB.id],
      });
    const projectId = projectRes.body.data.id as string;

    const taskRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        title: "Build Comment Feed",
        description: "Threaded task updates",
        projectId,
        assigneeId: devA.id,
        priority: "high",
        status: "in_progress",
        dueDate: "2026-12-20",
      });
    const taskId = taskRes.body.data.id as string;

    // DevA adds comment
    const commentRes = await request(app)
      .post(`/api/tasks/${taskId}/comments`)
      .set("Authorization", `Bearer ${devA.token}`)
      .send({ content: "Implemented initial schema and tests." });
    expect(commentRes.status).toBe(201);
    const commentId = commentRes.body.data.id as string;

    // DevB cannot edit or delete DevA's comment
    const forbiddenEdit = await request(app)
      .put(`/api/comments/${commentId}`)
      .set("Authorization", `Bearer ${devB.token}`)
      .send({ content: "Unauthorized edit" });
    expect(forbiddenEdit.status).toBe(403);

    const forbiddenDelete = await request(app)
      .delete(`/api/comments/${commentId}`)
      .set("Authorization", `Bearer ${devB.token}`);
    expect(forbiddenDelete.status).toBe(403);

    // Activity history includes project_created, task_created, task_assigned, comment_added
    const activityRes = await request(app)
      .get(`/api/tasks/${taskId}/activities`)
      .set("Authorization", `Bearer ${devA.token}`);
    expect(activityRes.status).toBe(200);
    expect(activityRes.body.data.length).toBeGreaterThanOrEqual(3);
  });

  it("computes accurate MongoDB dashboard statistics and analytics scoped by user", async () => {
    const admin = await seedUser({
      fullName: "Admin Analytics",
      email: "admin.analytics@taskflow.io",
      role: "admin",
    });
    const dev = await seedUser({
      fullName: "Developer",
      email: "dev.analytics@taskflow.io",
      role: "team_member",
    });

    const pRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        name: "Analytics Project",
        description: "Aggregation validation",
        startDate: "2026-12-01",
        endDate: "2026-12-30",
        managerId: admin.id,
        memberIds: [dev.id],
      });
    const projectId = pRes.body.data.id as string;

    // Create 1 pending overdue, 1 in_progress, 1 completed
    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        title: "Overdue Pending Task",
        description: "Overdue item",
        projectId,
        assigneeId: dev.id,
        priority: "urgent",
        status: "pending",
        dueDate: "2020-05-01",
      });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        title: "Active Work",
        description: "In progress item",
        projectId,
        assigneeId: dev.id,
        priority: "high",
        status: "in_progress",
        dueDate: "2028-05-01",
      });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({
        title: "Finished Work",
        description: "Completed item",
        projectId,
        assigneeId: dev.id,
        priority: "low",
        status: "completed",
        dueDate: "2028-05-01",
      });

    const statsRes = await request(app)
      .get("/api/dashboard/stats")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.totalProjects.value).toBe(1);
    expect(statsRes.body.data.totalTasks.value).toBe(3);
    expect(statsRes.body.data.pendingTasks.value).toBe(1);
    expect(statsRes.body.data.inProgressTasks.value).toBe(1);
    expect(statsRes.body.data.completedTasks.value).toBe(1);
    expect(statsRes.body.data.overdueTasks.value).toBe(1);

    const analyticsRes = await request(app)
      .get("/api/dashboard/analytics")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.completionOverview).toHaveLength(7);
    expect(analyticsRes.body.data.weeklyProductivity).toHaveLength(7);
    expect(analyticsRes.body.data.taskDistribution).toHaveLength(3);
  });

  it("uploads, lists, downloads, and deletes task file attachments with authorization checks", async () => {
    const pm = await seedUser({
      fullName: "Attachment PM",
      email: "attach.pm@taskflow.io",
      role: "project_manager",
    });
    const dev = await seedUser({
      fullName: "Attachment Dev",
      email: "attach.dev@taskflow.io",
      role: "team_member",
    });
    const outsider = await seedUser({
      fullName: "Attachment Outsider",
      email: "attach.outsider@taskflow.io",
      role: "team_member",
    });

    const projRes = await request(app)
      .post("/api/projects")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        name: "Attachments Project",
        description: "Verify task attachments",
        startDate: "2026-12-01",
        endDate: "2026-12-30",
        managerId: pm.id,
        memberIds: [dev.id],
      });
    const projectId = projRes.body.data.id as string;

    const taskRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${pm.token}`)
      .send({
        title: "Attach Spec Doc",
        description: "Attach release notes",
        projectId,
        assigneeId: dev.id,
        priority: "medium",
        status: "pending",
        dueDate: "2026-12-25",
      });
    const taskId = taskRes.body.data.id as string;

    const uploadRes = await request(app)
      .post(`/api/tasks/${taskId}/attachments`)
      .set("Authorization", `Bearer ${dev.token}`)
      .attach("file", Buffer.from("TaskFlow spec v1"), {
        filename: "spec.txt",
        contentType: "text/plain",
      });
    expect(uploadRes.status).toBe(201);
    const attachmentId = uploadRes.body.data.id as string;
    expect(uploadRes.body.data.filename).toBe("spec.txt");

    const listRes = await request(app)
      .get(`/api/tasks/${taskId}/attachments`)
      .set("Authorization", `Bearer ${pm.token}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const outsiderDownload = await request(app)
      .get(`/api/tasks/${taskId}/attachments/${attachmentId}/download`)
      .set("Authorization", `Bearer ${outsider.token}`);
    expect(outsiderDownload.status).toBe(403);

    const downloadRes = await request(app)
      .get(`/api/tasks/${taskId}/attachments/${attachmentId}/download`)
      .set("Authorization", `Bearer ${dev.token}`);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.text).toBe("TaskFlow spec v1");

    const deleteRes = await request(app)
      .delete(`/api/tasks/${taskId}/attachments/${attachmentId}`)
      .set("Authorization", `Bearer ${dev.token}`);
    expect(deleteRes.status).toBe(200);
  });
});
