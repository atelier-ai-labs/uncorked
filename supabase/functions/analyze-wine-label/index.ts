import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_BASE64_LENGTH = 4_000_000; // ~3 MB max image payload
const MAX_SCANS_PER_HOUR = 25;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const SOMMELIER_PROMPT = `You are an expert Master Sommelier. Inspect this wine bottle label carefully and return ONLY a single valid JSON object with these exact keys:
{
  "producer": "Winery, producer, chateau, or domaine name (string)",
  "name": "Cuvee, vineyard, appellation, or varietal bottle name (string)",
  "vintage": 2021,
  "wine_type": "red",
  "region": "Primary wine region, e.g. Napa Valley, Bordeaux, Alentejo (string or null)",
  "sub_region": "Sub-region or village if applicable (string or null)",
  "country": "Country of origin, e.g. USA, France, Portugal, Italy (string or null)",
  "appellation": "Official appellation, e.g. AOC, DOCG, AVA, DOC (string or null)",
  "varietals": ["Grape 1", "Grape 2"],
  "abv": 13.5,
  "body": "Medium-Full",
  "tannin": "Medium",
  "acidity": "Medium",
  "sweetness": "Dry",
  "tasting_notes": ["Blackberry", "Plum", "Vanilla", "Spice"],
  "summary": "Concise 2-sentence sommelier overview of this wine, its producer, and style.",
  "food_pairings": ["Grilled steak", "Roast lamb", "Aged cheese"],
  "serving_temp": "60-65°F (15-18°C)",
  "decant_time": "30 minutes",
  "drinking_window": "2024-2029"
}`;

const VALID_WINE_TYPES = new Set([
  "red",
  "white",
  "rose",
  "sparkling",
  "dessert",
  "fortified",
  "orange",
]);

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getGeminiApiKey(): string | null {
  const val = Deno.env.get("GEMINI_API_KEY");
  if (!val || !val.trim()) return null;
  return val.trim().replace(/^["']|["']$/g, "");
}

function sanitizeText(val: unknown, maxLen: number): string | null {
  if (typeof val !== "string") return null;
  const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, maxLen);
}

function sanitizeArray(val: unknown, maxItems = 15, maxItemLen = 80): string[] {
  if (!Array.isArray(val)) return [];
  const result: string[] = [];
  for (const item of val) {
    const cleaned = sanitizeText(item, maxItemLen);
    if (cleaned) {
      result.push(cleaned);
      if (result.length >= maxItems) break;
    }
  }
  return result;
}

function sanitizeWineProfile(raw: Record<string, unknown>) {
  const rawVintage = typeof raw.vintage === "number" ? Math.round(raw.vintage) : null;
  const vintage =
    rawVintage && rawVintage >= 1800 && rawVintage <= 2100 ? rawVintage : null;

  const rawType = typeof raw.wine_type === "string" ? raw.wine_type.trim().toLowerCase() : "";
  const wineType = VALID_WINE_TYPES.has(rawType) ? rawType : "red";

  const rawAbv =
    typeof raw.abv === "number"
      ? raw.abv
      : typeof raw.abv === "string" && raw.abv.trim() !== ""
      ? Number(raw.abv)
      : null;
  const abv =
    rawAbv !== null && Number.isFinite(rawAbv) && rawAbv >= 0 && rawAbv <= 100
      ? Math.round(rawAbv * 100) / 100
      : null;

  return {
    ...(raw.id !== undefined ? { id: raw.id } : {}),
    producer: sanitizeText(raw.producer, 200) || "Unknown Producer",
    name: sanitizeText(raw.name, 200) || "Wine",
    vintage,
    wine_type: wineType,
    region: sanitizeText(raw.region, 200),
    sub_region: sanitizeText(raw.sub_region, 200),
    country: sanitizeText(raw.country, 100),
    appellation: sanitizeText(raw.appellation, 200),
    varietals: sanitizeArray(raw.varietals, 20, 80),
    abv,
    body: sanitizeText(raw.body, 50),
    tannin: sanitizeText(raw.tannin, 50),
    acidity: sanitizeText(raw.acidity, 50),
    sweetness: sanitizeText(raw.sweetness, 50),
    tasting_notes: sanitizeArray(raw.tasting_notes, 20, 80),
    summary: sanitizeText(raw.summary, 2000),
    food_pairings: sanitizeArray(raw.food_pairings, 20, 100),
    serving_temp: sanitizeText(raw.serving_temp, 100),
    decant_time: sanitizeText(raw.decant_time, 100),
    drinking_window: sanitizeText(raw.drinking_window, 100),
  };
}

function escapeIlike(input: string): string {
  return input.replace(/[\\%_]/g, (match) => `\\${match}`);
}

async function discoverFallbackModels(apiKey: string): Promise<string[]> {
  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models",
      { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    const models: any[] = data?.models || [];
    const candidates = models
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent") &&
          typeof m.name === "string" &&
          m.name.includes("gemini") &&
          !m.name.includes("tts") &&
          !m.name.includes("image") &&
          !m.name.includes("embedding") &&
          !m.name.includes("thinking") &&
          !m.name.includes("2.5-flash")
      )
      .map((m) => String(m.name).replace(/^models\//, ""));
    console.log("Discovered available Gemini models:", candidates.join(", "));
    return candidates;
  } catch {
    return [];
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authentication required." }, 401);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: "Server auth configuration is missing." }, 500);
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return jsonResponse({ error: "Session expired or unauthorized." }, 401);
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    const imageBase64 = typeof body?.imageBase64 === "string" ? body.imageBase64 : "";
    const mimeType = typeof body?.mimeType === "string" ? body.mimeType : "image/jpeg";

    if (!imageBase64) {
      return jsonResponse({ error: "Image payload is required." }, 400);
    }

    if (imageBase64.length > MAX_BASE64_LENGTH) {
      return jsonResponse({ error: "Image exceeds the 3 MB maximum size limit." }, 413);
    }

    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return jsonResponse(
        { error: "Unsupported image format. Use JPEG, PNG, or WebP." },
        400
      );
    }

    const geminiApiKey = getGeminiApiKey();
    if (!geminiApiKey) {
      return jsonResponse(
        {
          error: "Sommelier AI service is not configured on the server.",
          code: "MISSING_GEMINI_KEY",
        },
        500
      );
    }

    // Atomic, advisory-locked rate limit check + increment via service_role-only Postgres RPC
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: allowed, error: quotaErr } = await supabaseAdmin.rpc("consume_ai_quota", {
      p_user_id: user.id,
      p_action: "scan",
      p_max_per_hour: MAX_SCANS_PER_HOUR,
    });

    if (quotaErr) {
      console.error("Quota RPC error:", quotaErr);
      return jsonResponse({ error: "Unable to verify scan quota right now." }, 500);
    }

    if (!allowed) {
      return jsonResponse(
        {
          error: `Hourly scan limit reached (${MAX_SCANS_PER_HOUR} scans/hour). Please try again shortly.`,
        },
        429
      );
    }

    const initialModels = [
      "gemini-flash-lite-latest",
      "gemini-3.8-flash",
      "gemini-pro-latest",
    ];
    const discovered = await discoverFallbackModels(geminiApiKey);
    const modelsToTry = Array.from(new Set([...initialModels, ...discovered])).slice(0, 6);

    let geminiJson: any = null;

    for (const modelName of modelsToTry) {
      try {
        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": geminiApiKey },
            signal: AbortSignal.timeout(12000),
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: SOMMELIER_PROMPT },
                    {
                      inlineData: {
                        mimeType,
                        data: imageBase64,
                      },
                    },
                  ],
                },
              ],
              generationConfig: {
                temperature: 0.2,
                responseMimeType: "application/json",
              },
            }),
          }
        );

        if (geminiRes.ok) {
          geminiJson = await geminiRes.json();
          console.log(`Model ${modelName} succeeded!`);
          break;
        } else {
          const errText = await geminiRes.text();
          console.warn(`Model ${modelName} returned ${geminiRes.status}`);
          if (errText.includes("API_KEY_INVALID") || geminiRes.status === 403) {
            break;
          }
        }
      } catch (fetchErr) {
        console.warn(`Model ${modelName} timed out:`, fetchErr);
      }
    }

    if (!geminiJson) {
      return jsonResponse(
        {
          error:
            "Google's Gemini API is experiencing a 503 capacity spike across models right now. Give it 30 seconds and try again!",
        },
        503
      );
    }

    const rawText = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return jsonResponse({ error: "Could not read a wine label from that photo." }, 422);
    }

    const cleanedText = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleanedText);
    } catch {
      return jsonResponse({ error: "Could not read a wine label from that photo." }, 422);
    }

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ error: "Could not read a wine label from that photo." }, 422);
    }

    const proposedWine = sanitizeWineProfile(parsed as Record<string, unknown>);

    let query = supabase
      .from("wines")
      .select("*")
      .ilike("producer", escapeIlike(proposedWine.producer))
      .ilike("name", escapeIlike(proposedWine.name));

    if (proposedWine.vintage) {
      query = query.eq("vintage", proposedWine.vintage);
    } else {
      query = query.is("vintage", null);
    }

    const { data: existingWines } = await query.limit(1);
    if (existingWines && existingWines.length > 0) {
      return jsonResponse(
        {
          wine: sanitizeWineProfile(existingWines[0] as Record<string, unknown>),
          cached: true,
        },
        200
      );
    }

    return jsonResponse({ wine: proposedWine, cached: false }, 200);
  } catch (err) {
    console.error("Unhandled Edge Function exception:", err);
    return jsonResponse({ error: "Unable to process wine label right now." }, 500);
  }
});
