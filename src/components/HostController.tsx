import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";

export function HostController() {
    const [questions, setQuestions] = useState<any[]>([]);
    const [sessionId, setSessionId] = useState<string | null>(null);

    useEffect(() => {
        supabase.from("questions").select("*").eq("mode", "sunday_live").then(({ data }) => {
            setQuestions(data || []);
        });
        supabase.from("live_sessions").select("id").limit(1).single().then(({ data }) => {
            if (data) setSessionId(data.id);
        });
    }, []);

    const broadcastState = async (status: string, questionId: string | null = null) => {
        const payload = {
            status,
            current_question_id: questionId,
            question_started_at: questionId ? new Date().toISOString() : null
        };

        if (sessionId) {
            await supabase.from("live_sessions").update(payload).eq("id", sessionId);
        } else {
            const { data } = await supabase.from("live_sessions").insert(payload).select().single();
            if (data) setSessionId(data.id);
        }
    };

    return (
        <section className="host-panel">
            <div className="host-panel-heading">
                <div><p className="eyebrow">Host controls</p><h2>Media booth</h2></div>
                <div className="host-actions">
                    <button onClick={() => broadcastState("waiting")} className="host-action">
                        Lobby
                    </button>
                    <button onClick={() => broadcastState("leaderboard")} className="host-action is-highlighted">
                        Leaderboard
                    </button>
                </div>
            </div>

            <div className="host-question-list">
                {questions.map((q, idx) => (
                    <button
                        key={q.id}
                        onClick={() => broadcastState("active_question", q.id)}
                        className="host-question"
                    >
                        <span className="host-question-number">Q{String(idx + 1).padStart(2, "0")}</span>
                        <span className="host-question-prompt">{q.prompt}</span>
                        <span className="host-question-action">Push live →</span>
                    </button>
                ))}
                {questions.length === 0 && <p className="host-empty">No Sunday questions available yet.</p>}
            </div>
        </section>
    );
}