import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts"

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    console.info("grade-written request received");
    const { telegram_user_id, telegram_name, question_id, prompt, rubric, user_answer } = await req.json();

    const evalPrompt = `
      You are a warm, encouraging church study assistant.
      Question: ${prompt}
      Ideal Answer / Rubric: ${rubric}
      Member's Answer: ${user_answer}

      Grade the member's comprehension from 1 to 10 (10 = deeply understood) and give a 2-sentence encouraging response affirming what they got right and gently adding any key insight they missed.
      Return ONLY valid JSON: { "score": number, "feedback": string }
    `;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: evalPrompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const apiMessage = data?.error?.message;
      const apiStatus = data?.error?.status;
      console.error("Gemini grading API request failed", {
        httpStatus: res.status,
        apiStatus,
        apiMessage
      });
      throw new Error(
        `Gemini API returned HTTP ${res.status}${apiStatus ? ` (${apiStatus})` : ""}: ${apiMessage || "No error details returned."}`
      );
    }

    const resultText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof resultText !== "string") {
      const blockReason = data?.promptFeedback?.blockReason;
      const finishReason = data?.candidates?.[0]?.finishReason;
      console.error("Gemini returned no grading text", {
        hasCandidates: Array.isArray(data?.candidates),
        candidateCount: data?.candidates?.length ?? 0,
        blockReason,
        finishReason
      });
      throw new Error(
        `Gemini returned no grading text${blockReason ? ` (prompt blocked: ${blockReason})` : ""}${finishReason ? ` (finish reason: ${finishReason})` : ""}.`
      );
    }

    let result: { score?: unknown; feedback?: unknown };
    try {
      result = JSON.parse(resultText);
    } catch {
      throw new Error("Gemini returned invalid JSON for the grading result.");
    }

    if (
      typeof result.score !== "number" ||
      result.score < 1 ||
      result.score > 10 ||
      typeof result.feedback !== "string"
    ) {
      throw new Error("Gemini returned an invalid score or feedback.");
    }

    const { score, feedback } = result as { score: number; feedback: string };
    const { error: saveError } = await supabase.from("responses").upsert({
      telegram_user_id,
      telegram_name,
      question_id,
      answer_text: user_answer,
      score: score * 10,
      ai_feedback: feedback
    });
    if (saveError) {
      throw new Error(`Failed to save graded response: ${saveError.message}`);
    }

    return new Response(JSON.stringify({ score: score * 10, feedback }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected grading error.";
    console.error("grade-written failed:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});