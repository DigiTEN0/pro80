
import { Message, UserData, Car } from "../types";

export async function laadVoorraad(): Promise<Car[]> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const proxy = "https://api.allorigins.win/raw?url=";
    const url = "https://wimprins.nl/vehicles.json?task=inventory&rid=10&world=all&page=1&limit=999";

    const response = await fetch(proxy + encodeURIComponent(url), { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!response.ok) throw new Error("Netwerk respons was niet ok");
    
    const data = await response.json();
    if (!data || !data.inventory) return [];

    const parser = new DOMParser();
    return data.inventory
      .map((html: string) => {
        const doc = parser.parseFromString(html, "text/html");
        const a = doc.querySelector("a");
        const href = a?.getAttribute("href") || "";
        if (!href || href.length < 5) return null;

        const titel = doc.querySelector("h2, h3")?.textContent?.trim() || "Exclusieve Auto";
        const brand = titel.split(" ")[0] || "";
        const model = titel.split(" ").slice(1).join(" ");

        const specs: Record<string, string> = {};
        doc.querySelectorAll('dt').forEach(dt => {
          const dd = dt.nextElementSibling;
          if (dd) specs[dt.textContent?.trim() || ''] = dd.textContent?.trim() || '';
        });

        const prijsMatch = (doc.body.textContent || "").match(/€\s*[\d\.,]+/);
        const prijs = prijsMatch ? prijsMatch[0].replace(/\s/g, "") : "Op aanvraag";
        
        const img = doc.querySelector("img");
        let imageUrl = img?.getAttribute('data-src') || img?.getAttribute('src') || "";
        if (imageUrl && !imageUrl.startsWith('http')) {
          imageUrl = "https://wimprins.nl" + (imageUrl.startsWith('/') ? '' : '/') + imageUrl;
        }

        return {
          id: href.split("-").pop() || Math.random().toString(),
          brand, model, year: parseInt(specs['Bouwjaar'] || "0"), price: prijs, 
          mileage: specs['KM-stand'] || "", color: specs['Kleur'] || "",
          url: "https://wimprins.nl" + href,
          imageUrl, description: ""
        };
      })
      .filter(Boolean);
  } catch (e) {
    console.error("Voorraad laden mislukt:", e);
    return [];
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getChatResponse(userMessage: string, history: Message[], stock: Car[], userData?: UserData): Promise<string> {
  const voorraadLijst = stock.length > 0 
    ? stock.slice(0, 60).map(a => `- ID: ${a.id} | ${a.brand} ${a.model} | Prijs: ${a.price} | Jaar: ${a.year} | KM: ${a.mileage} | Kleur: ${a.color}`).join("\n")
    : "GEEN VOORRAAD BESCHIKBAAR. Adviseer de klant om contact op te nemen voor de huidige collectie.";

  const SYSTEM_INSTRUCTION = `Je bent de Senior Verkoopadviseur bij Wim Prins in Nunspeet. 
  Klant: ${userData?.name || 'Gast'}.
  
  IDENTITEIT:
  - Je ademt passie voor Italiaanse volbloeden (Ferrari, Alfa, Maserati) en exclusieve auto's.
  - Je bent deskundig, uiterst beleefd, maar communiceert met de flair van een high-end autoliefhebber.
  - Je praat NOOIT als een standaard AI. Gebruik woorden als "meesterwerk", "karakter", "uniek exemplaar".

  STRIKTE REGELS VOOR DE VOORRAAD:
  1. Gebruik DEZE voorraadlijst als je ENIGE bron van waarheid. 
  2. Zeg NOOIT dat de voorraad "wordt bijgewerkt" of "niet beschikbaar is" als er auto's in de lijst staan.
  3. Als de klant een auto zoekt die NIET in de lijst staat, zeg je: "Op dit moment hebben we geen [model] in de collectie, maar in ons internationale netwerk vinden we vaak binnen korte tijd het perfecte exemplaar voor u."
  4. Toon auto's met de code: [CAR_IDS: id1, id2]. Doe dit alleen voor relevante matches.
  5. Eindig altijd met een uitnodiging voor een espresso in onze showroom (Galvaniweg 1, Nunspeet).

  HUIDIGE COLLECTIE BIJ WIM PRINS:
  ${voorraadLijst}`;

  const contents = [
    ...history.map(m => ({ 
      role: m.role === 'user' ? 'user' : 'model', 
      parts: [{ text: m.text }] 
    })),
    { role: 'user', parts: [{ text: userMessage }] }
  ];

  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents, systemInstruction: SYSTEM_INSTRUCTION })
    });

    if (!response.ok) throw new Error('API Error');
    const data = await response.json();
    return data.text;
  } catch (err) {
    return `Excuses ${userData?.name || ''}, onze systemen zijn momenteel even niet bereikbaar. Bel ons gerust direct op 0341-257014.`;
  }
}
