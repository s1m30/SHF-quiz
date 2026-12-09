import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts"

const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;

serve(async (req) => {if (req.method === "OPTIONS") {
  return new Response("ok", { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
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

  const data = await res.json();
  const { score, feedback } = JSON.parse(data.candidates[0].content.parts[0].text);

  await supabase.from("responses").upsert({
    telegram_user_id,
    telegram_name,
    question_id,
    answer_text: user_answer,
    score: score * 10, // Scale to 100 pts max
    ai_feedback: feedback
  });

  return new Response(JSON.stringify({ score: score * 10, feedback }), {
    headers: { "Content-Type": "application/json" }
  });
});