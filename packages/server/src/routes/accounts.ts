import { Router, Request, Response } from "express";
import { v4 as uuidv4 } from "uuid";
import db from "../db";

const router = Router();

router.get("/", (_req: Request, res: Response) => {
  const accounts = db.prepare("SELECT * FROM accounts ORDER BY created_at DESC").all();
  res.json(accounts);
});

router.get("/:id", (req: Request, res: Response) => {
  const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.params.id);
  if (!account) {
    res.status(404).json({ error: "Account not found" });
    return;
  }
  res.json(account);
});

router.post("/", (req: Request, res: Response) => {
  const { username, password, notes } = req.body;
  if (!username || !password) {
    res.status(400).json({ error: "username and password are required" });
    return;
  }
  const id = uuidv4();
  db.prepare(
    "INSERT INTO accounts (id, username, password, notes) VALUES (?, ?, ?, ?)"
  ).run(id, username, password, notes || "");
  const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(id);
  res.status(201).json(account);
});

router.put("/:id", (req: Request, res: Response) => {
  const { username, password, notes } = req.body;
  const existing = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Account not found" });
    return;
  }
  db.prepare(
    "UPDATE accounts SET username = COALESCE(?, username), password = COALESCE(?, password), notes = COALESCE(?, notes), updated_at = datetime('now') WHERE id = ?"
  ).run(username, password, notes, req.params.id);
  const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.params.id);
  res.json(account);
});

router.delete("/:id", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.params.id);
  if (!existing) {
    res.status(404).json({ error: "Account not found" });
    return;
  }
  db.prepare("DELETE FROM accounts WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

export default router;
