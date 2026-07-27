"use client";

/* eslint-disable @next/next/no-img-element -- Participant photos are remote Supabase uploads rendered in fixed-size avatar frames. */

import Link from "next/link";
import dynamic from "next/dynamic";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import { useAppLanguage } from "@/lib/use-app-language";
import { useFormControlNames } from "@/lib/use-form-control-names";

const PostMatchPanel = dynamic(() => import("@/components/match-room/post-match-panel"));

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
  isDemo: boolean;
  status: "open" | "scheduled" | "completed" | "disputed" | "cancelled";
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
  homeTeamId: string;
  awayTeamId: string | null;
  awayTeamName: string | null;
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

type TrustPlayer = {
  userId: string;
  name: string;
  photoUrl: string | null;
  attendanceStatus: "pending" | "attended" | "no_show" | "excused";
  selfConfirmed: boolean;
  blockedByMe: boolean;
  myRating: number | null;
  sportsmanship: number | null;
  ratingCount: number;
  isMe: boolean;
};

type MatchTrustState = {
  matchId: string;
  ended: boolean;
  isManager: boolean;
  isParticipant: boolean;
  attendanceFinalizedAt: string | null;
  players: TrustPlayer[];
};

type RosterResponseStatus = "pending" | "attending" | "not_attending" | "excluded";
type RosterPlanPlayer = {
  userId: string;
  name: string;
  photoUrl: string | null;
  position: string | null;
  status: RosterResponseStatus;
  isMe: boolean;
};
type RosterPlanTeam = {
  teamId: string;
  teamName: string;
  isManager: boolean;
  myStatus: RosterResponseStatus;
  players: RosterPlanPlayer[];
};
type RosterPlan = {
  matchId: string;
  startsAt: string;
  openPlayerSlots: number;
  canOpenPlayerSlots: boolean;
  teams: RosterPlanTeam[];
};

type ResultProposal = {
  teamId: string;
  teamName: string;
  outcome: "played" | "no_contest";
  homeScore: number | null;
  awayScore: number | null;
  revision: number;
  submittedAt: string;
  isMine: boolean;
};

type OfficialResult = {
  roundId: string;
  version: number;
  outcome: "played" | "no_contest";
  homeScore: number | null;
  awayScore: number | null;
  confirmedAt: string;
};

type MvpCandidate = {
  userId: string;
  name: string;
  photoUrl: string | null;
  isMe?: boolean;
  votes?: number;
};

type PostMatchState = {
  matchId: string;
  ended: boolean;
  matchStatus: MatchDetails["status"];
  homeTeam: { id: string; name: string };
  awayTeam: { id: string; name: string } | null;
  awayLabel: string;
  managerTeamId: string | null;
  isParticipant: boolean;
  canSubmit: boolean;
  canCorrect: boolean;
  requiredReports: number;
  officialResult: OfficialResult | null;
  activeRound: {
    roundId: string;
    version: number;
    state: "pending" | "disputed";
    isCorrection: boolean;
    proposals: ResultProposal[];
  } | null;
  attendanceFinalizedAt: string | null;
  mvp: {
    openedAt: string | null;
    closesAt: string | null;
    isOpen: boolean;
    isClosed: boolean;
    candidates: MvpCandidate[];
    myVoteId: string | null;
    winners: MvpCandidate[];
  };
};

type ResultForm = {
  outcome: "played" | "no_contest";
  homeScore: number;
  awayScore: number;
};

type ReportForm = {
  player: TrustPlayer;
  category: "harassment" | "unsafe_behavior" | "no_show" | "cheating" | "spam" | "other";
  details: string;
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
  useFormControlNames();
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
  const [trustState, setTrustState] = useState<MatchTrustState | null>(null);
  const [trustLoading, setTrustLoading] = useState(false);
  const [trustFeedback, setTrustFeedback] = useState("");
  const [rosterPlan, setRosterPlan] = useState<RosterPlan | null>(null);
  const [rosterPlanLoading, setRosterPlanLoading] = useState(false);
  const [rosterPlanFeedback, setRosterPlanFeedback] = useState("");
  const [playerSlotsDraft, setPlayerSlotsDraft] = useState(0);
  const [reportForm, setReportForm] = useState<ReportForm | null>(null);
  const [postMatch, setPostMatch] = useState<PostMatchState | null>(null);
  const [postMatchLoading, setPostMatchLoading] = useState(false);
  const [postMatchFeedback, setPostMatchFeedback] = useState("");
  const [resultForm, setResultForm] = useState<ResultForm>({ outcome: "played", homeScore: 0, awayScore: 0 });
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [mobileRoomSections, setMobileRoomSections] = useState({
    logistics: false,
    roster: false,
    lineup: false,
    postMatch: false,
    trust: false,
    announcements: false,
    inbox: false,
  });

  const copy = (english: string, myanmar: string) => language === "MM" ? myanmar : english;
  const toggleMobileRoomSection = (section: keyof typeof mobileRoomSections) => {
    setMobileRoomSections((current) => ({ ...current, [section]: !current[section] }));
  };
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
    if (!matchId) return null;
    setLoading(true);
    const { data, error: roomError } = await supabase.rpc("rpc_get_match_room_details", { p_match_id: matchId });
    setLoading(false);
    if (roomError || !data) {
      setRoom(null);
      setError(language === "MM" ? "ဤပွဲခန်းကို မဖွင့်နိုင်သေးပါ။" : "This match room is unavailable.");
      return null;
    }
    setError("");
    const nextRoom = data as RoomPayload;
    setRoom(nextRoom);
    return nextRoom;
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

  const loadRosterPlan = useCallback(async (currentUser: User | null) => {
    if (!currentUser || !matchId) {
      setRosterPlan(null);
      return;
    }
    setRosterPlanLoading(true);
    const { data, error: rosterError } = await supabase.rpc("rpc_get_match_roster_plan", { p_match_id: matchId });
    setRosterPlanLoading(false);
    if (rosterError || !data) {
      setRosterPlan(null);
      return;
    }
    const next = data as RosterPlan;
    setRosterPlan(next);
    setPlayerSlotsDraft(next.openPlayerSlots);
  }, [matchId, supabase]);

  const loadTrustState = useCallback(async (currentUser: User | null) => {
    if (!currentUser || !matchId) {
      setTrustState(null);
      return;
    }
    setTrustLoading(true);
    const { data, error: trustError } = await supabase.rpc("rpc_get_match_trust_state", { p_match_id: matchId });
    setTrustLoading(false);
    if (trustError || !data) {
      setTrustState(null);
      return;
    }
    setTrustState(data as MatchTrustState);
  }, [matchId, supabase]);

  const loadRoomAndParticipantState = useCallback(async (currentUser: User | null) => {
    const nextRoom = await loadRoom();
    const isConfirmedParticipant = nextRoom?.requests.some((request) => request.isMine && request.status === "confirmed") ?? false;
    const canLoadTrustState = Boolean(
      currentUser
        && nextRoom
        && (nextRoom.isManager || nextRoom.organizerContact !== null || isConfirmedParticipant),
    );

    if (canLoadTrustState) {
      await loadTrustState(currentUser);
      return;
    }

    setTrustState(null);
    setTrustLoading(false);
  }, [loadRoom, loadTrustState]);

  const loadPostMatchState = useCallback(async () => {
    if (!matchId) return;
    setPostMatchLoading(true);
    const { data, error: postMatchError } = await supabase.rpc("rpc_get_post_match_state", { p_match_id: matchId });
    setPostMatchLoading(false);
    if (postMatchError || !data) {
      setPostMatch(null);
      return;
    }
    const next = data as PostMatchState;
    setPostMatch(next);
    const proposal = next.activeRound?.proposals.find((item) => !item.isMine)
      ?? next.activeRound?.proposals[0];
    const result = proposal ?? next.officialResult;
    if (result) {
      setResultForm({
        outcome: result.outcome,
        homeScore: result.homeScore ?? 0,
        awayScore: result.awayScore ?? 0,
      });
    }
  }, [matchId, supabase]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user);
      loadManagedTeams(data.user);
      loadHostTeamMembership(data.user);
      loadRosterPlan(data.user);
      loadRoomAndParticipantState(data.user);
      loadPostMatchState();
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      loadManagedTeams(session?.user ?? null);
      loadHostTeamMembership(session?.user ?? null);
      loadRosterPlan(session?.user ?? null);
      loadRoomAndParticipantState(session?.user ?? null);
      loadPostMatchState();
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [loadHostTeamMembership, loadManagedTeams, loadPostMatchState, loadRoomAndParticipantState, loadRosterPlan, supabase]);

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
    if (room?.match.isDemo) {
      setError(copy("This is a presentation demo. Joining is disabled.", "ဤပွဲသည် သရုပ်ပြပွဲဖြစ်၍ ပါဝင်ခွင့်တောင်း၍ မရပါ။"));
      return;
    }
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

  async function setMyPreMatchAvailability(status: "attending" | "not_attending") {
    setActionBusy(`availability-${status}`);
    setRosterPlanFeedback("");
    const { error: availabilityError } = await supabase.rpc("rpc_set_my_match_availability", {
      p_match_id: matchId,
      p_status: status,
    });
    setActionBusy("");
    if (availabilityError) {
      setRosterPlanFeedback(availabilityError.message.includes("excluded_from_match")
        ? copy("Your captain removed you from this match roster.", "အသင်းခေါင်းဆောင်က သင့်ကို ဤပွဲလူစာရင်းမှ ဖယ်ထားသည်။")
        : availabilityError.message.includes("account_suspended")
          ? copy("This action is unavailable while your account is suspended.", "သင့်အကောင့် ဆိုင်းငံ့ထားစဉ် ဤလုပ်ဆောင်ချက်ကို အသုံးမပြုနိုင်ပါ။")
          : copy("Your match availability could not be saved.", "ဤပွဲအတွက် သင့်ပါဝင်နိုင်မှုကို မသိမ်းနိုင်ပါ။"));
      return;
    }
    setRosterPlanFeedback(status === "attending"
      ? copy("You are marked as playing.", "ဤပွဲတွင် ကစားမည်ဟု မှတ်သားပြီးပါပြီ။")
      : copy("You are marked as unavailable for this match.", "ဤပွဲတွင် မကစားနိုင်ဟု မှတ်သားပြီးပါပြီ။"));
    await loadRosterPlan(user);
  }

  async function manageRosterPlayer(player: RosterPlanPlayer, excluded: boolean) {
    setActionBusy(`roster-${player.userId}`);
    setRosterPlanFeedback("");
    const { error: rosterError } = await supabase.rpc("rpc_manage_match_roster_player", {
      p_match_id: matchId,
      p_user_id: player.userId,
      p_excluded: excluded,
    });
    setActionBusy("");
    if (rosterError) {
      setRosterPlanFeedback(rosterError.message.includes("account_suspended")
        ? copy("This action is unavailable while your account is suspended.", "သင့်အကောင့် ဆိုင်းငံ့ထားစဉ် ဤလုပ်ဆောင်ချက်ကို အသုံးမပြုနိုင်ပါ။")
        : copy("The player’s match status could not be changed.", "ကစားသမား၏ ပွဲအခြေအနေကို မပြောင်းနိုင်ပါ။"));
      return;
    }
    setRosterPlanFeedback(excluded
      ? copy(`${player.name} was removed from this match only.`, `${player.name} ကို ဤပွဲမှသာ ဖယ်ရှားပြီးပါပြီ။`)
      : copy(`${player.name} can respond to this match again.`, `${player.name} သည် ဤပွဲကို ပြန်လည်တုံ့ပြန်နိုင်ပါပြီ။`));
    await loadRosterPlan(user);
  }

  async function updateOpenPlayerSlots(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionBusy("player-slots");
    setRosterPlanFeedback("");
    const { error: slotsError } = await supabase.rpc("rpc_update_match_player_slots", {
      p_match_id: matchId,
      p_open_player_slots: playerSlotsDraft,
    });
    setActionBusy("");
    if (slotsError) {
      setRosterPlanFeedback(slotsError.message.includes("slots_below_confirmed_players")
        ? copy("Open spots cannot be lower than already confirmed guest players.", "ဖွင့်ထားသောနေရာသည် အတည်ပြုပြီး ဧည့်ကစားသမားအရေအတွက်ထက် မနည်းရပါ။")
        : slotsError.message.includes("account_suspended")
          ? copy("This action is unavailable while your account is suspended.", "သင့်အကောင့် ဆိုင်းငံ့ထားစဉ် ဤလုပ်ဆောင်ချက်ကို အသုံးမပြုနိုင်ပါ။")
          : copy("Open player spots could not be updated.", "ဖွင့်ထားသော ကစားသမားနေရာကို မပြောင်းနိုင်ပါ။"));
      return;
    }
    setRosterPlanFeedback(playerSlotsDraft > 0
      ? copy("This match is now looking for more players in Open Games.", "ဤပွဲကို Open Games တွင် ကစားသမားထပ်ရှာနေပြီ။")
      : copy("Public player recruiting is closed for this match.", "ဤပွဲအတွက် အများမြင်ကစားသမားရှာဖွေမှု ပိတ်ပြီးပါပြီ။"));
    window.dispatchEvent(new Event("ko-kyaw-gyi-matches-changed"));
    await Promise.all([loadRosterPlan(user), loadRoom()]);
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

  async function confirmMyAttendance() {
    setActionBusy("attendance-self");
    setTrustFeedback("");
    const { error: attendanceError } = await supabase.rpc("rpc_confirm_my_attendance", { p_match_id: matchId });
    setActionBusy("");
    if (attendanceError) {
      setTrustFeedback(copy("Your attendance could not be confirmed.", "သင့်တက်ရောက်မှုကို အတည်မပြုနိုင်ပါ။"));
      return;
    }
    setTrustFeedback(copy("Attendance confirmed.", "တက်ရောက်မှု အတည်ပြုပြီးပါပြီ။"));
    await loadTrustState(user);
  }

  async function setPlayerAttendance(player: TrustPlayer, status: "attended" | "no_show" | "excused") {
    setActionBusy(`attendance-${player.userId}`);
    setTrustFeedback("");
    const { error: attendanceError } = await supabase.rpc("rpc_set_match_attendance", {
      p_match_id: matchId,
      p_user_id: player.userId,
      p_status: status,
    });
    setActionBusy("");
    if (attendanceError) {
      setTrustFeedback(copy("That attendance status could not be saved.", "တက်ရောက်မှုအခြေအနေကို မသိမ်းနိုင်ပါ။"));
      return;
    }
    await loadTrustState(user);
  }

  async function finalizeAttendance() {
    setActionBusy("attendance-finalize");
    setTrustFeedback("");
    const { error: finalError } = await supabase.rpc("rpc_finalize_match_attendance", { p_match_id: matchId });
    setActionBusy("");
    if (finalError) {
      setTrustFeedback(finalError.message.includes("attendance_incomplete")
        ? copy("Choose attended, no-show, or excused for every player first.", "ကစားသမားတိုင်းအတွက် တက်ရောက်၊ မလာ၊ သို့မဟုတ် ခွင့်ပြု ကို ဦးစွာရွေးပါ။")
        : copy("Attendance could not be finalized.", "တက်ရောက်မှုစာရင်းကို အပြီးသတ်မရပါ။"));
      return;
    }
    setTrustFeedback(copy("Attendance finalized. This match now counts toward reliability.", "တက်ရောက်မှုစာရင်း အပြီးသတ်ပါပြီ။ ယုံကြည်ရမှုအမှတ်တွင် ထည့်တွက်ပါမည်။"));
    window.dispatchEvent(new Event("ko-kyaw-gyi-matches-changed"));
    await Promise.all([loadTrustState(user), loadPostMatchState(), loadRoom()]);
  }

  async function ratePlayer(player: TrustPlayer, score: number) {
    setActionBusy(`rating-${player.userId}`);
    setTrustFeedback("");
    const { error: ratingError } = await supabase.rpc("rpc_rate_sportsmanship", {
      p_match_id: matchId,
      p_user_id: player.userId,
      p_score: score,
      p_note: null,
    });
    setActionBusy("");
    if (ratingError) {
      setTrustFeedback(copy("That rating could not be saved.", "အကဲဖြတ်ချက်ကို မသိမ်းနိုင်ပါ။"));
      return;
    }
    setTrustFeedback(copy(`Rated ${player.name} ${score}/5.`, `${player.name} ကို ${score}/5 အကဲဖြတ်ပြီးပါပြီ။`));
    await loadTrustState(user);
  }

  async function toggleBlock(player: TrustPlayer) {
    setActionBusy(`block-${player.userId}`);
    setTrustFeedback("");
    const { error: blockError } = await supabase.rpc("rpc_set_user_block", {
      p_user_id: player.userId,
      p_blocked: !player.blockedByMe,
    });
    setActionBusy("");
    if (blockError) {
      setTrustFeedback(copy("That block setting could not be changed.", "ပိတ်ဆို့မှုကို မပြောင်းနိုင်ပါ။"));
      return;
    }
    setTrustFeedback(player.blockedByMe
      ? copy(`${player.name} is unblocked.`, `${player.name} ကို ပိတ်ဆို့မှုဖြုတ်ပြီးပါပြီ။`)
      : copy(`${player.name} is blocked from new team and match interactions with you.`, `${player.name} နှင့် အသင်း/ပွဲ ဆက်သွယ်မှုအသစ်များကို ပိတ်ဆို့ပြီးပါပြီ။`));
    await loadTrustState(user);
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportForm) return;
    setActionBusy(`report-${reportForm.player.userId}`);
    setTrustFeedback("");
    const { error: reportError } = await supabase.rpc("rpc_report_user", {
      p_user_id: reportForm.player.userId,
      p_category: reportForm.category,
      p_details: reportForm.details.trim(),
      p_match_id: matchId,
    });
    setActionBusy("");
    if (reportError) {
      setTrustFeedback(copy("The report could not be submitted. Add at least 10 characters of detail.", "တိုင်ကြားချက် မပို့နိုင်ပါ။ အသေးစိတ် အနည်းဆုံး စာလုံး ၁၀ လုံး ရေးပါ။"));
      return;
    }
    setTrustFeedback(copy("Report submitted privately to moderators.", "တိုင်ကြားချက်ကို စီမံသူများထံ လျှို့ဝှက်ပို့ပြီးပါပြီ။"));
    setReportForm(null);
  }

  async function submitMatchResult(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!postMatch?.managerTeamId) return;
    setActionBusy(correctionOpen ? "result-correction" : "result-submit");
    setPostMatchFeedback("");
    const rpcName = correctionOpen ? "rpc_start_match_result_correction" : "rpc_submit_match_result";
    const { error: resultError } = await supabase.rpc(rpcName, {
      p_match_id: matchId,
      p_outcome: resultForm.outcome,
      p_home_score: resultForm.outcome === "played" ? resultForm.homeScore : null,
      p_away_score: resultForm.outcome === "played" ? resultForm.awayScore : null,
    });
    setActionBusy("");
    if (resultError) {
      setPostMatchFeedback(copy(
        "The result could not be submitted. Check the score and try again.",
        "ရလဒ်ကို မတင်နိုင်ပါ။ ဂိုးရလဒ်ကို စစ်ဆေးပြီး ထပ်ကြိုးစားပါ။",
      ));
      return;
    }
    setCorrectionOpen(false);
    setPostMatchFeedback(postMatch.requiredReports === 1
      ? copy("Official result saved.", "အတည်ပြုရလဒ်ကို သိမ်းပြီးပါပြီ။")
      : copy("Result submitted. Waiting for the other team to agree.", "ရလဒ်တင်ပြီးပါပြီ။ အခြားအသင်း၏ အတည်ပြုချက်ကို စောင့်နေသည်။"));
    window.dispatchEvent(new Event("ko-kyaw-gyi-matches-changed"));
    await Promise.all([loadPostMatchState(), loadRoom()]);
  }

  async function voteForMvp(nominee: MvpCandidate) {
    setActionBusy(`mvp-${nominee.userId}`);
    setPostMatchFeedback("");
    const { error: voteError } = await supabase.rpc("rpc_vote_match_mvp", {
      p_match_id: matchId,
      p_nominee_id: nominee.userId,
    });
    setActionBusy("");
    if (voteError) {
      setPostMatchFeedback(copy("Your MVP vote could not be saved.", "အကောင်းဆုံးကစားသမားမဲကို မသိမ်းနိုင်ပါ။"));
      return;
    }
    setPostMatchFeedback(copy(`Your vote for ${nominee.name} is saved.`, `${nominee.name} အတွက် သင့်မဲကို သိမ်းပြီးပါပြီ။`));
    await loadPostMatchState();
  }

  const match = room?.match;
  const myRequest = room?.requests.find((request) => request.isMine) ?? null;
  const captainRequests = room?.requests.filter((request) => request.status === "pending" || request.status === "waitlisted") ?? [];
  const countdown = match && now !== null ? countdownTo(match.startsAt, now) : null;

  if (matchCancelled) return <main id="main-content" className="room-page"><div className="room-empty room-cancelled-state"><b>{copy("MATCH CANCELLED", "ပွဲပယ်ဖျက်ပြီးပါပြီ")}</b><p>{copy("Confirmed participants and pending requests have been notified.", "အတည်ပြုထားသော ပါဝင်သူများနှင့် စောင့်ဆိုင်းနေသော တောင်းဆိုချက်များကို အသိပေးပြီးပါပြီ။")}</p><Link href="/">{copy("BACK TO MATCHES", "ပွဲများသို့ ပြန်မည်")}</Link></div></main>;
  if (loading) return <main id="main-content" className="room-page"><div className="room-loading">{copy("Loading match room…", "ပွဲခန်းဖွင့်နေသည်…")}</div></main>;
  if (!match || !room) return <main id="main-content" className="room-page"><div className="room-empty"><b>{copy("MATCH ROOM UNAVAILABLE", "ပွဲခန်း မဖွင့်နိုင်ပါ")}</b><p>{error || copy("This match may be closed or no longer available.", "ဤပွဲသည် ပိတ်သွားနိုင်သည် သို့မဟုတ် မရရှိနိုင်တော့ပါ။")}</p><Link href="/">{copy("BACK TO MATCHES", "ပွဲများသို့ ပြန်သွားမည်")}</Link></div></main>;

  const directionsHref = match.latitude !== null && match.longitude !== null
    ? `https://www.google.com/maps/dir/?api=1&destination=${match.latitude},${match.longitude}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${match.venue}, ${match.area}, Myanmar`)}`;

  return (
    <main id="main-content" className="room-page" lang={language === "MM" ? "my" : "en"}>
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

          {room.isManager && !postMatch?.ended && <section className={`room-page-section room-logistics-panel room-mobile-collapsible ${mobileRoomSections.logistics || logisticsOpen || cancelConfirmOpen ? "is-open" : ""}`}>
            <div className="room-section-title">
              <span>{copy("CAPTAIN CONTROLS", "အသင်းခေါင်းဆောင် ထိန်းချုပ်မှု")}</span>
              <h2>{copy("Match logistics", "ပွဲကွင်းနှင့် အချိန်")}</h2>
              <button type="button" className="room-mobile-toggle" aria-expanded={mobileRoomSections.logistics || logisticsOpen || cancelConfirmOpen} onClick={() => toggleMobileRoomSection("logistics")}>{mobileRoomSections.logistics || logisticsOpen || cancelConfirmOpen ? "−" : "+"}<span className="sr-only">{copy("Toggle match logistics", "ပွဲကွင်းနှင့် အချိန် ဖွင့်ပိတ်ရန်")}</span></button>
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

          <section className={`room-page-section room-mobile-collapsible ${mobileRoomSections.roster ? "is-open" : ""}`}>
            <div className="room-section-title"><span>{copy("CONFIRMED ROSTER", "အတည်ပြု ပါဝင်သူများ")}</span><h2>{room.confirmed.length} {copy("confirmed", "ဦး အတည်ပြုပြီး")}</h2><button type="button" className="room-mobile-toggle" aria-expanded={mobileRoomSections.roster} onClick={() => toggleMobileRoomSection("roster")}>{mobileRoomSections.roster ? "−" : "+"}<span className="sr-only">{copy("Toggle confirmed roster", "အတည်ပြု လူစာရင်း ဖွင့်ပိတ်ရန်")}</span></button></div>
            <div className="room-page-roster">
              <div className="room-page-host"><span>{match.teamName.slice(0, 2).toUpperCase()}</span><b>{match.teamName}</b><small>{copy("HOST TEAM", "အိမ်ရှင်အသင်း")}</small></div>
              {room.confirmed.map((participant) => <div key={participant.id}><span>{participant.name.slice(0, 2).toUpperCase()}</span><b>{participant.name}</b><small>{participant.type === "team" ? copy("TEAM", "အသင်း") : copy("PLAYER", "ကစားသမား")}</small></div>)}
              {!postMatch?.ended && match.openPlayerSlots > 0 && <div className="room-page-open"><span>+{match.openPlayerSlots}</span><b>{copy("Player spots", "ကစားသမားနေရာ")}</b><small>{copy("OPEN", "ဖွင့်ထားသည်")}</small></div>}
              {!postMatch?.ended && match.openTeamSlots > 0 && <div className="room-page-open"><span>+{match.openTeamSlots}</span><b>{copy("Team spots", "အသင်းနေရာ")}</b><small>{copy("OPEN", "ဖွင့်ထားသည်")}</small></div>}
            </div>
          </section>

          {rosterPlan && !postMatch?.ended && <section className={`room-page-section pre-match-lineup room-mobile-collapsible ${mobileRoomSections.lineup ? "is-open" : ""}`}>
            <div className="room-section-title">
              <div><span>{copy("PRE-MATCH LINEUP", "ပွဲမတိုင်မီ လူစာရင်း")}</span><h2>{copy("Who is playing?", "ဘယ်သူတွေ ကစားမလဲ?")}</h2></div>
              <button type="button" className="room-mobile-toggle" aria-expanded={mobileRoomSections.lineup} onClick={() => toggleMobileRoomSection("lineup")}>{mobileRoomSections.lineup ? "−" : "+"}<span className="sr-only">{copy("Toggle pre-match lineup", "ပွဲမတိုင်မီ လူစာရင်း ဖွင့်ပိတ်ရန်")}</span></button>
            </div>
            <p className="room-muted">{copy("Team membership does not automatically mean you are playing. Confirm your plan so the captain can prepare.", "အသင်းဝင်ဖြစ်ရုံဖြင့် အလိုအလျောက် ကစားမည်ဟု မယူဆပါ။ အသင်းခေါင်းဆောင် ပြင်ဆင်နိုင်ရန် သင့်အစီအစဉ်ကို အတည်ပြုပါ။")}</p>
            {rosterPlanLoading ? <p className="room-muted">{copy("Loading the lineup…", "လူစာရင်း ဖွင့်နေသည်…")}</p> : rosterPlan.teams.map((team) => {
              const me = team.players.find((player) => player.isMe);
              const attendingCount = team.players.filter((player) => player.status === "attending").length;
              const waitingCount = team.players.filter((player) => player.status === "pending").length;
              return <div className="lineup-team" key={team.teamId}>
                <header><div><b>{team.teamName}</b><small>{attendingCount} {copy("playing", "ကစားမည်")} · {waitingCount} {copy("not answered", "မဖြေရသေး")}</small></div></header>
                {me && <div className={`my-lineup-response ${me.status}`}>
                  <div><span>{copy("YOUR PLAN", "သင့်အစီအစဉ်")}</span><b>{me.status === "attending" ? copy("Playing", "ကစားမည်") : me.status === "not_attending" ? copy("Not playing", "မကစားနိုင်") : me.status === "excluded" ? copy("Removed by captain", "ခေါင်းဆောင်မှ ဖယ်ထားသည်") : copy("Choose your availability", "ပါဝင်နိုင်မှုကို ရွေးပါ")}</b></div>
                  <div><button className={me.status === "attending" ? "active" : ""} disabled={me.status === "excluded" || actionBusy.startsWith("availability-")} onClick={() => setMyPreMatchAvailability("attending")}>{copy("I'M PLAYING", "ကျွန်ုပ် ကစားမည်")}</button><button className={me.status === "not_attending" ? "active danger" : "danger"} disabled={me.status === "excluded" || actionBusy.startsWith("availability-")} onClick={() => setMyPreMatchAvailability("not_attending")}>{copy("I CAN'T PLAY", "ကျွန်ုပ် မကစားနိုင်")}</button></div>
                </div>}
                <div className="lineup-player-list">{team.players.map((player) => <article key={player.userId} className={player.status}>
                  <div className="lineup-player-identity"><span>{player.photoUrl ? <img src={player.photoUrl} alt="" /> : player.name.slice(0, 1).toUpperCase()}</span><div><b>{player.name}{player.isMe ? copy(" · YOU", " · သင်") : ""}</b><small>{player.position ?? copy("Position not set", "ကစားနေရာ မသတ်မှတ်ရသေး")}</small></div></div>
                  <strong>{player.status === "attending" ? copy("PLAYING", "ကစားမည်") : player.status === "not_attending" ? copy("NOT PLAYING", "မကစားနိုင်") : player.status === "excluded" ? copy("REMOVED", "ဖယ်ထားသည်") : copy("NO REPLY", "မဖြေရသေး")}</strong>
                  {team.isManager && !player.isMe && <button className={player.status === "excluded" ? "" : "danger"} disabled={actionBusy === `roster-${player.userId}`} onClick={() => manageRosterPlayer(player, player.status !== "excluded")}>{player.status === "excluded" ? copy("ALLOW TO RESPOND", "ပြန်ဖြေခွင့်ပြုမည်") : copy("REMOVE FROM THIS MATCH", "ဤပွဲမှ ဖယ်ရှားမည်")}</button>}
                </article>)}</div>
              </div>;
            })}
            {rosterPlan.canOpenPlayerSlots && <form className="open-player-slots-form" onSubmit={updateOpenPlayerSlots}>
              <div><span>{copy("OPEN PLAYER SPOTS", "ဖွင့်ထားသော ကစားသမားနေရာ")}</span><b>{copy("Need more players?", "ကစားသမား ထပ်လိုသလား?")}</b><small>{copy("Set a number above zero to list this public match as Players needed in Open Games.", "သုညထက်ပိုသော အရေအတွက်ထားလျှင် Open Games တွင် ကစားသမားလိုအပ်ကြောင်း ပြမည်။")}</small></div>
              <input type="number" min="0" max="20" value={playerSlotsDraft} onChange={(event) => setPlayerSlotsDraft(Number(event.target.value))} aria-label={copy("Open player spots", "ဖွင့်ထားသော ကစားသမားနေရာ")} />
              <button disabled={actionBusy === "player-slots"}>{actionBusy === "player-slots" ? copy("SAVING…", "သိမ်းနေသည်…") : copy("UPDATE OPEN GAMES", "OPEN GAMES ကို ပြင်မည်")}</button>
            </form>}
            {rosterPlanFeedback && <p className="room-success" role="status">{rosterPlanFeedback}</p>}
          </section>}

          <PostMatchPanel
            loading={postMatchLoading}
            state={postMatch}
            isOpen={mobileRoomSections.postMatch}
            copy={copy}
            language={language}
            resultForm={resultForm}
            setResultForm={setResultForm}
            correctionOpen={correctionOpen}
            setCorrectionOpen={setCorrectionOpen}
            actionBusy={actionBusy}
            feedback={postMatchFeedback}
            formatDateTime={formatDateTime}
            onToggle={() => toggleMobileRoomSection("postMatch")}
            onSubmit={submitMatchResult}
            onVote={voteForMvp}
          />
          {user && <section className={`room-page-section trust-match-panel room-mobile-collapsible ${mobileRoomSections.trust ? "is-open" : ""}`}>
            <div className="room-section-title">
              <span>{copy("TRUST & SAFETY", "ယုံကြည်မှုနှင့် လုံခြုံရေး")}</span>
              <h2>{copy("Fair play check", "မျှတစွာကစားမှု စစ်ဆေးချက်")}</h2>
              <button type="button" className="room-mobile-toggle" aria-expanded={mobileRoomSections.trust} onClick={() => toggleMobileRoomSection("trust")}>{mobileRoomSections.trust ? "−" : "+"}<span className="sr-only">{copy("Toggle trust and safety tools", "ယုံကြည်မှုနှင့် လုံခြုံရေး ကိရိယာများ ဖွင့်ပိတ်ရန်")}</span></button>
            </div>

            {trustLoading && <p className="room-muted">{copy("Loading the match safety tools…", "ပွဲလုံခြုံရေးကိရိယာများ ဖွင့်နေသည်…")}</p>}

            {!trustLoading && !trustState && <div className="trust-locked-state">
              <p>{copy("Attendance and player safety tools are visible only to confirmed players and team managers.", "တက်ရောက်မှုနှင့် ကစားသမားလုံခြုံရေးကိရိယာများကို အတည်ပြုကစားသမားများနှင့် အသင်းစီမံသူများသာ မြင်နိုင်ပါသည်။")}</p>
              <Link href="/safety">{copy("OPEN MY SAFETY CENTER", "ကျွန်ုပ်၏ လုံခြုံရေးစင်တာ ဖွင့်မည်")}</Link>
            </div>}

            {trustState && <>
              <div className="trust-match-summary">
                <div><b>{trustState.players.length}</b><span>{copy("ELIGIBLE PLAYERS", "စာရင်းဝင် ကစားသမား")}</span></div>
                <div><b>{trustState.players.filter((player) => player.attendanceStatus === "attended").length}</b><span>{copy("ATTENDED", "တက်ရောက်")}</span></div>
                <div><b>{trustState.players.filter((player) => player.attendanceStatus === "no_show").length}</b><span>{copy("NO-SHOWS", "မလာသူ")}</span></div>
                <div><b>{trustState.attendanceFinalizedAt ? copy("FINAL", "အပြီး") : trustState.ended ? copy("OPEN", "ဖွင့်ထား") : copy("LOCKED", "ပိတ်ထား")}</b><span>{copy("ATTENDANCE", "တက်ရောက်မှု")}</span></div>
              </div>

              {!trustState.ended && <p className="trust-panel-note">{copy("Attendance and ratings unlock after the scheduled match ends. Reporting and blocking are available now.", "သတ်မှတ်ထားသောပွဲပြီးနောက် တက်ရောက်မှုနှင့် အကဲဖြတ်မှု ဖွင့်ပါမည်။ တိုင်ကြားခြင်းနှင့် ပိတ်ဆို့ခြင်းကို ယခုအသုံးပြုနိုင်ပါသည်။")}</p>}

              {trustState.ended && trustState.isParticipant && !trustState.attendanceFinalizedAt && trustState.players.some((player) => player.isMe && !player.selfConfirmed) && <button className="trust-self-confirm" disabled={actionBusy === "attendance-self"} onClick={confirmMyAttendance}>{actionBusy === "attendance-self" ? copy("CONFIRMING…", "အတည်ပြုနေသည်…") : copy("✓ CONFIRM I ATTENDED", "✓ ကျွန်ုပ် တက်ရောက်ခဲ့သည်")}</button>}

              <div className="trust-player-list">
                {trustState.players.map((player) => <article className={player.isMe ? "is-me" : ""} key={player.userId}>
                  <div className="trust-player-identity">
                    <span>{player.photoUrl ? <img src={player.photoUrl} alt="" /> : player.name.slice(0, 2).toUpperCase()}</span>
                    <div><b>{player.name}{player.isMe ? copy(" · YOU", " · သင်") : ""}</b><small>{player.sportsmanship ? `${copy("Sportsmanship", "အားကစားစိတ်ဓာတ်")} ${player.sportsmanship}/5 · ${player.ratingCount}` : copy("No sportsmanship rating yet", "အားကစားစိတ်ဓာတ် အကဲဖြတ်ချက် မရှိသေးပါ")}</small></div>
                  </div>

                  <div className={`trust-attendance-state ${player.attendanceStatus}`}>
                    {player.attendanceStatus === "attended" ? copy("ATTENDED", "တက်ရောက်") : player.attendanceStatus === "no_show" ? copy("NO-SHOW", "မလာ") : player.attendanceStatus === "excused" ? copy("EXCUSED", "ခွင့်ပြု") : copy("PENDING", "စောင့်ဆိုင်း")}
                  </div>

                  {trustState.ended && trustState.isManager && !trustState.attendanceFinalizedAt && <div className="trust-attendance-actions" aria-label={copy(`Attendance for ${player.name}`, `${player.name} ၏ တက်ရောက်မှု`)}>
                    <button className={player.attendanceStatus === "attended" ? "active" : ""} disabled={actionBusy === `attendance-${player.userId}`} onClick={() => setPlayerAttendance(player, "attended")}>✓</button>
                    <button className={player.attendanceStatus === "no_show" ? "active danger" : "danger"} disabled={actionBusy === `attendance-${player.userId}`} onClick={() => setPlayerAttendance(player, "no_show")}>×</button>
                    <button className={player.attendanceStatus === "excused" ? "active" : ""} disabled={actionBusy === `attendance-${player.userId}`} onClick={() => setPlayerAttendance(player, "excused")}>{copy("E", "ခ")}</button>
                  </div>}

                  {!player.isMe && <div className="trust-player-actions">
                    {trustState.ended && trustState.isParticipant && !player.blockedByMe && <div className="trust-rating" aria-label={copy(`Rate ${player.name}`, `${player.name} ကို အကဲဖြတ်မည်`)}>{[1, 2, 3, 4, 5].map((score) => <button className={player.myRating === score ? "active" : ""} disabled={actionBusy === `rating-${player.userId}`} key={score} onClick={() => ratePlayer(player, score)}>{score}</button>)}</div>}
                    <button disabled={actionBusy === `block-${player.userId}`} onClick={() => toggleBlock(player)}>{player.blockedByMe ? copy("UNBLOCK", "ပိတ်ဆို့မှုဖြုတ်") : copy("BLOCK", "ပိတ်ဆို့")}</button>
                    <button className="danger" onClick={() => setReportForm({ player, category: "unsafe_behavior", details: "" })}>{copy("REPORT", "တိုင်ကြား")}</button>
                  </div>}
                </article>)}
              </div>

              {trustState.ended && trustState.isManager && !trustState.attendanceFinalizedAt && <button className="trust-finalize" disabled={actionBusy === "attendance-finalize"} onClick={finalizeAttendance}>{actionBusy === "attendance-finalize" ? copy("FINALIZING…", "အပြီးသတ်နေသည်…") : copy("FINALIZE ATTENDANCE →", "တက်ရောက်မှုစာရင်း အပြီးသတ်မည် →")}</button>}

              {reportForm && <form className="trust-report-form" onSubmit={submitReport}>
                <div><span>{copy("PRIVATE REPORT", "လျှို့ဝှက်တိုင်ကြားချက်")}</span><h3>{reportForm.player.name}</h3></div>
                <label>{copy("REASON", "အကြောင်းရင်း")}<select value={reportForm.category} onChange={(event) => setReportForm((current) => current ? { ...current, category: event.target.value as ReportForm["category"] } : current)}><option value="harassment">{copy("Harassment", "နှောင့်ယှက်မှု")}</option><option value="unsafe_behavior">{copy("Unsafe behavior", "အန္တရာယ်ရှိ အပြုအမူ")}</option><option value="no_show">{copy("No-show", "ပွဲမလာခြင်း")}</option><option value="cheating">{copy("Cheating", "မသမာမှု")}</option><option value="spam">{copy("Spam", "အနှောင့်အယှက်စာ")}</option><option value="other">{copy("Other", "အခြား")}</option></select></label>
                <label>{copy("WHAT HAPPENED?", "ဘာဖြစ်ခဲ့သလဲ?")}<textarea minLength={10} maxLength={1000} required value={reportForm.details} onChange={(event) => setReportForm((current) => current ? { ...current, details: event.target.value } : current)} placeholder={copy("Give moderators enough detail to review fairly…", "မျှတစွာစစ်ဆေးနိုင်ရန် အသေးစိတ်ရေးပါ…")} /></label>
                <p>{copy("Only moderators can read this report. The reported player will not see your identity.", "ဤတိုင်ကြားချက်ကို စီမံသူများသာ ဖတ်နိုင်ပြီး တိုင်ကြားခံရသူက သင့်အမည်ကို မမြင်ရပါ။")}</p>
                <div><button type="button" onClick={() => setReportForm(null)}>{copy("CANCEL", "မလုပ်တော့")}</button><button type="submit" disabled={actionBusy === `report-${reportForm.player.userId}`}>{copy("SUBMIT REPORT", "တိုင်ကြားချက်ပို့မည်")}</button></div>
              </form>}

              {trustFeedback && <p className="room-success" role="status">{trustFeedback}</p>}
              <Link className="trust-center-link" href="/safety">{copy("VIEW MY SAFETY & RELIABILITY CENTER →", "ကျွန်ုပ်၏ လုံခြုံရေးနှင့် ယုံကြည်ရမှုစင်တာ ကြည့်မည် →")}</Link>
            </>}
          </section>}

          <section className={`room-page-section room-mobile-collapsible ${mobileRoomSections.announcements ? "is-open" : ""}`}>
            <div className="room-section-title"><span>{copy("ANNOUNCEMENTS", "ကြေညာချက်များ")}</span><h2>{copy("Match updates", "ပွဲအပ်ဒိတ်များ")}</h2><button type="button" className="room-mobile-toggle" aria-expanded={mobileRoomSections.announcements} onClick={() => toggleMobileRoomSection("announcements")}>{mobileRoomSections.announcements ? "−" : "+"}<span className="sr-only">{copy("Toggle announcements", "ကြေညာချက်များ ဖွင့်ပိတ်ရန်")}</span></button></div>
            {room.isManager && !postMatch?.ended && <form className="announcement-form" onSubmit={postAnnouncement}><textarea maxLength={600} value={announcementBody} onChange={(event) => setAnnouncementBody(event.target.value)} placeholder={copy("Share an update with everyone in this match room…", "ပွဲခန်းရှိသူများအား အပ်ဒိတ်တစ်ခု မျှဝေပါ…")} /><button disabled={actionBusy === "announcement"}>{actionBusy === "announcement" ? copy("POSTING…", "တင်နေသည်…") : copy("POST UPDATE", "အပ်ဒိတ်တင်မည်")}</button></form>}
            <div className="announcement-list">{room.announcements.length ? room.announcements.map((announcement) => <article key={announcement.id}><p>{announcement.body}</p><small>{announcement.author} · {formatDateTime(announcement.createdAt, language)}</small></article>) : <p className="room-muted">{copy("No announcements yet. The host team will post any changes here.", "ကြေညာချက်မရှိသေးပါ။ အိမ်ရှင်အသင်းမှ ပြောင်းလဲမှုများကို ဤနေရာတွင် တင်ပါမည်။")}</p>}</div>
          </section>

          {room.isManager && <section className={`room-page-section room-captain-inbox room-mobile-collapsible ${mobileRoomSections.inbox ? "is-open" : ""}`}><div className="room-section-title"><span>{copy("CAPTAIN INBOX", "ကပ္ပတိန် တောင်းဆိုချက်များ")}</span><h2>{copy("Join requests", "ပါဝင်ခွင့် တောင်းဆိုချက်များ")} · {captainRequests.length}</h2><button type="button" className="room-mobile-toggle" aria-expanded={mobileRoomSections.inbox} onClick={() => toggleMobileRoomSection("inbox")}>{mobileRoomSections.inbox ? "−" : "+"}<span className="sr-only">{copy("Toggle join requests", "ပါဝင်ခွင့် တောင်းဆိုချက်များ ဖွင့်ပိတ်ရန်")}</span></button></div>{captainRequests.length ? <div className="room-page-request-list">{captainRequests.map((request) => <div key={request.id}><div><b>{request.name}</b><small>{request.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")} · {request.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Pending", "စောင့်နေသည်")}</small></div><div><button disabled={actionBusy === request.id} onClick={() => decideRequest(request.id, false)}>{copy("REJECT", "ငြင်းပယ်မည်")}</button><button disabled={actionBusy === request.id} onClick={() => decideRequest(request.id, true)}>{request.status === "waitlisted" ? copy("CONFIRM", "အတည်ပြုမည်") : copy("ACCEPT", "လက်ခံမည်")}</button></div></div>)}</div> : <p className="room-muted">{copy("No requests need a decision.", "ဆုံးဖြတ်ရန် တောင်းဆိုချက်မရှိပါ။")}</p>}</section>}
        </section>

        <aside className="room-page-sidebar">
          <section className="room-side-card venue-card"><span>{copy("VENUE", "ကွင်း")}</span><h2>{match.venue}</h2><p>{match.area}, Myanmar</p><a href={directionsHref} target="_blank" rel="noreferrer">⌖ {copy("GET DIRECTIONS", "လမ်းညွှန်ကြည့်မည်")}</a></section>

          <section className="room-side-card participation-card">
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
