import { useState, useEffect, FormEvent } from "react";
import { Play } from "lucide-react";
import { useBotStore } from "../stores/botStore";

interface Account {
  id: string;
  username: string;
}

const TASK_TYPES = [
  { value: "post_tweet", label: "Post Tweet", fields: ["text"] },
  { value: "read_feed", label: "Read Feed", fields: [] },
  { value: "follow_user", label: "Follow User", fields: ["handle"] },
  { value: "like_posts", label: "Like Posts", fields: ["count"] },
  { value: "send_dm", label: "Send DM", fields: ["handle", "message"] },
];

export default function TaskForm() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [taskType, setTaskType] = useState("post_tweet");
  const [params, setParams] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const addBot = useBotStore((s) => s.addBot);

  useEffect(() => {
    fetch("/api/accounts")
      .then((r) => r.json())
      .then(setAccounts)
      .catch(console.error);
  }, []);

  const currentTask = TASK_TYPES.find((t) => t.value === taskType)!;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedAccount) return;

    setLoading(true);
    try {
      const res = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          account_id: selectedAccount,
          task_type: taskType,
          task_params: params,
        }),
      });
      const task = await res.json();
      const account = accounts.find((a) => a.id === selectedAccount);
      addBot({
        taskId: task.id,
        accountId: selectedAccount,
        accountUsername: account?.username || "unknown",
        taskType,
        status: "queued",
        screenshot: null,
        steps: [],
      });
      setParams({});
    } catch (err) {
      console.error("Failed to create task:", err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4"
    >
      <h3 className="text-sm font-semibold text-zinc-300">Launch Task</h3>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs text-zinc-500 mb-1">Account</label>
          <select
            value={selectedAccount}
            onChange={(e) => setSelectedAccount(e.target.value)}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
          >
            <option value="">Select account...</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                @{a.username}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs text-zinc-500 mb-1">Task Type</label>
          <select
            value={taskType}
            onChange={(e) => {
              setTaskType(e.target.value);
              setParams({});
            }}
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
          >
            {TASK_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {currentTask.fields.map((field) => (
        <div key={field}>
          <label className="block text-xs text-zinc-500 mb-1 capitalize">{field}</label>
          {field === "message" || field === "text" ? (
            <textarea
              value={params[field] || ""}
              onChange={(e) => setParams({ ...params, [field]: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500 resize-none"
              rows={2}
            />
          ) : (
            <input
              type="text"
              value={params[field] || ""}
              onChange={(e) => setParams({ ...params, [field]: e.target.value })}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
            />
          )}
        </div>
      ))}

      <button
        type="submit"
        disabled={!selectedAccount || loading}
        className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-700 disabled:text-zinc-500 text-zinc-900 font-medium text-sm rounded-lg transition-colors"
      >
        <Play className="w-4 h-4" />
        {loading ? "Launching..." : "Run"}
      </button>
    </form>
  );
}
