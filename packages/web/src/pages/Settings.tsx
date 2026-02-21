import { useState, useEffect, FormEvent } from "react";
import { Save } from "lucide-react";

export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        setSettings(data);
        setLoading(false);
      })
      .catch(console.error);
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      setSettings(await res.json());
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      console.error("Failed to save settings:", err);
    } finally {
      setSaving(false);
    }
  }

  function update(key: string, value: string) {
    setSettings((s) => ({ ...s, [key]: value }));
  }

  if (loading) return <p className="text-zinc-500">Loading settings...</p>;

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-bold">Settings</h1>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-300">LLM Configuration</h2>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Provider</label>
              <select
                value={settings.llm_provider || "openai"}
                onChange={(e) => update("llm_provider", e.target.value)}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
              >
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-500 mb-1">Model</label>
              <input
                type="text"
                value={settings.llm_model || ""}
                onChange={(e) => update("llm_model", e.target.value)}
                className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
                placeholder="gpt-4o"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-zinc-500 mb-1">
              Base URL <span className="text-zinc-600">(for Ollama: http://localhost:11434/v1)</span>
            </label>
            <input
              type="text"
              value={settings.llm_base_url || ""}
              onChange={(e) => update("llm_base_url", e.target.value)}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
              placeholder="Leave empty for default"
            />
          </div>

          <div>
            <label className="block text-xs text-zinc-500 mb-1">API Key</label>
            <input
              type="password"
              value={settings.llm_api_key || ""}
              onChange={(e) => update("llm_api_key", e.target.value)}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-amber-500"
              placeholder="Uses OPENAI_API_KEY env var if empty"
            />
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-300">Concurrency</h2>
          <div>
            <label className="block text-xs text-zinc-500 mb-1">
              Max Concurrent Bots: {settings.max_concurrent || "3"}
            </label>
            <input
              type="range"
              min="1"
              max="10"
              value={settings.max_concurrent || "3"}
              onChange={(e) => update("max_concurrent", e.target.value)}
              className="w-full accent-amber-500"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-zinc-700 text-zinc-900 font-medium text-sm rounded-lg transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? "Saving..." : saved ? "Saved!" : "Save Settings"}
        </button>
      </form>
    </div>
  );
}
