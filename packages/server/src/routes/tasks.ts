import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import db from "../db";
import { taskRunner } from "../services/task-runner";

const router = Router();

router.get("/", (_req: Request, res: Response) => {
  const tasks = db.prepare("SELECT * FROM tasks ORDER BY created_at DESC").all();
  res.json(tasks);
});

router.post("/", (req: Request, res: Response) => {
  const { account_id, task_type, task_params } = req.body;
  if (!account_id || !task_type) {
    res.status(400).json({ error: "account_id and task_type are required" });
    return;
  }
  const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(account_id);
  if (!account) {
    res.status(404).json({ error: "Account not found" });
    return;
  }

  const id = uuidv4();
  db.prepare(
    "INSERT INTO tasks (id, account_id, task_type, task_params) VALUES (?, ?, ?, ?)"
  ).run(id, account_id, task_type, JSON.stringify(task_params || {}));

  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  taskRunner.enqueue(id);
  res.status(201).json(task);
});

router.post("/:id/pause", (req: Request, res: Response) => {
  const id = req.params.id as string;
  const success = taskRunner.pause(id);
  if (!success) {
    res.status(400).json({ error: "Cannot pause task" });
    return;
  }
  res.json({ success: true });
});

router.post("/:id/resume", (req: Request, res: Response) => {
  const id = req.params.id as string;
  const success = taskRunner.resume(id);
  if (!success) {
    res.status(400).json({ error: "Cannot resume task" });
    return;
  }
  res.json({ success: true });
});

router.post("/:id/cancel", (req: Request, res: Response) => {
  const id = req.params.id as string;
  const success = taskRunner.cancel(id);
  if (!success) {
    res.status(400).json({ error: "Cannot cancel task" });
    return;
  }
  res.json({ success: true });
});

export default router;
