import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authorization = req.headers.get("Authorization");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!authorization || !supabaseUrl || !supabaseKey) {
      return json({ error: "Authentication is required" }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser();
    if (userError || !userData.user) return json({ error: "Please sign in first" }, 401);

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return json({ error: "AI service is not configured yet" }, 503);

    const body = await req.json();
    const imageBase64 = String(body.imageBase64 || "");
    const mimeType = String(body.mimeType || "");
    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return json({ error: "Unsupported image format" }, 400);
    }
    if (!imageBase64 || imageBase64.length > 11_200_000) {
      return json({ error: "Image is too large or missing" }, 413);
    }

    const model = Deno.env.get("OPENAI_VISION_MODEL") || "gpt-6.3-astra";
    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        store: false,
        input: [{
          role: "user",
          content: [
            {
              type: "input_text",
              text: "Identify the foods and dishes clearly visible in this photo. Return up to 5 plausible visible food names, most likely first. Do not guess hidden ingredients or invent foods. If the image is not food or the dish cannot be identified, return an empty foods array. Return JSON only in this exact shape: {\\"foods\\":[{\\"name\\":\\"food name in Russian if possible\\",\\"confidence\\":0.0}]}",
            },
            {
              type: "input_image",
              image_url: `data:${mimeType};base64,${imageBase64}`,
              detail: "auto",
            },
          ],
        }],
        text: { format: { type: "json_object" } },
      }),
    });

    const aiData = await aiResponse.json();
    if (!aiResponse.ok) {
      console.error("OpenAI vision error:", aiData?.error?.message || aiResponse.status);
      return json({ error: "AI recognition failed" }, 502);
    }

    const outputText = aiData.output_text ||
      (aiData.output || [])
        .flatMap((item: any) => item.content || [])
        .filter((item: any) => item.type === "output_text")
        .map((item: any) => item.text)
        .join("\n");

    let parsed: any;
    try {
      parsed = JSON.parse(outputText || "{}");
    } catch {
      return json({ error: "Could not read AI result" }, 502);
    }

    const foods = Array.isArray(parsed.foods) ? parsed.foods : [];
    const predictions = foods
      .filter((food: any) => typeof food?.name === "string" && food.name.trim())
      .slice(0, 5)
      .map((food: any) => ({
        label: food.name.trim(),
        score: Math.max(0, Math.min(1, Number(food.confidence) || 0)),
      }));

    return json({ predictions });
  } catch (error) {
    console.error("recognize-food error:", error);
    return json({ error: "Unexpected recognition error" }, 500);
  }
});
