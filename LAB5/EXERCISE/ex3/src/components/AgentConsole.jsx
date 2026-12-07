import { useId, useState } from "react";
import { Bot } from "lucide-react";
import { ROOMS } from "../data/rooms";

// Development-only simulated browser agent. It calls the tools registered on
// navigator.modelContext exactly as an AI copilot would, so the consent flow
// can be exercised by hand. Rendered only when the dev WebMCP shim is active.
export default function AgentConsole() {
    const headingId = useId();
    const [roomId, setRoomId] = useState(ROOMS[0].id);
    const [message, setMessage] = useState("");
    const [player, setPlayer] = useState("");
    const [log, setLog] = useState([]);

    const mc = typeof navigator !== "undefined" ? navigator.modelContext : null;
    if (!mc?.callTool) return null;

    const record = (entry) => setLog((current) => [{ id: Date.now() + Math.random(), ...entry }, ...current].slice(0, 5));

    const call = async (name, args) => {
        record({ name, status: "pending", detail: JSON.stringify(args) });
        try {
            const result = await mc.callTool(name, args);
            record({ name, status: "ok", detail: result?.content?.[0]?.text ?? JSON.stringify(result) });
        } catch (err) {
            record({ name, status: "error", detail: err.message });
        }
    };

    return (
        <section className="agent-console" aria-labelledby={headingId}>
            <h3 id={headingId} className="agent-console__title">
                <Bot size={18} aria-hidden="true" /> Simulated agent (dev only)
            </h3>
            <p className="agent-console__tools">
                Registered tools: {mc.listTools().map((t) => `${t.name}${t.readOnlyHint ? " (read-only)" : ""}`).join(", ") || "none"}
            </p>
            <form
                className="agent-console__form"
                onSubmit={(e) => {
                    e.preventDefault();
                    call("sendSupportMessage", { roomId, message });
                }}
            >
                <label>
                    Room
                    <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                        {ROOMS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </select>
                </label>
                <label>
                    Appeal text
                    <input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} />
                </label>
                <button type="submit">Agent: sendSupportMessage</button>
            </form>
            <form
                className="agent-console__form"
                onSubmit={(e) => {
                    e.preventDefault();
                    call("searchEvidenceClips", { player });
                }}
            >
                <label>
                    Player
                    <input value={player} onChange={(e) => setPlayer(e.target.value)} maxLength={80} />
                </label>
                <button type="submit">Agent: searchEvidenceClips</button>
            </form>
            <ol className="agent-console__log" aria-live="polite">
                {log.map((entry) => (
                    <li key={entry.id}>
                        <strong>{entry.name}</strong> · {entry.status}: <code>{entry.detail}</code>
                    </li>
                ))}
            </ol>
        </section>
    );
}
