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
  taskControl: {
    pause: () => void;
    resume: () => void;
    cancel: () => void;
    getStatus: () => TaskStatus;
  } | null;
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

function log(taskId: string, msg: string): void {
  console.log(`[TaskRunner][${taskId.slice(0, 8)}] ${msg}`);
}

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
    log(taskId, "Enqueued");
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
    const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as
      | TaskRow
      | undefined;
    if (!task) {
      log(taskId, "Task not found in DB");
      return;
    }

    const account = db.prepare("SELECT * FROM accounts WHERE id = ?").get(
      task.account_id
    ) as AccountRow | undefined;
    if (!account) {
      log(taskId, "Account not found");
      this.updateTaskStatus(taskId, "failed", "", "Account not found");
      this.emitError(taskId, "Account not found");
      return;
    }

    const settings = this.getSettings();
    const taskParams = JSON.parse(task.task_params || "{}");
    const promptFn = TASK_PROMPTS[task.task_type];
    if (!promptFn) {
      log(taskId, `Unknown task type: ${task.task_type}`);
      this.updateTaskStatus(taskId, "failed", "", `Unknown task type: ${task.task_type}`);
      this.emitError(taskId, `Unknown task type: ${task.task_type}`);
      return;
    }

    const prompt = promptFn(taskParams);
    const fullPrompt = `First, log in to X (Twitter) at https://x.com with username "${account.username}" and password "${account.password}". After logging in, ${prompt}`;

    // Build LLM config — use settings API key, fall back to env vars
    const llmConfig: Record<string, unknown> = {};
    if (settings.llm_provider === "openai") {
      llmConfig.provider = "openai";
      llmConfig.model = settings.llm_model || "gpt-4o";
      if (settings.llm_base_url) {
        llmConfig.baseURL = settings.llm_base_url;
      }
      const apiKey = settings.llm_api_key || process.env.OPENAI_API_KEY;
      if (apiKey) {
        llmConfig.apiKey = apiKey;
      }
    } else if (settings.llm_provider === "anthropic") {
      llmConfig.provider = "anthropic";
      llmConfig.model = settings.llm_model || "claude-sonnet-4-5-20250929";
      const apiKey = settings.llm_api_key || process.env.ANTHROPIC_API_KEY;
      if (apiKey) {
        llmConfig.apiKey = apiKey;
      }
    }

    log(taskId, `Creating HyperAgent (provider=${settings.llm_provider}, model=${settings.llm_model})`);

    let agent: HyperAgent;
    try {
      agent = new HyperAgent({
        llm: llmConfig as any,
        debug: true,
        localConfig: {
          args: ["--headless=new"],
        },
      });
    } catch (err) {
      log(taskId, `Failed to create HyperAgent: ${err}`);
      this.updateTaskStatus(taskId, "failed", "", String(err));
      this.emitError(taskId, `Failed to create agent: ${err}`);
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

    let page: Awaited<ReturnType<typeof agent.newPage>> | null = null;

    try {
      log(taskId, "Opening new browser page...");
      page = await agent.newPage();
      log(taskId, "Browser page opened");

      // Take an initial screenshot immediately
      try {
        const buf = await page.screenshot({ type: "jpeg", quality: 60 });
        const screenshot = Buffer.from(buf).toString("base64");
        this.io?.emit("bot:screenshot", { taskId, screenshot });
        log(taskId, "Initial screenshot sent");
      } catch (err) {
        log(taskId, `Initial screenshot failed: ${err}`);
      }

      // Screenshot interval — 1s for live feel, captures even when paused
      bot.screenshotInterval = setInterval(async () => {
        try {
          if (!page) return;
          const buf = await page.screenshot({ type: "jpeg", quality: 50 });
          const screenshot = Buffer.from(buf).toString("base64");
          this.io?.emit("bot:screenshot", { taskId, screenshot });
        } catch {
          // Page may be navigating or closed, ignore
        }
      }, 1000);

      log(taskId, "Starting aiAsync...");
      this.emitStep(taskId, 0, "starting", "Launching browser agent...", "");

      // Run the task
      const taskControl = await page.aiAsync(fullPrompt, {
        onStep: (step) => {
          const action = step.agentOutput?.action;
          const actionName = action
            ? Object.keys(action).find((k) => k !== "reasoning")
            : "thinking";
          log(taskId, `Step ${step.idx}: ${actionName}`);
          this.emitStep(
            taskId,
            step.idx,
            actionName || "unknown",
            step.agentOutput?.thoughts || "",
            step.actionOutput?.message || ""
          );
        },
      });

      bot.taskControl = taskControl;
      log(taskId, "aiAsync started, polling for completion...");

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
      log(taskId, `Task finished with status: ${finalStatus}`);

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
      log(taskId, `Task error: ${err}`);
      this.updateTaskStatus(taskId, "failed", "", String(err));
      this.emitStatus(taskId, "failed");
      this.emitError(taskId, String(err));
    } finally {
      if (bot.screenshotInterval) clearInterval(bot.screenshotInterval);
      // Take a final screenshot before closing
      if (page) {
        try {
          const buf = await page.screenshot({ type: "jpeg", quality: 60 });
          const screenshot = Buffer.from(buf).toString("base64");
          this.io?.emit("bot:screenshot", { taskId, screenshot });
        } catch {
          // ignore
        }
      }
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
    log(taskId, "Paused");
    return true;
  }

  resume(taskId: string): boolean {
    const bot = this.activeBots.get(taskId);
    if (!bot?.taskControl) return false;
    bot.taskControl.resume();
    bot.status = "running";
    this.updateTaskStatus(taskId, "running");
    this.emitStatus(taskId, "running");
    log(taskId, "Resumed");
    return true;
  }

  cancel(taskId: string): boolean {
    const bot = this.activeBots.get(taskId);
    if (!bot?.taskControl) return false;
    bot.taskControl.cancel();
    bot.status = "cancelled";
    log(taskId, "Cancelled");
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

  private emitStep(
    taskId: string,
    idx: number,
    action: string,
    reasoning: string,
    result: string
  ): void {
    this.io?.emit("bot:step", {
      taskId,
      step: { idx, action, reasoning, result },
    });
  }

  private emitError(taskId: string, error: string): void {
    this.io?.emit("bot:error", { taskId, error });
  }
}

export const taskRunner = new TaskRunner();
