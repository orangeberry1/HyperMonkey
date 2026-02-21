import dotenv from "dotenv";
import path from "path";

// Load .env from monorepo root
dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server as SocketServer } from "socket.io";
import accountsRouter from "./routes/accounts";
import tasksRouter from "./routes/tasks";
import settingsRouter from "./routes/settings";
import { setupSocketHandlers } from "./socket/handler";

// Force DB init on startup
import "./db";

const app = express();
const server = createServer(app);

const io = new SocketServer(server, {
  cors: {
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    methods: ["GET", "POST"],
  },
});

app.use(cors({ origin: ["http://localhost:5173", "http://127.0.0.1:5173"] }));
app.use(express.json());

app.use("/api/accounts", accountsRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/settings", settingsRouter);

setupSocketHandlers(io);

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`[HyperMonkey] Server running on http://localhost:${PORT}`);
});
