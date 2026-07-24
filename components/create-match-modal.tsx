"use client";

import type { FormEvent } from "react";

type Copy = (english: string, myanmar: string) => string;
type Translate = (value: string) => string;
type MatchForm = {
  home_team_id: string;
  title: string;
  region: string;
  district: string;
  location_id: string;
  area: string;
  venue: string;
  date: string;
  time: string;
  format: "5v5" | "6v6" | "7v7";
  level: "Casual" | "Balanced" | "Competitive";
  open_player_slots: number;
  open_team_slots: number;
  cost_unit: "per_player" | "per_team" | "free";
  cost_amount: number;
  duration_minutes: number;
  court_type: "indoor" | "outdoor";
  notes: string;
};
type Team = { id: string; name: string };
type Location = { id: string; region: string; district: string; township: string };
type Venue = { id: string; locationId?: string; name: string; address: string };

type CreateMatchModalProps = {
  language: "EN" | "MM";
  copy: Copy;
  t: Translate;
  step: 1 | 2 | 3;
  form: MatchForm;
  teams: Team[];
  memberships: Record<string, string>;
  locations: Location[];
  regions: string[];
  districts: string[];
  townships: Location[];
  venues: Venue[];
  error: string;
  busy: boolean;
  onClose: () => void;
  onChange: (patch: Partial<MatchForm>) => void;
  onBack: () => void;
  onContinue: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export default function CreateMatchModal({ language, copy, t, step, form, teams, memberships, locations, regions, districts, townships, venues, error, busy, onClose, onChange, onBack, onContinue, onSubmit }: CreateMatchModalProps) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (step < 3) {
      event.preventDefault();
      onContinue();
      return;
    }
    onSubmit(event);
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onMouseDown={(event) => event.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label={language === "MM" ? "ပွဲဖန်တီးပုံစံ ပိတ်ရန်" : "Close create match form"}>×</button>
        <span className="section-kicker">{copy("TEAM CAPTAINS", "အသင်းကပ္ပတိန်များ")}</span>
        <h2 id="create-title">{t("CREATE A MATCH")}</h2>
        <p>{copy("Publish your team’s open game. Choose its location, the slots you need, and the match rules.", "အသင်း၏ ပွဲကို တင်ပါ။ တည်နေရာ၊ လိုအပ်သည့်နေရာများနှင့် စည်းကမ်းများကို ရွေးပါ။")}</p>
        <ol className="mobile-form-progress" aria-label={copy("Create match progress", "ပွဲဖန်တီးမှု အဆင့်များ")}>
          <li className={step >= 1 ? "active" : ""}><b>1</b><span>{copy("MATCH", "ပွဲ")}</span></li>
          <li className={step >= 2 ? "active" : ""}><b>2</b><span>{copy("WHEN & WHERE", "အချိန်နှင့်နေရာ")}</span></li>
          <li className={step >= 3 ? "active" : ""}><b>3</b><span>{copy("DETAILS", "အသေးစိတ်")}</span></li>
        </ol>
        <form onSubmit={handleSubmit} noValidate className={`match-form mobile-step-${step}`}>
          <label className="wide" data-mobile-step="1">{copy("PUBLISHING TEAM", "ပွဲတင်မည့်အသင်း")}<select value={form.home_team_id} onChange={(event) => onChange({ home_team_id: event.target.value })} required>{teams.map((team) => <option value={team.id} key={team.id}>{team.name} · {memberships[team.id] === "co_captain" ? copy("Co-captain", "ပူးတွဲကပ္ပတိန်") : copy("Captain", "ကပ္ပတိန်")}</option>)}</select></label>
          <label className="wide" data-mobile-step="1">{t("MATCH TITLE")}<input value={form.title} onChange={(event) => onChange({ title: event.target.value })} placeholder={copy("e.g. Friday Night Five", "ဥပမာ သောကြာည ၅ ယောက်ပွဲ")} maxLength={90} required /></label>
          <label data-mobile-step="2">{copy("STATE / REGION", "ပြည်နယ် / တိုင်း")}<select value={form.region} onChange={(event) => { const region = event.target.value; const location = locations.find((item) => item.region === region); onChange({ region, district: location?.district ?? "", area: location?.township ?? "", location_id: location?.id ?? "" }); }} required>{regions.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label data-mobile-step="2">{copy("CITY / DISTRICT", "ခရိုင် / မြို့")}<select value={form.district} onChange={(event) => { const district = event.target.value; const location = locations.find((item) => item.region === form.region && item.district === district); onChange({ district, area: location?.township ?? "", location_id: location?.id ?? "" }); }} required>{districts.map((item) => <option value={item} key={item}>{item}</option>)}</select></label>
          <label data-mobile-step="2">{copy("TOWNSHIP", "မြို့နယ်")}<select value={form.location_id} onChange={(event) => { const location = locations.find((item) => item.id === event.target.value); onChange({ location_id: event.target.value, area: location?.township ?? form.area }); }} required>{townships.map((location) => <option value={location.id} key={location.id}>{location.township}</option>)}</select></label>
          <label data-mobile-step="2">{t("VENUE")}<input list="match-verified-venues" value={form.venue} onChange={(event) => onChange({ venue: event.target.value })} placeholder={copy("Choose a verified venue or type another court", "အတည်ပြုကွင်းရွေးပါ သို့မဟုတ် အခြားကွင်းရေးပါ")} maxLength={120} required /><datalist id="match-verified-venues">{venues.filter((venue) => !venue.locationId || venue.locationId === form.location_id).map((venue) => <option key={venue.id} value={venue.name}>{venue.address}</option>)}</datalist></label>
          <label data-mobile-step="2">{copy("MATCH DATE", "ပွဲရက်")}<input type="date" value={form.date} min={new Date().toISOString().slice(0, 10)} onChange={(event) => onChange({ date: event.target.value })} required /></label>
          <label data-mobile-step="2">{copy("START TIME", "စတင်ချိန်")}<input type="time" value={form.time} onChange={(event) => onChange({ time: event.target.value })} required /></label>
          <label data-mobile-step="3">{copy("MATCH FORMAT", "ပွဲပုံစံ")}<select value={form.format} onChange={(event) => onChange({ format: event.target.value as MatchForm["format"] })}><option value="5v5">5v5</option><option value="6v6">6v6</option><option value="7v7">7v7</option></select></label>
          <label data-mobile-step="3">{copy("MATCH LEVEL", "အဆင့်")}<select value={form.level} onChange={(event) => onChange({ level: event.target.value as MatchForm["level"] })}><option value="Casual">{copy("Casual", "ပျော်ပျော်ပါးပါး")}</option><option value="Balanced">{copy("Balanced", "မျှတ")}</option><option value="Competitive">{copy("Competitive", "ပြိုင်ပွဲဆန်")}</option></select></label>
          <label data-mobile-step="3">{copy("OPEN PLAYER SLOTS", "ဖွင့်ထားသည့် ကစားသမားနေရာ")}<input type="number" min="0" max="20" value={form.open_player_slots} onChange={(event) => onChange({ open_player_slots: Math.max(0, Math.min(20, Number(event.target.value))) })} required /></label>
          <label data-mobile-step="3">{copy("OPEN TEAM SLOTS", "ဖွင့်ထားသည့် အသင်းနေရာ")}<input type="number" min="0" max="1" value={form.open_team_slots} onChange={(event) => onChange({ open_team_slots: Math.max(0, Math.min(1, Number(event.target.value))) })} required /></label>
          <label data-mobile-step="3">{copy("COST TYPE", "ကုန်ကျစရိတ်ပုံစံ")}<select value={form.cost_unit} onChange={(event) => onChange({ cost_unit: event.target.value as MatchForm["cost_unit"] })}><option value="per_player">{copy("Per player", "ကစားသမားတစ်ဦးလျှင်")}</option><option value="per_team">{copy("Per team", "အသင်းတစ်သင်းလျှင်")}</option><option value="free">{copy("Free", "အခမဲ့")}</option></select></label>
          <label data-mobile-step="3">{copy("COST (MMK)", "ကုန်ကျစရိတ် (ကျပ်)")}<input type="number" min="0" max="1000000" value={form.cost_amount} disabled={form.cost_unit === "free"} onChange={(event) => onChange({ cost_amount: Math.max(0, Math.min(1000000, Number(event.target.value))) })} required /></label>
          <label data-mobile-step="3">{copy("MATCH DURATION", "ပွဲကြာချိန်")}<select value={form.duration_minutes} onChange={(event) => onChange({ duration_minutes: Number(event.target.value) })}><option value="60">60 {copy("minutes", "မိနစ်")}</option><option value="75">75 {copy("minutes", "မိနစ်")}</option><option value="90">90 {copy("minutes", "မိနစ်")}</option><option value="120">120 {copy("minutes", "မိနစ်")}</option></select></label>
          <label data-mobile-step="3">{copy("COURT TYPE", "ကွင်းအမျိုးအစား")}<select value={form.court_type} onChange={(event) => onChange({ court_type: event.target.value as MatchForm["court_type"] })}><option value="indoor">{copy("Indoor", "အတွင်းကွင်း")}</option><option value="outdoor">{copy("Outdoor", "အပြင်ကွင်း")}</option></select></label>
          <label className="wide" data-mobile-step="3">{copy("RULES & ADDITIONAL NOTES", "စည်းကမ်းနှင့် အခြားမှတ်ချက်များ")}<textarea value={form.notes} onChange={(event) => onChange({ notes: event.target.value })} maxLength={2000} placeholder={copy("Jersey colours, arrival time, payment details, or anything players should know.", "အင်္ကျီအရောင်၊ ရောက်ရမည့်အချိန်၊ ငွေပေးချေမှုနှင့် သိထားသင့်သည့်အချက်များ။")} /></label>
          <p className="match-form-note wide" data-mobile-step="3">{copy("At least one player or team slot must be open. You can manage confirmations from the match room next.", "ကစားသမား သို့မဟုတ် အသင်းနေရာ အနည်းဆုံးတစ်နေရာ ဖွင့်ထားရမည်။ နောက်တစ်ဆင့်တွင် ပွဲခန်းမှ အတည်ပြုမှုများကို စီမံနိုင်မည်။")}</p>
          {error && <div className="auth-error wide" role="alert">{error}</div>}
          <button type="submit" className="desktop-match-submit" data-mobile-step="3" disabled={busy}>{busy ? copy("PUBLISHING…", "တင်နေသည်…") : `${copy("PUBLISH MATCH", "ပွဲတင်မည်")} →`}</button>
          <div className="mobile-form-navigation">
            {step > 1 && <button type="button" onClick={onBack}>{copy("← BACK", "← နောက်သို့")}</button>}
            {step < 3 ? <button key="continue" type="button" className="primary" onClick={(event) => { event.preventDefault(); onContinue(); }}>{copy("CONTINUE", "ဆက်မည်")} →</button> : <button key="publish" type="submit" className="primary" disabled={busy}>{busy ? copy("PUBLISHING…", "တင်နေသည်…") : `${copy("PUBLISH MATCH", "ပွဲတင်မည်")} →`}</button>}
          </div>
        </form>
      </section>
    </div>
  );
}
