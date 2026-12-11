import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders } from "../_shared/cors.ts"
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN")!;
const CHURCH_CHAT_ID = Deno.env.get("CHURCH_TELEGRAM_CHAT_ID")!; // e.g., "-1001234567890"

async function verifyTelegramWebAppData(initData: string): Promise<any | null> {
  const urlParams = new URLSearchParams(initData);
  const hash = urlParams.get("hash");
  if (!hash) return null;
  urlParams.delete("hash");

  const dataCheckString = Array.from(urlParams.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const encoder = new TextEncoder();
  const secretKeyMaterial = await crypto.subtle.importKey(
    "raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const secretKey = await crypto.subtle.sign("HMAC", secretKeyMaterial, encoder.encode(BOT_TOKEN));
  
  const signingKey = await crypto.subtle.importKey(
    "raw", secretKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", signingKey, encoder.encode(dataCheckString));
  const hexHash = Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, "0")).join("");

  if (hexHash !== hash) return null;
  return JSON.parse(urlParams.get("user") || "{}");
}

serve(async (req) => {if (req.method === "OPTIONS") {
  return new Response("ok", { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
  const { initData } = await req.json();
  const user = await verifyTelegramWebAppData(initData);

  if (!user?.id) {
    return new Response(JSON.stringify({ authorized: false, reason: "Invalid Telegram signature" }), { status: 401 });
  }

  // Check membership in Shelter Fellowship's Telegram group
  const tgRes = await fetch(
    `https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${CHURCH_CHAT_ID}&user_id=${user.id}`
  );
  const tgData = await tgRes.json();
  const status = tgData?.result?.status;
  const isMember = ["creator", "administrator", "member", "restricted"].includes(status);

  return new Response(
  JSON.stringify({
    authorized: isMember,
    status: tgData.result?.status ?? null,
    reason: tgData.ok ? `status:${tgData.result?.status}` : tgData.description,
    user,
  }),
  { headers: { ...corsHeaders, "Content-Type": "application/json" } }
);
});