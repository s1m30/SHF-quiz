import { useState, useEffect } from "react";
import { supabase } from "../lib/supabase";

interface Question {
    id: string;
    mode: "weekday_mcq" | "weekday_written";
    prompt: string;
    options: string[] | null;
    correct_answer: string;
}

export function WeekdayQuiz({ user }: { user: { id: number; first_name: string } }) {
    const [questions, setQuestions] = useState<Question[]>([]);
    const [index, setIndex] = useState(0);
    const [selectedOption, setSelectedOption] = useState<number | null>(null);
    const [writtenText, setWrittenText] = useState("");
    const [feedback, setFeedback] = useState<{ score: number; text: string } | null>(null);
    const [loadingQuestions, setLoadingQuestions] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [loading, setLoading] = useState(false);
    const [submissionError, setSubmissionError] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;

        const loadQuestions = async () => {
            try {
                const { data, error } = await supabase
                    .from("questions")
                    .select("*")
                    .in("mode", ["weekday_mcq", "weekday_written"])
                    .order("scheduled_day", { ascending: true });

                if (!isMounted) return;
                if (error) {
                    console.error("Failed to load weekday questions:", error);
                    setLoadError(true);
                } else {
                    setQuestions(data || []);
                }
            } catch (error) {
                if (!isMounted) return;
                console.error("Failed to load weekday questions:", error);
                setLoadError(true);
            } finally {
                if (isMounted) setLoadingQuestions(false);
            }
        };

        void loadQuestions();
        return () => { isMounted = false; };
    }, []);

    const current = questions[index];
    if (loadingQuestions) return <div className="quiz-card quiz-message"><div className="loading-indicator" /><p>Loading your study...</p></div>;
    if (loadError) return <div className="quiz-card quiz-message"><span className="message-icon">!</span><h2>Study unavailable</h2><p>We couldn’t load the weekday questions. Please try again later.</p></div>;
    if (!current) return <div className="quiz-card quiz-message"><span className="message-icon">✧</span><h2>More questions soon</h2><p>There are no weekday questions available just yet.</p></div>;

    const handleMCQSubmit = async (optIdx: number) => {
        if (selectedOption !== null) return;
        setSelectedOption(optIdx);
        const isCorrect = String(optIdx) === current.correct_answer;
        const score = isCorrect ? 100 : 0;

        await supabase.from("responses").upsert({
            telegram_user_id: user.id,
            telegram_name: user.first_name,
            question_id: current.id,
            answer_text: current.options![optIdx],
            score
        });

        setFeedback({
            score,
            text: isCorrect ? "Spot on! Great recall from Sunday." : `Not quite — the correct answer was: ${current.options![Number(current.correct_answer)]}`
        });
    };

    const handleWrittenSubmit = async () => {
        if (!writtenText.trim()) return;
        setLoading(true);
        setSubmissionError(null);
        try {
            const { data, error, response } = await supabase.functions.invoke("grade-written", {
                body: {
                    telegram_user_id: user.id,
                    telegram_name: user.first_name,
                    question_id: current.id,
                    prompt: current.prompt,
                    rubric: current.correct_answer,
                    user_answer: writtenText
                }
            });
            console.info("grade-written response", {
                status: response?.status,
                hasData: data !== null,
                error: error?.message ?? null
            });
            if (error) throw error;
            if (!data) throw new Error("The grading function returned no result.");
            setFeedback({ score: data.score, text: data.feedback });
        } catch (error) {
            console.error("Failed to grade written answer:", error);
            let message = error instanceof Error ? error.message : "Unexpected grading error.";
            if (error && typeof error === "object" && "context" in error && error.context instanceof Response) {
                try {
                    const body = await error.context.clone().json();
                    if (typeof body.error === "string") message = body.error;
                } catch {
                    // Keep the original error message if the response isn't JSON.
                }
            }
            setSubmissionError(message);
        } finally {
            setLoading(false);
        }
    };

    const nextQuestion = () => {
        setSelectedOption(null);
        setWrittenText("");
        setFeedback(null);
        setIndex((prev) => (prev + 1) % questions.length);
    };

    return (
        <section className="quiz-card weekday-quiz">
            <div className="quiz-topline">
                <span className="quiz-category">{current.mode === "weekday_mcq" ? "Quick recall" : "Deep reflection"}</span>
                <span className="question-count">{String(index + 1).padStart(2, "0")} <span>/ {String(questions.length).padStart(2, "0")}</span></span>
            </div>
            <div className="progress-track"><span style={{ width: `${((index + 1) / questions.length) * 100}%` }} /></div>
            <h2 className="question-prompt">{current.prompt}</h2>

            {current.mode === "weekday_mcq" && current.options ? (
                <div className="answer-list">
                    {current.options.map((opt, i) => {
                        const isPicked = selectedOption === i;
                        const isRight = String(i) === current.correct_answer;
                        let btnClass = "answer-option ";
                        if (selectedOption === null) btnClass += "is-available";
                        else if (isRight) btnClass += "is-correct";
                        else if (isPicked) btnClass += "is-incorrect";
                        else btnClass += "is-muted";

                        return (
                            <button key={i} onClick={() => handleMCQSubmit(i)} className={btnClass} disabled={selectedOption !== null}>
                                <span className="option-letter">{String.fromCharCode(65 + i)}</span>
                                {opt}
                                <span className="option-check" aria-hidden="true">{selectedOption !== null && isRight ? "✓" : ""}</span>
                            </button>
                        );
                    })}
                </div>
            ) : (
                <div className="reflection-form">
                    <textarea
                        rows={4}
                        value={writtenText}
                        onChange={(e) => setWrittenText(e.target.value)}
                        disabled={!!feedback}
                        placeholder="Write your reflection in your own words..."
                        className="reflection-input"
                    />
                    {!feedback && (
                        <>
                            <button
                                onClick={handleWrittenSubmit}
                                disabled={loading || !writtenText.trim()}
                                className="primary-button"
                            >
                                {loading ? "Evaluating reflection..." : "Submit reflection"} <span aria-hidden="true">→</span>
                            </button>
                            {submissionError && (
                                <p className="inline-error">Could not evaluate your reflection: {submissionError}</p>
                            )}
                        </>
                    )}
                </div>
            )}

            {feedback && (
                <div className="feedback-panel">
                    <div className="feedback-score">+{feedback.score} <span>points</span></div>
                    <p>{feedback.text}</p>
                    <button onClick={nextQuestion} className="primary-button">
                        Next question <span aria-hidden="true">→</span>
                    </button>
                </div>
            )}
        </section>
    );
}