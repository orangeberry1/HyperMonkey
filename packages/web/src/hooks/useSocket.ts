import { useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { useBotStore, BotStep } from "../stores/botStore";

const SOCKET_URL = "http://localhost:3001";

export function useSocket(): Socket | null {
  const socketRef = useRef<Socket | null>(null);
  const { updateScreenshot, addStep, updateStatus } = useBotStore();

  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("bot:screenshot", ({ taskId, screenshot }: { taskId: string; screenshot: string }) => {
      updateScreenshot(taskId, screenshot);
    });

    socket.on("bot:step", ({ taskId, step }: { taskId: string; step: BotStep }) => {
      addStep(taskId, step);
    });

    socket.on("bot:status", ({ taskId, status }: { taskId: string; status: string }) => {
      updateStatus(taskId, status);
    });

    socket.on("bot:error", ({ taskId, error }: { taskId: string; error: string }) => {
      updateStatus(taskId, "failed");
      console.error(`[Bot ${taskId}] Error:`, error);
    });

    return () => {
      socket.disconnect();
    };
  }, [updateScreenshot, addStep, updateStatus]);

  return socketRef.current;
}
