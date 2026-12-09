import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { YoutubeTranscript } from "npm:youtube-transcript";
import { corsHeaders } from "../_shared/cors.ts"
const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;

// --- ADAPTERS ---
async function fetchFromYouTube(videoId: string) {
  const transcriptItems = await YoutubeTranscript.fetchTranscript(videoId);
  return transcriptItems.map((t: any) => t.text).join(" ");
}

async function fetchFromWebsite(url: string) {
  const html = await fetch(url).then(r => r.text());
  // Strip HTML tags for quick MVP text extraction
  return html.replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim().slice(0, 25000);
}

// --- CORE AI GENERATOR ---
async function generateQuizPack(title: string, content: string) {
  const prompt = `
    Based on this sermon "${title}", generate a JSON object with:
    1. "weekday_mcq": 4 multiple-choice questions for daily retention.
    2. "weekday_written": 2 open-ended reflection/comprehension questions with an ideal answer rubric.
    3. "sunday_live": 5 fast-paced, fun multiple-choice trivia questions for Sunday live service.
    
    Return ONLY valid JSON matching:
    {
      "questions": [
        { "mode": "weekday_mcq" | "weekday_written" | "sunday_live", "prompt": "...", "options": ["A","B","C","D"] | null, "correct_answer": "0" or "rubric text", "scheduled_day": 1 }
      ]
    }
    Sermon Content: ${content.slice(0, 20000)}
  `;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    }
  );
  const data = await res.json();
  return JSON.parse(data.candidates[0].content.parts[0].text);
}

serve(async (req) => {if (req.method === "OPTIONS") {
  return new Response("ok", { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
  const { source_type, title, video_id, website_url, raw_text } = await req.json();

  // Route through the requested modular adapter
  let content = raw_text;
  if (source_type === "youtube") content = await fetchFromYouTube(video_id);
  if (source_type === "website") content = await fetchFromWebsite(website_url);

  const { data: sermon } = await supabase
    .from("sermons")
    .insert({ title, source_type, raw_content: content })
    .select()
    .single();

  const generated = await generateQuizPack(title, content);
  const rows = generated.questions.map((q: any) => ({ ...q, sermon_id: sermon.id }));
  await supabase.from("questions").insert(rows);

  return new Response(JSON.stringify({ success: true, sermon_id: sermon.id, count: rows.length }), {
    headers: { "Content-Type": "application/json" }
  });
});