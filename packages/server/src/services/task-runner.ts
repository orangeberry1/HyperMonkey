import { Server as SocketServer } from "socket.io";
import { HyperAgent, TaskStatus } from "@hyperbrowser/agent";
import db from "../db";

interface SettingRow {
  key: string;
  value: string;
}

interface AccountRow {
  id: string;
  username: string;
  password: string;
  notes: string;
}

interface TaskRow {
  id: string;
  account_id: string;
  task_type: string;
  task_params: string;
  status: string;
}

interface ActiveBot {
  taskId: string;
  agent: HyperAgent;
  taskControl: { pause: () => void; resume: () => void; cancel: () => void; getStatus: () => TaskStatus } | null;
  screenshotInterval: ReturnType<typeof setInterval> | null;
  status: string;
}

const TASK_PROMPTS: Record<string, (params: Record<string, string>) => string> = {
  post_tweet: (p) => `Post a tweet with the text: "${p.text || ""}"`,
  read_feed: () =>
    "Read the home feed and return the top 10 posts with author, text, and engagement stats",
  follow_user: (p) => `Go to @${p.handle || ""}'s profile and follow them`,
  like_posts: (p) =>
    `Like the ${p.count || "5"} most recent posts on the home feed`,
  send_dm: (p) =>
    `Send a DM to @${p.handle || ""} saying: "${p.message || ""}"`,
};

class TaskRunner {
  private io: SocketServer | null = null;
  private queue: string[] = [];
  private activeBots: Map<string, ActiveBot> = new Map();
  private maxConcurrent = 3;

  setIO(io: SocketServer): void {
    this.io = io;
  }

  private getSettings(): Record<string, string> {
    const rows = db.prepare("SELECT * FROM settings").all() as SettingRow[];
    const settings: Record<string, string> = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return settings;
  }

  enqueue(taskId: string): void {
    this.queue.push(taskId);
    this.drain();
  }

  private drain(): void {
    const settings = this.getSettings();
    this.maxConcurrent = parseInt(settings.max_concurrent) || 3;

    while (this.queue.length > 0 && this.activeBots.size < this.maxConcurrent) {
      const taskId = this.queue.shift()!;
      this.runTask(taskId);
    }
  }

  private async runTask(taskId: string): Promise<void> {
    const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as TaskRow | undefined;
    if (!task) return;

    const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(
      task.account_id
    ) as AccountRow | undefined;
    if (!account) {
      this.updateTaskStatus(taskId, "failed", "", "Account not found");
      return;
    }

    const settings = this.getSettings();
    const taskParams = JSON.parse(task.task_params || "{}");
    const promptFn = TASK_PROMPTS[task.task_type];
    if (!promptFn) {
      this.updateTaskStatus(taskId, "failed", "", `Unknown task type: ${task.task_type}`);
      return;
    }

    const prompt = promptFn(taskParams);
    const fullPrompt = `First, log in to X (Twitter) at https://x.com with username "${account.username}" and password "${account.password}". After logging in, ${prompt}`;

    // Build LLM config
    const llmConfig: Record<string, unknown> = {};
    if (settings.llm_provider === "openai") {
      llmConfig.provider = "openai";
      llmConfig.model = settings.llm_model || "gpt-4o";
      if (settings.llm_base_url) {
        llmConfig.baseURL = settings.llm_base_url;
      }
      if (settings.llm_api_key) {
        llmConfig.apiKey = settings.llm_api_key;
      }
    } else if (settings.llm_provider === "anthropic") {
      llmConfig.provider = "anthropic";
      llmConfig.model = settings.llm_model || "claude-sonnet-4-5-20250929";
      if (settings.llm_api_key) {
        llmConfig.apiKey = settings.llm_api_key;
      }
    }

    let agent: HyperAgent;
    try {
      agent = new HyperAgent({
        llm: llmConfig as any,
        debug: false,
      });
    } catch (err) {
      this.updateTaskStatus(taskId, "failed", "", String(err));
      return;
    }

    const bot: ActiveBot = {
      taskId,
      agent,
      taskControl: null,
      screenshotInterval: null,
      status: "running",
    };
    this.activeBots.set(taskId, bot);
    this.updateTaskStatus(taskId, "running");
    this.emitStatus(taskId, "running");

    try {
      const page = await agent.newPage();

      // Screenshot interval
      bot.screenshotInterval = setInterval(async () => {
        try {
          if (bot.status !== "running") return;
          const buf = await page.screenshot({
            type: "jpeg",
            quality: 60,
          });
          const screenshot = Buffer.from(buf).toString("base64");
          this.io?.emit("bot:screenshot", { taskId, screenshot });
        } catch {
          // Page may be navigating, ignore
        }
      }, 2000);

      // Run the task
      const taskControl = await page.aiAsync(fullPrompt, {
        onStep: (step) => {
          const action = step.agentOutput?.action;
          const actionName = action ? Object.keys(action).find((k) => k !== "reasoning") : "thinking";
          this.io?.emit("bot:step", {
            taskId,
            step: {
              idx: step.idx,
              action: actionName || "unknown",
              reasoning: step.agentOutput?.thoughts || "",
              result: step.actionOutput?.message || "",
            },
          });
        },
      });

      bot.taskControl = taskControl;

      // Wait for completion by polling status
      await new Promise<void>((resolve) => {
        const poll = setInterval(() => {
          const status = taskControl.getStatus();
          if (
            status === TaskStatus.COMPLETED ||
            status === TaskStatus.FAILED ||
            status === TaskStatus.CANCELLED
          ) {
            clearInterval(poll);
            resolve();
          }
        }, 500);
      });

      const finalStatus = taskControl.getStatus();
      if (finalStatus === TaskStatus.COMPLETED) {
        this.updateTaskStatus(taskId, "completed", "Task completed successfully");
        this.emitStatus(taskId, "completed");
      } else if (finalStatus === TaskStatus.CANCELLED) {
        this.updateTaskStatus(taskId, "cancelled");
        this.emitStatus(taskId, "cancelled");
      } else {
        this.updateTaskStatus(taskId, "failed", "", "Task failed");
        this.emitStatus(taskId, "failed");
      }
    } catch (err) {
      this.updateTaskStatus(taskId, "failed", "", String(err));
      this.emitStatus(taskId, "failed");
      this.io?.emit("bot:error", { taskId, error: String(err) });
    } finally {
      if (bot.screenshotInterval) clearInterval(bot.screenshotInterval);
      try {
        await agent.closeAgent();
      } catch {
        // ignore cleanup errors
      }
      this.activeBots.delete(taskId);
      this.drain();
    }
  }

  pause(taskId: string): boolean {
    const bot = this.activeBots.get(taskId);
    if (!bot?.taskControl) return false;
    bot.taskControl.pause();
    bot.status = "paused";
    this.updateTaskStatus(taskId, "paused");
    this.emitStatus(taskId, "paused");
    return true;
  }

  resume(taskId: string): boolean {
    const bot = this.activeBots.get(taskId);
    if (!bot?.taskControl) return false;
    bot.taskControl.resume();
    bot.status = "running";
    this.updateTaskStatus(taskId, "running");
    this.emitStatus(taskId, "running");
    return true;
  }

  cancel(taskId: string): boolean {
    const bot = this.activeBots.get(taskId);
    if (!bot?.taskControl) return false;
    bot.taskControl.cancel();
    bot.status = "cancelled";
    return true;
  }

  private updateTaskStatus(
    taskId: string,
    status: string,
    output?: string,
    error?: string
  ): void {
    db.prepare(
      "UPDATE tasks SET status = ?, output = COALESCE(?, output), error = COALESCE(?, error), updated_at = datetime('now') WHERE id = ?"
    ).run(status, output || null, error || null, taskId);
  }

  private emitStatus(taskId: string, status: string): void {
    this.io?.emit("bot:status", { taskId, status });
  }
}

export const taskRunner = new TaskRunner();
