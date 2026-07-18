"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import { useAppLanguage } from "@/lib/use-app-language";

type Participant = {
  id: string;
  requestId: string;
  type: "player" | "team";
  name: string;
  confirmedAt: string;
};

type JoinRequest = {
  id: string;
  type: "player" | "team";
  status: "pending" | "confirmed" | "waitlisted";
  name: string;
  requestedAt: string;
  isMine: boolean;
};

type Announcement = {
  id: string;
  body: string;
  createdAt: string;
  author: string;
};

type MatchDetails = {
  id: string;
  title: string;
  venue: string;
  area: string;
  startsAt: string;
  format: string;
  level: string;
  openPlayerSlots: number;
  openTeamSlots: number;
  costAmount: number | null;
  costUnit: "per_player" | "per_team" | "free";
  durationMinutes: number;
  courtType: "indoor" | "outdoor";
  notes: string | null;
  teamName: string;
  latitude: number | null;
  longitude: number | null;
};

type OrganizerContact = { name: string; phone: string | null } | null;

type RoomPayload = {
  match: MatchDetails;
  isManager: boolean;
  confirmed: Participant[];
  requests: JoinRequest[];
  announcements: Announcement[];
  organizerContact: OrganizerContact;
};

type ManagedTeam = { id: string; name: string; role: "captain" | "co_captain" };

type LocationOption = {
  id: string;
  region: string;
  district: string;
  township: string;
};

type LogisticsForm = {
  venue: string;
  region: string;
  district: string;
  locationId: string;
  startsAt: string;
  notes: string;
};

const emptyLogisticsForm: LogisticsForm = {
  venue: "",
  region: "",
  district: "",
  locationId: "",
  startsAt: "",
  notes: "",
};

function countdownTo(startsAt: string, now: number) {
  const remaining = Math.max(0, new Date(startsAt).getTime() - now);
  const totalMinutes = Math.floor(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return { days, hours, minutes, started: remaining === 0 };
}

function formatDateTime(value: string, language: "EN" | "MM") {
  return new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Yangon",
  }).format(new Date(value));
}

function formatFee(match: MatchDetails) {
  if (match.costUnit === "free" || !match.costAmount) return "Free";
  return `${new Intl.NumberFormat("en-US").format(match.costAmount)} MMK / ${match.costUnit === "per_team" ? "team" : "player"}`;
}

function toYangonDateTimeInput(value: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

function yangonInputToIso(value: string) {
  return new Date(`${value}:00+06:30`).toISOString();
}

export default function MatchRoomPage() {
  const params = useParams<{ id: string }>();
  const matchId = String(params.id ?? "");
  const supabase = useMemo(() => createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  ), []);
  const [language, setLanguage] = useAppLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [room, setRoom] = useState<RoomPayload | null>(null);
  const [managedTeams, setManagedTeams] = useState<ManagedTeam[]>([]);
  const [isHostTeamMember, setIsHostTeamMember] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState("");
  const [announcementBody, setAnnouncementBody] = useState("");
  const [now, setNow] = useState<number | null>(null);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [logisticsForm, setLogisticsForm] = useState<LogisticsForm>(emptyLogisticsForm);
  const [logisticsFeedback, setLogisticsFeedback] = useState("");
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const [matchCancelled, setMatchCancelled] = useState(false);

  const copy = (english: string, myanmar: string) => language === "MM" ? myanmar : english;
  const logisticsRegions = useMemo(() => Array.from(new Set(locations.map((location) => location.region))), [locations]);
  const logisticsDistricts = useMemo(
    () => Array.from(new Set(locations.filter((location) => location.region === logisticsForm.region).map((location) => location.district))),
    [locations, logisticsForm.region],
  );
  const logisticsTownships = useMemo(
    () => locations.filter((location) => location.region === logisticsForm.region && location.district === logisticsForm.district),
    [locations, logisticsForm.district, logisticsForm.region],
  );

  const loadRoom = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    const { data, error: roomError } = await supabase.rpc("rpc_get_match_room_details", { p_match_id: matchId });
    setLoading(false);
    if (roomError || !data) {
      setRoom(null);
      setError(language === "MM" ? "ဤပွဲခန်းကို မဖွင့်နိုင်သေးပါ။" : "This match room is unavailable.");
      return;
    }
    setError("");
    setRoom(data as RoomPayload);
  }, [language, matchId, supabase]);

  const loadManagedTeams = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setManagedTeams([]);
      return;
    }
    const { data } = await supabase
      .from("team_members")
      .select("role,team:teams!team_members_team_id_fkey(id,name)")
      .eq("user_id", currentUser.id)
      .eq("status", "active")
      .in("role", ["captain", "co_captain"]);
    setManagedTeams((data ?? []).flatMap((row) => {
      const team = Array.isArray(row.team) ? row.team[0] : row.team;
      return team?.id && team?.name ? [{ id: String(team.id), name: String(team.name), role: row.role as ManagedTeam["role"] }] : [];
    }));
  }, [supabase]);

  const loadHostTeamMembership = useCallback(async (currentUser: User | null) => {
    if (!currentUser || !matchId) {
      setIsHostTeamMember(false);
      return;
    }
    const { data } = await supabase.rpc("rpc_is_my_match_host_team_member", { p_match_id: matchId });
    setIsHostTeamMember(data === true);
  }, [matchId, supabase]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user);
      loadManagedTeams(data.user);
      loadHostTeamMembership(data.user);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      loadManagedTeams(session?.user ?? null);
      loadHostTeamMembership(session?.user ?? null);
      loadRoom();
    });
    const initialLoad = window.setTimeout(() => {
      void loadRoom();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(initialLoad);
      listener.subscription.unsubscribe();
    };
  }, [loadHostTeamMembership, loadManagedTeams, loadRoom, supabase]);

  useEffect(() => {
    const initialUpdate = window.setTimeout(() => setNow(Date.now()), 0);
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => {
      window.clearTimeout(initialUpdate);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!room?.isManager || locations.length) return;
    let active = true;
    supabase
      .from("locations")
      .select("id,region,district,township")
      .eq("country_code", "MM")
      .order("region", { ascending: true })
      .order("district", { ascending: true })
      .order("township", { ascending: true })
      .then(({ data, error: locationError }) => {
        if (!active) return;
        if (locationError) {
          setError(language === "MM" ? "မြို့နယ်အချက်အလက်များကို မဖွင့်နိုင်ပါ။" : "Township data could not be loaded.");
          return;
        }
        setLocations((data ?? []) as LocationOption[]);
      });
    return () => {
      active = false;
    };
  }, [language, locations.length, room?.isManager, supabase]);

  async function shareRoom() {
    const title = room?.match.title ?? "Ko Kyaw Gyi match";
    const shareData = { title: `${title} · Ko Kyaw Gyi`, text: title, url: window.location.href };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(shareData.url);
      }
    } catch (shareError) {
      if ((shareError as Error).name !== "AbortError") setError(copy("Could not share this match link.", "ဤပွဲလင့်ခ်ကို မျှဝေမရပါ။"));
    }
  }

  async function requestJoin(type: "player" | "team", teamId: string | null = null) {
    if (isHostTeamMember) {
      setError(copy("Your team is hosting this match. You can manage it from this match room.", "သင့်အသင်းက ဤပွဲကို စီစဉ်ထားသည်။ ဤပွဲခန်းမှ စီမံနိုင်ပါသည်။"));
      return;
    }
    if (!user) {
      setError(copy("Sign in to request a place.", "နေရာတောင်းရန် အကောင့်ဝင်ပါ။"));
      return;
    }
    setActionBusy(type === "player" ? "player" : teamId ?? "team");
    const { error: requestError } = await supabase.rpc("rpc_request_match_join", {
      p_match_id: matchId,
      p_request_type: type,
      p_team_id: teamId,
    });
    setActionBusy("");
    if (requestError) {
      setError(copy("That request could not be sent.", "တောင်းဆိုချက် ပို့မရပါ။"));
      return;
    }
    await loadRoom();
  }

  async function cancelRequest(requestId: string) {
    setActionBusy(requestId);
    const { error: cancelError } = await supabase.rpc("rpc_cancel_match_participation", { p_request_id: requestId });
    setActionBusy("");
    if (cancelError) {
      setError(copy("That request could not be cancelled.", "ဤတောင်းဆိုချက်ကို မပယ်ဖျက်နိုင်ပါ။"));
      return;
    }
    await loadRoom();
  }

  async function decideRequest(requestId: string, approve: boolean) {
    setActionBusy(requestId);
    const { error: decisionError } = await supabase.rpc("rpc_decide_match_join_request", { p_request_id: requestId, p_approve: approve });
    setActionBusy("");
    if (decisionError) {
      setError(copy("That request could not be updated.", "ဤတောင်းဆိုချက်ကို မပြင်ဆင်နိုင်ပါ။"));
      return;
    }
    await loadRoom();
  }

  async function postAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!announcementBody.trim()) return;
    setActionBusy("announcement");
    const { error: postError } = await supabase.rpc("rpc_post_match_announcement", {
      p_match_id: matchId,
      p_body: announcementBody,
    });
    setActionBusy("");
    if (postError) {
      setError(copy("That announcement could not be posted.", "ဤကြေညာချက်ကို တင်မရပါ။"));
      return;
    }
    setAnnouncementBody("");
    await loadRoom();
  }

  function openLogisticsEditor() {
    if (!room?.match) return;
    const currentLocation = locations.find((location) => location.township === room.match.area) ?? locations[0];
    setLogisticsForm({
      venue: room.match.venue,
      region: currentLocation?.region ?? "",
      district: currentLocation?.district ?? "",
      locationId: currentLocation?.id ?? "",
      startsAt: toYangonDateTimeInput(room.match.startsAt),
      notes: room.match.notes ?? "",
    });
    setLogisticsFeedback("");
    setCancelConfirmOpen(false);
    setLogisticsOpen(true);
  }

  async function updateLogistics(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!logisticsForm.locationId || !logisticsForm.venue.trim() || !logisticsForm.startsAt) {
      setError(copy("Complete the venue, township, date, and time.", "ကွင်း၊ မြို့နယ်၊ ရက်စွဲနှင့် အချိန်ကို ဖြည့်ပါ။"));
      return;
    }

    setActionBusy("logistics");
    setError("");
    setLogisticsFeedback("");
    const { data, error: logisticsError } = await supabase.rpc("rpc_update_match_logistics", {
      p_match_id: matchId,
      p_venue: logisticsForm.venue.trim(),
      p_location_id: logisticsForm.locationId,
      p_starts_at: yangonInputToIso(logisticsForm.startsAt),
      p_notes: logisticsForm.notes.trim() || null,
    });
    setActionBusy("");

    if (logisticsError) {
      const message = logisticsError.message.includes("match_must_start_in_future")
        ? copy("Choose a time at least 10 minutes from now.", "ယခုမှ အနည်းဆုံး ၁၀ မိနစ်နောက် အချိန်ကို ရွေးပါ။")
        : copy("The match details could not be updated.", "ပွဲအချက်အလက်များကို မပြင်နိုင်ပါ။");
      setError(message);
      return;
    }

    const result = data as { venueChanged?: boolean; scheduleChanged?: boolean } | null;
    const changed = Boolean(result?.venueChanged || result?.scheduleChanged);
    setLogisticsFeedback(changed
      ? copy("Match details updated. Participants were notified.", "ပွဲအချက်အလက် ပြင်ပြီး ပါဝင်သူများကို အသိပေးပြီးပါပြီ။")
      : copy("Match details saved. No venue or schedule alert was needed.", "ပွဲအချက်အလက် သိမ်းပြီးပါပြီ။ ကွင်း သို့မဟုတ် အချိန် အသိပေးချက် မလိုအပ်ပါ။"));
    setLogisticsOpen(false);
    window.dispatchEvent(new Event("ko-kyaw-gyi-matches-changed"));
    await loadRoom();
  }

  async function cancelMatch() {
    setActionBusy("cancel-match");
    setError("");
    const { error: cancellationError } = await supabase.rpc("rpc_cancel_match", { p_match_id: matchId });
    setActionBusy("");
    if (cancellationError) {
      setError(copy("The match could not be cancelled.", "ပွဲကို မပယ်ဖျက်နိုင်ပါ။"));
      return;
    }
    setMatchCancelled(true);
    window.dispatchEvent(new Event("ko-kyaw-gyi-matches-changed"));
  }

  const match = room?.match;
  const myRequest = room?.requests.find((request) => request.isMine) ?? null;
  const captainRequests = room?.requests.filter((request) => request.status === "pending" || request.status === "waitlisted") ?? [];
  const countdown = match && now !== null ? countdownTo(match.startsAt, now) : null;

  if (matchCancelled) return <main className="room-page"><div className="room-empty room-cancelled-state"><b>{copy("MATCH CANCELLED", "ပွဲပယ်ဖျက်ပြီးပါပြီ")}</b><p>{copy("Confirmed participants and pending requests have been notified.", "အတည်ပြုထားသော ပါဝင်သူများနှင့် စောင့်ဆိုင်းနေသော တောင်းဆိုချက်များကို အသိပေးပြီးပါပြီ။")}</p><Link href="/">{copy("BACK TO MATCHES", "ပွဲများသို့ ပြန်မည်")}</Link></div></main>;
  if (loading) return <main className="room-page"><div className="room-loading">{copy("Loading match room…", "ပွဲခန်းဖွင့်နေသည်…")}</div></main>;
  if (!match || !room) return <main className="room-page"><div className="room-empty"><b>{copy("MATCH ROOM UNAVAILABLE", "ပွဲခန်း မဖွင့်နိုင်ပါ")}</b><p>{error || copy("This match may be closed or no longer available.", "ဤပွဲသည် ပိတ်သွားနိုင်သည် သို့မဟုတ် မရရှိနိုင်တော့ပါ။")}</p><Link href="/">{copy("BACK TO MATCHES", "ပွဲများသို့ ပြန်သွားမည်")}</Link></div></main>;

  const directionsHref = match.latitude !== null && match.longitude !== null
    ? `https://www.google.com/maps/dir/?api=1&destination=${match.latitude},${match.longitude}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${match.venue}, ${match.area}, Myanmar`)}`;

  return (
    <main className="room-page" lang={language === "MM" ? "my" : "en"}>
      <header className="room-page-header">
        <Link href="/" className="room-back">← {copy("ALL MATCHES", "ပွဲအားလုံး")}</Link>
        <button className="language" onClick={() => setLanguage(language === "EN" ? "MM" : "EN")} aria-label={language === "MM" ? "ဘာသာစကားပြောင်းရန်" : "Change language"}>{language === "EN" ? "မြန်မာ" : "EN"}</button>
      </header>

      <section className="room-hero-band">
        <div>
          <span>{copy("MATCH ROOM", "ပွဲခန်း")} · {formatDateTime(match.startsAt, language)}</span>
          <h1>{match.title}</h1>
          <p>{match.venue} · {match.area} · {match.teamName}</p>
        </div>
        <button className="room-share" onClick={shareRoom}>↗ {copy("SHARE", "မျှဝေမည်")}</button>
      </section>

      {error && <p className="room-page-error">{error}</p>}

      <section className="room-countdown" aria-label={copy("Match countdown", "ပွဲစတင်ရန် အချိန်")}>{countdown?.started ? <b>{copy("MATCH TIME", "ပွဲစတင်ချိန်")}</b> : <><span>{copy("STARTS IN", "စတင်ရန်")}</span><div><b>{String(countdown?.days ?? 0).padStart(2, "0")}</b><small>{copy("DAYS", "ရက်")}</small></div><div><b>{String(countdown?.hours ?? 0).padStart(2, "0")}</b><small>{copy("HOURS", "နာရီ")}</small></div><div><b>{String(countdown?.minutes ?? 0).padStart(2, "0")}</b><small>{copy("MINUTES", "မိနစ်")}</small></div></>}</section>

      <div className="room-page-grid">
        <section className="room-page-main">
          <section className="room-detail-grid" aria-label={copy("Match details", "ပွဲအချက်အလက်")}> 
            <div><span>{copy("FORMAT", "ပွဲစနစ်")}</span><b>{match.format} · {match.durationMinutes} min</b></div>
            <div><span>{copy("LEVEL", "အဆင့်")}</span><b>{match.level}</b></div>
            <div><span>{copy("COURT", "ကွင်း")}</span><b>{match.courtType === "indoor" ? copy("Indoor", "အတွင်းကွင်း") : copy("Outdoor", "အပြင်ကွင်း")}</b></div>
            <div><span>{copy("FEE", "ကုန်ကျစရိတ်")}</span><b>{formatFee(match)}</b></div>
          </section>

          {room.isManager && <section className="room-page-section room-logistics-panel">
            <div className="room-section-title">
              <span>{copy("CAPTAIN CONTROLS", "အသင်းခေါင်းဆောင် ထိန်းချုပ်မှု")}</span>
              <h2>{copy("Match logistics", "ပွဲကွင်းနှင့် အချိန်")}</h2>
            </div>
            <p className="room-muted">{copy("Venue or schedule changes automatically alert confirmed participants and pending requests.", "ကွင်း သို့မဟုတ် အချိန် ပြောင်းလဲမှုများကို အတည်ပြုထားသူများနှင့် စောင့်ဆိုင်းနေသော တောင်းဆိုချက်များအား အလိုအလျောက် အသိပေးပါမည်။")}</p>

            {!logisticsOpen && <div className="captain-control-actions">
              <button onClick={openLogisticsEditor}>{copy("CHANGE VENUE OR TIME", "ကွင်း သို့မဟုတ် အချိန် ပြောင်းမည်")}</button>
              <button className="danger" onClick={() => { setCancelConfirmOpen(true); setLogisticsFeedback(""); }}>{copy("CANCEL MATCH", "ပွဲပယ်ဖျက်မည်")}</button>
            </div>}

            {logisticsOpen && <form className="logistics-form" onSubmit={updateLogistics}>
              <label>{copy("VENUE NAME", "ကွင်းအမည်")}<input maxLength={120} required value={logisticsForm.venue} onChange={(event) => setLogisticsForm((current) => ({ ...current, venue: event.target.value }))} /></label>
              <label>{copy("STATE / REGION", "တိုင်းဒေသကြီး / ပြည်နယ်")}<select required value={logisticsForm.region} onChange={(event) => setLogisticsForm((current) => ({ ...current, region: event.target.value, district: "", locationId: "" }))}><option value="">{copy("Select region", "တိုင်း/ပြည်နယ် ရွေးပါ")}</option>{logisticsRegions.map((region) => <option key={region} value={region}>{region}</option>)}</select></label>
              <label>{copy("DISTRICT / CITY", "ခရိုင် / မြို့")}<select required value={logisticsForm.district} onChange={(event) => setLogisticsForm((current) => ({ ...current, district: event.target.value, locationId: "" }))}><option value="">{copy("Select district", "ခရိုင် ရွေးပါ")}</option>{logisticsDistricts.map((district) => <option key={district} value={district}>{district}</option>)}</select></label>
              <label>{copy("TOWNSHIP", "မြို့နယ်")}<select required value={logisticsForm.locationId} onChange={(event) => setLogisticsForm((current) => ({ ...current, locationId: event.target.value }))}><option value="">{copy("Select township", "မြို့နယ် ရွေးပါ")}</option>{logisticsTownships.map((location) => <option key={location.id} value={location.id}>{location.township}</option>)}</select></label>
              <label className="logistics-time-field">{copy("START DATE & TIME · MYANMAR TIME", "စတင်မည့် ရက်စွဲနှင့် အချိန် · မြန်မာစံတော်ချိန်")}<input type="datetime-local" required value={logisticsForm.startsAt} onChange={(event) => setLogisticsForm((current) => ({ ...current, startsAt: event.target.value }))} /></label>
              <label className="logistics-notes-field">{copy("RULES & NOTES", "စည်းကမ်းနှင့် မှတ်ချက်")}<textarea maxLength={2000} value={logisticsForm.notes} onChange={(event) => setLogisticsForm((current) => ({ ...current, notes: event.target.value }))} /></label>
              <div className="logistics-form-actions"><button type="button" onClick={() => setLogisticsOpen(false)}>{copy("DISCARD", "မသိမ်းပါ")}</button><button type="submit" disabled={actionBusy === "logistics"}>{actionBusy === "logistics" ? copy("SAVING…", "သိမ်းနေသည်…") : copy("SAVE & NOTIFY", "သိမ်းပြီး အသိပေးမည်")}</button></div>
            </form>}

            {logisticsFeedback && <p className="room-success" role="status">{logisticsFeedback}</p>}

            {cancelConfirmOpen && <div className="match-cancel-confirm" role="alert">
              <b>{copy("Cancel this match for everyone?", "ပါဝင်သူအားလုံးအတွက် ဤပွဲကို ပယ်ဖျက်မည်လား။")}</b>
              <p>{copy("Confirmed participation and active requests will be cancelled. Everyone affected will receive an alert.", "အတည်ပြုထားသော ပါဝင်မှုများနှင့် လက်ရှိတောင်းဆိုချက်များကို ပယ်ဖျက်ပြီး သက်ဆိုင်သူအားလုံးထံ အသိပေးချက် ပို့ပါမည်။")}</p>
              <div><button onClick={() => setCancelConfirmOpen(false)}>{copy("KEEP MATCH", "ပွဲကို ဆက်ထားမည်")}</button><button className="danger" disabled={actionBusy === "cancel-match"} onClick={cancelMatch}>{actionBusy === "cancel-match" ? copy("CANCELLING…", "ပယ်ဖျက်နေသည်…") : copy("YES, CANCEL MATCH", "ဟုတ်ကဲ့၊ ပွဲပယ်ဖျက်မည်")}</button></div>
            </div>}
          </section>}

          <section className="room-page-section">
            <div className="room-section-title"><span>{copy("CONFIRMED ROSTER", "အတည်ပြု ပါဝင်သူများ")}</span><h2>{room.confirmed.length} {copy("confirmed", "ဦး အတည်ပြုပြီး")}</h2></div>
            <div className="room-page-roster">
              <div className="room-page-host"><span>{match.teamName.slice(0, 2).toUpperCase()}</span><b>{match.teamName}</b><small>{copy("HOST TEAM", "အိမ်ရှင်အသင်း")}</small></div>
              {room.confirmed.map((participant) => <div key={participant.id}><span>{participant.name.slice(0, 2).toUpperCase()}</span><b>{participant.name}</b><small>{participant.type === "team" ? copy("TEAM", "အသင်း") : copy("PLAYER", "ကစားသမား")}</small></div>)}
              {match.openPlayerSlots > 0 && <div className="room-page-open"><span>+{match.openPlayerSlots}</span><b>{copy("Player spots", "ကစားသမားနေရာ")}</b><small>{copy("OPEN", "ဖွင့်ထားသည်")}</small></div>}
              {match.openTeamSlots > 0 && <div className="room-page-open"><span>+{match.openTeamSlots}</span><b>{copy("Team spots", "အသင်းနေရာ")}</b><small>{copy("OPEN", "ဖွင့်ထားသည်")}</small></div>}
            </div>
          </section>

          <section className="room-page-section">
            <div className="room-section-title"><span>{copy("ANNOUNCEMENTS", "ကြေညာချက်များ")}</span><h2>{copy("Match updates", "ပွဲအပ်ဒိတ်များ")}</h2></div>
            {room.isManager && <form className="announcement-form" onSubmit={postAnnouncement}><textarea maxLength={600} value={announcementBody} onChange={(event) => setAnnouncementBody(event.target.value)} placeholder={copy("Share an update with everyone in this match room…", "ပွဲခန်းရှိသူများအား အပ်ဒိတ်တစ်ခု မျှဝေပါ…")} /><button disabled={actionBusy === "announcement"}>{actionBusy === "announcement" ? copy("POSTING…", "တင်နေသည်…") : copy("POST UPDATE", "အပ်ဒိတ်တင်မည်")}</button></form>}
            <div className="announcement-list">{room.announcements.length ? room.announcements.map((announcement) => <article key={announcement.id}><p>{announcement.body}</p><small>{announcement.author} · {formatDateTime(announcement.createdAt, language)}</small></article>) : <p className="room-muted">{copy("No announcements yet. The host team will post any changes here.", "ကြေညာချက်မရှိသေးပါ။ အိမ်ရှင်အသင်းမှ ပြောင်းလဲမှုများကို ဤနေရာတွင် တင်ပါမည်။")}</p>}</div>
          </section>

          {room.isManager && <section className="room-page-section room-captain-inbox"><div className="room-section-title"><span>{copy("CAPTAIN INBOX", "ကပ္ပတိန် တောင်းဆိုချက်များ")}</span><h2>{copy("Join requests", "ပါဝင်ခွင့် တောင်းဆိုချက်များ")}</h2></div>{captainRequests.length ? <div className="room-page-request-list">{captainRequests.map((request) => <div key={request.id}><div><b>{request.name}</b><small>{request.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")} · {request.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Pending", "စောင့်နေသည်")}</small></div><div><button disabled={actionBusy === request.id} onClick={() => decideRequest(request.id, false)}>{copy("REJECT", "ငြင်းပယ်မည်")}</button><button disabled={actionBusy === request.id} onClick={() => decideRequest(request.id, true)}>{request.status === "waitlisted" ? copy("CONFIRM", "အတည်ပြုမည်") : copy("ACCEPT", "လက်ခံမည်")}</button></div></div>)}</div> : <p className="room-muted">{copy("No requests need a decision.", "ဆုံးဖြတ်ရန် တောင်းဆိုချက်မရှိပါ။")}</p>}</section>}
        </section>

        <aside className="room-page-sidebar">
          <section className="room-side-card venue-card"><span>{copy("VENUE", "ကွင်း")}</span><h2>{match.venue}</h2><p>{match.area}, Myanmar</p><a href={directionsHref} target="_blank" rel="noreferrer">⌖ {copy("GET DIRECTIONS", "လမ်းညွှန်ကြည့်မည်")}</a></section>

          <section className="room-side-card">
            <span>{copy("YOUR PARTICIPATION", "သင့်ပါဝင်မှု")}</span>
            {myRequest ? (
              <div className={`participation-state ${myRequest.status}`}>
                <b>{myRequest.status === "confirmed" ? copy("Confirmed", "အတည်ပြုပြီး") : myRequest.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Waiting for host", "အိမ်ရှင်ကို စောင့်နေသည်")}</b>
                <small>{myRequest.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")}</small>
                <button disabled={actionBusy === myRequest.id} onClick={() => cancelRequest(myRequest.id)}>{copy("CANCEL", "ပယ်ဖျက်မည်")}</button>
              </div>
            ) : isHostTeamMember ? (
              <div className="participation-state confirmed">
                <b>{copy("YOUR TEAM IS HOSTING", "သင့်အသင်းက စီစဉ်ထားသည်")}</b>
                <small>{copy("This is your team’s match room. Join requests are for opponents and independent players.", "ဤသည်မှာ သင့်အသင်း၏ ပွဲခန်းဖြစ်သည်။ ပါဝင်ခွင့်တောင်းဆိုမှုများသည် ပြိုင်ဘက်အသင်းနှင့် လွတ်လပ်ကစားသမားများအတွက်သာ ဖြစ်သည်။")}</small>
              </div>
            ) : (
              <div className="join-room-actions">
                <p>{copy("No request sent yet.", "တောင်းဆိုချက် မပို့ရသေးပါ။")}</p>
                {match.openPlayerSlots > 0 && <button disabled={actionBusy === "player"} onClick={() => requestJoin("player")}>{copy("REQUEST PLAYER SPOT", "ကစားသမားနေရာ တောင်းမည်")}</button>}
                {match.openTeamSlots > 0 && managedTeams.map((team) => <button className="room-secondary-action" disabled={actionBusy === team.id} key={team.id} onClick={() => requestJoin("team", team.id)}>{copy(`REQUEST WITH ${team.name}`, `${team.name} ဖြင့် တောင်းမည်`)}</button>)}
                {!user && <Link href="/">{copy("SIGN IN TO JOIN", "ပါဝင်ရန် အကောင့်ဝင်ပါ")}</Link>}
              </div>
            )}
          </section>

          <section className="room-side-card organizer-card"><span>{copy("ORGANIZER CONTACT", "စီစဉ်သူ ဆက်သွယ်ရန်")}</span>{room.organizerContact ? <><h2>{room.organizerContact.name}</h2><p>{room.organizerContact.phone ?? copy("Phone number not provided.", "ဖုန်းနံပါတ် မထည့်ထားပါ။")}</p></> : <p>{copy("Contact details unlock once your place is confirmed.", "သင့်နေရာ အတည်ပြုပြီးနောက် ဆက်သွယ်ရန်အချက်အလက် ပွင့်လာပါမည်။")}</p>}</section>

          {match.notes && <section className="room-side-card notes-card"><span>{copy("RULES & NOTES", "စည်းကမ်းနှင့် မှတ်ချက်")}</span><p>{match.notes}</p></section>}
        </aside>
      </div>
    </main>
  );
}
