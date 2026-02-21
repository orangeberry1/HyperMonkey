import { Pause, Play, X, Monitor } from "lucide-react";
import { Bot } from "../stores/botStore";

const STATUS_COLORS: Record<string, string> = {
  running: "bg-green-500",
  paused: "bg-yellow-500",
  completed: "bg-blue-500",
  failed: "bg-red-500",
  cancelled: "bg-zinc-500",
  queued: "bg-zinc-600",
};

interface BotCardProps {
  bot: Bot;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
}

export default function BotCard({ bot, onPause, onResume, onCancel }: BotCardProps) {
  const isActive = bot.status === "running" || bot.status === "paused";

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${STATUS_COLORS[bot.status] || "bg-zinc-600"}`}
          />
          <span className="text-sm font-medium truncate">@{bot.accountUsername}</span>
          <span className="text-xs text-zinc-500 truncate">
            {bot.taskType.replace(/_/g, " ")}
          </span>
          <span
            className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${STATUS_COLORS[bot.status] || "bg-zinc-600"} text-white`}
          >
            {bot.status}
          </span>
        </div>
        {isActive && (
          <div className="flex items-center gap-1 shrink-0">
            {bot.status === "running" ? (
              <button
                onClick={onPause}
                className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-yellow-400 transition-colors"
                title="Pause"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                onClick={onResume}
                className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-green-400 transition-colors"
                title="Resume"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onCancel}
              className="p-1.5 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-red-400 transition-colors"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Screenshot */}
      <div className="aspect-video bg-zinc-950 relative">
        {bot.screenshot ? (
          <img
            src={`data:image/jpeg;base64,${bot.screenshot}`}
            alt="Bot screenshot"
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="flex items-center justify-center h-full text-zinc-700">
            <Monitor className="w-10 h-10" />
          </div>
        )}
      </div>

      {/* Action log */}
      <div className="flex-1 max-h-40 overflow-y-auto p-3 space-y-1.5 text-xs font-mono">
        {bot.steps.length === 0 ? (
          <p className="text-zinc-600 italic">Waiting for steps...</p>
        ) : (
          bot.steps.slice(-10).map((step, i) => (
            <div key={i} className="flex gap-2">
              <span className="text-zinc-600 shrink-0">
                {step.idx >= 0 ? `#${step.idx}` : "!"}
              </span>
              <span
                className={`shrink-0 ${step.action === "ERROR" ? "text-red-400" : "text-amber-400"}`}
              >
                {step.action}
              </span>
              <span
                className={`truncate ${step.action === "ERROR" ? "text-red-300" : "text-zinc-400"}`}
                title={step.reasoning}
              >
                {step.reasoning}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
