import { Router, Request, Response } from "express";
import db from "../db";

const router = Router();

interface SettingRow {
  key: string;
  value: string;
}

router.get("/", (_req: Request, res: Response) => {
  const rows = db.prepare("SELECT * FROM settings").all() as SettingRow[];
  const settings: Record<string, string> = {};
  for (const row of rows) {
    settings[row.key] = row.value;
  }
  res.json(settings);
});

router.put("/", (req: Request, res: Response) => {
  const updates = req.body as Record<string, string>;
  const upsert = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  );
  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(updates)) {
      upsert.run(key, String(value));
    }
  });
  tx();
  const rows = db.prepare("SELECT * FROM settings").all() as SettingRow[];
  const settings: Record<string, string> = {};
  for (const row of rows) {
    settings[row.key] = row.value;
  }
  res.json(settings);
});

export default router;
