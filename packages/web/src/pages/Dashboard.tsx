import { useBotStore } from "../stores/botStore";
import BotCard from "../components/BotCard";
import TaskForm from "../components/TaskForm";

export default function Dashboard() {
  const bots = useBotStore((s) => s.bots);
  const botList = Array.from(bots.values());

  function sendControl(taskId: string, action: string) {
    fetch(`/api/tasks/${taskId}/${action}`, { method: "POST" }).catch(console.error);
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Dashboard</h1>

      <TaskForm />

      {botList.length === 0 ? (
        <div className="text-center py-16 text-zinc-600">
          <p className="text-lg">No active bots</p>
          <p className="text-sm mt-1">Launch a task above to get started</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {botList.map((bot) => (
            <BotCard
              key={bot.taskId}
              bot={bot}
              onPause={() => sendControl(bot.taskId, "pause")}
              onResume={() => sendControl(bot.taskId, "resume")}
              onCancel={() => sendControl(bot.taskId, "cancel")}
            />
          ))}
        </div>
      )}
    </div>
  );
}
