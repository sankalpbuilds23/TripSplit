import { NextRequest, NextResponse } from "next/server";
import type { StopSuggestion } from "@/types/tripsplit";

const CURATED_SUGGESTIONS: Record<string, Omit<StopSuggestion, "location" | "source">> = {
  delhi: {
    highlights: ["Humayun's Tomb at golden hour", "Lodhi Art District walk", "Old Delhi Chandni Chowk heritage lanes"],
    localFood: ["Chole Bhature at Sita Ram Diwan Chand", "Paranthe Wali Gali", "Karim's Mughlai Kebabs"],
    travelTips: "Start early to beat morning traffic; Metro Violet/Yellow lines connect major sights quickly.",
  },
  jaipur: {
    highlights: ["Amer Fort & Sheesh Mahal", "Hawa Mahal sunrise viewpoint", "Nahargarh Fort sunset panorama"],
    localFood: ["Pyaaz Kachori at Rawat Mishtan Bhandar", "Dal Baati Churma at Chokhi Dhani", "Lassi at Lassiwala MI Road"],
    travelTips: "Book Amer Fort & Nahargarh composite tickets online; hire an auto or cab for hill forts.",
  },
  ajmer: {
    highlights: ["Ana Sagar Lake promenade", "Ajmer Sharif Dargah", "Adhai Din Ka Jhonpra Indo-Islamic architecture"],
    localFood: ["Kadhi Kachori near Naya Bazaar", "Sohan Halwa", "Mawa Kachori"],
    travelTips: "Ajmer sits right on the Jaipur–Pushkar corridor—a 4–5 hour stop fits easily before heading over the Nag Pahar pass to Pushkar.",
  },
  pushkar: {
    highlights: ["Pushkar Lake & 52 Ghats evening Aarti", "Savitri Mata Temple ropeway sunset", "Brahma Temple & colorful Sadar Bazaar"],
    localFood: ["Malpua with Rabri at Sarweshwar", "Rooftop Israeli falafel & shakshuka", "Gulkand Lassi"],
    travelTips: "Rent scooters for exploring the surrounding Aravalli villages and sunset points.",
  },
  udaipur: {
    highlights: ["City Palace & Crystal Gallery", "Lake Pichola sunset boat ride to Jag Mandir", "Sajjangarh Monsoon Palace"],
    localFood: ["Dal Baati at Krishna Dal Bati", "Mirchi Bada & Kesar Chai by Fateh Sagar", "Rooftop lakeside thali in Lal Ghat"],
    travelTips: "Old City lanes around Gangaur Ghat are best explored on foot; stay near Lake Pichola for walkable evenings.",
  },
  goa: {
    highlights: ["Chapora Fort sunset", "Fontainhas Latin Quarter heritage walk", "Dudhsagar Falls or South Goa Palolem cove"],
    localFood: ["Goan Fish Curry & Poi bread", "Bebinca layered dessert", "Pork Vindaloo & Chorizo Pav"],
    travelTips: "Rent two-wheelers for North/South beach hopping and keep cash handy for beach shacks.",
  },
  manali: {
    highlights: ["Solang Valley & Atal Tunnel", "Hadimba Devi Cedar Forest", "Old Manali riverside cafes"],
    localFood: ["Himachali Siddu with ghee", "Fresh river trout", "Tibetan Thukpa & Momos"],
    travelTips: "Leave early for Atal Tunnel/Sissu to avoid Rohtang highway bottlenecks.",
  },
};

function getCuratedSuggestion(location: string): StopSuggestion {
  const key = location.trim().toLowerCase().split(",")[0]?.trim() ?? "";
  const match = CURATED_SUGGESTIONS[key];
  if (match) {
    return {
      location,
      source: "curated",
      ...match,
    };
  }
  return {
    location,
    source: "curated",
    highlights: [
      `Historic old quarter & main landmark in ${location}`,
      `Sunset viewpoint or waterfront walk around ${location}`,
      `Local artisan market / cultural square`,
    ],
    localFood: [
      `Regional specialty thali or street market favorites in ${location}`,
      `Popular local café & morning chai/coffee spot`,
      `Signature evening dessert or bakery`,
    ],
    travelTips: `Keep buffer time between transit and check-in in ${location}, and group nearby sights in the same half-day.`,
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { location?: string; duration?: string };
    const location = body.location?.trim();
    if (!location) {
      return NextResponse.json({ error: "Location is required" }, { status: 400 });
    }

    const prompt = `Suggest concise travel tips for "${location}"${
      body.duration ? ` (duration: ${body.duration})` : ""
    }. Return strict JSON with keys: highlights (array of 3 short strings), localFood (array of 3 short strings), travelTips (1 short string). No markdown fences.`;

    // 1. Try Gemini if configured
    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (geminiKey) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json" },
            }),
            signal: AbortSignal.timeout(6000),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawText) {
            const parsed = JSON.parse(rawText) as Partial<StopSuggestion>;
            if (Array.isArray(parsed.highlights) && Array.isArray(parsed.localFood)) {
              return NextResponse.json({
                location,
                source: "gemini",
                highlights: parsed.highlights.slice(0, 4),
                localFood: parsed.localFood.slice(0, 4),
                travelTips: parsed.travelTips ?? "",
              } satisfies StopSuggestion);
            }
          }
        }
      } catch {
        // graceful fallback below
      }
    }

    // 2. Try OpenAI if configured
    const openAiKey = process.env.OPENAI_API_KEY?.trim();
    if (openAiKey) {
      try {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${openAiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" },
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const rawText = data.choices?.[0]?.message?.content;
          if (rawText) {
            const parsed = JSON.parse(rawText) as Partial<StopSuggestion>;
            if (Array.isArray(parsed.highlights) && Array.isArray(parsed.localFood)) {
              return NextResponse.json({
                location,
                source: "openai",
                highlights: parsed.highlights.slice(0, 4),
                localFood: parsed.localFood.slice(0, 4),
                travelTips: parsed.travelTips ?? "",
              } satisfies StopSuggestion);
            }
          }
        }
      } catch {
        // graceful fallback below
      }
    }

    // 3. Curated fallback (zero API keys required)
    return NextResponse.json(getCuratedSuggestion(location));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate suggestions" },
      { status: 500 }
    );
  }
}
