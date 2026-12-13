import { useState, useEffect, type FormEvent } from "react";
import { supabase } from "../lib/supabase";

interface HostQuestion {
    id: string;
    prompt: string;
}

export function HostController() {
    const [questions, setQuestions] = useState<HostQuestion[]>([]);
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [sourceType, setSourceType] = useState<"youtube" | "website" | "direct_push">("direct_push");
    const [sermonTitle, setSermonTitle] = useState("");
    const [sourceValue, setSourceValue] = useState("");
    const [generating, setGenerating] = useState(false);
    const [genStatus, setGenStatus] = useState("");

    const loadQuestions = async (): Promise<HostQuestion[] | null> => {
        const { data, error } = await supabase
            .from("questions")
            .select("id, prompt")
            .eq("mode", "sunday_live")
            .order("scheduled_day", { ascending: true });

        if (error) {
            console.error("Failed to load Sunday questions:", error);
            return null;
        }

        return data || [];
    };

    useEffect(() => {
        void loadQuestions().then((loadedQuestions) => {
            if (loadedQuestions) setQuestions(loadedQuestions);
        });
        supabase.from("live_sessions").select("id").limit(1).single().then(({ data }) => {
            if (data) setSessionId(data.id);
        });
    }, []);

    const handleGeneratePack = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!sermonTitle.trim() || !sourceValue.trim()) return;

        setGenerating(true);
        setGenStatus("");

        const payload: Record<string, string> = {
            source_type: sourceType,
            title: sermonTitle.trim()
        };
        if (sourceType === "youtube") payload.video_id = sourceValue.trim();
        if (sourceType === "website") payload.website_url = sourceValue.trim();
        if (sourceType === "direct_push") payload.raw_text = sourceValue.trim();

        try {
            const { data, error } = await supabase.functions.invoke("ingest-sermon", {
                body: payload
            });
            if (error) throw error;
            if (!data?.success) {
                throw new Error(data?.error || "The sermon could not be processed.");
            }

            setSourceValue("");
            setGenStatus(`Added ${data.count} questions from "${sermonTitle.trim()}"!`);
            const refreshedQuestions = await loadQuestions();
            if (!refreshedQuestions) {
                setGenStatus(`Added ${data.count} questions, but the host list could not be refreshed. Reload the page to see them.`);
            } else {
                setQuestions(refreshedQuestions);
            }
        } catch (error) {
            console.error("Failed to generate quiz pack:", error);
            let message = error instanceof Error ? error.message : "Unexpected error.";
            if (error && typeof error === "object" && "context" in error && error.context instanceof Response) {
                try {
                    const body = await error.context.clone().json();
                    if (typeof body.error === "string") message = body.error;
                } catch {
                    // Keep the original error if the response doesn't contain JSON.
                }
            }
            setGenStatus(`Failed: ${message}`);
        } finally {
            setGenerating(false);
        }
    };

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

            <form className="quiz-generator" onSubmit={handleGeneratePack}>
                <div className="generator-heading">
                    <p className="eyebrow">Create a new quiz</p>
                    <p>Turn a sermon into questions for weekday study and Sunday live.</p>
                </div>
                <label className="generator-field">
                    <span>Source type</span>
                    <select
                        value={sourceType}
                        onChange={(event) => setSourceType(event.target.value as typeof sourceType)}
                    >
                        <option value="direct_push">Paste sermon text</option>
                        <option value="youtube">YouTube video</option>
                        <option value="website">Website article</option>
                    </select>
                </label>
                <label className="generator-field">
                    <span>Sermon title</span>
                    <input
                        type="text"
                        value={sermonTitle}
                        onChange={(event) => setSermonTitle(event.target.value)}
                        placeholder="Enter the sermon title"
                        required
                    />
                </label>
                <label className="generator-field">
                    <span>{sourceType === "direct_push" ? "Sermon text" : sourceType === "youtube" ? "YouTube video ID" : "Article URL"}</span>
                    {sourceType === "direct_push" ? (
                        <textarea
                            value={sourceValue}
                            onChange={(event) => setSourceValue(event.target.value)}
                            placeholder="Paste the sermon transcript or notes"
                            rows={5}
                            required
                        />
                    ) : (
                        <input
                            type={sourceType === "website" ? "url" : "text"}
                            value={sourceValue}
                            onChange={(event) => setSourceValue(event.target.value)}
                            placeholder={sourceType === "youtube" ? "YouTube video ID" : "https://example.com/sermon"}
                            required
                        />
                    )}
                </label>
                <button
                    type="submit"
                    className="primary-button generator-submit"
                    disabled={generating || !sermonTitle.trim() || !sourceValue.trim()}
                >
                    {generating ? "Generating quiz..." : "Generate quiz"} {!generating && <span aria-hidden="true">→</span>}
                </button>
                {genStatus && (
                    <p className={`generator-status ${genStatus.startsWith("Failed:") ? "is-error" : "is-success"}`} role="status">
                        {genStatus}
                    </p>
                )}
            </form>
        </section>
    );
}