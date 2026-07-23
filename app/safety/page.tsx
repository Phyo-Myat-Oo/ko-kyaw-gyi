"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import { useAppLanguage } from "@/lib/use-app-language";
import { useFormControlNames } from "@/lib/use-form-control-names";

type SafetyCenter = {
  verification: {
    email: string | null;
    emailVerified: boolean;
    phone: string | null;
    phoneVerified: boolean;
  };
  isAdmin: boolean;
  moderationStatus: "active" | "suspended";
  suspendedUntil: string | null;
  stats: {
    attended: number;
    noShows: number;
    excused: number;
    sportsmanship: number | null;
    ratingCount: number;
    organizerReliability: number | null;
    organizedMatches: number;
  };
  blocks: Array<{ userId: string; name: string; photoUrl: string | null; blockedAt: string }>;
  reports: Array<{ id: string; reportedName: string; category: string; status: string; createdAt: string }>;
};

type AdminReport = {
  id: string;
  reporterId: string;
  reporterName: string;
  reportedUserId: string;
  reportedName: string;
  matchId: string | null;
  category: string;
  details: string;
  status: string;
  moderatorNotes: string | null;
  createdAt: string;
  moderationStatus: "active" | "suspended";
  suspendedUntil: string | null;
};

function labelize(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function SafetyPage() {
  useFormControlNames();
  const supabase = useMemo(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  ), []);
  const [language, setLanguage] = useAppLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [center, setCenter] = useState<SafetyCenter | null>(null);
  const [adminReports, setAdminReports] = useState<AdminReport[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [feedback, setFeedback] = useState("");
  const copy = useCallback((english: string, myanmar: string) => language === "MM" ? myanmar : english, [language]);

  const loadCenter = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setCenter(null);
      setAdminReports([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.rpc("rpc_get_my_safety_center");
    if (error || !data) {
      setCenter(null);
      setLoading(false);
      setFeedback(copy("Your Safety Center could not be loaded.", "သင့်လုံခြုံရေးစင်တာကို မဖွင့်နိုင်ပါ။"));
      return;
    }
    const nextCenter = data as SafetyCenter;
    setCenter(nextCenter);
    if (nextCenter.isAdmin) {
      const { data: queueData } = await supabase.rpc("rpc_get_admin_reports", { p_limit: 100 });
      setAdminReports((queueData ?? []) as AdminReport[]);
    } else {
      setAdminReports([]);
    }
    setLoading(false);
  }, [copy, supabase]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user);
      void loadCenter(data.user);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      void loadCenter(session?.user ?? null);
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadCenter, supabase]);

  async function unblock(userId: string) {
    setBusy(`block-${userId}`);
    setFeedback("");
    const { error } = await supabase.rpc("rpc_set_user_block", { p_user_id: userId, p_blocked: false });
    setBusy("");
    if (error) {
      setFeedback(copy("That player could not be unblocked.", "ထိုကစားသမားကို ပိတ်ဆို့မှုမဖြုတ်နိုင်ပါ။"));
      return;
    }
    setFeedback(copy("Player unblocked.", "ကစားသမားကို ပိတ်ဆို့မှုဖြုတ်ပြီးပါပြီ။"));
    await loadCenter(user);
  }

  async function resendVerification() {
    if (!center?.verification.email) return;
    setBusy("verify-email");
    setFeedback("");
    const { error } = await supabase.auth.resend({ type: "signup", email: center.verification.email });
    setBusy("");
    setFeedback(error
      ? copy("Verification email could not be sent yet.", "အီးမေးလ်အတည်ပြုစာ မပို့နိုင်သေးပါ။")
      : copy("Verification email sent. Check your inbox.", "အတည်ပြုအီးမေးလ် ပို့ပြီးပါပြီ။ သင့်စာတိုက်ကို စစ်ပါ။"));
  }

  async function moderate(report: AdminReport, action: "resolve" | "dismiss" | "suspend" | "unsuspend") {
    setBusy(`moderate-${report.id}`);
    setFeedback("");
    const { error } = await supabase.rpc("rpc_moderate_report", {
      p_report_id: report.id,
      p_action: action,
      p_notes: notes[report.id]?.trim() || null,
      p_suspended_until: null,
    });
    setBusy("");
    if (error) {
      setFeedback(copy("The moderation action could not be saved.", "စီမံအရေးယူမှုကို မသိမ်းနိုင်ပါ။"));
      return;
    }
    setFeedback(action === "suspend"
      ? copy("Account suspended for seven days and the action was audited.", "အကောင့်ကို ခုနစ်ရက်ဆိုင်းငံ့ပြီး အရေးယူမှုမှတ်တမ်းသိမ်းထားပါပြီ။")
      : copy("Moderation action saved to the audit history.", "စီမံအရေးယူမှုကို မှတ်တမ်းတွင် သိမ်းပြီးပါပြီ။"));
    await loadCenter(user);
  }

  return (
    <main id="main-content" className="safety-page" lang={language === "MM" ? "my" : "en"}>
      <header className="topbar safety-topbar">
        <Link className="brand" href="/" aria-label={copy("Ko Kyaw Gyi home", "ကိုကျော်ကြီး ပင်မစာမျက်နှာ")}>
          <span className="brand-mark">KG</span>
          <span>
            <b>{copy("KO KYAW GYI", "ကိုကျော်ကြီး")}</b>
            <small>{copy("MYANMAR FUTSAL", "မြန်မာ ဖူဆယ်")}</small>
          </span>
        </Link>

        <nav className="desktop-nav" aria-label={copy("Primary navigation", "အဓိက လမ်းညွှန်")}>
          <Link href="/?tab=explore">{copy("Find matches", "ပွဲရှာရန်")}</Link>
          <Link href="/?tab=teams">{copy("Teams", "အသင်းများ")}</Link>
          <Link href="/?tab=matches">{copy("My matches", "ကျွန်ုပ်၏ပွဲများ")}</Link>
        </nav>

        <div className="top-actions">
          <button className="language" onClick={() => setLanguage(language === "EN" ? "MM" : "EN")} aria-label={copy("Change language", "ဘာသာစကားပြောင်းရန်")}>
            {language === "EN" ? "မြန်မာ" : "EN"}
          </button>
          <div className="notification-menu">
            <Link className="notification" href="/?panel=notifications" aria-label={copy("Notifications", "အသိပေးချက်များ")}>⌁</Link>
          </div>
          <Link className="avatar" href="/?tab=profile" aria-label={copy("Open profile", "ကိုယ်ရေးအကျဉ်းဖွင့်ရန်")}>
            {user?.email?.slice(0, 1).toUpperCase() ?? "→"}
          </Link>
        </div>
      </header>

      <div className="safety-content">
      <section className="safety-hero">
        <span>{copy("TRUST & SAFETY", "ယုံကြည်မှုနှင့် လုံခြုံရေး")}</span>
        <h1>{copy("YOUR FAIR PLAY RECORD", "သင့်မျှတစွာကစားမှု မှတ်တမ်း")}</h1>
        <p>{copy("Verification, attendance, sportsmanship, blocks, and private report status live here. Sensitive report details are visible only to moderators.", "အတည်ပြုမှု၊ တက်ရောက်မှု၊ အားကစားစိတ်ဓာတ်၊ ပိတ်ဆို့မှုနှင့် လျှို့ဝှက်တိုင်ကြားချက်အခြေအနေများကို ဤနေရာတွင် ကြည့်နိုင်ပါသည်။ တိုင်ကြားချက်အသေးစိတ်ကို စီမံသူများသာ မြင်နိုင်ပါသည်။")}</p>
      </section>

      {loading && <p className="safety-empty">{copy("Loading your safety record…", "သင့်လုံခြုံရေးမှတ်တမ်း ဖွင့်နေသည်…")}</p>}
      {!loading && !user && <section className="safety-card"><div className="safety-section-title"><span>{copy("SIGN IN REQUIRED", "အကောင့်ဝင်ရန်လိုအပ်သည်")}</span><h2>{copy("Open your account first", "ဦးစွာ အကောင့်ဝင်ပါ")}</h2></div><p className="safety-empty">{copy("Return to Ko Kyaw Gyi and sign in to view your private safety record.", "ကိုကျော်ကြီးသို့ပြန်ပြီး သင့်လျှို့ဝှက်လုံခြုံရေးမှတ်တမ်းကြည့်ရန် အကောင့်ဝင်ပါ။")}</p></section>}

      {!loading && center && <div className="safety-grid">
        <section className="safety-card wide">
          <div className="safety-section-title"><span>{copy("RELIABILITY SNAPSHOT", "ယုံကြည်ရမှု အကျဉ်းချုပ်")}</span><h2>{copy("Your match record", "သင့်ပွဲမှတ်တမ်း")}</h2></div>
          <div className="safety-metrics">
            <div><b>{center.stats.attended}</b><span>{copy("ATTENDED", "တက်ရောက်")}</span></div>
            <div><b>{center.stats.noShows}</b><span>{copy("NO-SHOWS", "မလာသူ")}</span></div>
            <div><b>{center.stats.sportsmanship ? `${center.stats.sportsmanship}/5` : "—"}</b><span>{copy(`SPORTSMANSHIP · ${center.stats.ratingCount}`, `အားကစားစိတ်ဓာတ် · ${center.stats.ratingCount}`)}</span></div>
            <div><b>{center.stats.organizerReliability === null ? "NEW" : `${center.stats.organizerReliability}%`}</b><span>{copy(`ORGANIZER · ${center.stats.organizedMatches}`, `စီစဉ်သူ · ${center.stats.organizedMatches}`)}</span></div>
          </div>
        </section>

        <section className="safety-card">
          <div className="safety-section-title"><span>{copy("ACCOUNT VERIFICATION", "အကောင့်အတည်ပြုမှု")}</span><h2>{copy("Your verified contact", "သင့်အတည်ပြု ဆက်သွယ်ရန်")}</h2></div>
          <div className="verification-list">
            <div><div><b>{copy("Email", "အီးမေးလ်")}</b><small>{center.verification.email ?? copy("Not added", "မထည့်ရသေး")}</small></div><span className={center.verification.emailVerified ? "verified" : ""}>{center.verification.emailVerified ? copy("VERIFIED", "အတည်ပြုပြီး") : copy("NOT VERIFIED", "မအတည်ပြုရသေး")}</span></div>
            <div><div><b>{copy("Phone", "ဖုန်း")}</b><small>{center.verification.phone ?? copy("Phone sign-in is not configured yet", "ဖုန်းဖြင့်ဝင်ရောက်မှု မသတ်မှတ်ရသေး")}</small></div><span className={center.verification.phoneVerified ? "verified" : ""}>{center.verification.phoneVerified ? copy("VERIFIED", "အတည်ပြုပြီး") : copy("OPTIONAL", "ရွေးချယ်နိုင်")}</span></div>
          </div>
          {!center.verification.emailVerified && center.verification.email && <button className="trust-finalize" disabled={busy === "verify-email"} onClick={resendVerification}>{copy("RESEND VERIFICATION EMAIL", "အတည်ပြုအီးမေးလ် ပြန်ပို့မည်")}</button>}
        </section>

        <section className="safety-card">
          <div className="safety-section-title"><span>{copy("BLOCKED PLAYERS", "ပိတ်ဆို့ထားသော ကစားသမားများ")}</span><h2>{copy("Interaction controls", "ဆက်သွယ်မှု ထိန်းချုပ်ချက်")}</h2></div>
          {!center.blocks.length && <p className="safety-empty">{copy("You have not blocked anyone.", "မည်သူ့ကိုမျှ ပိတ်ဆို့မထားပါ။")}</p>}
          <div className="safety-list">{center.blocks.map((block) => <article key={block.userId}><div><b>{block.name}</b><small>{copy("New team, match, rating, and challenge interactions are stopped.", "အသင်း၊ ပွဲ၊ အကဲဖြတ်မှုနှင့် စိန်ခေါ်မှုအသစ်များကို ရပ်ထားသည်။")}</small></div><button disabled={busy === `block-${block.userId}`} onClick={() => unblock(block.userId)}>{copy("UNBLOCK", "ပိတ်ဆို့မှုဖြုတ်")}</button></article>)}</div>
        </section>

        <section className="safety-card wide">
          <div className="safety-section-title"><span>{copy("MY REPORTS", "ကျွန်ုပ်၏ တိုင်ကြားချက်များ")}</span><h2>{copy("Private review status", "လျှို့ဝှက်စစ်ဆေးမှု အခြေအနေ")}</h2></div>
          {!center.reports.length && <p className="safety-empty">{copy("You have not submitted any reports.", "တိုင်ကြားချက် မပို့ရသေးပါ။")}</p>}
          <div className="safety-list">{center.reports.map((report) => <article key={report.id}><div><b>{report.reportedName} · {labelize(report.category)}</b><small>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium" }).format(new Date(report.createdAt))}</small></div><span className={`trust-attendance-state ${report.status === "resolved" ? "attended" : report.status === "dismissed" ? "excused" : "pending"}`}>{labelize(report.status)}</span></article>)}</div>
        </section>

        {center.isAdmin && <section className="safety-card wide moderation-card">
          <div className="safety-section-title"><span>{copy("ADMIN MODERATION", "အက်ဒမင် စီမံစစ်ဆေးမှု")}</span><h2>{copy(`Open report queue · ${adminReports.length}`, `စစ်ဆေးရန် တိုင်ကြားချက် · ${adminReports.length}`)}</h2></div>
          {!adminReports.length && <p className="safety-empty">{copy("The moderation queue is clear.", "စစ်ဆေးရန် တိုင်ကြားချက် မရှိပါ။")}</p>}
          <div>{adminReports.map((report) => <article className="moderation-report" key={report.id}><header><div><span>{labelize(report.category)}</span><h3>{report.reporterName} → {report.reportedName}</h3><small>{new Date(report.createdAt).toLocaleString()}</small></div><span className={`trust-attendance-state ${report.moderationStatus === "suspended" ? "no_show" : "attended"}`}>{report.moderationStatus.toUpperCase()}</span></header><p>{report.details}</p><div className="moderation-actions"><textarea maxLength={2000} value={notes[report.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))} placeholder={copy("Private moderator notes…", "လျှို့ဝှက် စီမံသူမှတ်ချက်…")} /><button disabled={busy === `moderate-${report.id}`} onClick={() => moderate(report, "resolve")}>{copy("RESOLVE", "ဖြေရှင်း")}</button><button disabled={busy === `moderate-${report.id}`} onClick={() => moderate(report, "dismiss")}>{copy("DISMISS", "ပယ်ဖျက်")}</button>{report.moderationStatus === "suspended" ? <button disabled={busy === `moderate-${report.id}`} onClick={() => moderate(report, "unsuspend")}>{copy("UNSUSPEND", "ဆိုင်းငံ့မှုဖြုတ်")}</button> : <button className="danger" disabled={busy === `moderate-${report.id}`} onClick={() => moderate(report, "suspend")}>{copy("SUSPEND 7 DAYS", "၇ ရက် ဆိုင်းငံ့")}</button>}</div></article>)}</div>
        </section>}
      </div>}

      {feedback && <p className="room-page-error" role="status">{feedback}</p>}
      </div>
    </main>
  );
}
