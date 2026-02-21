import { create } from "zustand";

export interface BotStep {
  idx: number;
  action: string;
  reasoning: string;
  result: string;
}

export interface Bot {
  taskId: string;
  accountId: string;
  accountUsername: string;
  taskType: string;
  status: string;
  screenshot: string | null;
  steps: BotStep[];
}

interface BotStore {
  bots: Map<string, Bot>;
  addBot: (bot: Bot) => void;
  removeBot: (taskId: string) => void;
  updateScreenshot: (taskId: string, screenshot: string) => void;
  addStep: (taskId: string, step: BotStep) => void;
  updateStatus: (taskId: string, status: string) => void;
}

export const useBotStore = create<BotStore>((set) => ({
  bots: new Map(),

  addBot: (bot) =>
    set((state) => {
      const bots = new Map(state.bots);
      bots.set(bot.taskId, bot);
      return { bots };
    }),

  removeBot: (taskId) =>
    set((state) => {
      const bots = new Map(state.bots);
      bots.delete(taskId);
      return { bots };
    }),

  updateScreenshot: (taskId, screenshot) =>
    set((state) => {
      const bots = new Map(state.bots);
      const bot = bots.get(taskId);
      if (bot) {
        bots.set(taskId, { ...bot, screenshot });
      }
      return { bots };
    }),

  addStep: (taskId, step) =>
    set((state) => {
      const bots = new Map(state.bots);
      const bot = bots.get(taskId);
      if (bot) {
        bots.set(taskId, { ...bot, steps: [...bot.steps, step] });
      }
      return { bots };
    }),

  updateStatus: (taskId, status) =>
    set((state) => {
      const bots = new Map(state.bots);
      const bot = bots.get(taskId);
      if (bot) {
        bots.set(taskId, { ...bot, status });
      }
      return { bots };
    }),
}));
