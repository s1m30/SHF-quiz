import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";

export function LivePlayer({ user }: { user: { id: number; first_name: string } }) {
    const [session, setSession] = useState<any>(null);
    const [question, setQuestion] = useState<any>(null);
    const [answeredForQ, setAnsweredForQ] = useState<string | null>(null);
    const [leaderboard, setLeaderboard] = useState<any[]>([]);

    useEffect(() => {
        // 1. Load initial active session
        supabase.from("live_sessions").select("*").limit(1).single().then(({ data }) => {
            if (data) syncSessionState(data);
        });

        // 2. Subscribe to real-time host broadcasts
        const channel = supabase
            .channel("sunday-live-sync")
            .on("postgres_changes", { event: "*", schema: "public", table: "live_sessions" }, (payload) => {
                syncSessionState(payload.new);
            })
            .subscribe();

        return () => { supabase.removeChannel(channel); };
    }, []);

    const syncSessionState = async (newSession: any) => {
        setSession(newSession);
        if (newSession.status === "active_question" && newSession.current_question_id) {
            const { data: q } = await supabase
                .from("questions")
                .select("*")
                .eq("id", newSession.current_question_id)
                .single();
            setQuestion(q);
        } else if (newSession.status === "leaderboard") {
            const { data: scores } = await supabase
                .from("responses")
                .select("telegram_name, score")
                .eq("live_session_id", newSession.id);

            // Aggregate points per user
            const totals: Record<string, number> = {};
            (scores || []).forEach((r) => {
                totals[r.telegram_name] = (totals[r.telegram_name] || 0) + r.score;
            });
            setLeaderboard(Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 5));
        }
    };

    const submitBuzzer = async (optIdx: number) => {
        if (!question || answeredForQ === question.id) return;
        setAnsweredForQ(question.id);

        const isCorrect = String(optIdx) === question.correct_answer;
        // Speed bonus: faster taps earn up to +50 bonus points
        const elapsedSec = (Date.now() - new Date(session.question_started_at).getTime()) / 1000;
        const speedBonus = isCorrect ? Math.max(0, Math.round(50 - elapsedSec * 3)) : 0;
        const totalScore = isCorrect ? 100 + speedBonus : 0;

        await supabase.from("responses").upsert({
            telegram_user_id: user.id,
            telegram_name: user.first_name,
            question_id: question.id,
            live_session_id: session.id,
            answer_text: question.options[optIdx],
            score: totalScore
        });
    };

    if (!session || session.status === "waiting") {
        return (
            <section className="quiz-card quiz-message live-waiting">
                <span className="live-orbit" aria-hidden="true">⌁</span>
                <span className="quiz-category">Sunday live</span>
                <h2>We’ll begin shortly</h2>
                <p>Keep this screen open. Questions will appear here as soon as the host starts.</p>
                <span className="live-status"><i /> Waiting for host</span>
            </section>
        );
    }

    if (session.status === "leaderboard") {
        return (
            <section className="quiz-card leaderboard-card">
                <div className="leaderboard-heading"><span className="leaderboard-trophy">✦</span><p className="quiz-category">Sunday live</p><h2>Top 5 standings</h2></div>
                <div className="leaderboard-list">
                {leaderboard.map(([name, pts], i) => (
                    <div key={name} className="leaderboard-row">
                        <span className="leaderboard-rank">{String(i + 1).padStart(2, "0")}</span>
                        <span className="leaderboard-name">{name}</span>
                        <span className="leaderboard-points">{pts} <small>pts</small></span>
                    </div>
                ))}
                </div>
            </section>
        );
    }

    return (
        <section className="quiz-card live-question">
            <div className="quiz-topline">
                <span className="live-status"><i /> Live Sunday trivia</span>
                <span className="quiz-category">Your turn</span>
            </div>
            <h2 className="question-prompt">{question?.prompt || "Loading question..."}</h2>

            {answeredForQ === question?.id ? (
                <div className="feedback-panel locked-answer">
                    <span className="message-icon">✓</span>
                    <h2>Answer locked in</h2>
                    <p>Watch the main screen for results.</p>
                </div>
            ) : (
                <div className="answer-list">
                    {question?.options?.map((opt: string, i: number) => (
                        <button
                            key={i}
                            onClick={() => submitBuzzer(i)}
                            className="answer-option is-available"
                        >
                            <span className="option-letter">{String.fromCharCode(65 + i)}</span>{opt}<span className="option-check" aria-hidden="true">→</span>
                        </button>
                    ))}
                </div>
            )}
        </section>
    );
}