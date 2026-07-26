"use client";

/* eslint-disable @next/next/no-img-element -- Supabase profile photos are rendered in fixed avatar frames. */

type Language = "EN" | "MM";
type AvailabilitySlot = "flexible" | "weekdays" | "weekends" | "daytime" | "evenings";
type Copy = (english: string, myanmar: string) => string;
type Translate = (value: string) => string;

type Profile = {
  display_name: string;
  photo_url: string | null;
  area: string | null;
  skill_level: string | null;
  preferred_position: string | null;
  availability_slots: AvailabilitySlot[] | null;
  onboarded_at: string | null;
} | null;

type ProfileLocation = { region: string; district: string; township: string } | null;
type MatchHistory = {
  id: string;
  startsAt: string;
  homeTeamName: string;
  awayTeamName: string;
  attendanceStatus?: "pending" | "attended" | "no_show" | "excused" | null;
  outcome: "played" | "no_contest" | null;
  homeScore: number | null;
  awayScore: number | null;
  resultState: "pending" | "disputed" | "confirmed" | null;
  isMvp?: boolean;
  roomAccessible: boolean;
};

type ProfilePanelProps = {
  language: Language;
  copy: Copy;
  t: Translate;
  email: string | null;
  profile: Profile;
  profileLoaded: boolean;
  selectedLocation: ProfileLocation;
  hasPrivateContact: boolean;
  dateOfBirth: string | null;
  history: MatchHistory[];
  historyLoading: boolean;
  menuOpen: boolean;
  detailsOpen: boolean;
  historyOpen: boolean;
  availabilitySummary: (slots: AvailabilitySlot[] | null | undefined) => string;
  attendanceLabel: (status: NonNullable<MatchHistory["attendanceStatus"]>) => string;
  onToggleMenu: () => void;
  onToggleDetails: () => void;
  onToggleHistory: () => void;
  onEdit: () => void;
  onSignOut: () => void;
  onOpenSafety: () => void;
  onOpenMatchRoom: (id: string) => void;
};

export default function ProfilePanel({
  language,
  copy,
  t,
  email,
  profile,
  profileLoaded,
  selectedLocation,
  hasPrivateContact,
  dateOfBirth,
  history,
  historyLoading,
  menuOpen,
  detailsOpen,
  historyOpen,
  availabilitySummary,
  attendanceLabel,
  onToggleMenu,
  onToggleDetails,
  onToggleHistory,
  onEdit,
  onSignOut,
  onOpenSafety,
  onOpenMatchRoom,
}: ProfilePanelProps) {
  const age = dateOfBirth ? (() => {
    const birthDate = new Date(`${dateOfBirth}T00:00:00Z`);
    const today = new Date();
    let value = today.getUTCFullYear() - birthDate.getUTCFullYear();
    if (today.getUTCMonth() < birthDate.getUTCMonth() || (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate())) value -= 1;
    return value >= 0 ? value : null;
  })() : null;
  return (
    <section className="standalone-view profile-view">
      <div className="profile-hero">
        <div className="profile-avatar">
          {profile?.photo_url ? <img src={profile.photo_url} alt={profile.display_name} /> : (profile?.display_name?.slice(0, 1).toUpperCase() ?? email?.slice(0, 1).toUpperCase() ?? "P")}
        </div>
        <div>
          <span>{profileLoaded && profile?.onboarded_at ? copy("VERIFIED PLAYER PROFILE", "အတည်ပြုထားသော ကစားသမားအချက်အလက်") : copy("PROFILE SETUP NEEDED", "ကိုယ်ရေးအချက်အလက် ဖြည့်ရန်လိုအပ်သည်")}</span>
          <h1>{profile?.display_name ?? email?.split("@")[0] ?? "Player"}</h1>
          <p>{email}</p>
        </div>
        <div className={`profile-hero-actions ${menuOpen ? "mobile-expanded" : ""}`}>
          <button className="profile-trust-action" onClick={onOpenSafety}>{copy("TRUST & SAFETY", "ယုံကြည်မှုနှင့် လုံခြုံရေး")}</button>
          <button className="profile-edit-action" onClick={onEdit}>{copy("EDIT PROFILE", "ကိုယ်ရေးအချက်အလက် ပြင်မည်")}</button>
          <button className="profile-signout-action" onClick={onSignOut}>{copy("SIGN OUT", "အကောင့်ထွက်မည်")}</button>
          <button className="profile-more-action" type="button" aria-expanded={menuOpen} onClick={onToggleMenu}>{menuOpen ? copy("LESS", "ပိတ်ရန်") : copy("MORE", "နောက်ထပ်")}</button>
        </div>
      </div>

      <div className="profile-stats">
        <div><b>{selectedLocation?.region ?? "—"}</b><span>{copy("STATE / REGION", "တိုင်း/ပြည်နယ်")}</span></div>
        <div><b>{selectedLocation?.district ?? "—"}</b><span>{copy("DISTRICT / CITY", "ခရိုင်/မြို့")}</span></div>
        <div><b>{selectedLocation?.township ?? profile?.area ?? "—"}</b><span>{copy("TOWNSHIP", "မြို့နယ်")}</span></div>
        <div><b>{profile?.skill_level ?? "—"}</b><span>{copy("SKILL", "အဆင့်")}</span></div>
      </div>

      <section className="profile-details-block">
        <div className="profile-mobile-section-heading">
          <div><span>{copy("PLAYER DETAILS", "ကစားသမားအချက်အလက်")}</span><h2>{copy("Availability and position", "အားလပ်ချိန်နှင့် ကစားနေရာ")}</h2></div>
          <button type="button" className="mobile-section-toggle" aria-expanded={detailsOpen} aria-controls="mobile-profile-details" onClick={onToggleDetails}><span>{detailsOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{detailsOpen ? "−" : "+"}</b></button>
        </div>
        <div id="mobile-profile-details" className={`profile-panels mobile-collapsible-content ${detailsOpen ? "is-open" : ""}`}>
          <div>
            <span>{t("AVAILABILITY")}</span>
            <h3>{availabilitySummary(profile?.availability_slots)}</h3>
            <p>{copy("Shown to captains when you request to join a match.", "ပွဲဝင်ခွင့်တောင်းသည့်အခါ အသင်းခေါင်းဆောင်များ မြင်နိုင်သည်။")}</p>
            <button onClick={onEdit}>{t("UPDATE")}</button>
          </div>
          <div>
            <span>{copy("PLAYER DETAILS", "ကစားသမားအချက်အလက်")}</span>
            <h3>{profile?.preferred_position ? t(profile.preferred_position) : copy("Position not set", "ကစားနေရာ မသတ်မှတ်ရသေးပါ")}</h3>
            <p>{age !== null ? copy(`Age ${age}. Your exact birthday stays private.`, `အသက် ${age} နှစ်။ မွေးနေ့အတိအကျကို ကိုယ်ပိုင်အချက်အလက်အဖြစ် ထားသည်။`) : copy("Birthday not set yet.", "မွေးနေ့ မသတ်မှတ်ရသေးပါ။")}</p>
            <p>{hasPrivateContact ? copy("Private contact saved separately.", "ကိုယ်ပိုင်ဆက်သွယ်ရန်ကို သီးခြားသိမ်းထားသည်။") : copy("Emergency/contact information is stored separately and shown only to you in this MVP slice.", "အရေးပေါ်/ဆက်သွယ်ရန်အချက်အလက်များကို သီးခြားသိမ်းထားပြီး ဤအဆင့်တွင် သင်တစ်ဦးတည်းသာမြင်နိုင်သည်။")}</p>
            <button onClick={onEdit}>{copy("MANAGE PRIVATE INFO", "ကိုယ်ပိုင်အချက်အလက် စီမံမည်")}</button>
          </div>
        </div>
      </section>

      <div className="profile-history-section">
        <div className="team-section-heading"><div><span>{copy("PLAYER MATCH HISTORY", "ကစားသမား ပွဲမှတ်တမ်း")}</span><h2>{copy("Your completed games", "သင်ကစားပြီးသောပွဲများ")}</h2></div><b>{history.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={historyOpen} aria-controls="mobile-profile-history" onClick={onToggleHistory}><span>{historyOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{historyOpen ? "−" : "+"}</b></button></div>
        <div id="mobile-profile-history" className={`mobile-collapsible-content ${historyOpen ? "is-open" : ""}`}>
          <div className="profile-history-metrics"><div><b>{history.filter((item) => item.attendanceStatus === "attended").length}</b><span>{copy("ATTENDED", "တက်ရောက်")}</span></div><div><b>{history.filter((item) => item.attendanceStatus === "no_show").length}</b><span>{copy("NO-SHOW", "မလာ")}</span></div><div><b>{history.filter((item) => item.isMvp).length}</b><span>{copy("MVP AWARDS", "အကောင်းဆုံးဆု")}</span></div></div>
          {historyLoading ? <p className="team-muted-copy">{copy("Loading your history…", "သင့်ပွဲမှတ်တမ်း ဖွင့်နေသည်…")}</p> : history.length === 0 ? <p className="team-muted-copy">{copy("Your post-match records will appear here.", "သင့်ပွဲပြီးနောက် မှတ်တမ်းများကို ဤနေရာတွင် မြင်ရမည်။")}</p> : <div className="profile-history-list">{history.slice(0, 8).map((match) => <article key={match.id}>
            <div><span>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(match.startsAt))}</span><b>{match.homeTeamName} vs {match.awayTeamName}</b><small>{match.attendanceStatus ? copy(`Attendance: ${attendanceLabel(match.attendanceStatus)}`, `တက်ရောက်မှု: ${attendanceLabel(match.attendanceStatus)}`) : copy("Attendance pending", "တက်ရောက်မှု စောင့်နေသည်")}{match.isMvp ? ` · ${copy("MATCH MVP", "ပွဲစဉ်အကောင်းဆုံး")}` : ""}</small></div>
            <strong>{match.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : match.outcome === "played" ? `${match.homeScore} — ${match.awayScore}` : match.resultState === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : copy("PENDING", "စောင့်နေ")}</strong>
            {match.roomAccessible && <button onClick={() => onOpenMatchRoom(match.id)}>→</button>}
          </article>)}</div>}
        </div>
      </div>
    </section>
  );
}
