import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { useBotStore, BotStep } from "../stores/botStore";

const SOCKET_URL = "http://localhost:3001";

export function useSocket(): Socket | null {
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const socket = io(SOCKET_URL);
    socketRef.current = socket;

    const { updateScreenshot, addStep, updateStatus } = useBotStore.getState();

    socket.on("connect", () => {
      console.log("[Socket] Connected:", socket.id);
    });

    socket.on("disconnect", () => {
      console.log("[Socket] Disconnected");
    });

    socket.on("connect_error", (err) => {
      console.error("[Socket] Connection error:", err.message);
    });

    socket.on("bot:screenshot", ({ taskId, screenshot }: { taskId: string; screenshot: string }) => {
      useBotStore.getState().updateScreenshot(taskId, screenshot);
    });

    socket.on("bot:step", ({ taskId, step }: { taskId: string; step: BotStep }) => {
      useBotStore.getState().addStep(taskId, step);
    });

    socket.on("bot:status", ({ taskId, status }: { taskId: string; status: string }) => {
      useBotStore.getState().updateStatus(taskId, status);
    });

    socket.on("bot:error", ({ taskId, error }: { taskId: string; error: string }) => {
      console.error(`[Bot ${taskId}] Error:`, error);
      useBotStore.getState().addStep(taskId, {
        idx: -1,
        action: "ERROR",
        reasoning: error,
        result: "",
      });
      useBotStore.getState().updateStatus(taskId, "failed");
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  return socketRef.current;
}
