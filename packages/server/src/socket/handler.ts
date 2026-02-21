import { Server as SocketServer } from "socket.io";
import { taskRunner } from "../services/task-runner";

export function setupSocketHandlers(io: SocketServer): void {
  taskRunner.setIO(io);

  io.on("connection", (socket) => {
    console.log(`[Socket] Client connected: ${socket.id}`);

    socket.on("task:pause", ({ taskId }: { taskId: string }) => {
      taskRunner.pause(taskId);
    });

    socket.on("task:resume", ({ taskId }: { taskId: string }) => {
      taskRunner.resume(taskId);
    });

    socket.on("task:cancel", ({ taskId }: { taskId: string }) => {
      taskRunner.cancel(taskId);
    });

    socket.on("disconnect", () => {
      console.log(`[Socket] Client disconnected: ${socket.id}`);
    });
  });
}
