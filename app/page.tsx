"use client";

/* eslint-disable @next/next/no-img-element -- Supabase user uploads and draggable local crop previews intentionally use native image elements. */

import { FormEvent, KeyboardEvent as ReactKeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppLanguage } from "@/lib/use-app-language";
import { useFormControlNames } from "@/lib/use-form-control-names";
import { normalizeSearchValue, rankMatchSearchFacet } from "@/lib/match-search";
import type { MatchSearchCategory, MatchSearchFacet } from "@/lib/match-search";

const InteractiveMatchMap = dynamic(() => import("@/components/interactive-match-map"), { ssr: false });

type Venue = {
  id: string;
  locationId?: string;
  name: string;
  nameMm?: string | null;
  area: string;
  address: string;
  addressMm?: string | null;
  lat: number;
  lng: number;
  courtType?: "indoor" | "outdoor";
};

type Match = {
  id: string;
  homeTeamId?: string | null;
  awayTeamId?: string | null;
  visibility: "public" | "teams";
  venueId: string;
  locationId?: string | null;
  venue: string;
  area: string;
  latitude: number;
  longitude: number;
  startsAt: string;
  date: string;
  time: string;
  title: string;
  need: string;
  level: string;
  fee: string;
  format: string;
  organizer: string;
  teamNames?: string[];
  openPlayerSlots: number;
  openTeamSlots: number;
  costAmount: number;
  costUnit: "per_player" | "per_team" | "free";
  accent: "lime" | "orange" | "blue";
};

type MatchHistoryItem = {
  id: string;
  title?: string;
  startsAt: string;
  format: string;
  area?: string;
  visibility?: "public" | "teams";
  homeTeamId: string;
  homeTeamName: string;
  awayTeamId: string | null;
  awayTeamName: string;
  matchStatus?: "open" | "scheduled" | "completed" | "disputed" | "cancelled";
  resultState: "pending" | "disputed" | "confirmed" | null;
  outcome: "played" | "no_contest" | null;
  homeScore: number | null;
  awayScore: number | null;
  attendanceStatus?: "pending" | "attended" | "no_show" | "excused" | null;
  result?: "win" | "draw" | "loss" | "no_contest" | null;
  isMvp?: boolean;
  mvpWinners: string[];
  roomAccessible: boolean;
};

type AdminOverview = {
  generatedAt: string;
  users: { total: number; new7Days: number; new30Days: number; emailVerified: number; suspended: number };
  teams: { total: number; active: number; new30Days: number; lookingForPlayers: number };
  matches: {
    total: number;
    upcoming: number;
    completed: number;
    cancelled: number;
    disputed: number;
    new30Days: number;
    completed30Days: number;
    cancelled30Days: number;
    venues: number;
    townships: number;
    playedResults: number;
    noContests: number;
    awaitingResult: number;
  };
  attendance: { attended: number; noShows: number; excused: number; pending: number; noShowRate: number };
  reports: { total: number; open: number; reviewing: number; resolved30Days: number };
};

type AdminUserSummary = {
  id: string;
  displayName: string;
  photoUrl: string | null;
  email: string | null;
  emailVerified: boolean;
  township: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  isAdmin: boolean;
  status: "active" | "suspended";
  moderationReason: string | null;
  suspendedUntil: string | null;
  moderationUpdatedAt: string | null;
  teamCount: number;
  hostedMatchCount: number;
  attendedCount: number;
  noShowCount: number;
  reportCount: number;
};

type AdminUserHistoryItem = {
  id: string;
  action: "resolve" | "dismiss" | "suspend" | "unsuspend";
  reason: string | null;
  createdAt: string;
  reportId: string | null;
  moderatorName: string;
};

type AdminUserSearchResponse = {
  items: AdminUserSummary[];
  total: number;
  limit: number;
  offset: number;
};

type AdminTeamSummary = {
  id: string;
  teamCode: string;
  name: string;
  logoPath: string | null;
  description: string | null;
  status: "active" | "archived";
  skillLevel: string | null;
  lookingForPlayers: boolean;
  township: string | null;
  captainName: string;
  createdAt: string;
  lastActiveAt: string;
  archivedAt: string | null;
  memberCount: number;
  managerCount: number;
  upcomingMatchCount: number;
  totalMatchCount: number;
  activeChallengeCount: number;
};

type AdminMatchSummary = {
  id: string;
  title: string;
  status: "open" | "scheduled" | "completed" | "disputed" | "cancelled";
  visibility: "public" | "teams";
  venue: string;
  township: string | null;
  startsAt: string;
  durationMinutes: number;
  format: string;
  level: string;
  costAmount: number;
  costUnit: "per_player" | "per_team" | "free";
  openPlayerSlots: number;
  openTeamSlots: number;
  createdAt: string;
  homeTeamName: string;
  awayTeamName: string | null;
  confirmedParticipantCount: number;
  pendingRequestCount: number;
  officialOutcome: "played" | "no_contest" | null;
  homeScore: number | null;
  awayScore: number | null;
  lastAdminAction: string | null;
  lastAdminReason: string | null;
  lastAdminActionAt: string | null;
};

type AdminEntityHistoryItem = {
  id: string;
  action: string;
  reason: string;
  previousStatus: string;
  nextStatus: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  moderatorName: string;
};

type AdminVenueSummary = {
  id: string;
  locationId: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  courtType: "indoor" | "outdoor";
  contactPhone: string | null;
  mapsUrl: string | null;
  status: "active" | "archived";
  verifiedAt: string;
  createdAt: string;
  archivedAt: string | null;
  pcode: string;
  region: string;
  district: string;
  township: string;
  matchCount: number;
  upcomingMatchCount: number;
};

type AdminLocationSummary = {
  id: string;
  pcode: string;
  country: string;
  region: string;
  district: string;
  township: string;
  latitude: number;
  longitude: number;
  sourceName: string;
  sourceDataset: string;
  sourceUrl: string;
  isActive: boolean;
  adminNote: string | null;
  updatedAt: string;
  profileCount: number;
  teamCount: number;
  matchCount: number;
  challengeCount: number;
  activeVenueCount: number;
};

type AdminVenueForm = {
  id: string;
  locationId: string;
  name: string;
  address: string;
  latitude: string;
  longitude: string;
  courtType: "indoor" | "outdoor";
  contactPhone: string;
  mapsUrl: string;
  reason: string;
};

type AdminLocationForm = {
  id: string;
  pcode: string;
  region: string;
  district: string;
  township: string;
  latitude: string;
  longitude: string;
  adminNote: string;
  reason: string;
};

type AdminEntitySearchResponse<T> = {
  items: T[];
  total: number;
  limit: number;
  offset: number;
};

type MatchRoomParticipant = {
  id: string;
  requestId: string;
  type: "player" | "team";
  name: string;
  confirmedAt: string;
};

type MatchRoomRequest = {
  id: string;
  type: "player" | "team";
  status: "pending" | "confirmed" | "waitlisted";
  name: string;
  requestedAt: string;
  isMine: boolean;
};

type MatchRoomState = {
  isManager: boolean;
  confirmed: MatchRoomParticipant[];
  requests: MatchRoomRequest[];
};

type NotificationKind =
  | "join_request"
  | "join_accepted"
  | "join_rejected"
  | "join_waitlisted"
  | "participation_cancelled"
  | "participant_cancelled"
  | "match_reminder"
  | "venue_changed"
  | "schedule_changed"
  | "match_cancelled"
  | "announcement"
  | "team_challenge_received"
  | "team_challenge_changed"
  | "team_challenge_accepted"
  | "team_challenge_rejected"
  | "team_challenge_withdrawn"
  | "match_result_proposed"
  | "match_result_disputed"
  | "match_result_confirmed"
  | "match_no_contest"
  | "match_result_correction"
  | "match_result_corrected"
  | "mvp_voting_open";

type InAppNotification = {
  id: string;
  kind: NotificationKind;
  matchId: string | null;
  requestId: string | null;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

type PreferredPosition = "Goalkeeper" | "Defender" | "Winger" | "Pivot" | "Universal";
type SkillLevel = "Beginner" | "Intermediate" | "Competitive";
type AvailabilitySlot = "flexible" | "weekdays" | "weekends" | "daytime" | "evenings";
type LegacyAvailabilitySlot = "weekday_evening" | "weekday_late" | "saturday_morning" | "saturday_evening" | "sunday_morning" | "sunday_evening";

type LocationOption = {
  id: string;
  region: string;
  regionMm?: string | null;
  district: string;
  districtMm?: string | null;
  township: string;
  townshipMm?: string | null;
  pcode: string;
  latitude: number | null;
  longitude: number | null;
};

type PlayerProfile = {
  id: string;
  display_name: string;
  photo_url: string | null;
  location_id: string | null;
  area: string | null;
  preferred_position: PreferredPosition | null;
  skill_level: SkillLevel | null;
  availability: string | null;
  availability_slots: AvailabilitySlot[] | null;
  onboarded_at: string | null;
};

type PrivateProfileContact = {
  user_id: string;
  contact_number: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
};

type ProfileForm = {
  display_name: string;
  photo_url: string;
  location_id: string;
  region: string;
  district: string;
  area: string;
  preferred_position: PreferredPosition;
  skill_level: SkillLevel;
  availability_slots: AvailabilitySlot[];
  contact_number: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
};

type TeamRole = "captain" | "co_captain" | "player";
type TeamLogoDimensions = { width: number; height: number };
type TeamLogoCrop = { x: number; y: number; zoom: number };
type TeamLogoDrag = { pointerId: number; clientX: number; clientY: number; cropX: number; cropY: number };

type Team = {
  id: string;
  team_code: string;
  name: string;
  captain_id: string;
  location_id: string | null;
  logo_path: string | null;
  description: string | null;
  skill_level: SkillLevel | null;
  looking_for_players: boolean;
  status: "active" | "archived";
  created_at: string;
};

type TeamMemberProfile = Pick<PlayerProfile, "id" | "display_name" | "photo_url" | "preferred_position" | "skill_level">;

type TeamMember = {
  team_id: string;
  user_id: string;
  role: TeamRole;
  status: "active" | "removed";
  joined_at: string;
  profile: TeamMemberProfile | null;
};

type TeamJoinRequest = {
  id: string;
  team_id: string;
  user_id: string;
  requested_at: string;
  requester: TeamMemberProfile | null;
};

type CaptainTransfer = {
  id: string;
  team_id: string;
  team_name: string;
};

type TeamForm = {
  name: string;
  location_id: string;
  region: string;
  district: string;
  area: string;
  description: string;
  skill_level: SkillLevel;
  looking_for_players: boolean;
};

type MatchForm = {
  home_team_id: string;
  title: string;
  location_id: string;
  region: string;
  district: string;
  area: string;
  venue: string;
  date: string;
  time: string;
  format: "5v5" | "6v6" | "7v7";
  level: "Casual" | "Balanced" | "Competitive";
  open_player_slots: number;
  open_team_slots: number;
  cost_amount: number;
  cost_unit: "per_player" | "per_team" | "free";
  duration_minutes: number;
  court_type: "indoor" | "outdoor";
  notes: string;
};

type TeamChallengeStatus = "pending" | "changes_requested" | "accepted" | "rejected" | "withdrawn" | "expired";
type TeamChallengeCostUnit = "per_player" | "per_team" | "free";

type TeamChallengeEvent = {
  id: string;
  kind: "sent" | "changed" | "accepted" | "rejected" | "withdrawn" | "expired";
  version: number;
  actorTeamId: string | null;
  proposal: Record<string, unknown>;
  createdAt: string;
};

type TeamChallenge = {
  id: string;
  challengerTeamId: string;
  challengerTeamName: string;
  challengerLogoPath: string | null;
  challengedTeamId: string;
  challengedTeamName: string;
  challengedLogoPath: string | null;
  lastProposedByTeamId: string;
  status: TeamChallengeStatus;
  version: number;
  locationId: string;
  region: string;
  district: string;
  township: string;
  venue: string;
  startsAt: string;
  format: "5v5" | "6v6" | "7v7";
  durationMinutes: number;
  costAmount: number;
  costUnit: TeamChallengeCostUnit;
  message: string | null;
  rules: string | null;
  acceptedMatchId: string | null;
  createdAt: string;
  updatedAt: string;
  managedChallenger: boolean;
  managedChallenged: boolean;
  history: TeamChallengeEvent[];
};

type TeamChallengeForm = {
  sendingTeamId: string;
  locationId: string;
  region: string;
  district: string;
  township: string;
  venue: string;
  date: string;
  time: string;
  format: "5v5" | "6v6" | "7v7";
  durationMinutes: number;
  costAmount: number;
  costUnit: TeamChallengeCostUnit;
  message: string;
  rules: string;
};

const defaultProfileForm: ProfileForm = {
  display_name: "",
  photo_url: "",
  location_id: "",
  region: "Yangon",
  district: "Yangon (East)",
  area: "Thingangyun",
  preferred_position: "Universal",
  skill_level: "Intermediate",
  availability_slots: ["flexible"],
  contact_number: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
};

const defaultTeamForm: TeamForm = {
  name: "",
  location_id: "",
  region: "Yangon",
  district: "Yangon (East)",
  area: "Thingangyun",
  description: "",
  skill_level: "Intermediate",
  looking_for_players: false,
};

function createEmptyMatchForm(): MatchForm {
  return {
    home_team_id: "",
    title: "",
    location_id: "",
    region: "Yangon",
    district: "Yangon (East)",
    area: "Thingangyun",
    venue: "",
    date: new Date().toISOString().slice(0, 10),
    time: "19:00",
    format: "5v5",
    level: "Balanced",
    open_player_slots: 2,
    open_team_slots: 0,
    cost_amount: 0,
    cost_unit: "per_player",
    duration_minutes: 90,
    court_type: "indoor",
    notes: "",
  };
}

function createEmptyChallengeForm(): TeamChallengeForm {
  return {
    sendingTeamId: "",
    locationId: "",
    region: "Yangon",
    district: "Yangon (East)",
    township: "Thingangyun",
    venue: "",
    date: new Date().toISOString().slice(0, 10),
    time: "19:00",
    format: "5v5",
    durationMinutes: 90,
    costAmount: 0,
    costUnit: "per_team",
    message: "",
    rules: "",
  };
}

const emptyAdminVenueForm: AdminVenueForm = {
  id: "",
  locationId: "",
  name: "",
  address: "",
  latitude: "",
  longitude: "",
  courtType: "indoor",
  contactPhone: "",
  mapsUrl: "",
  reason: "",
};

const emptyAdminLocationForm: AdminLocationForm = {
  id: "",
  pcode: "",
  region: "",
  district: "",
  township: "",
  latitude: "",
  longitude: "",
  adminNote: "",
  reason: "",
};

const positionOptions: PreferredPosition[] = ["Universal", "Goalkeeper", "Defender", "Winger", "Pivot"];
const skillOptions: SkillLevel[] = ["Beginner", "Intermediate", "Competitive"];
const TEAM_LOGO_CROP_FRAME_SIZE = 264;
const TEAM_LOGO_OUTPUT_SIZE = 800;
const defaultTeamLogoCrop: TeamLogoCrop = { x: 0, y: 0, zoom: 1 };
const availabilityOptions: Array<{ id: AvailabilitySlot; en: string; mm: string }> = [
  { id: "flexible", en: "Flexible", mm: "အချိန်ညှိနိုင်သည်" },
  { id: "weekdays", en: "Weekdays", mm: "ရုံးဖွင့်ရက်များ" },
  { id: "weekends", en: "Weekends", mm: "စနေ၊ တနင်္ဂနွေ" },
  { id: "daytime", en: "Daytime", mm: "နေ့ခင်းပိုင်း" },
  { id: "evenings", en: "Evenings", mm: "ညနေပိုင်း" },
];

const legacyAvailabilityMap: Record<LegacyAvailabilitySlot, AvailabilitySlot> = {
  weekday_evening: "weekdays",
  weekday_late: "weekdays",
  saturday_morning: "weekends",
  saturday_evening: "weekends",
  sunday_morning: "weekends",
  sunday_evening: "weekends",
};

function normaliseAvailabilitySlots(slots: string[] | null | undefined): AvailabilitySlot[] {
  const supported = new Set(availabilityOptions.map((option) => option.id));
  const normalised = (slots ?? [])
    .map((slot) => legacyAvailabilityMap[slot as LegacyAvailabilitySlot] ?? slot)
    .filter((slot): slot is AvailabilitySlot => supported.has(slot as AvailabilitySlot));
  return [...new Set(normalised)].length ? [...new Set(normalised)] : ["flexible"];
}

function getTeamLogoRenderSize(dimensions: TeamLogoDimensions, zoom: number) {
  const baseScale = Math.max(
    TEAM_LOGO_CROP_FRAME_SIZE / dimensions.width,
    TEAM_LOGO_CROP_FRAME_SIZE / dimensions.height,
  );
  return {
    width: dimensions.width * baseScale * zoom,
    height: dimensions.height * baseScale * zoom,
  };
}

function clampTeamLogoCrop(dimensions: TeamLogoDimensions, crop: TeamLogoCrop): TeamLogoCrop {
  const zoom = Math.min(3, Math.max(1, crop.zoom));
  const renderSize = getTeamLogoRenderSize(dimensions, zoom);
  const maximumX = Math.max(0, (renderSize.width - TEAM_LOGO_CROP_FRAME_SIZE) / 2);
  const maximumY = Math.max(0, (renderSize.height - TEAM_LOGO_CROP_FRAME_SIZE) / 2);
  return {
    zoom,
    x: Math.max(-maximumX, Math.min(maximumX, crop.x)),
    y: Math.max(-maximumY, Math.min(maximumY, crop.y)),
  };
}

async function createCroppedTeamLogo(file: File, crop: TeamLogoCrop) {
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const nextImage = new Image();
      nextImage.onload = () => resolve(nextImage);
      nextImage.onerror = () => reject(new Error("Could not read the team logo image."));
      nextImage.src = sourceUrl;
    });
    const dimensions = { width: image.naturalWidth, height: image.naturalHeight };
    const adjustedCrop = clampTeamLogoCrop(dimensions, crop);
    const renderSize = getTeamLogoRenderSize(dimensions, adjustedCrop.zoom);
    const canvas = document.createElement("canvas");
    canvas.width = TEAM_LOGO_OUTPUT_SIZE;
    canvas.height = TEAM_LOGO_OUTPUT_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not crop the team logo.");

    const outputScale = TEAM_LOGO_OUTPUT_SIZE / TEAM_LOGO_CROP_FRAME_SIZE;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(
      image,
      (TEAM_LOGO_CROP_FRAME_SIZE / 2 + adjustedCrop.x - renderSize.width / 2) * outputScale,
      (TEAM_LOGO_CROP_FRAME_SIZE / 2 + adjustedCrop.y - renderSize.height / 2) * outputScale,
      renderSize.width * outputScale,
      renderSize.height * outputScale,
    );

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((nextBlob) => nextBlob ? resolve(nextBlob) : reject(new Error("Could not export the adjusted team logo.")), "image/png");
    });
    return new File([blob], `team-logo-${Date.now()}.png`, { type: "image/png" });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

const myanmarCopy: Record<string, string> = {
  "All Yangon": "ရန်ကုန်မြို့အားလုံး",
  Thingangyun: "သင်္ဃန်းကျွန်း",
  Hlaing: "လှိုင်",
  Sanchaung: "စမ်းချောင်း",
  "Thuwunna Futsal Arena": "သုဝဏ္ဏ ဖူဆယ်ကွင်း",
  "Hlaing Indoor Court": "လှိုင် မိုးလုံလေလုံကွင်း",
  "Sanchaung Sports Hub": "စမ်းချောင်း အားကစားကွင်း",
  "Waizayantar Road, Thingangyun, Yangon": "ဝေဇယန္တာလမ်း၊ သင်္ဃန်းကျွန်း၊ ရန်ကုန်",
  "Insein Road, Hlaing Township, Yangon": "အင်းစိန်လမ်း၊ လှိုင်မြို့နယ်၊ ရန်ကုန်",
  "Baho Road, Sanchaung Township, Yangon": "ဗဟိုလမ်း၊ စမ်းချောင်းမြို့နယ်၊ ရန်ကုန်",
  Today: "ယနေ့",
  Tomorrow: "မနက်ဖြန်",
  Saturday: "စနေနေ့",
  Friday: "သောကြာနေ့",
  Weekend: "စနေ၊ တနင်္ဂနွေ",
  "This week": "ယခုအပတ်",
  "Friday Night Five": "သောကြာည ဖူဆယ်ပွဲ",
  "Hlaing Challengers": "လှိုင် စိန်ခေါ်ပွဲ",
  "Weekend Kickabout": "ပိတ်ရက် အပျော်ကန်ပွဲ",
  "New Futsal Match": "ဖူဆယ်ပွဲအသစ်",
  "2 spots left": "ကစားသမား ၂ နေရာလို",
  "Opponent needed": "ပြိုင်ဘက်အသင်းလို",
  "1 goalkeeper needed": "ဂိုးသမား ၁ ဦးလို",
  "Players needed": "ကစားသမားများလို",
  Beginner: "အခြေခံ",
  Intermediate: "အလယ်အလတ်",
  Competitive: "ပြိုင်ပွဲအဆင့်",
  "8,000 MMK": "၈,၀၀၀ ကျပ်",
  "7,000 MMK": "၇,၀၀၀ ကျပ်",
  "35,000 MMK / team": "တစ်သင်း ၃၅,၀၀၀ ကျပ်",
  "Contact organizer": "စီစဉ်သူကို ဆက်သွယ်ပါ",
  "5v5 · 90 min": "၅ ဦးစီ · မိနစ် ၉၀",
  "5v5 · 60 min": "၅ ဦးစီ · မိနစ် ၆၀",
  "Ko Min Thant": "ကိုမင်းသန့်",
  "Falcon FC": "ဖယ်လ်ကွန် အသင်း",
  "May Zin Oo": "မေဇင်ဦး",
  You: "သင်",
  "Find matches": "ပွဲရှာရန်",
  Venues: "ကွင်းများ",
  Teams: "အသင်းများ",
  "My matches": "ကျွန်ုပ်၏ပွဲများ",
  Explore: "ရှာဖွေ",
  Map: "မြေပုံ",
  Create: "ပွဲဖန်တီး",
  Matches: "ပွဲများ",
  Profile: "ကိုယ်ရေးအကျဉ်း",
  "YANGON · MATCHMAKING IS LIVE": "ရန်ကုန် · ပွဲချိတ်ဆက်မှု စတင်ပါပြီ",
  "FIND YOUR": "သင့်အတွက်",
  "NEXT MATCH": "နောက်ပွဲကိုရှာပါ",
  "Discover futsal games near you, fill the last spots, and get on the court without the group-chat chaos.": "သင့်အနီးရှိ ဖူဆယ်ပွဲများကို ရှာဖွေပြီး လိုအပ်သည့်ကစားသမားနေရာများ ဖြည့်ကာ အလွယ်တကူ ကွင်းထဲဝင်ကစားလိုက်ပါ။",
  "FIND A MATCH": "ပွဲရှာမည်",
  "CREATE MATCH": "ပွဲဖန်တီးမည်",
  "games this week": "ယခုအပတ် ပွဲများ",
  "active players": "လက်ရှိကစားသမား",
  "verified venues": "အတည်ပြုထားသောကွင်း",
  "LIVE IN THINGANGYUN": "သင်္ဃန်းကျွန်းတွင် တိုက်ရိုက်",
  "TONIGHT": "ယနေ့ည",
  "THUWUNNA": "သုဝဏ္ဏ",
  "View on map": "မြေပုံတွင်ကြည့်ရန်",
  LOCATION: "တည်နေရာ",
  WHEN: "အချိန်",
  LEVEL: "ကစားမှုအဆင့်",
  "All levels": "အဆင့်အားလုံး",
  "OPEN GAMES": "ပါဝင်နိုင်သောပွဲများ",
  "PLAY THIS WEEK": "ယခုအပတ် ကစားမည်",
  List: "စာရင်း",
  "No exact matches yet.": "ကိုက်ညီသောပွဲ မရှိသေးပါ။",
  "Try another area or level.": "အခြားနေရာ သို့မဟုတ် အဆင့်ကို ရွေးကြည့်ပါ။",
  "PER PLAYER": "တစ်ဦးလျှင်",
  "REQUEST SPOT": "ပါဝင်ခွင့်တောင်းမည်",
  "REQUEST SENT": "တောင်းဆိုပြီး",
  "LIVE MAP": "တိုက်ရိုက်မြေပုံ",
  "SELECTED VENUE": "ရွေးထားသောကွင်း",
  DIRECTIONS: "လမ်းညွှန်",
  "FIND YOUR GAME": "သင့်ပွဲကိုရှာပါ",
  "Filter by area, time, level and budget.": "နေရာ၊ အချိန်၊ အဆင့်နှင့် ကုန်ကျစရိတ်အလိုက် စစ်ထုတ်ပါ။",
  "REQUEST A SPOT": "ပါဝင်ခွင့်တောင်းပါ",
  "The captain confirms your place.": "အသင်းခေါင်းဆောင်က သင့်နေရာကို အတည်ပြုပေးမည်။",
  "SHOW UP & PLAY": "ကွင်းသို့လာပြီး ကစားပါ",
  "Get directions, reminders and your roster.": "လမ်းညွှန်၊ သတိပေးချက်နှင့် လူစာရင်းကို ကြည့်ပါ။",
  "YANGON VENUES": "ရန်ကုန် ဖူဆယ်ကွင်းများ",
  "FIND YOUR COURT": "သင့်ကွင်းကိုရှာပါ",
  "Browse verified futsal venues and see open games nearby.": "အတည်ပြုထားသော ဖူဆယ်ကွင်းများနှင့် အနီးအနားရှိ ပွဲများကို ကြည့်ရှုပါ။",
  "GET DIRECTIONS": "လမ်းညွှန်ရယူမည်",
  "YOUR SCHEDULE": "သင့်ပွဲအစီအစဉ်",
  "MY MATCHES": "ကျွန်ုပ်၏ပွဲများ",
  "Requests, confirmed games and match-day details in one place.": "တောင်းဆိုမှု၊ အတည်ပြုပွဲနှင့် ပွဲနေ့အသေးစိတ်ကို တစ်နေရာတည်းတွင်ကြည့်ပါ။",
  REQUESTED: "တောင်းဆိုထား",
  CONFIRMED: "အတည်ပြုပြီး",
  PLAYED: "ကစားပြီး",
  RELIABILITY: "ယုံကြည်ရမှု",
  "NEXT MATCH · CONFIRMED": "နောက်ပွဲ · အတည်ပြုပြီး",
  "OPEN MATCH ROOM": "ပွဲခန်းသို့ဝင်မည်",
  "RECENT ACTIVITY": "လတ်တလောလှုပ်ရှားမှု",
  "Spot confirmed": "ပါဝင်ခွင့်အတည်ပြုပြီး",
  "Captain sent an update": "အသင်းခေါင်းဆောင်၏ အသိပေးချက်",
  "Fair-play rating received": "အားကစားစိတ်ဓာတ် အဆင့်သတ်မှတ်ချက်ရရှိ",
  "Bring a dark jersey": "အရောင်ရင့်ဂျာစီ ယူလာပါ",
  "CLUB HOUSE": "အသင်းနေရာ",
  "YOUR TEAM": "သင့်အသင်း",
  "Keep the squad ready and find your next opponent.": "အသင်းလူစာရင်းကို ပြင်ဆင်ပြီး နောက်ပြိုင်ဘက်ကို ရှာပါ။",
  "INTERMEDIATE · HLAING": "အလယ်အလတ် · လှိုင်",
  "FALCON NINE FC": "ဖယ်လ်ကွန် နိုင်း အသင်း",
  "8 active players · Captain: Min Thant": "ကစားသမား ၈ ဦး · အသင်းခေါင်းဆောင် မင်းသန့်",
  "INVITE PLAYER": "ကစားသမားဖိတ်မည်",
  Captain: "အသင်းခေါင်းဆောင်",
  Defender: "နောက်တန်း",
  Pivot: "ရှေ့တန်း",
  Winger: "တောင်ပံ",
  Fixo: "နောက်တန်း",
  Goalkeeper: "ဂိုးသမား",
  Universal: "နေရာစုံ",
  Kamayut: "ကမာရွတ်",
  Tamwe: "တာမွေ",
  Yankin: "ရန်ကင်း",
  Bahan: "ဗဟန်း",
  Dagon: "ဒဂုံ",
  "Open spot": "လူလိုနေရာ",
  Invite: "ဖိတ်ခေါ်ရန်",
  "VERIFIED PLAYER": "အတည်ပြုကစားသမား",
  "Pivot / Winger · Intermediate · Hlaing": "ရှေ့တန်း / တောင်ပံ · အလယ်အလတ် · လှိုင်",
  "EDIT PROFILE": "ကိုယ်ရေးအချက်အလက်ပြင်မည်",
  MATCHES: "ပွဲအရေအတွက်",
  "FAIR PLAY": "အားကစားစိတ်ဓာတ်",
  ATTENDANCE: "တက်ရောက်မှု",
  "MVP VOTES": "အကောင်းဆုံးကစားသမားမဲ",
  AVAILABILITY: "အားလပ်ချိန်",
  "Ready to play": "ကစားရန်အဆင်သင့်",
  "Weekdays after 6 PM · Weekends": "ရုံးဖွင့်ရက် ညနေ ၆ နာရီနောက်ပိုင်း · ပိတ်ရက်များ",
  UPDATE: "ပြင်ဆင်မည်",
  TEAM: "အသင်း",
  "Captain · 8 active players": "အသင်းခေါင်းဆောင် · ကစားသမား ၈ ဦး",
  "VIEW TEAM": "အသင်းကြည့်မည်",
  "CAPTAINS & ORGANIZERS": "အသင်းခေါင်းဆောင်နှင့် စီစဉ်သူများ",
  "CREATE A MATCH": "ပွဲဖန်တီးမည်",
  "Publish an open game and start filling your roster.": "ပါဝင်နိုင်သောပွဲကို ဖန်တီးပြီး လူစာရင်း စတင်ဖြည့်ပါ။",
  "MATCH TITLE": "ပွဲအမည်",
  VENUE: "ကွင်း",
  "SKILL LEVEL": "ကစားမှုအဆင့်",
  DATE: "ရက်စွဲ",
  "START TIME": "စတင်ချိန်",
  "FEE PER PLAYER": "တစ်ဦးလျှင် ကုန်ကျစရိတ်",
  "OPEN SPOTS": "လိုအပ်သောနေရာ",
  "PUBLISH MATCH": "ပွဲတင်မည်",
  "MATCH ROOM": "ပွဲခန်း",
  FORMAT: "ပွဲပုံစံ",
  FEE: "ကုန်ကျစရိတ်",
  Organizer: "စီစဉ်သူ",
  "Open roster": "လူစာရင်းဖွင့်ထား",
  "CAPTAIN'S NOTE": "အသင်းခေါင်းဆောင်၏ မှတ်ချက်",
  "Arrive 15 minutes early. Bring a dark jersey and indoor shoes.": "၁၅ မိနစ်စောလာပါ။ အရောင်ရင့်ဂျာစီနှင့် မိုးလုံလေလုံဖိနပ် ယူလာပါ။",
};

const fallbackVenues: Venue[] = [
  {
    id: "thuwunna",
    name: "Thuwunna Futsal Arena",
    nameMm: "သုဝဏ္ဏ ဖူဆယ်ကွင်း",
    area: "Thingangyun",
    address: "Waizayantar Road, Thingangyun, Yangon",
    addressMm: "ဝေဇယန္တာလမ်း၊ သင်္ဃန်းကျွန်း၊ ရန်ကုန်",
    lat: 16.8218,
    lng: 96.1866,
  },
  {
    id: "hlaing",
    name: "Hlaing Indoor Court",
    nameMm: "လှိုင် မိုးလုံလေလုံကွင်း",
    area: "Hlaing",
    address: "Insein Road, Hlaing Township, Yangon",
    addressMm: "အင်းစိန်လမ်း၊ လှိုင်မြို့နယ်၊ ရန်ကုန်",
    lat: 16.8486,
    lng: 96.1325,
  },
  {
    id: "sanchaung",
    name: "Sanchaung Sports Hub",
    nameMm: "စမ်းချောင်း အားကစားကွင်း",
    area: "Sanchaung",
    address: "Baho Road, Sanchaung Township, Yangon",
    addressMm: "ဗဟိုလမ်း၊ စမ်းချောင်းမြို့နယ်၊ ရန်ကုန်",
    lat: 16.8057,
    lng: 96.1378,
  },
];

const starterMatches: Match[] = [
  {
    id: "m1",
    venueId: "thuwunna",
    venue: "Thuwunna Futsal Arena",
    area: "Thingangyun",
    latitude: 16.8218,
    longitude: 96.1866,
    startsAt: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    date: "Today",
    time: "7:00 PM",
    title: "Friday Night Five",
    need: "2 spots left",
    level: "Intermediate",
    fee: "8,000 MMK",
    format: "5v5 · 90 min",
    organizer: "Ko Min Thant",
    teamNames: ["Ko Min Thant"],
    openPlayerSlots: 2,
    openTeamSlots: 0,
    costAmount: 8000,
    costUnit: "per_player",
    visibility: "public",
    accent: "lime",
  },
  {
    id: "m2",
    venueId: "hlaing",
    venue: "Hlaing Indoor Court",
    area: "Hlaing",
    latitude: 16.8486,
    longitude: 96.1325,
    startsAt: new Date(Date.now() + 27 * 60 * 60 * 1000).toISOString(),
    date: "Tomorrow",
    time: "6:30 PM",
    title: "Hlaing Challengers",
    need: "Opponent needed",
    level: "Competitive",
    fee: "35,000 MMK / team",
    format: "5v5 · 60 min",
    organizer: "Falcon FC",
    teamNames: ["Falcon FC"],
    openPlayerSlots: 0,
    openTeamSlots: 1,
    costAmount: 35000,
    costUnit: "per_team",
    visibility: "public",
    accent: "orange",
  },
  {
    id: "m3",
    venueId: "sanchaung",
    venue: "Sanchaung Sports Hub",
    area: "Sanchaung",
    latitude: 16.8164,
    longitude: 96.1378,
    startsAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    date: "Saturday",
    time: "8:00 PM",
    title: "Weekend Kickabout",
    need: "1 goalkeeper needed",
    level: "Beginner",
    fee: "7,000 MMK",
    format: "5v5 · 90 min",
    organizer: "May Zin Oo",
    teamNames: ["May Zin Oo"],
    openPlayerSlots: 1,
    openTeamSlots: 0,
    costAmount: 7000,
    costUnit: "per_player",
    visibility: "public",
    accent: "blue",
  },
];

type DateFilter = "any" | "today" | "tomorrow" | "this_week" | "weekend";
type CostFilter = "any" | "free" | "under_10000" | "under_20000";
type SlotFilter = "any" | "players" | "teams" | "either";
type DiscoverView = "list" | "map";

function yangonDayKey(value: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function formatMatchCardDate(startsAt: string, language: "EN" | "MM") {
  const value = new Date(startsAt);
  if (Number.isNaN(value.getTime())) return "";
  if (language === "MM") {
    const parts = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "Asia/Yangon",
    }).formatToParts(value);
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
    const weekdays: Record<string, string> = {
      Sun: "တနင်္ဂနွေ", Mon: "တနင်္လာ", Tue: "အင်္ဂါ", Wed: "ဗုဒ္ဓဟူး", Thu: "ကြာသပတေး", Fri: "သောကြာ", Sat: "စနေ",
    };
    const months: Record<string, string> = {
      Jan: "ဇန်", Feb: "ဖေ", Mar: "မတ်", Apr: "ဧ", May: "မေ", Jun: "ဇွန်",
      Jul: "ဇူ", Aug: "ဩ", Sep: "စက်", Oct: "အောက်", Nov: "နို", Dec: "ဒီ",
    };
    return `${weekdays[part("weekday")] ?? part("weekday")}၊ ${months[part("month")] ?? part("month")} ${toMyanmarDigits(part("day"))}`;
  }
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Yangon",
  }).format(value);
}

function formatMatchCardTime(startsAt: string, language: "EN" | "MM") {
  const value = new Date(startsAt);
  if (Number.isNaN(value.getTime())) return "";
  if (language === "MM") {
    const time = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: "Asia/Yangon",
    }).format(value);
    return toMyanmarDigits(time);
  }
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Yangon",
  }).format(value);
}

function toMyanmarDigits(value: string) {
  const digits = "၀၁၂၃၄၅၆၇၈၉";
  return value.replace(/\d/gu, (digit) => digits[Number(digit)] ?? digit);
}

function matchLevelForFilter(level: string) {
  if (level === "Casual") return "Beginner";
  if (level === "Balanced") return "Intermediate";
  return level;
}

function matchesDateFilter(startsAt: string, filter: DateFilter) {
  if (filter === "any") return true;
  const target = new Date(startsAt);
  if (Number.isNaN(target.getTime())) return true;
  const today = new Date();
  const targetDay = yangonDayKey(target);
  const todayDay = yangonDayKey(today);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (filter === "today") return targetDay === todayDay;
  if (filter === "tomorrow") return targetDay === yangonDayKey(tomorrow);
  if (filter === "this_week") return target.getTime() >= today.getTime() && target.getTime() < today.getTime() + 7 * 24 * 60 * 60 * 1000;
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Yangon", weekday: "short" }).format(target);
  return weekday === "Sat" || weekday === "Sun";
}

function toYangonChallengeDateTime(value: string) {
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
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

function isDatabaseUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export default function Home() {
  useFormControlNames();
  const router = useRouter();
  const supabase = useMemo(
    () => createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    ),
    [],
  );
  const [matches, setMatches] = useState<Match[]>([]);
  const [matchesLoading, setMatchesLoading] = useState(true);
  const [myMatchView, setMyMatchView] = useState<"upcoming" | "history">("upcoming");
  const [myMatchHistory, setMyMatchHistory] = useState<MatchHistoryItem[]>([]);
  const [myMatchHistoryLoading, setMyMatchHistoryLoading] = useState(false);
  const [mobileShowAllUpcoming, setMobileShowAllUpcoming] = useState(false);
  const [mobileShowAllHistory, setMobileShowAllHistory] = useState(false);
  const [selectedVenueId, setSelectedVenueId] = useState("thuwunna");
  const [selectedMapMatchId, setSelectedMapMatchId] = useState<string | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [joinMatch, setJoinMatch] = useState<Match | null>(null);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState("");
  const [matchRoomState, setMatchRoomState] = useState<MatchRoomState | null>(null);
  const [matchRoomLoading, setMatchRoomLoading] = useState(false);
  const [matchRoomBusy, setMatchRoomBusy] = useState("");
  const [activeTab, setActiveTab] = useState("explore");
  const [adminOverview, setAdminOverview] = useState<AdminOverview | null>(null);
  const [adminOverviewLoading, setAdminOverviewLoading] = useState(false);
  const [adminOverviewError, setAdminOverviewError] = useState("");
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [adminUsersTotal, setAdminUsersTotal] = useState(0);
  const [adminUsersLoading, setAdminUsersLoading] = useState(false);
  const [adminUsersError, setAdminUsersError] = useState("");
  const [adminUserQuery, setAdminUserQuery] = useState("");
  const [adminUserStatus, setAdminUserStatus] = useState<"all" | "active" | "suspended">("all");
  const [selectedAdminUserId, setSelectedAdminUserId] = useState<string | null>(null);
  const [adminUserHistory, setAdminUserHistory] = useState<AdminUserHistoryItem[]>([]);
  const [adminUserHistoryLoading, setAdminUserHistoryLoading] = useState(false);
  const [adminUserActionTarget, setAdminUserActionTarget] = useState<AdminUserSummary | null>(null);
  const [adminActionReason, setAdminActionReason] = useState("");
  const [adminSuspensionDays, setAdminSuspensionDays] = useState<"1" | "7" | "30" | "indefinite">("7");
  const [adminActionBusy, setAdminActionBusy] = useState(false);
  const [adminActionError, setAdminActionError] = useState("");
  const [adminManagementView, setAdminManagementView] = useState<"users" | "teams" | "matches" | "venues" | "locations">("users");
  const [adminTeams, setAdminTeams] = useState<AdminTeamSummary[]>([]);
  const [adminTeamsTotal, setAdminTeamsTotal] = useState(0);
  const [adminTeamsLoading, setAdminTeamsLoading] = useState(false);
  const [adminTeamsError, setAdminTeamsError] = useState("");
  const [adminTeamQuery, setAdminTeamQuery] = useState("");
  const [adminTeamStatus, setAdminTeamStatus] = useState<"all" | "active" | "archived">("all");
  const [adminMatches, setAdminMatches] = useState<AdminMatchSummary[]>([]);
  const [adminMatchesTotal, setAdminMatchesTotal] = useState(0);
  const [adminMatchesLoading, setAdminMatchesLoading] = useState(false);
  const [adminMatchesError, setAdminMatchesError] = useState("");
  const [adminMatchQuery, setAdminMatchQuery] = useState("");
  const [adminMatchStatus, setAdminMatchStatus] = useState<"all" | "active" | "completed" | "disputed" | "cancelled">("all");
  const [adminVenues, setAdminVenues] = useState<AdminVenueSummary[]>([]);
  const [adminVenuesTotal, setAdminVenuesTotal] = useState(0);
  const [adminVenuesLoading, setAdminVenuesLoading] = useState(false);
  const [adminVenuesError, setAdminVenuesError] = useState("");
  const [adminVenueQuery, setAdminVenueQuery] = useState("");
  const [adminVenueStatus, setAdminVenueStatus] = useState<"all" | "active" | "archived">("all");
  const [adminVenueForm, setAdminVenueForm] = useState<AdminVenueForm>(emptyAdminVenueForm);
  const [adminVenueEditorOpen, setAdminVenueEditorOpen] = useState(false);
  const [adminLocations, setAdminLocations] = useState<AdminLocationSummary[]>([]);
  const [adminLocationsTotal, setAdminLocationsTotal] = useState(0);
  const [adminLocationsLoading, setAdminLocationsLoading] = useState(false);
  const [adminLocationsError, setAdminLocationsError] = useState("");
  const [adminLocationQuery, setAdminLocationQuery] = useState("");
  const [adminLocationStatus, setAdminLocationStatus] = useState<"all" | "active" | "inactive">("all");
  const [adminLocationForm, setAdminLocationForm] = useState<AdminLocationForm>(emptyAdminLocationForm);
  const [adminLocationEditorOpen, setAdminLocationEditorOpen] = useState(false);
  const [adminDataEditorBusy, setAdminDataEditorBusy] = useState(false);
  const [adminDataEditorError, setAdminDataEditorError] = useState("");
  const [selectedAdminEntity, setSelectedAdminEntity] = useState<{ type: "team" | "match" | "venue" | "location"; id: string } | null>(null);
  const [adminEntityHistory, setAdminEntityHistory] = useState<AdminEntityHistoryItem[]>([]);
  const [adminEntityHistoryLoading, setAdminEntityHistoryLoading] = useState(false);
  const [adminEntityActionTarget, setAdminEntityActionTarget] = useState<
    | { type: "team"; entity: AdminTeamSummary; action: "archive" | "restore" }
    | { type: "match"; entity: AdminMatchSummary; action: "cancel" }
    | { type: "venue"; entity: AdminVenueSummary; action: "archive" | "restore" }
    | { type: "location"; entity: AdminLocationSummary; action: "deactivate" | "restore" }
    | null
  >(null);
  const [adminEntityReason, setAdminEntityReason] = useState("");
  const [adminEntityActionBusy, setAdminEntityActionBusy] = useState(false);
  const [adminEntityActionError, setAdminEntityActionError] = useState("");
  const [discoverView, setDiscoverView] = useState<DiscoverView>("list");
  const [matchSearch, setMatchSearch] = useState("");
  const [matchSearchOpen, setMatchSearchOpen] = useState(false);
  const [activeMatchSuggestion, setActiveMatchSuggestion] = useState(-1);
  const matchSearchFieldRef = useRef<HTMLDivElement | null>(null);
  const [dateFilter, setDateFilter] = useState<DateFilter>("this_week");
  const [level, setLevel] = useState("All levels");
  const [costFilter, setCostFilter] = useState<CostFilter>("any");
  const [slotFilter, setSlotFilter] = useState<SlotFilter>("any");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [mobileShowAllMatches, setMobileShowAllMatches] = useState(false);
  const [desktopShowAllMatches, setDesktopShowAllMatches] = useState(false);
  const [savedMatchIds, setSavedMatchIds] = useState<string[]>([]);
  const [joined, setJoined] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [mobileCreateStep, setMobileCreateStep] = useState<1 | 2 | 3>(1);
  const [matchForm, setMatchForm] = useState<MatchForm>(createEmptyMatchForm);
  const [matchBusy, setMatchBusy] = useState(false);
  const [matchError, setMatchError] = useState("");
  const [language, setLanguage] = useAppLanguage();
  const [toast, setToast] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsBusy, setNotificationsBusy] = useState(false);
  const [notificationsUnavailable, setNotificationsUnavailable] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [privateContact, setPrivateContact] = useState<PrivateProfileContact | null>(null);
  const [profileForm, setProfileForm] = useState<ProfileForm>(defaultProfileForm);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileProfileMenuOpen, setMobileProfileMenuOpen] = useState(false);
  const [mobileProfileDetailsOpen, setMobileProfileDetailsOpen] = useState(false);
  const [mobileProfileHistoryOpen, setMobileProfileHistoryOpen] = useState(false);
  const [mobileProfileExtrasOpen, setMobileProfileExtrasOpen] = useState(false);
  const [mobileProfilePrivateOpen, setMobileProfilePrivateOpen] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [venues, setVenues] = useState<Venue[]>(fallbackVenues);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamMemberships, setTeamMemberships] = useState<Record<string, TeamRole>>({});
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [teamMatchHistory, setTeamMatchHistory] = useState<MatchHistoryItem[]>([]);
  const [teamMatchHistoryLoading, setTeamMatchHistoryLoading] = useState(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamRequests, setTeamRequests] = useState<TeamJoinRequest[]>([]);
  const [incomingCaptainTransfers, setIncomingCaptainTransfers] = useState<CaptainTransfer[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [teamRosterLoading, setTeamRosterLoading] = useState(false);
  const [teamModalOpen, setTeamModalOpen] = useState(false);
  const [teamModalMode, setTeamModalMode] = useState<"create" | "edit">("create");
  const [teamForm, setTeamForm] = useState<TeamForm>(defaultTeamForm);
  const [teamLogoFile, setTeamLogoFile] = useState<File | null>(null);
  const [teamLogoPreviewUrl, setTeamLogoPreviewUrl] = useState("");
  const [teamLogoDimensions, setTeamLogoDimensions] = useState<TeamLogoDimensions | null>(null);
  const [teamLogoCrop, setTeamLogoCrop] = useState<TeamLogoCrop>(defaultTeamLogoCrop);
  const teamLogoDragRef = useRef<TeamLogoDrag | null>(null);
  const teamLogoPreviewUrlRef = useRef("");
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamError, setTeamError] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [sharedTeamCode, setSharedTeamCode] = useState("");
  const [sharedTeam, setSharedTeam] = useState<Team | null>(null);
  const [sharedJoinRequested, setSharedJoinRequested] = useState(false);
  const [teamSearchQuery, setTeamSearchQuery] = useState("");
  const [teamSearchResults, setTeamSearchResults] = useState<Team[]>([]);
  const [teamSearchLoading, setTeamSearchLoading] = useState(false);
  const [teamSearchPerformed, setTeamSearchPerformed] = useState(false);
  const [teamSearchError, setTeamSearchError] = useState("");
  const [mobileTeamSearchOpen, setMobileTeamSearchOpen] = useState(false);
  const [teamChallenges, setTeamChallenges] = useState<TeamChallenge[]>([]);
  const [teamChallengesLoading, setTeamChallengesLoading] = useState(false);
  const [teamChallengeHubView, setTeamChallengeHubView] = useState<"received" | "sent">("received");
  const [mobileChallengeHubOpen, setMobileChallengeHubOpen] = useState(false);
  const [mobileTeamHistoryOpen, setMobileTeamHistoryOpen] = useState(false);
  const [mobileTeamRosterOpen, setMobileTeamRosterOpen] = useState(false);
  const [mobileTeamRequestsOpen, setMobileTeamRequestsOpen] = useState(false);
  const [teamChallengeModalOpen, setTeamChallengeModalOpen] = useState(false);
  const [teamChallengeTarget, setTeamChallengeTarget] = useState<Pick<Team, "id" | "name" | "logo_path" | "location_id"> | null>(null);
  const [editingTeamChallenge, setEditingTeamChallenge] = useState<TeamChallenge | null>(null);
  const [teamChallengeForm, setTeamChallengeForm] = useState<TeamChallengeForm>(createEmptyChallengeForm);
  const [teamChallengeBusy, setTeamChallengeBusy] = useState(false);
  const [teamChallengeError, setTeamChallengeError] = useState("");
  const t = (value: string) => (language === "MM" ? myanmarCopy[value] ?? value : value);
  const copy = (english: string, myanmar: string) => (language === "MM" ? myanmar : english);
  const unreadNotificationCount = notifications.filter((notification) => !notification.readAt).length;
  const notificationGroups = useMemo(() => {
    const groups = new Map<string, { label: string; notifications: InAppNotification[] }>();
    const todayKey = yangonDayKey(new Date());

    notifications.forEach((notification) => {
      const createdAt = new Date(notification.createdAt);
      const dateKey = Number.isNaN(createdAt.getTime()) ? "earlier" : yangonDayKey(createdAt);
      const label = dateKey === todayKey
        ? (language === "MM" ? "ယနေ့" : "TODAY")
        : dateKey === "earlier"
          ? (language === "MM" ? "ယခင်" : "EARLIER")
          : new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
            dateStyle: "medium",
            timeZone: "Asia/Yangon",
          }).format(createdAt);
      const group = groups.get(dateKey);
      if (group) group.notifications.push(notification);
      else groups.set(dateKey, { label, notifications: [notification] });
    });

    return Array.from(groups.entries()).map(([key, group]) => ({ key, ...group }));
  }, [language, notifications]);
  const availabilityLabel = (slot: AvailabilitySlot) => {
    const option = availabilityOptions.find((item) => item.id === slot);
    return option ? copy(option.en, option.mm) : slot;
  };
  const availabilitySummary = (slots: AvailabilitySlot[] | null | undefined) =>
    slots?.length ? slots.map(availabilityLabel).join(" · ") : copy("Not set yet", "မသတ်မှတ်ရသေးပါ");
  const attendanceLabel = (status: MatchHistoryItem["attendanceStatus"]) => status === "attended"
    ? copy("Attended", "တက်ရောက်")
    : status === "no_show"
      ? copy("No-show", "မလာ")
      : status === "excused"
        ? copy("Excused", "ခွင့်ပြု")
        : copy("Pending", "စောင့်နေသည်");

  function fillProfileForm(nextProfile: PlayerProfile | null, nextPrivate: PrivateProfileContact | null, fallbackUser: User | null) {
    const profileLocation = nextProfile?.location_id
      ? locations.find((location) => location.id === nextProfile.location_id)
      : null;
    setProfileForm({
      display_name: nextProfile?.display_name ?? fallbackUser?.email?.split("@")[0] ?? "",
      photo_url: nextProfile?.photo_url ?? "",
      location_id: nextProfile?.location_id ?? profileLocation?.id ?? "",
      region: profileLocation?.region ?? "Yangon",
      district: profileLocation?.district ?? "Yangon (East)",
      area: profileLocation?.township ?? nextProfile?.area ?? "Thingangyun",
      preferred_position: nextProfile?.preferred_position ?? "Universal",
      skill_level: nextProfile?.skill_level ?? "Intermediate",
      availability_slots: normaliseAvailabilitySlots(nextProfile?.availability_slots),
      contact_number: nextPrivate?.contact_number ?? "",
      emergency_contact_name: nextPrivate?.emergency_contact_name ?? "",
      emergency_contact_phone: nextPrivate?.emergency_contact_phone ?? "",
    });
  }

  async function loadProfile(currentUser: User | null, openIncomplete = false) {
    if (!currentUser) {
      setProfile(null);
      setPrivateContact(null);
      setProfileLoaded(true);
      fillProfileForm(null, null, null);
      return;
    }

    setProfileLoaded(false);

    const [{ data: profileData }, { data: privateData }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id,display_name,photo_url,location_id,area,preferred_position,skill_level,availability,availability_slots,onboarded_at")
        .eq("id", currentUser.id)
        .maybeSingle(),
      supabase
        .from("profile_private_contacts")
        .select("user_id,contact_number,emergency_contact_name,emergency_contact_phone")
        .eq("user_id", currentUser.id)
        .maybeSingle(),
    ]);

    const nextProfile = profileData as PlayerProfile | null;
    const nextPrivate = privateData as PrivateProfileContact | null;

    setProfile(nextProfile);
    setPrivateContact(nextPrivate);
    fillProfileForm(nextProfile, nextPrivate, currentUser);
    setProfileLoaded(true);

    if (openIncomplete && (!nextProfile || !nextProfile.onboarded_at)) {
      setProfileOpen(true);
    }
  }

  async function loadSavedMatches(currentUser: User | null) {
    if (!currentUser) {
      setSavedMatchIds([]);
      return;
    }
    let demoMatchIds: string[] = [];
    try {
      const stored = window.localStorage.getItem("ko-kyaw-gyi-demo-saved-matches");
      demoMatchIds = stored ? JSON.parse(stored) as string[] : [];
    } catch {
      demoMatchIds = [];
    }
    const { data, error } = await supabase
      .from("saved_matches")
      .select("match_id")
      .eq("user_id", currentUser.id);
    if (!error) setSavedMatchIds([...new Set([...demoMatchIds, ...(data ?? []).map((row) => String(row.match_id))])]);
  }

  function normaliseNotifications(value: unknown): InAppNotification[] {
    if (!Array.isArray(value)) return [];

    return value.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as Record<string, unknown>;
      const id = typeof record.id === "string" ? record.id : "";
      const kind = typeof record.kind === "string" ? record.kind as NotificationKind : null;
      if (!id || !kind) return [];

      return [{
        id,
        kind,
        matchId: typeof record.matchId === "string" ? record.matchId : null,
        requestId: typeof record.requestId === "string" ? record.requestId : null,
        payload: record.payload && typeof record.payload === "object" && !Array.isArray(record.payload)
          ? record.payload as Record<string, unknown>
          : {},
        readAt: typeof record.readAt === "string" ? record.readAt : null,
        createdAt: typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString(),
      }];
    });
  }

  function normaliseTeamChallenges(value: unknown): TeamChallenge[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is TeamChallenge => Boolean(
      item && typeof item === "object"
      && typeof (item as TeamChallenge).id === "string"
      && typeof (item as TeamChallenge).challengerTeamId === "string"
      && typeof (item as TeamChallenge).challengedTeamId === "string",
    ));
  }

  async function loadTeamChallenges(currentUser: User | null) {
    if (!currentUser) {
      setTeamChallenges([]);
      setTeamChallengesLoading(false);
      return;
    }

    setTeamChallengesLoading(true);
    const { data, error } = await supabase.rpc("rpc_get_my_team_challenges", { p_limit: 100 });
    setTeamChallengesLoading(false);
    if (error) {
      setTeamChallengeError(error.message);
      return;
    }
    setTeamChallenges(normaliseTeamChallenges(data));
    setTeamChallengeError("");
  }

  async function loadNotifications(currentUser: User | null, syncReminders = true) {
    if (!currentUser) {
      setNotifications([]);
      setNotificationsLoading(false);
      setNotificationsUnavailable(false);
      return;
    }

    setNotificationsLoading(true);
    if (syncReminders) {
      await supabase.rpc("rpc_sync_my_match_reminders");
    }

    const { data, error } = await supabase.rpc("rpc_get_my_notifications", {
      p_limit: 40,
      p_before: null,
    });

    if (error) {
      // A production deployment can arrive ahead of its database migration.
      // Keep the header usable and retry next time the panel is opened.
      setNotificationsUnavailable(true);
      setNotificationsLoading(false);
      return;
    }

    setNotifications(normaliseNotifications(data));
    setNotificationsUnavailable(false);
    setNotificationsLoading(false);
  }

  async function markNotificationsRead(notificationIds: string[] | null = null) {
    if (!user || notificationsBusy) return;

    const unreadIds = notificationIds ?? notifications.filter((notification) => !notification.readAt).map((notification) => notification.id);
    if (!unreadIds.length) return;

    setNotificationsBusy(true);
    const { error } = await supabase.rpc("rpc_mark_notifications_read", {
      p_notification_ids: notificationIds ?? null,
    });
    setNotificationsBusy(false);

    if (error) {
      setNotificationsUnavailable(true);
      return;
    }

    const readAt = new Date().toISOString();
    const idsToMark = new Set(unreadIds);
    setNotifications((current) => current.map((notification) => (
      idsToMark.has(notification.id) ? { ...notification, readAt } : notification
    )));
  }

  function toggleNotifications() {
    if (!user) {
      openAuth("signin");
      notify(copy("Sign in to see notifications.", "အသိပေးချက်များကြည့်ရန် အကောင့်ဝင်ပါ။"));
      return;
    }

    const nextOpen = !notificationsOpen;
    setNotificationsOpen(nextOpen);
    if (nextOpen) void loadNotifications(user);
  }

  async function openNotification(notification: InAppNotification) {
    if (!notification.readAt) await markNotificationsRead([notification.id]);
    setNotificationsOpen(false);
    if (notification.matchId) router.push(`/matches/${notification.matchId}`);
    else if (notification.payload.scope === "challenge") {
      const challengedTeamId = typeof notification.payload.challengedTeamId === "string" ? notification.payload.challengedTeamId : "";
      setTeamChallengeHubView(managedTeamIds.has(challengedTeamId) ? "received" : "sent");
      setActiveTab("teams");
      await loadTeamChallenges(user);
      window.requestAnimationFrame(() => {
        const challengeId = typeof notification.payload.challengeId === "string" ? notification.payload.challengeId : "";
        document.getElementById(`team-challenge-${challengeId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
    else if (notification.payload.scope === "team") {
      setActiveTab("teams");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function notificationPayloadText(notification: InAppNotification, key: string, fallback: string) {
    const value = notification.payload[key];
    return typeof value === "string" && value.trim() ? value : fallback;
  }

  function formatNotificationDate(value: unknown) {
    if (typeof value !== "string") return copy("Time to be confirmed", "အချိန်ကို အတည်ပြုရန်လိုသည်");
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return copy("Time to be confirmed", "အချိန်ကို အတည်ပြုရန်လိုသည်");
    return new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Yangon",
    }).format(date);
  }

  function getNotificationCopy(notification: InAppNotification) {
    const matchTitle = notificationPayloadText(notification, "matchTitle", copy("your match", "သင့်ပွဲ"));
    const teamName = notificationPayloadText(notification, "teamName", copy("your team", "သင့်အသင်း"));
    const requesterName = notificationPayloadText(notification, "requesterName", copy("A player", "ကစားသမားတစ်ဦး"));
    const participantName = notificationPayloadText(notification, "participantName", copy("A participant", "ပါဝင်သူတစ်ဦး"));
    const requestType = notificationPayloadText(notification, "requestType", "player");
    const isTeam = requestType === "team";
    const isTeamMembership = notificationPayloadText(notification, "scope", "match") === "team";
    const challengerTeamName = notificationPayloadText(notification, "challengerTeamName", copy("A team", "အသင်းတစ်သင်း"));
    const challengedTeamName = notificationPayloadText(notification, "challengedTeamName", copy("your team", "သင့်အသင်း"));

    switch (notification.kind) {
      case "join_request":
        return {
          icon: "↗",
          label: isTeamMembership ? copy("TEAM JOIN REQUEST", "အသင်းဝင်ခွင့်တောင်းဆိုချက်") : copy("JOIN REQUEST", "ပွဲဝင်ခွင့်တောင်းဆိုချက်"),
          title: isTeamMembership
            ? copy(`${requesterName} wants to join ${teamName}`, `${requesterName} သည် ${teamName} အသင်းသို့ ဝင်လိုပါသည်`)
            : copy(`${requesterName} wants to join ${matchTitle}`, `${requesterName} သည် ${matchTitle} ပွဲတွင် ပါဝင်လိုသည်`),
          body: isTeamMembership
            ? copy("Review the team membership request.", "အသင်းဝင်ခွင့်တောင်းဆိုချက်ကို စစ်ဆေးပါ။")
            : isTeam
            ? copy("A team is waiting for your decision.", "အသင်းတစ်သင်းသည် သင့်ဆုံးဖြတ်ချက်ကို စောင့်နေသည်။")
            : copy("A player is waiting for your decision.", "ကစားသမားတစ်ဦးသည် သင့်ဆုံးဖြတ်ချက်ကို စောင့်နေသည်။"),
        };
      case "join_accepted":
        return {
          icon: "✓",
          label: isTeamMembership ? copy("TEAM REQUEST ACCEPTED", "အသင်းဝင်ခွင့် အတည်ပြုပြီး") : copy("REQUEST ACCEPTED", "တောင်းဆိုချက် အတည်ပြုပြီး"),
          title: isTeamMembership
            ? copy(`You joined ${teamName}`, `${teamName} အသင်းသို့ သင်ဝင်ရောက်ပြီးပါပြီ`)
            : copy(`You are confirmed for ${matchTitle}`, `${matchTitle} ပွဲအတွက် သင်အတည်ပြုပြီးပါပြီ`),
          body: isTeamMembership
            ? copy("You can now view the team roster.", "အသင်းလူစာရင်းကို ယခုကြည့်နိုင်ပါပြီ။")
            : notification.payload.promotedFromWaitingList
            ? copy("A space opened up and you were promoted from the waiting list.", "နေရာလွတ်သွားသောကြောင့် စောင့်ဆိုင်းစာရင်းမှ သင့်ကို အတည်ပြုလိုက်ပါပြီ။")
            : isTeam
              ? copy("Your team has been accepted.", "သင့်အသင်းကို အတည်ပြုလိုက်ပါပြီ။")
              : copy("Your player request has been accepted.", "သင့်ကစားသမားတောင်းဆိုချက်ကို အတည်ပြုလိုက်ပါပြီ။"),
        };
      case "join_rejected":
        return {
          icon: "×",
          label: isTeamMembership ? copy("TEAM REQUEST DECLINED", "အသင်းဝင်ခွင့် ငြင်းပယ်ပြီး") : copy("REQUEST DECLINED", "တောင်းဆိုချက် ငြင်းပယ်ပြီး"),
          title: isTeamMembership
            ? copy(`Your request to join ${teamName} was not accepted`, `${teamName} အသင်းဝင်ခွင့်တောင်းဆိုချက်ကို လက်မခံပါ`)
            : copy(`Your request for ${matchTitle} was not accepted`, `${matchTitle} ပွဲအတွက် သင့်တောင်းဆိုချက်ကို မအတည်ပြုပါ`),
          body: isTeamMembership
            ? copy("Try another active team nearby.", "အနီးအနားရှိ အခြားဖွင့်ထားသောအသင်းကို ရှာကြည့်ပါ။")
            : copy("Try another open match nearby.", "အနီးအနားရှိ အခြားဖွင့်ထားသောပွဲကို ရှာကြည့်ပါ။"),
        };
      case "join_waitlisted":
        return {
          icon: "…",
          label: copy("WAITING LIST", "စောင့်ဆိုင်းစာရင်း"),
          title: copy(`You are on the waiting list for ${matchTitle}`, `${matchTitle} ပွဲအတွက် စောင့်ဆိုင်းစာရင်းတွင် သင်ပါဝင်နေသည်`),
          body: copy("We will let you know if a space opens.", "နေရာလွတ်လာလျှင် သင့်ကို အသိပေးပါမည်။"),
        };
      case "participation_cancelled":
        return {
          icon: "!",
          label: copy("PARTICIPATION CANCELLED", "ပါဝင်မှု ပယ်ဖျက်ပြီး"),
          title: copy(`Your participation in ${matchTitle} was cancelled`, `${matchTitle} ပွဲအတွက် သင့်ပါဝင်မှုကို ပယ်ဖျက်လိုက်ပါပြီ`),
          body: copy("Check the match room for the latest details.", "နောက်ဆုံးအချက်အလက်များအတွက် ပွဲခန်းကို ကြည့်ပါ။"),
        };
      case "participant_cancelled":
        return {
          icon: "−",
          label: copy("PARTICIPANT CANCELLED", "ပါဝင်သူ ပယ်ဖျက်ပြီး"),
          title: copy(`${participantName} cancelled their spot in ${matchTitle}`, `${participantName} သည် ${matchTitle} ပွဲတွင် ၎င်း၏နေရာကို ပယ်ဖျက်လိုက်ပါပြီ`),
          body: notification.payload.wasConfirmed
            ? copy("A confirmed spot may now be available.", "အတည်ပြုထားသောနေရာတစ်ခု လွတ်လာနိုင်ပါသည်။")
            : copy("Their pending request has been withdrawn.", "၎င်း၏ စောင့်ဆိုင်းနေသောတောင်းဆိုချက်ကို ပြန်ရုပ်သိမ်းလိုက်ပါပြီ။"),
        };
      case "match_reminder":
        return {
          icon: "◷",
          label: copy("MATCH REMINDER", "ပွဲသတိပေးချက်"),
          title: copy(`${matchTitle} starts within 24 hours`, `${matchTitle} ပွဲသည် ၂၄ နာရီအတွင်း စတင်မည်`),
          body: `${formatNotificationDate(notification.payload.startsAt)} · ${notificationPayloadText(notification, "venue", copy("Venue to be confirmed", "ကွင်းအတည်ပြုရန်လိုသည်"))}`,
        };
      case "venue_changed":
        return {
          icon: "⌖",
          label: copy("VENUE UPDATED", "ကွင်းပြောင်းလဲပြီး"),
          title: copy(`The venue changed for ${matchTitle}`, `${matchTitle} ပွဲ၏ ကွင်းပြောင်းလဲပြီးပါပြီ`),
          body: `${notificationPayloadText(notification, "newVenue", copy("New venue", "ကွင်းအသစ်"))} · ${notificationPayloadText(notification, "newArea", copy("Township to be confirmed", "မြို့နယ်အတည်ပြုရန်လိုသည်"))}`,
        };
      case "schedule_changed":
        return {
          icon: "◷",
          label: copy("TIME UPDATED", "အချိန်ပြောင်းလဲပြီး"),
          title: copy(`The schedule changed for ${matchTitle}`, `${matchTitle} ပွဲ၏ အချိန်ပြောင်းလဲပြီးပါပြီ`),
          body: formatNotificationDate(notification.payload.newStartsAt),
        };
      case "match_cancelled":
        return {
          icon: "×",
          label: copy("MATCH CANCELLED", "ပွဲပယ်ဖျက်ပြီး"),
          title: copy(`${matchTitle} was cancelled`, `${matchTitle} ပွဲကို ပယ်ဖျက်လိုက်ပါပြီ`),
          body: copy("Please check Find Matches for another game.", "အခြားပွဲတစ်ပွဲအတွက် ပွဲရှာရန်စာမျက်နှာကို ကြည့်ပါ။"),
        };
      case "team_challenge_received":
        return {
          icon: "⚔",
          label: copy("TEAM CHALLENGE", "အသင်းစိန်ခေါ်မှု"),
          title: copy(`${challengerTeamName} challenged ${challengedTeamName}`, `${challengerTeamName} က ${challengedTeamName} ကို စိန်ခေါ်လိုက်သည်`),
          body: `${formatNotificationDate(notification.payload.startsAt)} · ${notificationPayloadText(notification, "venue", copy("Venue proposed", "ကွင်းအဆိုပြုထားသည်"))}`,
        };
      case "team_challenge_changed":
        return {
          icon: "↻",
          label: copy("CHALLENGE UPDATED", "စိန်ခေါ်မှု ပြင်ဆင်ပြီး"),
          title: copy(`${challengerTeamName} vs ${challengedTeamName} was revised`, `${challengerTeamName} နှင့် ${challengedTeamName} စိန်ခေါ်မှုကို ပြင်ဆင်ထားသည်`),
          body: copy("Review the latest proposal before responding.", "တုံ့ပြန်မီ နောက်ဆုံးအဆိုပြုချက်ကို စစ်ဆေးပါ။"),
        };
      case "team_challenge_accepted":
        return {
          icon: "✓",
          label: copy("CHALLENGE ACCEPTED", "စိန်ခေါ်မှု လက်ခံပြီး"),
          title: copy(`${challengerTeamName} vs ${challengedTeamName} is confirmed`, `${challengerTeamName} နှင့် ${challengedTeamName} ပွဲ အတည်ပြုပြီး`),
          body: copy("The Match Room is ready for both teams.", "အသင်းနှစ်သင်းအတွက် ပွဲခန်း အဆင်သင့်ဖြစ်ပါပြီ။"),
        };
      case "team_challenge_rejected":
        return {
          icon: "×",
          label: copy("CHALLENGE DECLINED", "စိန်ခေါ်မှု ငြင်းပယ်ပြီး"),
          title: copy(`${challengerTeamName} vs ${challengedTeamName} was declined`, `${challengerTeamName} နှင့် ${challengedTeamName} စိန်ခေါ်မှုကို ငြင်းပယ်လိုက်သည်`),
          body: copy("You can create a new proposal later.", "နောက်မှ အဆိုပြုချက်အသစ် ထပ်ပို့နိုင်သည်။"),
        };
      case "team_challenge_withdrawn":
        return {
          icon: "−",
          label: copy("CHALLENGE WITHDRAWN", "စိန်ခေါ်မှု ပြန်ရုပ်သိမ်းပြီး"),
          title: copy(`${challengerTeamName} vs ${challengedTeamName} was withdrawn`, `${challengerTeamName} နှင့် ${challengedTeamName} စိန်ခေါ်မှုကို ပြန်ရုပ်သိမ်းလိုက်သည်`),
          body: copy("This negotiation is now closed.", "ဤညှိနှိုင်းမှုကို ပိတ်လိုက်ပါပြီ။"),
        };
      case "match_result_proposed":
        return { icon: "#", label: copy("RESULT PROPOSED", "ရလဒ်အဆိုပြုထားသည်"), title: copy(`${matchTitle} needs your confirmation`, `${matchTitle} ပွဲရလဒ်ကို သင်အတည်ပြုရန်လိုသည်`), body: copy("Open the Match Room to agree or submit a different result.", "သဘောတူရန် သို့မဟုတ် အခြားရလဒ်တင်ရန် ပွဲခန်းကို ဖွင့်ပါ။") };
      case "match_result_disputed":
        return { icon: "!", label: copy("RESULT DISPUTED", "ရလဒ် မကိုက်ညီပါ"), title: copy(`${matchTitle} reports do not match`, `${matchTitle} ပွဲရလဒ်များ မကိုက်ညီပါ`), body: copy("Both teams can revise their report until the result agrees.", "ရလဒ်ကိုက်ညီသည်အထိ အသင်းနှစ်သင်းလုံး ပြင်ဆင်တင်နိုင်သည်။") };
      case "match_result_confirmed":
        return { icon: "✓", label: copy("RESULT CONFIRMED", "ရလဒ် အတည်ပြုပြီး"), title: copy(`${matchTitle} has an official result`, `${matchTitle} ပွဲတွင် အတည်ပြုရလဒ် ရရှိပြီ`), body: copy("Open the Match Room to review the score and post-match actions.", "ဂိုးရလဒ်နှင့် ပွဲပြီးနောက် လုပ်ဆောင်ချက်များကိုကြည့်ရန် ပွဲခန်းကို ဖွင့်ပါ။") };
      case "match_no_contest":
        return { icon: "—", label: copy("NO CONTEST", "ပွဲမဖြစ်ခဲ့"), title: copy(`${matchTitle} was confirmed as No contest`, `${matchTitle} ပွဲ မဖြစ်ခဲ့ကြောင်း အတည်ပြုပြီး`), body: copy("It remains in history but does not affect team records.", "မှတ်တမ်းတွင် ရှိနေမည်ဖြစ်သော်လည်း အသင်းနိုင်ရှုံးမှတ်တမ်းတွင် မတွက်ပါ။") };
      case "match_result_correction":
        return { icon: "↻", label: copy("RESULT CORRECTION", "ရလဒ် ပြင်ဆင်ချက်"), title: copy(`${matchTitle} has a correction proposal`, `${matchTitle} ပွဲရလဒ် ပြင်ဆင်ချက်ရှိသည်`), body: copy("The current official result remains until both teams agree.", "အသင်းနှစ်သင်း သဘောတူသည်အထိ လက်ရှိအတည်ပြုရလဒ်ကို ဆက်ထားမည်။") };
      case "match_result_corrected":
        return { icon: "✓", label: copy("RESULT CORRECTED", "ရလဒ် ပြင်ဆင်ပြီး"), title: copy(`${matchTitle} has a corrected official result`, `${matchTitle} ပွဲ၏ အတည်ပြုရလဒ်ကို ပြင်ဆင်ပြီး`), body: copy("The updated result is now shown in match history.", "ပြင်ဆင်ထားသောရလဒ်ကို ပွဲမှတ်တမ်းတွင် ယခုမြင်နိုင်သည်။") };
      case "mvp_voting_open":
        return { icon: "★", label: copy("MVP VOTING", "အကောင်းဆုံးကစားသမား မဲပေးခြင်း"), title: copy(`Vote for ${matchTitle}'s MVP`, `${matchTitle} ပွဲ၏ အကောင်းဆုံးကစားသမားကို မဲပေးပါ`), body: copy("Voting stays open for 48 hours. Vote totals remain hidden until it closes.", "မဲပေးချိန် ၄၈ နာရီ ဖွင့်ထားပြီး ပိတ်ချိန်အထိ မဲစုစုပေါင်းကို ဖျောက်ထားမည်။") };
      case "announcement":
      default:
        return {
          icon: "•",
          label: copy("MATCH ANNOUNCEMENT", "ပွဲကြေညာချက်"),
          title: copy(`New update for ${matchTitle}`, `${matchTitle} ပွဲအတွက် အချက်အလက်အသစ်`),
          body: notificationPayloadText(notification, "body", copy("Open the match room to read the update.", "အချက်အလက်ကိုဖတ်ရန် ပွဲခန်းကို ဖွင့်ပါ။")),
        };
    }
  }

  async function loadMatchRoomState(matchId: string) {
    setMatchRoomLoading(true);
    const { data, error } = await supabase.rpc("rpc_get_match_room_state", { p_match_id: matchId });
    setMatchRoomLoading(false);
    if (error || !data) {
      setMatchRoomState(null);
      return;
    }
    setMatchRoomState(data as MatchRoomState);
  }

  async function loadMyMatchHistory(currentUser: User | null) {
    if (!currentUser) {
      setMyMatchHistory([]);
      return;
    }
    setMyMatchHistoryLoading(true);
    const { data, error } = await supabase.rpc("rpc_get_my_match_history", { p_limit: 30, p_before: null });
    setMyMatchHistoryLoading(false);
    setMyMatchHistory(error || !Array.isArray(data) ? [] : data as MatchHistoryItem[]);
  }

  async function loadTeamMatchHistory(teamId: string | null) {
    if (!teamId) {
      setTeamMatchHistory([]);
      return;
    }
    setTeamMatchHistoryLoading(true);
    const { data, error } = await supabase.rpc("rpc_get_team_match_history", { p_team_id: teamId, p_limit: 20, p_before: null });
    setTeamMatchHistoryLoading(false);
    setTeamMatchHistory(error || !Array.isArray(data) ? [] : data as MatchHistoryItem[]);
  }

  async function loadAdminUsers(
    query = adminUserQuery,
    status = adminUserStatus,
    offset = 0,
    append = false,
  ) {
    setAdminUsersLoading(true);
    setAdminUsersError("");
    const { data, error } = await supabase.rpc("rpc_admin_search_users", {
      p_query: query.trim() || null,
      p_status: status,
      p_limit: 50,
      p_offset: offset,
    });
    setAdminUsersLoading(false);

    if (error || !data) {
      if (!append) setAdminUsers([]);
      setAdminUsersError(copy("Users could not be loaded.", "အသုံးပြုသူများကို ဖွင့်မရပါ။"));
      return;
    }

    const response = data as AdminUserSearchResponse;
    const normalizedItems = response.items.map((account) => ({ ...account, isAdmin: account.isAdmin === true }));
    setAdminUsers((current) => append ? [...current, ...normalizedItems] : normalizedItems);
    setAdminUsersTotal(response.total);
  }

  async function loadAdminUserHistory(userId: string) {
    if (selectedAdminUserId === userId) {
      setSelectedAdminUserId(null);
      setAdminUserHistory([]);
      setAdminTeams([]);
      setAdminTeamsTotal(0);
      setAdminMatches([]);
      setAdminMatchesTotal(0);
      setSelectedAdminEntity(null);
      setAdminEntityHistory([]);
      return;
    }

    setSelectedAdminUserId(userId);
    setAdminUserHistory([]);
    setAdminUserHistoryLoading(true);
    const { data, error } = await supabase.rpc("rpc_admin_get_user_history", {
      p_user_id: userId,
      p_limit: 50,
    });
    setAdminUserHistoryLoading(false);
    setAdminUserHistory(error || !Array.isArray(data) ? [] : data as AdminUserHistoryItem[]);
  }

  function searchAdminUsers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadAdminUsers(adminUserQuery, adminUserStatus, 0, false);
  }

  function filterAdminUsers(status: "all" | "active" | "suspended") {
    setAdminUserStatus(status);
    setSelectedAdminUserId(null);
    setAdminUserHistory([]);
    void loadAdminUsers(adminUserQuery, status, 0, false);
  }

  function openAdminUserAction(target: AdminUserSummary) {
    setAdminUserActionTarget(target);
    setAdminActionReason("");
    setAdminSuspensionDays("7");
    setAdminActionError("");
  }

  async function submitAdminUserAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adminUserActionTarget || !user) return;
    const reason = adminActionReason.trim();
    if (reason.length < 10) {
      setAdminActionError(copy("Write at least 10 characters explaining this action.", "အရေးယူရသည့်အကြောင်းကို အနည်းဆုံး စာလုံး ၁၀ လုံး ရေးပါ။"));
      return;
    }

    const action = adminUserActionTarget.status === "suspended" ? "reactivate" : "suspend";
    setAdminActionBusy(true);
    setAdminActionError("");
    const { error } = await supabase.rpc("rpc_admin_set_user_status", {
      p_user_id: adminUserActionTarget.id,
      p_action: action,
      p_reason: reason,
      p_suspension_days: action === "suspend" && adminSuspensionDays !== "indefinite"
        ? Number(adminSuspensionDays)
        : null,
    });
    setAdminActionBusy(false);

    if (error) {
      const message = error.message;
      setAdminActionError(message.includes("cannot_moderate_self")
        ? copy("You cannot change your own admin account.", "မိမိအက်ဒမင်အကောင့်ကို မိမိဘာသာ ပြောင်း၍မရပါ။")
        : message.includes("cannot_moderate_admin")
          ? copy("Admin accounts are protected from suspension.", "အက်ဒမင်အကောင့်များကို ဆိုင်းငံ့၍မရပါ။")
          : copy("The account status could not be changed.", "အကောင့်အခြေအနေကို ပြောင်း၍မရပါ။"));
      return;
    }

    const targetId = adminUserActionTarget.id;
    setAdminUserActionTarget(null);
    setAdminActionReason("");
    notify(action === "suspend"
      ? copy("Account suspended and added to the audit history.", "အကောင့်ဆိုင်းငံ့ပြီး မှတ်တမ်းတွင် သိမ်းထားပါပြီ။")
      : copy("Account reactivated and added to the audit history.", "အကောင့်ပြန်ဖွင့်ပြီး မှတ်တမ်းတွင် သိမ်းထားပါပြီ။"));
    const { data: refreshedOverview } = await supabase.rpc("rpc_get_admin_overview");
    if (refreshedOverview) setAdminOverview(refreshedOverview as AdminOverview);
    await loadAdminUsers(adminUserQuery, adminUserStatus, 0, false);
    if (selectedAdminUserId === targetId) {
      setSelectedAdminUserId(null);
      setAdminUserHistory([]);
    }
  }

  async function loadAdminTeams(query = adminTeamQuery, status = adminTeamStatus, offset = 0, append = false) {
    setAdminTeamsLoading(true);
    setAdminTeamsError("");
    const { data, error } = await supabase.rpc("rpc_admin_search_teams", {
      p_query: query.trim() || null,
      p_status: status,
      p_limit: 50,
      p_offset: offset,
    });
    setAdminTeamsLoading(false);
    if (error || !data) {
      if (!append) setAdminTeams([]);
      setAdminTeamsError(copy("Teams could not be loaded.", "အသင်းများကို ဖွင့်မရပါ။"));
      return;
    }
    const response = data as AdminEntitySearchResponse<AdminTeamSummary>;
    setAdminTeams((current) => append ? [...current, ...response.items] : response.items);
    setAdminTeamsTotal(response.total);
  }

  async function loadAdminMatches(query = adminMatchQuery, status = adminMatchStatus, offset = 0, append = false) {
    setAdminMatchesLoading(true);
    setAdminMatchesError("");
    const { data, error } = await supabase.rpc("rpc_admin_search_matches", {
      p_query: query.trim() || null,
      p_status: status,
      p_limit: 50,
      p_offset: offset,
    });
    setAdminMatchesLoading(false);
    if (error || !data) {
      if (!append) setAdminMatches([]);
      setAdminMatchesError(copy("Matches could not be loaded.", "ပွဲများကို ဖွင့်မရပါ။"));
      return;
    }
    const response = data as AdminEntitySearchResponse<AdminMatchSummary>;
    setAdminMatches((current) => append ? [...current, ...response.items] : response.items);
    setAdminMatchesTotal(response.total);
  }

  async function loadAdminVenues(query = adminVenueQuery, status = adminVenueStatus, offset = 0, append = false) {
    setAdminVenuesLoading(true);
    setAdminVenuesError("");
    const { data, error } = await supabase.rpc("rpc_admin_search_venues", {
      p_query: query.trim() || null, p_status: status, p_limit: 50, p_offset: offset,
    });
    setAdminVenuesLoading(false);
    if (error || !data) {
      if (!append) setAdminVenues([]);
      setAdminVenuesError(copy("Venues could not be loaded.", "ကွင်းများကို ဖွင့်မရပါ။"));
      return;
    }
    const response = data as AdminEntitySearchResponse<AdminVenueSummary>;
    setAdminVenues((current) => append ? [...current, ...response.items] : response.items);
    setAdminVenuesTotal(response.total);
  }

  async function loadAdminLocations(query = adminLocationQuery, status = adminLocationStatus, offset = 0, append = false) {
    setAdminLocationsLoading(true);
    setAdminLocationsError("");
    const { data, error } = await supabase.rpc("rpc_admin_search_locations", {
      p_query: query.trim() || null, p_status: status, p_limit: 50, p_offset: offset,
    });
    setAdminLocationsLoading(false);
    if (error || !data) {
      if (!append) setAdminLocations([]);
      setAdminLocationsError(copy("MIMU locations could not be loaded.", "MIMU တည်နေရာများကို ဖွင့်မရပါ။"));
      return;
    }
    const response = data as AdminEntitySearchResponse<AdminLocationSummary>;
    setAdminLocations((current) => append ? [...current, ...response.items] : response.items);
    setAdminLocationsTotal(response.total);
  }

  async function loadVerifiedVenues() {
    const { data } = await supabase
      .from("venues")
      .select("id,location_id,name,name_mm,address,address_mm,latitude,longitude,court_type,location:locations!venues_location_id_fkey(township,township_mm)")
      .order("name", { ascending: true });
    if (!data?.length) {
      setVenues(fallbackVenues);
      return;
    }
    setVenues(data.map((row) => {
      const locationValue = row.location as unknown;
      const location = Array.isArray(locationValue) ? locationValue[0] as { township?: string; township_mm?: string | null } | undefined : locationValue as { township?: string; township_mm?: string | null } | null;
      return {
        id: String(row.id), locationId: String(row.location_id), name: String(row.name), nameMm: row.name_mm ? String(row.name_mm) : null,
        area: String(location?.township ?? "Yangon"), address: String(row.address), addressMm: row.address_mm ? String(row.address_mm) : null,
        lat: Number(row.latitude), lng: Number(row.longitude),
        courtType: row.court_type === "outdoor" ? "outdoor" : "indoor",
      } satisfies Venue;
    }));
  }

  function openAdminManagementView(view: "users" | "teams" | "matches" | "venues" | "locations") {
    setAdminManagementView(view);
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    if (view === "users") void loadAdminUsers(adminUserQuery, adminUserStatus, 0, false);
    if (view === "teams") void loadAdminTeams(adminTeamQuery, adminTeamStatus, 0, false);
    if (view === "matches") void loadAdminMatches(adminMatchQuery, adminMatchStatus, 0, false);
    if (view === "venues") void loadAdminVenues(adminVenueQuery, adminVenueStatus, 0, false);
    if (view === "locations") void loadAdminLocations(adminLocationQuery, adminLocationStatus, 0, false);
  }

  function searchAdminTeams(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadAdminTeams(adminTeamQuery, adminTeamStatus, 0, false);
  }

  function searchAdminMatches(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadAdminMatches(adminMatchQuery, adminMatchStatus, 0, false);
  }

  function searchAdminVenues(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadAdminVenues(adminVenueQuery, adminVenueStatus, 0, false);
  }

  function searchAdminLocations(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadAdminLocations(adminLocationQuery, adminLocationStatus, 0, false);
  }

  function filterAdminTeams(status: "all" | "active" | "archived") {
    setAdminTeamStatus(status);
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    void loadAdminTeams(adminTeamQuery, status, 0, false);
  }

  function filterAdminMatches(status: "all" | "active" | "completed" | "disputed" | "cancelled") {
    setAdminMatchStatus(status);
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    void loadAdminMatches(adminMatchQuery, status, 0, false);
  }

  function filterAdminVenues(status: "all" | "active" | "archived") {
    setAdminVenueStatus(status);
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    void loadAdminVenues(adminVenueQuery, status, 0, false);
  }

  function filterAdminLocations(status: "all" | "active" | "inactive") {
    setAdminLocationStatus(status);
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    void loadAdminLocations(adminLocationQuery, status, 0, false);
  }

  async function loadAdminEntityHistory(type: "team" | "match" | "venue" | "location", id: string) {
    if (selectedAdminEntity?.type === type && selectedAdminEntity.id === id) {
      setSelectedAdminEntity(null);
      setAdminEntityHistory([]);
      return;
    }
    setSelectedAdminEntity({ type, id });
    setAdminEntityHistory([]);
    setAdminEntityHistoryLoading(true);
    const { data, error } = await supabase.rpc("rpc_admin_get_entity_history", {
      p_entity_type: type,
      p_entity_id: id,
      p_limit: 50,
    });
    setAdminEntityHistoryLoading(false);
    setAdminEntityHistory(error || !Array.isArray(data) ? [] : data as AdminEntityHistoryItem[]);
  }

  function openAdminTeamAction(entity: AdminTeamSummary) {
    setAdminEntityActionTarget({ type: "team", entity, action: entity.status === "archived" ? "restore" : "archive" });
    setAdminEntityReason("");
    setAdminEntityActionError("");
  }

  function openAdminMatchAction(entity: AdminMatchSummary) {
    setAdminEntityActionTarget({ type: "match", entity, action: "cancel" });
    setAdminEntityReason("");
    setAdminEntityActionError("");
  }

  function openAdminVenueAction(entity: AdminVenueSummary) {
    setAdminEntityActionTarget({ type: "venue", entity, action: entity.status === "archived" ? "restore" : "archive" });
    setAdminEntityReason("");
    setAdminEntityActionError("");
  }

  function openAdminLocationAction(entity: AdminLocationSummary) {
    setAdminEntityActionTarget({ type: "location", entity, action: entity.isActive ? "deactivate" : "restore" });
    setAdminEntityReason("");
    setAdminEntityActionError("");
  }

  function openAdminVenueEditor(entity?: AdminVenueSummary) {
    const fallbackLocation = locations.find((location) => location.region === "Yangon" && location.township === "Thingangyun") ?? locations[0];
    setAdminVenueForm(entity ? {
      id: entity.id, locationId: entity.locationId, name: entity.name, address: entity.address,
      latitude: String(entity.latitude), longitude: String(entity.longitude), courtType: entity.courtType,
      contactPhone: entity.contactPhone ?? "", mapsUrl: entity.mapsUrl ?? "", reason: "",
    } : { ...emptyAdminVenueForm, locationId: fallbackLocation?.id ?? "", latitude: fallbackLocation ? String(fallbackLocation.latitude) : "", longitude: fallbackLocation ? String(fallbackLocation.longitude) : "" });
    setAdminDataEditorError("");
    setAdminVenueEditorOpen(true);
  }

  function openAdminLocationEditor(entity: AdminLocationSummary) {
    setAdminLocationForm({
      id: entity.id, pcode: entity.pcode, region: entity.region, district: entity.district,
      township: entity.township, latitude: String(entity.latitude), longitude: String(entity.longitude),
      adminNote: entity.adminNote ?? "", reason: "",
    });
    setAdminDataEditorError("");
    setAdminLocationEditorOpen(true);
  }

  async function submitAdminVenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adminVenueForm.reason.trim().length < 10) {
      setAdminDataEditorError(copy("Write at least 10 characters explaining this change.", "ပြောင်းလဲရသည့်အကြောင်းကို အနည်းဆုံး စာလုံး ၁၀ လုံး ရေးပါ။"));
      return;
    }
    setAdminDataEditorBusy(true);
    setAdminDataEditorError("");
    const { error } = await supabase.rpc("rpc_admin_upsert_venue", {
      p_venue_id: adminVenueForm.id || null, p_location_id: adminVenueForm.locationId,
      p_name: adminVenueForm.name.trim(), p_address: adminVenueForm.address.trim(),
      p_latitude: Number(adminVenueForm.latitude), p_longitude: Number(adminVenueForm.longitude),
      p_court_type: adminVenueForm.courtType, p_contact_phone: adminVenueForm.contactPhone.trim() || null,
      p_maps_url: adminVenueForm.mapsUrl.trim() || null, p_reason: adminVenueForm.reason.trim(),
    });
    setAdminDataEditorBusy(false);
    if (error) {
      setAdminDataEditorError(error.message.includes("duplicate_active_venue")
        ? copy("An active venue with this name already exists in that township.", "ဤမြို့နယ်တွင် အမည်တူ လက်ရှိကွင်း ရှိပြီးသားဖြစ်သည်။")
        : copy("The venue could not be saved. Check every required field.", "ကွင်းကို မသိမ်းနိုင်ပါ။ လိုအပ်သောအချက်များကို စစ်ဆေးပါ။"));
      return;
    }
    setAdminVenueEditorOpen(false);
    await Promise.all([loadAdminVenues(adminVenueQuery, adminVenueStatus, 0, false), loadVerifiedVenues()]);
    notify(adminVenueForm.id ? copy("Venue updated and audited.", "ကွင်းအချက်အလက် ပြင်ပြီး မှတ်တမ်းတင်ထားပါပြီ။") : copy("Verified venue created and audited.", "အတည်ပြုကွင်း ဖန်တီးပြီး မှတ်တမ်းတင်ထားပါပြီ။"));
  }

  async function submitAdminLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adminLocationForm.reason.trim().length < 10) {
      setAdminDataEditorError(copy("Write at least 10 characters explaining this correction.", "ပြင်ဆင်ရသည့်အကြောင်းကို အနည်းဆုံး စာလုံး ၁၀ လုံး ရေးပါ။"));
      return;
    }
    setAdminDataEditorBusy(true);
    setAdminDataEditorError("");
    const { error } = await supabase.rpc("rpc_admin_update_location", {
      p_location_id: adminLocationForm.id, p_region: adminLocationForm.region.trim(),
      p_district: adminLocationForm.district.trim(), p_township: adminLocationForm.township.trim(),
      p_latitude: Number(adminLocationForm.latitude), p_longitude: Number(adminLocationForm.longitude),
      p_admin_note: adminLocationForm.adminNote.trim() || null, p_reason: adminLocationForm.reason.trim(),
    });
    setAdminDataEditorBusy(false);
    if (error) {
      setAdminDataEditorError(copy("The MIMU location correction could not be saved.", "MIMU တည်နေရာပြင်ဆင်မှုကို မသိမ်းနိုင်ပါ။"));
      return;
    }
    setAdminLocationEditorOpen(false);
    await Promise.all([loadAdminLocations(adminLocationQuery, adminLocationStatus, 0, false), loadVerifiedVenues()]);
    notify(copy("MIMU display metadata corrected; the PCode was preserved.", "MIMU ပြသအချက်အလက် ပြင်ပြီး PCode ကို မပြောင်းဘဲ ထားပါသည်။"));
  }

  async function submitAdminEntityAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adminEntityActionTarget || !user) return;
    const reason = adminEntityReason.trim();
    if (reason.length < 10) {
      setAdminEntityActionError(copy("Write at least 10 characters explaining this action.", "အရေးယူရသည့်အကြောင်းကို အနည်းဆုံး စာလုံး ၁၀ လုံး ရေးပါ။"));
      return;
    }

    setAdminEntityActionBusy(true);
    setAdminEntityActionError("");
    let error: { message: string } | null = null;
    if (adminEntityActionTarget.type === "team") {
      ({ error } = await supabase.rpc("rpc_admin_set_team_status", {
        p_team_id: adminEntityActionTarget.entity.id,
        p_action: adminEntityActionTarget.action,
        p_reason: reason,
      }));
    } else if (adminEntityActionTarget.type === "match") {
      ({ error } = await supabase.rpc("rpc_admin_cancel_match", {
        p_match_id: adminEntityActionTarget.entity.id,
        p_reason: reason,
      }));
    } else if (adminEntityActionTarget.type === "venue") {
      ({ error } = await supabase.rpc("rpc_admin_set_venue_status", {
        p_venue_id: adminEntityActionTarget.entity.id,
        p_action: adminEntityActionTarget.action,
        p_reason: reason,
      }));
    } else {
      ({ error } = await supabase.rpc("rpc_admin_set_location_status", {
        p_location_id: adminEntityActionTarget.entity.id,
        p_action: adminEntityActionTarget.action,
        p_reason: reason,
      }));
    }
    setAdminEntityActionBusy(false);

    if (error) {
      const message = error.message;
      setAdminEntityActionError(message.includes("team_has_active_matches")
        ? copy("Cancel this team's upcoming matches before archiving it.", "ဤအသင်းကို သိမ်းဆည်းမထားမီ လာမည့်ပွဲများကို အရင်ဖျက်သိမ်းပါ။")
        : message.includes("team_has_active_challenges")
          ? copy("Resolve or withdraw this team's active challenges first.", "ဤအသင်း၏ လက်ရှိစိန်ခေါ်မှုများကို အရင်ဖြေရှင်း သို့မဟုတ် ပြန်ရုပ်သိမ်းပါ။")
          : message.includes("match_not_moderatable")
            ? copy("Only open or scheduled matches can be cancelled.", "ဖွင့်ထား သို့မဟုတ် စီစဉ်ထားသောပွဲများကိုသာ ဖျက်သိမ်းနိုင်ပါသည်။")
            : message.includes("location_has_dependencies")
              ? copy("This township is still used by a profile, team, match, challenge, or active venue.", "ဤမြို့နယ်ကို ကိုယ်ရေးအချက်အလက်၊ အသင်း၊ ပွဲ၊ စိန်ခေါ်မှု သို့မဟုတ် လက်ရှိကွင်းက အသုံးပြုနေဆဲဖြစ်သည်။")
              : message.includes("duplicate_active_venue")
                ? copy("An active venue with this name already exists in the township.", "ဤမြို့နယ်တွင် အမည်တူ လက်ရှိကွင်း ရှိပြီးသားဖြစ်သည်။")
            : copy("The moderation action could not be saved.", "စီမံအရေးယူမှုကို မသိမ်းနိုင်ပါ။"));
      return;
    }

    const target = adminEntityActionTarget;
    setAdminEntityActionTarget(null);
    setAdminEntityReason("");
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    const { data: refreshedOverview } = await supabase.rpc("rpc_get_admin_overview");
    if (refreshedOverview) setAdminOverview(refreshedOverview as AdminOverview);
    if (target.type === "team") {
      await loadAdminTeams(adminTeamQuery, adminTeamStatus, 0, false);
      notify(target.action === "archive"
        ? copy("Team archived and added to the audit history.", "အသင်းကို သိမ်းဆည်းထားပြီး မှတ်တမ်းတွင် ထည့်ထားပါပြီ။")
        : copy("Team restored and added to the audit history.", "အသင်းကို ပြန်ဖွင့်ပြီး မှတ်တမ်းတွင် ထည့်ထားပါပြီ။"));
    } else if (target.type === "match") {
      setMatches((current) => current.filter((match) => match.id !== target.entity.id));
      await loadAdminMatches(adminMatchQuery, adminMatchStatus, 0, false);
      notify(copy("Match cancelled, participants notified, and the action audited.", "ပွဲဖျက်သိမ်းပြီး ပါဝင်သူများကို အသိပေးကာ မှတ်တမ်းတင်ထားပါပြီ။"));
    } else if (target.type === "venue") {
      await Promise.all([loadAdminVenues(adminVenueQuery, adminVenueStatus, 0, false), loadVerifiedVenues()]);
      notify(target.action === "archive" ? copy("Venue archived and audited.", "ကွင်းကို သိမ်းဆည်းပြီး မှတ်တမ်းတင်ထားပါပြီ။") : copy("Venue restored and audited.", "ကွင်းကို ပြန်ဖွင့်ပြီး မှတ်တမ်းတင်ထားပါပြီ။"));
    } else {
      await loadAdminLocations(adminLocationQuery, adminLocationStatus, 0, false);
      notify(target.action === "deactivate" ? copy("Unused MIMU location deactivated and audited.", "အသုံးမပြုသော MIMU တည်နေရာကို ပိတ်ပြီး မှတ်တမ်းတင်ထားပါပြီ။") : copy("MIMU location restored and audited.", "MIMU တည်နေရာကို ပြန်ဖွင့်ပြီး မှတ်တမ်းတင်ထားပါပြီ။"));
    }
  }

  function renderAdminEntityHistory(type: "team" | "match" | "venue" | "location", id: string) {
    if (selectedAdminEntity?.type !== type || selectedAdminEntity.id !== id) return null;
    return <div className="admin-audit-history admin-entity-history">
      <div className="admin-audit-heading"><span>{copy("APPEND-ONLY AUDIT HISTORY", "ပြင်ဖျက်မရသော အရေးယူမှုမှတ်တမ်း")}</span><b>{adminEntityHistory.length}</b></div>
      {adminEntityHistoryLoading ? <p>{copy("Loading history…", "မှတ်တမ်း ဖွင့်နေသည်…")}</p> : adminEntityHistory.length === 0 ? <p>{copy("No admin actions recorded for this item.", "ဤအရာအတွက် အက်ဒမင်အရေးယူမှုမှတ်တမ်း မရှိပါ။")}</p> : <div>{adminEntityHistory.map((history) => <article key={history.id}>
        <span className={`admin-audit-action ${history.action}`}>{history.action === "archive_team" ? copy("TEAM ARCHIVED", "အသင်း သိမ်းဆည်း") : history.action === "restore_team" ? copy("TEAM RESTORED", "အသင်း ပြန်ဖွင့်") : history.action === "cancel_match" ? copy("MATCH CANCELLED", "ပွဲ ဖျက်သိမ်း") : history.action === "create_venue" ? copy("VENUE CREATED", "ကွင်း ဖန်တီး") : history.action === "update_venue" ? copy("VENUE UPDATED", "ကွင်း ပြင်ဆင်") : history.action === "archive_venue" ? copy("VENUE ARCHIVED", "ကွင်း သိမ်းဆည်း") : history.action === "restore_venue" ? copy("VENUE RESTORED", "ကွင်း ပြန်ဖွင့်") : history.action === "update_location" ? copy("LOCATION CORRECTED", "တည်နေရာ ပြင်ဆင်") : history.action === "deactivate_location" ? copy("LOCATION DEACTIVATED", "တည်နေရာ ပိတ်") : copy("LOCATION RESTORED", "တည်နေရာ ပြန်ဖွင့်")}</span>
        <div><b>{history.reason}</b><small>{history.previousStatus.toUpperCase()} → {history.nextStatus.toUpperCase()} · {history.moderatorName} · {new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(new Date(history.createdAt))}</small></div>
      </article>)}</div>}
    </div>;
  }

  async function loadAdminOverview(currentUser: User | null, showLoading = false) {
    const appMetadata = currentUser?.app_metadata;
    const hasAdminClaim = appMetadata?.is_admin === true
      || appMetadata?.is_admin === "true"
      || appMetadata?.role === "admin";

    if (!currentUser || !hasAdminClaim) {
      setAdminOverview(null);
      setAdminOverviewLoading(false);
      setAdminOverviewError("");
      setAdminUsers([]);
      setAdminUsersTotal(0);
      setAdminTeams([]);
      setAdminTeamsTotal(0);
      setAdminMatches([]);
      setAdminMatchesTotal(0);
      setAdminVenues([]);
      setAdminVenuesTotal(0);
      setAdminLocations([]);
      setAdminLocationsTotal(0);
      setSelectedAdminUserId(null);
      setAdminUserHistory([]);
      return;
    }

    if (showLoading) setAdminOverviewLoading(true);
    const { data, error } = await supabase.rpc("rpc_get_admin_overview");
    setAdminOverviewLoading(false);

    if (error || !data) {
      const accessDenied = error?.message?.includes("admin_required");
      if (accessDenied || !showLoading) setAdminOverview(null);
      setAdminOverviewError(accessDenied ? "" : copy("Could not load the admin overview.", "အက်ဒမင် အခြေအနေကို ဖွင့်မရပါ။"));
      return;
    }

    setAdminOverview(data as AdminOverview);
    setAdminOverviewError("");
    void loadAdminUsers(adminUserQuery, adminUserStatus, 0, false);
  }

  useEffect(() => {
    let mounted = true;
    setMatchesLoading(true);

    async function loadLocations() {
      const { data } = await supabase
        .from("locations")
        .select("id,region,region_mm,district,district_mm,township,township_mm,pcode,latitude,longitude")
        .eq("is_active", true)
        .order("region", { ascending: true })
        .order("district", { ascending: true })
        .order("township", { ascending: true });

      if (!mounted || !data) return;
      setLocations(data.map((location) => ({
        id: String(location.id),
        region: String(location.region),
        regionMm: location.region_mm ? String(location.region_mm) : null,
        district: String(location.district),
        districtMm: location.district_mm ? String(location.district_mm) : null,
        township: String(location.township),
        townshipMm: location.township_mm ? String(location.township_mm) : null,
        pcode: String(location.pcode),
        latitude: location.latitude == null ? null : Number(location.latitude),
        longitude: location.longitude == null ? null : Number(location.longitude),
      })));
    }

    supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return;
      setUser(data.user);
      loadProfile(data.user, false);
      loadSavedMatches(data.user);
      loadTeams(data.user);
      loadIncomingCaptainTransfers(data.user);
      loadTeamChallenges(data.user);
      loadNotifications(data.user);
      loadMyMatchHistory(data.user);
      loadAdminOverview(data.user);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      loadProfile(nextUser, Boolean(nextUser));
      loadSavedMatches(nextUser);
      loadTeams(nextUser);
      loadIncomingCaptainTransfers(nextUser);
      loadTeamChallenges(nextUser);
      loadNotifications(nextUser);
      loadMyMatchHistory(nextUser);
      loadAdminOverview(nextUser);
    });

    async function loadMatches() {
      const { data, error } = await supabase
        .from("matches")
        .select("id,home_team_id,away_team_id,location_id,status,visibility,title,venue,starts_at,area,format,level,open_player_slots,open_team_slots,cost_amount,cost_unit,duration_minutes,court_type,home_team:teams!matches_home_team_id_fkey(name),away_team:teams!matches_away_team_id_fkey(name),match_location:locations!matches_location_id_fkey(latitude,longitude)")
        .in("status", ["open", "scheduled"])
        .gte("starts_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(60);

      if (!mounted) return;

      if (error || !data?.length) {
        setMatches(starterMatches);
        const sharedMatchId = new URLSearchParams(window.location.search).get("match");
        const sharedMatch = starterMatches.find((match) => match.id === sharedMatchId);
        if (sharedMatch) {
          setSelectedMatch(sharedMatch);
          setSelectedVenueId(sharedMatch.venueId);
        }
        setMatchesLoading(false);
        return;
      }

      const remoteMatches: Match[] = data.map((row, index) => {
        const teamValue = row.home_team as unknown;
        const team = Array.isArray(teamValue)
          ? (teamValue[0] as { name?: string } | undefined)
          : (teamValue as { name?: string } | null);
        const awayTeamValue = row.away_team as unknown;
        const awayTeam = Array.isArray(awayTeamValue)
          ? (awayTeamValue[0] as { name?: string } | undefined)
          : (awayTeamValue as { name?: string } | null);
        const locationValue = row.match_location as unknown;
        const matchLocation = Array.isArray(locationValue)
          ? (locationValue[0] as { latitude?: number | string | null; longitude?: number | string | null } | undefined)
          : (locationValue as { latitude?: number | string | null; longitude?: number | string | null } | null);
        const startsAt = new Date(String(row.starts_at));
        const date = new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
          weekday: "short",
          month: "short",
          day: "numeric",
          timeZone: "Asia/Yangon",
        }).format(startsAt);
        const time = new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: "Asia/Yangon",
        }).format(startsAt);
        const normalizedArea = String(row.area ?? "Thingangyun");
        const mappedVenue = venues.find((venue) => venue.name.toLowerCase() === String(row.venue).trim().toLowerCase())
          ?? venues.find((venue) => venue.area === normalizedArea)
          ?? venues[0];
        const venueId = mappedVenue.id;
        const teamName = team?.name ?? (language === "MM" ? "ဒေသခံအသင်း" : "Local team");
        const playerSlots = Number(row.open_player_slots ?? 0);
        const teamSlots = Number(row.open_team_slots ?? 0);
        const need = [
          playerSlots > 0 ? `${playerSlots} ${playerSlots === 1 ? "player" : "players"} needed` : "",
          teamSlots > 0 ? `${teamSlots} ${teamSlots === 1 ? "team" : "teams"} needed` : "",
        ].filter(Boolean).join(" · ") || "Opponent needed";
        const costAmount = Number(row.cost_amount ?? 0);
        const costUnit = row.cost_unit === "per_team" ? "team" : "player";
        const fee = row.cost_unit === "free" || costAmount === 0
          ? "Free"
          : `${new Intl.NumberFormat("en-US").format(costAmount)} MMK / ${costUnit}`;
        const duration = Number(row.duration_minutes ?? 90);
        const court = row.court_type === "outdoor" ? "Outdoor" : "Indoor";

        return {
          id: String(row.id),
          homeTeamId: typeof row.home_team_id === "string" ? row.home_team_id : null,
          awayTeamId: typeof row.away_team_id === "string" ? row.away_team_id : null,
          visibility: row.visibility === "teams" ? "teams" : "public",
          venueId,
          locationId: typeof row.location_id === "string" ? row.location_id : mappedVenue.locationId ?? null,
          venue: String(row.venue),
          area: normalizedArea,
          latitude: Number(matchLocation?.latitude ?? mappedVenue.lat),
          longitude: Number(matchLocation?.longitude ?? mappedVenue.lng),
          startsAt: String(row.starts_at),
          date,
          time,
          title: String(row.title ?? (language === "MM" ? `${teamName} ပြိုင်ဘက်ဖိတ်ခေါ်ပွဲ` : `${teamName} Open Challenge`)),
          need,
          level: String(row.level ?? "Balanced"),
          fee,
          format: `${row.format} · ${duration} min · ${court}`,
          organizer: teamName,
          teamNames: Array.from(new Set([teamName, awayTeam?.name].filter((name): name is string => Boolean(name)))),
          openPlayerSlots: playerSlots,
          openTeamSlots: teamSlots,
          costAmount,
          costUnit: row.cost_unit === "per_team" ? "per_team" : row.cost_unit === "free" ? "free" : "per_player",
          accent: index % 3 === 0 ? "lime" : index % 3 === 1 ? "orange" : "blue",
        };
      });

      setMatches(remoteMatches);
      const sharedMatchId = new URLSearchParams(window.location.search).get("match");
      const sharedMatch = remoteMatches.find((match) => match.id === sharedMatchId);
      if (sharedMatch) {
        setSelectedMatch(sharedMatch);
        setSelectedVenueId(sharedMatch.venueId);
      }
      setMatchesLoading(false);
    }

    loadLocations();
    void loadVerifiedVenues();
    loadMatches();
    const handleMatchesChanged = () => {
      setMatchesLoading(true);
      void loadMatches();
      void loadMyMatchHistory(user);
      void loadTeamMatchHistory(selectedTeamId);
    };
    window.addEventListener("ko-kyaw-gyi-matches-changed", handleMatchesChanged);
    return () => {
      mounted = false;
      window.removeEventListener("ko-kyaw-gyi-matches-changed", handleMatchesChanged);
      authListener.subscription.unsubscribe();
    };
    // This bootstraps auth and remote subscriptions once per client/language instance;
    // adding loader identities here would recreate the subscription on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, supabase]);

  useEffect(() => {
    if (!selectedMatch) {
      setMatchRoomState(null);
      return;
    }
    loadMatchRoomState(selectedMatch.id);
    // The room reloads only when its identity or viewer changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMatch?.id, user?.id]);

  useEffect(() => {
    const openDialog = Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop [role="dialog"]')).at(-1);
    if (!openDialog) return;
    const dialog = openDialog;

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.tabIndex = -1;

    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => element.getAttribute("aria-hidden") !== "true" && element.offsetParent !== null);

    const focusFrame = window.requestAnimationFrame(() => {
      (dialog.querySelector<HTMLElement>(".modal-close:not([disabled])") ?? getFocusable()[0] ?? dialog).focus();
    });

    function handleDialogKeydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        const closeButton = dialog.querySelector<HTMLButtonElement>(".modal-close:not([disabled])");
        if (closeButton) {
          event.preventDefault();
          closeButton.click();
        }
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleDialogKeydown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleDialogKeydown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [
    adminEntityActionTarget,
    adminLocationEditorOpen,
    adminUserActionTarget,
    adminVenueEditorOpen,
    authOpen,
    createOpen,
    joinMatch,
    profileOpen,
    selectedMatch,
    teamChallengeModalOpen,
    teamModalOpen,
  ]);

  useEffect(() => {
    void loadTeamMatchHistory(selectedTeamId);
    // The loader is intentionally refreshed only when the viewed team changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTeamId]);

  useEffect(() => {
    if (!locations.length || profileForm.location_id) return;
    const defaultLocation = locations.find((location) => location.region === "Yangon" && location.township === "Thingangyun") ?? locations[0];
    setProfileForm((current) => ({
      ...current,
      location_id: defaultLocation.id,
      region: defaultLocation.region,
      district: defaultLocation.district,
      area: defaultLocation.township,
    }));
  }, [locations, profileForm.location_id]);

  const selectedVenue = venues.find((venue) => venue.id === selectedVenueId) ?? venues[0];
  const matchSearchFacets = useMemo(() => {
    const facets = new Map<string, MatchSearchFacet>();
    const addFacet = (matchId: string, facet: Omit<MatchSearchFacet, "matchIds">) => {
      const current = facets.get(facet.id);
      if (current) {
        current.matchIds = Array.from(new Set([...current.matchIds, matchId]));
        current.searchValues = Array.from(new Set([...current.searchValues, ...facet.searchValues].filter(Boolean)));
        return;
      }
      facets.set(facet.id, { ...facet, matchIds: [matchId], searchValues: Array.from(new Set(facet.searchValues.filter(Boolean))) });
    };
    const aliasesFor = (value: string) => {
      const aliases: Record<string, string[]> = {
        Thingangyun: ["Thingan Gyun", "Thingangyun Township", "သင်္ဃန်းကျွန်း"],
        "Thuwunna Futsal Arena": ["Thuwana", "Thuwunna", "သုဝဏ္ဏ", "သုဝဏ္ဏ ဖူဆယ်ကွင်း"],
        Hlaing: ["Hline", "လှိုင်"],
        Sanchaung: ["San Chaung", "စမ်းချောင်း"],
        "Players needed": ["player needed", "open player slots", "ကစားသမားလိုအပ်"],
        "Opponent needed": ["team needed", "open team slot", "ပြိုင်ဘက်အသင်းလိုအပ်"],
      };
      return aliases[value] ?? [];
    };

    matches.filter((match) => match.visibility === "public").forEach((match) => {
      const venue = venues.find((item) => item.id === match.venueId)
        ?? venues.find((item) => item.name.toLocaleLowerCase() === match.venue.toLocaleLowerCase());
      const location = locations.find((item) => item.id === match.locationId)
        ?? locations.find((item) => item.id === venue?.locationId)
        ?? locations.find((item) => item.township.toLocaleLowerCase() === match.area.toLocaleLowerCase());
      const townshipEn = location?.township ?? match.area;
      const townshipMm = location?.townshipMm ?? myanmarCopy[townshipEn] ?? null;

      addFacet(match.id, {
        id: `township:${location?.id ?? townshipEn}`,
        category: "township",
        labelEn: townshipEn,
        labelMm: townshipMm,
        metaEn: location ? [location.district, location.region].filter(Boolean).join(" · ") : "Township",
        metaMm: location ? [location.districtMm, location.regionMm].filter(Boolean).join(" · ") : "မြို့နယ်",
        searchValues: [
          townshipEn, townshipMm ?? "", location?.district ?? "", location?.districtMm ?? "",
          location?.region ?? "", location?.regionMm ?? "", location?.pcode ?? "", ...aliasesFor(townshipEn),
        ],
      });

      const venueEn = venue?.name ?? match.venue;
      const venueMm = venue?.nameMm ?? myanmarCopy[venueEn] ?? null;
      addFacet(match.id, {
        id: `venue:${venue?.id ?? venueEn}`,
        category: "venue",
        labelEn: venueEn,
        labelMm: venueMm,
        metaEn: venue?.address ?? townshipEn,
        metaMm: venue?.addressMm ?? townshipMm ?? "",
        searchValues: [venueEn, venueMm ?? "", venue?.address ?? "", venue?.addressMm ?? "", match.venue, ...aliasesFor(venueEn)],
      });

      const searchableTeamNames = match.teamNames?.filter(Boolean) ?? [];
      searchableTeamNames.forEach((teamName) => addFacet(match.id, {
        id: `team:${teamName.toLocaleLowerCase()}`,
        category: "team",
        labelEn: teamName,
        labelMm: myanmarCopy[teamName] ?? null,
        metaEn: `Team · ${townshipEn}`,
        metaMm: `အသင်း · ${townshipMm ?? townshipEn}`,
        searchValues: [teamName, myanmarCopy[teamName] ?? "", match.organizer],
      }));
      if (match.organizer && !searchableTeamNames.some((teamName) => normalizeSearchValue(teamName) === normalizeSearchValue(match.organizer))) {
        addFacet(match.id, {
          id: `organizer:${match.organizer.toLocaleLowerCase()}`,
          category: "team",
          labelEn: match.organizer,
          labelMm: myanmarCopy[match.organizer] ?? null,
          metaEn: `Organizer · ${townshipEn}`,
          metaMm: `စီစဉ်သူ · ${townshipMm ?? townshipEn}`,
          searchValues: [match.organizer, myanmarCopy[match.organizer] ?? ""],
        });
      }

      addFacet(match.id, {
        id: `match:${match.id}`,
        category: "match",
        labelEn: match.title,
        labelMm: myanmarCopy[match.title] ?? null,
        metaEn: `${venueEn} · ${match.time}`,
        metaMm: `${venueMm ?? venueEn} · ${match.time}`,
        searchValues: [match.title, myanmarCopy[match.title] ?? ""],
      });

      const formatLabel = match.format.split("·")[0]?.trim() || match.format;
      addFacet(match.id, {
        id: `detail:format:${formatLabel.toLocaleLowerCase()}`,
        category: "detail",
        labelEn: formatLabel,
        labelMm: myanmarCopy[formatLabel] ?? formatLabel,
        metaEn: "Match format",
        metaMm: "ပွဲပုံစံ",
        searchValues: [match.format, formatLabel, myanmarCopy[match.format] ?? "", myanmarCopy[formatLabel] ?? ""],
      });
      const levelLabel = matchLevelForFilter(match.level);
      addFacet(match.id, {
        id: `detail:level:${levelLabel.toLocaleLowerCase()}`,
        category: "detail",
        labelEn: levelLabel,
        labelMm: myanmarCopy[levelLabel] ?? null,
        metaEn: "Skill level",
        metaMm: "ကစားမှုအဆင့်",
        searchValues: [match.level, levelLabel, myanmarCopy[match.level] ?? "", myanmarCopy[levelLabel] ?? ""],
      });
      if (match.openPlayerSlots > 0) addFacet(match.id, {
        id: "detail:players-needed",
        category: "detail",
        labelEn: "Players needed",
        labelMm: myanmarCopy["Players needed"],
        metaEn: "Open player slots",
        metaMm: "ကစားသမားနေရာလွတ်",
        searchValues: ["Players needed", myanmarCopy["Players needed"], match.need, ...aliasesFor("Players needed")],
      });
      if (match.openTeamSlots > 0) addFacet(match.id, {
        id: "detail:opponent-needed",
        category: "detail",
        labelEn: "Opponent needed",
        labelMm: myanmarCopy["Opponent needed"],
        metaEn: "Open team slot",
        metaMm: "ပြိုင်ဘက်အသင်းနေရာလွတ်",
        searchValues: ["Opponent needed", myanmarCopy["Opponent needed"], match.need, ...aliasesFor("Opponent needed")],
      });
    });

    return Array.from(facets.values());
  }, [locations, matches, venues]);
  const rankedMatchSuggestions = useMemo(() => {
    const limits: Record<MatchSearchCategory, number> = { township: 2, venue: 2, team: 2, match: 2, detail: 2 };
    const counts: Record<MatchSearchCategory, number> = { township: 0, venue: 0, team: 0, match: 0, detail: 0 };
    const order: Record<MatchSearchCategory, number> = { township: 0, venue: 1, team: 2, match: 3, detail: 4 };
    return matchSearchFacets
      .map((facet) => rankMatchSearchFacet(facet, matchSearch))
      .filter((facet): facet is NonNullable<typeof facet> => Boolean(facet))
      .sort((left, right) => order[left.category] - order[right.category] || right.score - left.score || left.labelEn.localeCompare(right.labelEn))
      .filter((facet) => {
        if (counts[facet.category] >= limits[facet.category]) return false;
        counts[facet.category] += 1;
        return true;
      })
      .slice(0, 10);
  }, [matchSearch, matchSearchFacets]);
  const matchSearchScores = useMemo(() => {
    const scores = new Map<string, number>();
    matchSearchFacets.forEach((facet) => {
      const ranked = rankMatchSearchFacet(facet, matchSearch);
      if (!ranked) return;
      facet.matchIds.forEach((matchId) => scores.set(matchId, Math.max(scores.get(matchId) ?? 0, ranked.score)));
    });
    return scores;
  }, [matchSearch, matchSearchFacets]);
  const filteredMatches = useMemo(
    () => {
      const hasQuery = Boolean(matchSearch.trim());
      return matches.map((match) => ({ match, searchScore: matchSearchScores.get(match.id) ?? 0 })).filter(({ match, searchScore }) => {
        if (match.visibility !== "public") return false;
        const matchesSearch = !hasQuery || searchScore > 0;
        const matchesLevel = level === "All levels" || matchLevelForFilter(match.level) === level;
        const matchesCost = costFilter === "any"
          || (costFilter === "free" && (match.costUnit === "free" || match.costAmount === 0))
          || (costFilter === "under_10000" && match.costAmount > 0 && match.costAmount < 10000)
          || (costFilter === "under_20000" && match.costAmount > 0 && match.costAmount < 20000);
        const matchesSlots = slotFilter === "any"
          || (slotFilter === "players" && match.openPlayerSlots > 0)
          || (slotFilter === "teams" && match.openTeamSlots > 0)
          || (slotFilter === "either" && (match.openPlayerSlots > 0 || match.openTeamSlots > 0));
        return matchesSearch && matchesLevel && matchesCost && matchesSlots && matchesDateFilter(match.startsAt, dateFilter);
      }).sort((left, right) => hasQuery
        ? right.searchScore - left.searchScore || new Date(left.match.startsAt).getTime() - new Date(right.match.startsAt).getTime()
        : new Date(left.match.startsAt).getTime() - new Date(right.match.startsAt).getTime())
        .map(({ match }) => match);
    },
    [costFilter, dateFilter, level, matchSearch, matches, matchSearchScores, slotFilter],
  );
  const mapMatches = useMemo(
    () => filteredMatches.filter((match) => Number.isFinite(match.latitude) && Number.isFinite(match.longitude)),
    [filteredMatches],
  );
  const focusedMapMatch = mapMatches.find((match) => match.id === selectedMapMatchId) ?? mapMatches[0] ?? null;
  const regionOptions = useMemo(() => Array.from(new Set(locations.map((location) => location.region))), [locations]);
  const districtOptions = useMemo(
    () => Array.from(new Set(locations.filter((location) => location.region === profileForm.region).map((location) => location.district))),
    [locations, profileForm.region],
  );
  const profileTownshipOptions = useMemo(
    () => locations.filter((location) => location.region === profileForm.region && location.district === profileForm.district),
    [locations, profileForm.region, profileForm.district],
  );
  const selectedProfileLocation = useMemo(
    () => locations.find((location) => location.id === profile?.location_id) ?? locations.find((location) => location.township === profile?.area),
    [locations, profile],
  );
  const selectedTeam = useMemo(() => teams.find((team) => team.id === selectedTeamId) ?? null, [teams, selectedTeamId]);
  const selectedTeamRole = selectedTeam ? teamMemberships[selectedTeam.id] : undefined;
  const isSelectedTeamCaptain = Boolean(selectedTeam && selectedTeam.captain_id === user?.id && selectedTeamRole === "captain");
  const canManageSelectedTeam = selectedTeamRole === "captain" || selectedTeamRole === "co_captain";
  const selectedTeamLocation = useMemo(
    () => locations.find((location) => location.id === selectedTeam?.location_id) ?? null,
    [locations, selectedTeam],
  );
  const teamDistrictOptions = useMemo(
    () => Array.from(new Set(locations.filter((location) => location.region === teamForm.region).map((location) => location.district))),
    [locations, teamForm.region],
  );
  const teamTownshipOptions = useMemo(
    () => locations.filter((location) => location.region === teamForm.region && location.district === teamForm.district),
    [locations, teamForm.region, teamForm.district],
  );
  const managedTeams = useMemo(
    () => teams.filter((team) => teamMemberships[team.id] === "captain" || teamMemberships[team.id] === "co_captain"),
    [teams, teamMemberships],
  );
  const managedTeamIds = useMemo(() => new Set(managedTeams.map((team) => team.id)), [managedTeams]);
  const myMatches = useMemo(
    () => matches.filter((match) => Boolean(
      (match.homeTeamId && teamMemberships[match.homeTeamId])
      || (match.awayTeamId && teamMemberships[match.awayTeamId]),
    )),
    [matches, teamMemberships],
  );
  const visibleTeamChallenges = useMemo(
    () => teamChallenges.filter((challenge) => teamChallengeHubView === "received" ? challenge.managedChallenged : challenge.managedChallenger),
    [teamChallengeHubView, teamChallenges],
  );
  const challengeDistrictOptions = useMemo(
    () => Array.from(new Set(locations.filter((location) => location.region === teamChallengeForm.region).map((location) => location.district))),
    [locations, teamChallengeForm.region],
  );
  const challengeTownshipOptions = useMemo(
    () => locations.filter((location) => location.region === teamChallengeForm.region && location.district === teamChallengeForm.district),
    [locations, teamChallengeForm.district, teamChallengeForm.region],
  );
  const matchDistrictOptions = useMemo(
    () => Array.from(new Set(locations.filter((location) => location.region === matchForm.region).map((location) => location.district))),
    [locations, matchForm.region],
  );
  const matchTownshipOptions = useMemo(
    () => locations.filter((location) => location.region === matchForm.region && location.district === matchForm.district),
    [locations, matchForm.region, matchForm.district],
  );
  const teamLogoRenderSize = teamLogoDimensions
    ? getTeamLogoRenderSize(teamLogoDimensions, teamLogoCrop.zoom)
    : null;
  const roomConfirmedParticipants = matchRoomState?.confirmed ?? [];
  const roomRequests = matchRoomState?.requests ?? [];
  const myMatchRequest = roomRequests.find((request) => request.isMine) ?? null;
  const captainActionRequests = roomRequests.filter((request) => request.status === "pending" || request.status === "waitlisted");

  function getTeamLogoUrl(path: string | null | undefined) {
    if (!path) return "";
    return supabase.storage.from("team-logos").getPublicUrl(path).data.publicUrl;
  }

  function stageTeamLogo(file: File | null) {
    if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setTeamError(copy("Please upload a PNG, JPG, or WebP image.", "PNG၊ JPG သို့မဟုတ် WebP ပုံကိုသာ တင်ပါ။"));
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setTeamError(copy("Team logo must be under 5MB.", "အသင်းလိုဂိုသည် ၅MB အောက် ဖြစ်ရမည်။"));
      return;
    }

    setTeamLogoFile(file);
    setTeamLogoCrop(defaultTeamLogoCrop);
    setTeamLogoDimensions(null);
    setTeamError("");

    if (!file) {
      teamLogoPreviewUrlRef.current = "";
      setTeamLogoPreviewUrl("");
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const image = new Image();
    teamLogoPreviewUrlRef.current = previewUrl;
    image.onload = () => {
      if (teamLogoPreviewUrlRef.current !== previewUrl) return;
      if (image.naturalWidth * image.naturalHeight > 32_000_000) {
        teamLogoPreviewUrlRef.current = "";
        setTeamLogoFile(null);
        setTeamLogoPreviewUrl("");
        setTeamError(copy("Please choose an image smaller than 32 megapixels.", "၃၂ မီဂါပစ်ဆယ်အောက်ရှိ ပုံကို ရွေးပါ။"));
        return;
      }
      setTeamLogoDimensions({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      if (teamLogoPreviewUrlRef.current !== previewUrl) return;
      teamLogoPreviewUrlRef.current = "";
      setTeamLogoFile(null);
      setTeamLogoPreviewUrl("");
      setTeamError(copy("Could not read that image. Please choose another file.", "ဤပုံကို ဖတ်၍မရပါ။ အခြားဖိုင်တစ်ခု ရွေးပါ။"));
    };
    image.src = previewUrl;
    setTeamLogoPreviewUrl(previewUrl);
  }

  function updateTeamLogoCrop(next: Partial<TeamLogoCrop>) {
    if (!teamLogoDimensions) return;
    setTeamLogoCrop((current) => clampTeamLogoCrop(teamLogoDimensions, {
      zoom: next.zoom ?? current.zoom,
      x: next.x ?? current.x,
      y: next.y ?? current.y,
    }));
  }

  function beginTeamLogoDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!teamLogoPreviewUrl || !teamLogoDimensions) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    teamLogoDragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      cropX: teamLogoCrop.x,
      cropY: teamLogoCrop.y,
    };
  }

  function moveTeamLogoDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = teamLogoDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    updateTeamLogoCrop({
      x: drag.cropX + event.clientX - drag.clientX,
      y: drag.cropY + event.clientY - drag.clientY,
    });
  }

  function endTeamLogoDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (teamLogoDragRef.current?.pointerId !== event.pointerId) return;
    teamLogoDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function normalizeTeam(value: unknown): Team | null {
    const team = (Array.isArray(value) ? value[0] : value) as Team | null;
    return team?.id ? team : null;
  }

  function normalizeTeamProfile(value: unknown): TeamMemberProfile | null {
    const profileValue = (Array.isArray(value) ? value[0] : value) as TeamMemberProfile | null;
    return profileValue?.id ? profileValue : null;
  }

  async function loadTeams(currentUser: User | null) {
    if (!currentUser) {
      setTeams([]);
      setTeamMemberships({});
      setSelectedTeamId(null);
      setTeamMembers([]);
      setTeamRequests([]);
      return;
    }

    setTeamsLoading(true);
    const { data, error } = await supabase
      .from("team_members")
      .select("team_id,role,team:teams!team_members_team_id_fkey(id,team_code,name,captain_id,location_id,logo_path,description,skill_level,looking_for_players,status,created_at)")
      .eq("user_id", currentUser.id)
      .eq("status", "active")
      .order("joined_at", { ascending: true });

    if (error) {
      setTeamsLoading(false);
      setTeamError(error.message);
      return;
    }

    const rows = (data ?? []) as Array<{ team_id: string; role: TeamRole; team: unknown }>;
    const nextTeams = rows
      .map((row) => ({ team: normalizeTeam(row.team), role: row.role }))
      .filter((row): row is { team: Team; role: TeamRole } => Boolean(row.team))
      .map((row) => row.team);
    const nextMemberships = Object.fromEntries(
      rows.filter((row) => normalizeTeam(row.team)).map((row) => [row.team_id, row.role]),
    ) as Record<string, TeamRole>;

    setTeams(nextTeams);
    setTeamMemberships(nextMemberships);
    setSelectedTeamId((current) => nextTeams.some((team) => team.id === current) ? current : nextTeams[0]?.id ?? null);
    setTeamsLoading(false);
  }

  async function loadTeamMembers(teamId: string | null) {
    if (!teamId || !user) {
      setTeamMembers([]);
      return;
    }

    setTeamRosterLoading(true);
    const { data, error } = await supabase
      .from("team_members")
      .select("team_id,user_id,role,status,joined_at,profile:profiles!team_members_user_id_fkey(id,display_name,photo_url,preferred_position,skill_level)")
      .eq("team_id", teamId)
      .eq("status", "active")
      .order("joined_at", { ascending: true });

    if (error) {
      setTeamError(error.message);
      setTeamRosterLoading(false);
      return;
    }

    setTeamMembers(
      ((data ?? []) as Array<Omit<TeamMember, "profile"> & { profile: unknown }>).map((member) => ({
        ...member,
        profile: normalizeTeamProfile(member.profile),
      })),
    );
    setTeamRosterLoading(false);
  }

  async function loadTeamRequests(teamId: string | null, canManage: boolean) {
    if (!teamId || !canManage || !user) {
      setTeamRequests([]);
      return;
    }

    const { data, error } = await supabase
      .from("join_requests")
      .select("id,team_id,user_id,requested_at,requester:profiles!join_requests_user_id_fkey(id,display_name,photo_url,preferred_position,skill_level)")
      .eq("team_id", teamId)
      .eq("status", "pending")
      .order("requested_at", { ascending: true });

    if (error) {
      setTeamError(error.message);
      return;
    }

    setTeamRequests(
      ((data ?? []) as Array<Omit<TeamJoinRequest, "requester"> & { requester: unknown }>).map((request) => ({
        ...request,
        requester: normalizeTeamProfile(request.requester),
      })),
    );
  }

  async function loadIncomingCaptainTransfers(currentUser: User | null) {
    if (!currentUser) {
      setIncomingCaptainTransfers([]);
      return;
    }

    const { data, error } = await supabase
      .from("captain_transfer_requests")
      .select("id,team_id,team:teams!captain_transfer_requests_team_id_fkey(id,name)")
      .eq("to_user_id", currentUser.id)
      .eq("status", "pending");

    if (error) return;

    setIncomingCaptainTransfers(
      ((data ?? []) as Array<{ id: string; team_id: string; team: unknown }>).map((transfer) => {
        const team = normalizeTeam(transfer.team) as Pick<Team, "name"> | null;
        return { id: transfer.id, team_id: transfer.team_id, team_name: team?.name ?? copy("A team", "အသင်းတစ်သင်း") };
      }),
    );
  }

  async function loadSharedTeam(teamCode: string) {
    const { data, error } = await supabase
      .from("teams")
      .select("id,team_code,name,captain_id,location_id,logo_path,description,skill_level,looking_for_players,status,created_at")
      .eq("team_code", teamCode)
      .eq("status", "active")
      .maybeSingle();

    if (error || !data) {
      setSharedTeam(null);
      return;
    }

    setSharedTeam(data as Team);
  }

  async function searchTeams(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = teamSearchQuery.trim().replace(/[%_]/g, "");
    if (!query) {
      setTeamSearchResults([]);
      setTeamSearchPerformed(false);
      setTeamSearchError(copy("Enter a team name or location to search.", "အသင်းအမည် သို့မဟုတ် တည်နေရာကို ထည့်ပြီး ရှာပါ။"));
      return;
    }

    const normalisedQuery = query.toLocaleLowerCase();
    const matchingLocationIds = locations
      .filter((location) => [
        location.region,
        location.regionMm ?? "",
        location.district,
        location.districtMm ?? "",
        location.township,
        location.townshipMm ?? "",
        location.pcode,
        t(location.region),
        t(location.district),
        t(location.township),
      ].some((value) => value.toLocaleLowerCase().includes(normalisedQuery)))
      .map((location) => location.id);
    const locationGroups = matchingLocationIds.reduce<string[][]>((groups, locationId, index) => {
      if (index % 80 === 0) groups.push([]);
      groups[groups.length - 1].push(locationId);
      return groups;
    }, []);

    setTeamSearchLoading(true);
    setTeamSearchPerformed(true);
    setTeamSearchError("");

    try {
      const responses = await Promise.all([
        supabase
          .from("teams")
          .select("id,team_code,name,captain_id,location_id,logo_path,description,skill_level,looking_for_players,status,created_at")
          .eq("status", "active")
          .ilike("name", `%${query}%`)
          .limit(48),
        ...locationGroups.map((locationIds) => supabase
          .from("teams")
          .select("id,team_code,name,captain_id,location_id,logo_path,description,skill_level,looking_for_players,status,created_at")
          .eq("status", "active")
          .in("location_id", locationIds)
          .limit(48)),
      ]);
      const responseError = responses.find((response) => response.error)?.error;
      if (responseError) throw responseError;

      const results = new Map<string, Team>();
      responses.forEach((response) => {
        ((response.data ?? []) as Team[]).forEach((team) => results.set(team.id, team));
      });
      setTeamSearchResults(Array.from(results.values()).sort((left, right) => left.name.localeCompare(right.name)).slice(0, 48));
    } catch {
      setTeamSearchResults([]);
      setTeamSearchError(copy("Team search is unavailable right now. Please try again.", "အသင်းရှာဖွေမှုကို ယခုမလုပ်နိုင်သေးပါ။ ထပ်စမ်းကြည့်ပါ။"));
    } finally {
      setTeamSearchLoading(false);
    }
  }

  function openTeamSearchResult(team: Team) {
    const isOwnTeam = teams.some((ownedTeam) => ownedTeam.id === team.id);
    const nextUrl = new URL(window.location.href);
    void loadTeamMatchHistory(team.id);

    if (isOwnTeam) {
      setSelectedTeamId(team.id);
      setSharedTeam(null);
      setSharedTeamCode("");
      nextUrl.searchParams.delete("team");
    } else {
      setSharedTeam(team);
      setSharedTeamCode(team.team_code);
      setSharedJoinRequested(false);
      nextUrl.searchParams.set("team", team.team_code);
    }

    window.history.replaceState(null, "", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function formatTeamChallengeError(message: string) {
    if (message.includes("active_challenge_exists")) return copy("These teams already have an active challenge.", "ဤအသင်းနှစ်သင်းတွင် လက်ရှိစိန်ခေါ်မှုတစ်ခု ရှိပြီးသားဖြစ်သည်။");
    if (message.includes("not_allowed_to_counter")) return copy("The other team must respond to the latest proposal.", "နောက်ဆုံးအဆိုပြုချက်ကို အခြားအသင်းက တုံ့ပြန်ရမည်။");
    if (message.includes("not_allowed_to_resolve")) return copy("Your team cannot take that action on its own proposal.", "မိမိအသင်း၏ အဆိုပြုချက်ကို ဤလုပ်ဆောင်ချက် မလုပ်နိုင်ပါ။");
    if (message.includes("challenge_expired")) return copy("This challenge has expired because its start time passed.", "စတင်ချိန် ကျော်သွားသောကြောင့် ဤစိန်ခေါ်မှု သက်တမ်းကုန်သွားပါပြီ။");
    if (message.includes("challenge_not_active")) return copy("This challenge is already closed.", "ဤစိန်ခေါ်မှုကို ပိတ်ပြီးဖြစ်သည်။");
    if (message.includes("invalid_start_time")) return copy("Choose a start time at least 10 minutes from now.", "အနည်းဆုံး ၁၀ မိနစ်အကြာ စတင်ချိန်ကို ရွေးပါ။");
    if (message.includes("not_team_manager")) return copy("Only a captain or co-captain can manage challenges.", "အသင်းခေါင်းဆောင် သို့မဟုတ် တွဲဖက်ခေါင်းဆောင်သာ စိန်ခေါ်မှုကို စီမံနိုင်သည်။");
    return copy("The challenge could not be saved. Please try again.", "စိန်ခေါ်မှုကို မသိမ်းနိုင်ပါ။ ထပ်စမ်းကြည့်ပါ။");
  }

  function openTeamChallengeModal(team: Team | null, challenge: TeamChallenge | null = null) {
    if (!user) {
      openAuth("signin");
      return;
    }
    if (!managedTeams.length) {
      notify(copy("Create or manage a team before sending a challenge.", "စိန်ခေါ်မှုမပို့မီ အသင်းတစ်သင်းကို ဖန်တီးပါ သို့မဟုတ် စီမံပါ။"));
      return;
    }
    if (!challenge && (!team || managedTeamIds.has(team.id))) {
      notify(copy("Choose another team to challenge.", "စိန်ခေါ်ရန် အခြားအသင်းကို ရွေးပါ။"));
      return;
    }

    if (challenge) {
      const respondingTeamId = challenge.lastProposedByTeamId === challenge.challengerTeamId
        ? challenge.challengedTeamId
        : challenge.challengerTeamId;
      const sendingTeam = managedTeams.find((item) => item.id === respondingTeamId);
      if (!sendingTeam) {
        setTeamChallengeError(copy("The other team must respond to this proposal.", "ဤအဆိုပြုချက်ကို အခြားအသင်းက တုံ့ပြန်ရမည်။"));
        return;
      }
      const targetIsChallenger = respondingTeamId === challenge.challengedTeamId;
      const dateTime = toYangonChallengeDateTime(challenge.startsAt);
      setTeamChallengeTarget({
        id: targetIsChallenger ? challenge.challengerTeamId : challenge.challengedTeamId,
        name: targetIsChallenger ? challenge.challengerTeamName : challenge.challengedTeamName,
        logo_path: targetIsChallenger ? challenge.challengerLogoPath : challenge.challengedLogoPath,
        location_id: null,
      });
      setTeamChallengeForm({
        sendingTeamId: respondingTeamId,
        locationId: challenge.locationId,
        region: challenge.region,
        district: challenge.district,
        township: challenge.township,
        venue: challenge.venue,
        date: dateTime.date,
        time: dateTime.time,
        format: challenge.format,
        durationMinutes: challenge.durationMinutes,
        costAmount: challenge.costAmount,
        costUnit: challenge.costUnit,
        message: challenge.message ?? "",
        rules: challenge.rules ?? "",
      });
      setEditingTeamChallenge(challenge);
    } else {
      const sendingTeam = managedTeams.find((item) => item.id === selectedTeamId) ?? managedTeams[0];
      if (!team) return;
      const targetLocation = locations.find((location) => location.id === team.location_id)
        ?? locations.find((location) => location.id === sendingTeam.location_id)
        ?? locations[0];
      const dateTime = toYangonChallengeDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString());
      setTeamChallengeTarget(team);
      setTeamChallengeForm({
        ...createEmptyChallengeForm(),
        sendingTeamId: sendingTeam.id,
        locationId: targetLocation?.id ?? "",
        region: targetLocation?.region ?? "Yangon",
        district: targetLocation?.district ?? "Yangon (East)",
        township: targetLocation?.township ?? "Thingangyun",
        date: dateTime.date,
        time: dateTime.time,
      });
      setEditingTeamChallenge(null);
    }

    setTeamChallengeError("");
    setTeamChallengeModalOpen(true);
  }

  function updateTeamChallengeLocation(change: { region?: string; district?: string; locationId?: string }) {
    setTeamChallengeForm((current) => {
      if (change.region) {
        const nextLocation = locations.find((location) => location.region === change.region);
        return { ...current, region: change.region, district: nextLocation?.district ?? "", township: nextLocation?.township ?? "", locationId: nextLocation?.id ?? "" };
      }
      if (change.district) {
        const nextLocation = locations.find((location) => location.region === current.region && location.district === change.district);
        return { ...current, district: change.district, township: nextLocation?.township ?? "", locationId: nextLocation?.id ?? "" };
      }
      const nextLocation = locations.find((location) => location.id === change.locationId);
      return { ...current, locationId: change.locationId ?? "", township: nextLocation?.township ?? current.township };
    });
  }

  async function submitTeamChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !teamChallengeTarget || !managedTeamIds.has(teamChallengeForm.sendingTeamId)) return;
    const startsAt = new Date(`${teamChallengeForm.date}T${teamChallengeForm.time}:00+06:30`);
    if (!teamChallengeForm.locationId || !teamChallengeForm.venue.trim()) {
      setTeamChallengeError(copy("Choose a township and enter the venue.", "မြို့နယ်ရွေးပြီး ကွင်းအမည်ထည့်ပါ။"));
      return;
    }
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now() + 10 * 60 * 1000) {
      setTeamChallengeError(copy("Choose a start time at least 10 minutes from now.", "အနည်းဆုံး ၁၀ မိနစ်အကြာ စတင်ချိန်ကို ရွေးပါ။"));
      return;
    }

    setTeamChallengeBusy(true);
    setTeamChallengeError("");
    const proposal = {
      p_venue: teamChallengeForm.venue.trim(),
      p_location_id: teamChallengeForm.locationId,
      p_starts_at: startsAt.toISOString(),
      p_format: teamChallengeForm.format,
      p_duration_minutes: teamChallengeForm.durationMinutes,
      p_cost_amount: teamChallengeForm.costUnit === "free" ? 0 : teamChallengeForm.costAmount,
      p_cost_unit: teamChallengeForm.costUnit,
      p_message: teamChallengeForm.message.trim() || null,
      p_rules: teamChallengeForm.rules.trim() || null,
    };
    const { error } = editingTeamChallenge
      ? await supabase.rpc("rpc_counter_team_challenge", { p_challenge_id: editingTeamChallenge.id, ...proposal })
      : await supabase.rpc("rpc_create_team_challenge", {
        p_challenger_team_id: teamChallengeForm.sendingTeamId,
        p_challenged_team_id: teamChallengeTarget.id,
        ...proposal,
      });
    setTeamChallengeBusy(false);

    if (error) {
      setTeamChallengeError(formatTeamChallengeError(error.message));
      return;
    }
    setTeamChallengeModalOpen(false);
    await Promise.all([loadTeamChallenges(user), loadNotifications(user, false)]);
    notify(editingTeamChallenge ? copy("Updated proposal sent", "ပြင်ဆင်ထားသော အဆိုပြုချက် ပို့ပြီးပါပြီ") : copy("Team challenge sent", "အသင်းစိန်ခေါ်မှု ပို့ပြီးပါပြီ"));
  }

  async function resolveTeamChallenge(challenge: TeamChallenge, action: "accept" | "reject" | "withdraw") {
    if (!user || teamChallengeBusy) return;
    const confirmation = action === "accept"
      ? copy("Accept this proposal and create the Match Room?", "ဤအဆိုပြုချက်ကို လက်ခံပြီး ပွဲခန်းဖန်တီးမည်လား။")
      : action === "reject"
        ? copy("Reject and close this challenge?", "ဤစိန်ခေါ်မှုကို ငြင်းပယ်ပြီး ပိတ်မည်လား။")
        : copy("Withdraw and close this challenge?", "ဤစိန်ခေါ်မှုကို ပြန်ရုပ်သိမ်းပြီး ပိတ်မည်လား။");
    if (!window.confirm(confirmation)) return;

    setTeamChallengeBusy(true);
    setTeamChallengeError("");
    const { data, error } = await supabase.rpc("rpc_resolve_team_challenge", {
      p_challenge_id: challenge.id,
      p_action: action,
    });
    setTeamChallengeBusy(false);
    if (error) {
      setTeamChallengeError(formatTeamChallengeError(error.message));
      return;
    }

    await Promise.all([loadTeamChallenges(user), loadNotifications(user, false)]);
    const result = data && typeof data === "object" ? data as Record<string, unknown> : {};
    const matchId = typeof result.matchId === "string" ? result.matchId : null;
    if (matchId) {
      window.dispatchEvent(new Event("ko-kyaw-gyi-matches-changed"));
      router.push(`/matches/${matchId}`);
      return;
    }
    notify(action === "reject" ? copy("Challenge declined", "စိန်ခေါ်မှု ငြင်းပယ်ပြီးပါပြီ") : copy("Challenge withdrawn", "စိန်ခေါ်မှု ပြန်ရုပ်သိမ်းပြီးပါပြီ"));
  }

  useEffect(() => {
    if (!locations.length || teamForm.location_id) return;
    const defaultLocation = locations.find((location) => location.region === "Yangon" && location.township === "Thingangyun") ?? locations[0];
    setTeamForm((current) => ({
      ...current,
      location_id: defaultLocation.id,
      region: defaultLocation.region,
      district: defaultLocation.district,
      area: defaultLocation.township,
    }));
  }, [locations, teamForm.location_id]);

  useEffect(() => {
    loadTeamMembers(selectedTeamId);
    // Loader identity is intentionally excluded to avoid a render-triggered fetch loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTeamId, user]);

  useEffect(() => {
    loadTeamRequests(selectedTeamId, canManageSelectedTeam);
    // Loader identity is intentionally excluded to avoid a render-triggered fetch loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTeamId, canManageSelectedTeam, user]);

  useEffect(() => {
    const teamCode = new URLSearchParams(window.location.search).get("team")?.trim().toUpperCase();
    if (!teamCode) return;
    setSharedTeamCode(teamCode);
    setActiveTab("teams");
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const params = new URLSearchParams(window.location.search);
      const requestedTab = params.get("tab");
      if (requestedTab && ["explore", "teams", "matches", "profile"].includes(requestedTab)) {
        setActiveTab(requestedTab);
      }
      if (params.get("panel") === "notifications") setNotificationsOpen(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (sharedTeamCode) loadSharedTeam(sharedTeamCode);
    // Loader identity is intentionally excluded; the shared code is the refresh key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedTeamCode]);

  useEffect(() => () => {
    if (teamLogoPreviewUrl) URL.revokeObjectURL(teamLogoPreviewUrl);
  }, [teamLogoPreviewUrl]);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  function toggleAvailability(slot: AvailabilitySlot) {
    setProfileForm((current) => ({
      ...current,
      availability_slots: current.availability_slots.includes(slot)
        ? current.availability_slots.filter((item) => item !== slot)
        : [...current.availability_slots, slot],
    }));
  }

  function updateProfileLocation(next: Partial<Pick<ProfileForm, "region" | "district" | "location_id" | "area">>) {
    setProfileForm((current) => {
      const nextRegion = next.region ?? current.region;
      const nextDistrict = next.district ?? (next.region ? "" : current.district);
      const availableTownships = locations.filter((location) => location.region === nextRegion && (!nextDistrict || location.district === nextDistrict));
      const chosenLocation = next.location_id
        ? locations.find((location) => location.id === next.location_id)
        : availableTownships[0];

      return {
        ...current,
        region: nextRegion,
        district: chosenLocation?.district ?? nextDistrict,
        location_id: chosenLocation?.id ?? "",
        area: chosenLocation?.township ?? "",
      };
    });
  }

  function updateTeamLocation(next: Partial<Pick<TeamForm, "region" | "district" | "location_id" | "area">>) {
    setTeamForm((current) => {
      const nextRegion = next.region ?? current.region;
      const nextDistrict = next.district ?? (next.region ? "" : current.district);
      const availableTownships = locations.filter((location) => location.region === nextRegion && (!nextDistrict || location.district === nextDistrict));
      const chosenLocation = next.location_id
        ? locations.find((location) => location.id === next.location_id)
        : availableTownships[0];

      return {
        ...current,
        region: nextRegion,
        district: chosenLocation?.district ?? nextDistrict,
        location_id: chosenLocation?.id ?? "",
        area: chosenLocation?.township ?? "",
      };
    });
  }

  async function uploadProfilePhoto(file: File | null) {
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) {
      setProfileError(copy("Please choose an image file.", "ဓာတ်ပုံဖိုင်ကိုသာ ရွေးပါ။"));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProfileError(copy("Profile photo must be under 5MB.", "ဓာတ်ပုံသည် ၅MB အောက်ဖြစ်ရပါမည်။"));
      return;
    }

    setPhotoUploading(true);
    setProfileError("");

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/profile-${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("profile-photos")
      .upload(path, file, { cacheControl: "3600", upsert: false });

    setPhotoUploading(false);

    if (uploadError) {
      setProfileError(uploadError.message);
      return;
    }

    const { data } = supabase.storage.from("profile-photos").getPublicUrl(path);
    setProfileForm((current) => ({ ...current, photo_url: data.publicUrl }));
    notify(copy("Photo uploaded. Save profile to keep it.", "ဓာတ်ပုံတင်ပြီးပါပြီ။ သိမ်းရန် ကိုယ်ရေးအချက်အလက် သိမ်းပါ။"));
  }

  function formatTeamError(message: string) {
    const teamErrors: Record<string, [string, string]> = {
      team_description_too_long: ["Team description must be 400 characters or fewer.", "အသင်းအကြောင်းသည် စာလုံးရေ ၄၀၀ ထက် မပိုရပါ။"],
      profile_required: ["Complete your player profile before creating a team.", "အသင်းမဖန်တီးမီ ကစားသမားအချက်အလက်ကို အရင်ဖြည့်ပါ။"],
      invalid_location: ["Choose a valid township.", "မှန်ကန်သော မြို့နယ်ကို ရွေးပါ။"],
      invalid_skill_level: ["Choose a valid skill level.", "မှန်ကန်သော ကစားအဆင့်ကို ရွေးပါ။"],
      team_name_too_short: ["Team name must be at least 2 characters.", "အသင်းအမည်သည် အနည်းဆုံး စာလုံး ၂ လုံးရှိရမည်။"],
      not_team_manager: ["Only a captain or co-captain can do that.", "အသင်းခေါင်းဆောင် သို့မဟုတ် တွဲဖက်ခေါင်းဆောင်သာ လုပ်နိုင်သည်။"],
      not_team_captain: ["Only the captain can do that.", "အသင်းခေါင်းဆောင်သာ လုပ်နိုင်သည်။"],
      transfer_captain_before_leaving: ["Transfer captaincy before leaving this team.", "အသင်းမှမထွက်မီ အသင်းခေါင်းဆောင်တာဝန် လွှဲပေးပါ။"],
      transfer_captain_before_removing: ["Transfer captaincy before removing the captain.", "အသင်းခေါင်းဆောင်ကို မဖယ်ရှားမီ တာဝန်လွှဲပေးပါ။"],
      already_member: ["You are already on this team.", "သင်သည် ဤအသင်း၏ အဖွဲ့ဝင် ဖြစ်ပြီးသားပါ။"],
      request_not_pending: ["This request is no longer pending.", "ဤတောင်းဆိုချက်သည် စောင့်ဆိုင်းနေခြင်း မဟုတ်တော့ပါ။"],
    };
    const match = Object.entries(teamErrors).find(([code]) => message.includes(code));
    return match ? copy(match[1][0], match[1][1]) : message;
  }

  function openTeamModal(mode: "create" | "edit", team: Team | null = selectedTeam) {
    if (!user) {
      openAuth("signin");
      return;
    }

    const defaultLocation = locations.find((location) => location.region === "Yangon" && location.township === "Thingangyun") ?? locations[0];
    const teamLocation = team?.location_id ? locations.find((location) => location.id === team.location_id) : null;
    setTeamModalMode(mode);
    stageTeamLogo(null);
    setTeamError("");
    setInviteLink("");
    setTeamForm(mode === "edit" && team ? {
      name: team.name,
      location_id: team.location_id ?? teamLocation?.id ?? defaultLocation?.id ?? "",
      region: teamLocation?.region ?? defaultLocation?.region ?? "Yangon",
      district: teamLocation?.district ?? defaultLocation?.district ?? "",
      area: teamLocation?.township ?? defaultLocation?.township ?? "",
      description: team.description ?? "",
      skill_level: team.skill_level ?? "Intermediate",
      looking_for_players: team.looking_for_players,
    } : {
      ...defaultTeamForm,
      location_id: defaultLocation?.id ?? "",
      region: defaultLocation?.region ?? "Yangon",
      district: defaultLocation?.district ?? "",
      area: defaultLocation?.township ?? "",
    });
    setTeamModalOpen(true);
  }

  async function uploadTeamLogo(teamId: string, file: File) {
    if (!file.type.startsWith("image/")) {
      throw new Error(copy("Please choose an image file.", "ဓာတ်ပုံဖိုင်ကိုသာ ရွေးပါ။"));
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error(copy("Team logo must be under 5MB.", "အသင်းလိုဂိုသည် ၅MB အောက် ဖြစ်ရမည်။"));
    }

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${teamId}/logo-${Date.now()}.${extension}`;
    const { error } = await supabase.storage
      .from("team-logos")
      .upload(path, file, { cacheControl: "3600", upsert: false });

    if (error) throw error;
    return path;
  }

  async function submitTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      openAuth("signin");
      return;
    }
    if (!teamForm.location_id) {
      setTeamError(copy("Choose your team’s home township.", "အသင်း၏ အခြေစိုက်မြို့နယ်ကို ရွေးပါ။"));
      return;
    }

    setTeamBusy(true);
    setTeamError("");

    try {
      let teamId = selectedTeam?.id;
      let logoPath = selectedTeam?.logo_path ?? null;

      if (teamModalMode === "create") {
        const { data, error } = await supabase.rpc("rpc_create_team_v3", {
          p_name: teamForm.name.trim(),
          p_location_id: teamForm.location_id,
          p_skill_level: teamForm.skill_level,
          p_looking_for_players: teamForm.looking_for_players,
          p_description: teamForm.description.trim(),
        });
        if (error || !data) throw error ?? new Error("Could not create team.");
        teamId = String(data);
      }

      if (!teamId) throw new Error("Team not found.");
      const logoToUpload = teamLogoFile ? await createCroppedTeamLogo(teamLogoFile, teamLogoCrop) : null;
      if (logoToUpload) logoPath = await uploadTeamLogo(teamId, logoToUpload);

      if (teamModalMode === "edit" || logoPath) {
        const { error } = await supabase.rpc("rpc_update_team_v2", {
          p_team_id: teamId,
          p_name: teamForm.name.trim(),
          p_location_id: teamForm.location_id,
          p_skill_level: teamForm.skill_level,
          p_looking_for_players: teamForm.looking_for_players,
          p_logo_path: logoPath,
          p_description: teamForm.description.trim(),
        });
        if (error) throw error;
      }

      await loadTeams(user);
      setSelectedTeamId(teamId);
      setTeamModalOpen(false);
      notify(teamModalMode === "create" ? copy("Team created", "အသင်းဖန်တီးပြီးပါပြီ") : copy("Team updated", "အသင်းအချက်အလက် ပြင်ပြီးပါပြီ"));
    } catch (error) {
      setTeamError(formatTeamError(error instanceof Error ? error.message : String(error)));
    } finally {
      setTeamBusy(false);
    }
  }

  async function updateSelectedTeam(nextLookingForPlayers: boolean) {
    if (!user || !selectedTeam) return;
    setTeamBusy(true);
    setTeamError("");
    const { error } = await supabase.rpc("rpc_update_team_v2", {
      p_team_id: selectedTeam.id,
      p_name: selectedTeam.name,
      p_location_id: selectedTeam.location_id,
      p_skill_level: selectedTeam.skill_level ?? "Intermediate",
      p_looking_for_players: nextLookingForPlayers,
      p_logo_path: selectedTeam.logo_path,
      p_description: selectedTeam.description,
    });
    setTeamBusy(false);

    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    await loadTeams(user);
    notify(nextLookingForPlayers ? copy("Your team is now looking for players", "သင့်အသင်းသည် ကစားသမားရှာနေပြီ") : copy("Your team is no longer recruiting", "သင့်အသင်းသည် ကစားသမားမရှာတော့ပါ"));
  }

  async function copyTeamInviteLink() {
    if (!selectedTeam) return;
    const link = `${window.location.origin}/?team=${encodeURIComponent(selectedTeam.team_code)}`;
    setInviteLink(link);
    try {
      await navigator.clipboard.writeText(link);
      notify(copy("Invite link copied", "ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူပြီးပါပြီ"));
    } catch {
      notify(copy("Invite link is ready to copy below", "အောက်ရှိ ဖိတ်ခေါ်လင့်ခ်ကို ကူးယူနိုင်ပါသည်"));
    }
  }

  async function requestToJoinSharedTeam() {
    if (!sharedTeam) return;
    if (!user) {
      openAuth("signin");
      return;
    }

    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_request_join", { target_team_id: sharedTeam.id });
    setTeamBusy(false);

    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    setSharedJoinRequested(true);
    notify(copy("Join request sent to the team", "အသင်းသို့ ဝင်ခွင့်တောင်းဆိုချက် ပို့ပြီးပါပြီ"));
  }

  async function decideTeamRequest(requestId: string, approve: boolean) {
    if (!user || !selectedTeam) return;
    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_decide_join_request", { request_id: requestId, approve });
    setTeamBusy(false);
    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    await Promise.all([loadTeamMembers(selectedTeam.id), loadTeamRequests(selectedTeam.id, canManageSelectedTeam)]);
    notify(approve ? copy("Player added to the roster", "ကစားသမားကို အသင်းစာရင်းသို့ ထည့်ပြီးပါပြီ") : copy("Join request declined", "ဝင်ခွင့်တောင်းဆိုချက်ကို ငြင်းပယ်ပြီးပါပြီ"));
  }

  async function setCoCaptain(member: TeamMember, enabled: boolean) {
    if (!user || !selectedTeam) return;
    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_set_co_captain", {
      p_team_id: selectedTeam.id,
      p_user_id: member.user_id,
      p_enabled: enabled,
    });
    setTeamBusy(false);
    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    await loadTeamMembers(selectedTeam.id);
    notify(enabled ? copy("Co-captain assigned", "တွဲဖက်ခေါင်းဆောင် သတ်မှတ်ပြီးပါပြီ") : copy("Co-captain role removed", "တွဲဖက်ခေါင်းဆောင်တာဝန် ဖယ်ရှားပြီးပါပြီ"));
  }

  async function requestCaptainTransfer(member: TeamMember) {
    if (!user || !selectedTeam) return;
    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_request_captain_transfer", {
      target_team_id: selectedTeam.id,
      target_user_id: member.user_id,
    });
    setTeamBusy(false);
    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    notify(copy("Captain transfer request sent", "အသင်းခေါင်းဆောင်တာဝန်လွှဲ တောင်းဆိုချက် ပို့ပြီးပါပြီ"));
  }

  async function acceptCaptainTransfer(transfer: CaptainTransfer) {
    if (!user) return;
    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_accept_captain_transfer", { transfer_id: transfer.id });
    setTeamBusy(false);
    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    await Promise.all([loadTeams(user), loadIncomingCaptainTransfers(user)]);
    setSelectedTeamId(transfer.team_id);
    notify(copy("You are now the team captain", "သင်သည် ယခု အသင်းခေါင်းဆောင် ဖြစ်ပါပြီ"));
  }

  async function removeTeamMember(member: TeamMember) {
    if (!user || !selectedTeam) return;
    if (!window.confirm(copy(`Remove ${member.profile?.display_name ?? "this player"} from the team?`, `${member.profile?.display_name ?? "ဤကစားသမား"} ကို အသင်းမှ ဖယ်ရှားမည်လား။`))) return;
    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_remove_team_member", { p_team_id: selectedTeam.id, p_user_id: member.user_id });
    setTeamBusy(false);
    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    await loadTeamMembers(selectedTeam.id);
    notify(copy("Player removed from the team", "ကစားသမားကို အသင်းမှ ဖယ်ရှားပြီးပါပြီ"));
  }

  async function leaveSelectedTeam() {
    if (!user || !selectedTeam) return;
    if (!window.confirm(copy(`Leave ${selectedTeam.name}?`, `${selectedTeam.name} မှ ထွက်မည်လား။`))) return;
    setTeamBusy(true);
    const { error } = await supabase.rpc("rpc_leave_team", { p_team_id: selectedTeam.id });
    setTeamBusy(false);
    if (error) {
      setTeamError(formatTeamError(error.message));
      return;
    }
    await loadTeams(user);
    notify(copy("You left the team", "အသင်းမှ ထွက်ပြီးပါပြီ"));
  }

  function openAuth(mode: "signin" | "signup" = "signin") {
    setAuthMode(mode);
    setAuthError("");
    setAuthOpen(true);
  }

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");

    const result = authMode === "signin"
      ? await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword })
      : await supabase.auth.signUp({ email: authEmail, password: authPassword });

    setAuthBusy(false);
    if (result.error) {
      setAuthError(result.error.message);
      return;
    }

    if (authMode === "signup" && !result.data.session) {
      notify(language === "MM" ? "အီးမေးလ်ရှိ အတည်ပြုလင့်ခ်ကို နှိပ်ပါ" : "Check your email to confirm your account");
    } else {
      notify(language === "MM" ? "အကောင့်ဝင်ပြီးပါပြီ" : "You're signed in");
    }
    setAuthOpen(false);
    setAuthPassword("");
  }

  async function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      openAuth("signin");
      return;
    }

    const trimmedName = profileForm.display_name.trim();
    if (trimmedName.length < 2) {
      setProfileError(copy("Name must be at least 2 characters.", "အမည်သည် အနည်းဆုံး စာလုံး ၂ လုံးရှိရပါမည်။"));
      return;
    }

    setProfileBusy(true);
    setProfileError("");

    const publicPayload = {
      id: user.id,
      display_name: trimmedName,
      photo_url: profileForm.photo_url.trim() || null,
      location_id: profileForm.location_id || null,
      area: profileForm.area || null,
      preferred_position: profileForm.preferred_position,
      skill_level: profileForm.skill_level,
      availability: availabilitySummary(profileForm.availability_slots),
      availability_slots: profileForm.availability_slots,
      onboarded_at: new Date().toISOString(),
    };

    const privatePayload = {
      user_id: user.id,
      contact_number: profileForm.contact_number.trim() || null,
      emergency_contact_name: profileForm.emergency_contact_name.trim() || null,
      emergency_contact_phone: profileForm.emergency_contact_phone.trim() || null,
    };

    const { error: profileSaveError } = await supabase
      .from("profiles")
      .upsert(publicPayload, { onConflict: "id" });

    const { error: privateSaveError } = await supabase
      .from("profile_private_contacts")
      .upsert(privatePayload, { onConflict: "user_id" });

    setProfileBusy(false);

    if (profileSaveError || privateSaveError) {
      setProfileError(profileSaveError?.message ?? privateSaveError?.message ?? copy("Could not save profile.", "ကိုယ်ရေးအချက်အလက် မသိမ်းနိုင်ပါ။"));
      return;
    }

    await loadProfile(user, false);
    setProfileOpen(false);
    notify(copy("Profile saved", "ကိုယ်ရေးအချက်အလက် သိမ်းပြီးပါပြီ"));
  }

  async function signOut() {
    await supabase.auth.signOut();
    setProfile(null);
    setPrivateContact(null);
    setProfileLoaded(false);
    setProfileOpen(false);
    setTeams([]);
    setTeamMemberships({});
    setSavedMatchIds([]);
    setSelectedTeamId(null);
    setTeamMembers([]);
    setTeamRequests([]);
    setIncomingCaptainTransfers([]);
    setNotifications([]);
    setNotificationsOpen(false);
    setNotificationsUnavailable(false);
    setAdminOverview(null);
    setAdminOverviewLoading(false);
    setAdminOverviewError("");
    setAdminUsers([]);
    setAdminUsersTotal(0);
    setAdminUsersError("");
    setSelectedAdminUserId(null);
    setAdminUserHistory([]);
    setAdminUserActionTarget(null);
    setAdminTeams([]);
    setAdminTeamsTotal(0);
    setAdminMatches([]);
    setAdminMatchesTotal(0);
    setSelectedAdminEntity(null);
    setAdminEntityHistory([]);
    setAdminEntityActionTarget(null);
    setActiveTab("explore");
    notify(language === "MM" ? "အကောင့်ထွက်ပြီးပါပြီ" : "Signed out");
  }

  function openCreate() {
    if (!user) {
      openAuth("signin");
      notify(language === "MM" ? "ပွဲဖန်တီးရန် အကောင့်ဝင်ပါ" : "Sign in to create a match");
      return;
    }
    if (!managedTeams.length) {
      setActiveTab("teams");
      notify(copy("Create a team first, then publish a match as its captain.", "အသင်းတစ်သင်း အရင်ဖန်တီးပြီး ကပ္ပတိန်အဖြစ် ပွဲတင်ပါ။"));
      return;
    }

    const preferredLocation = locations.find((location) => location.id === profile?.location_id)
      ?? locations.find((location) => location.id === managedTeams[0].location_id)
      ?? locations.find((location) => location.region === "Yangon" && location.township === "Thingangyun")
      ?? locations[0];

    setMatchError("");
    setMatchForm({
      ...createEmptyMatchForm(),
      home_team_id: managedTeams[0].id,
      location_id: preferredLocation?.id ?? "",
      region: preferredLocation?.region ?? "Yangon",
      district: preferredLocation?.district ?? "Yangon (East)",
      area: preferredLocation?.township ?? "Thingangyun",
    });
    setMobileCreateStep(1);
    setCreateOpen(true);
  }

  function advanceMobileCreateStep() {
    if (mobileCreateStep === 1) {
      if (!matchForm.home_team_id || matchForm.title.trim().length < 2) {
        setMatchError(copy("Choose your team and add a match title.", "သင့်အသင်းကို ရွေးပြီး ပွဲအမည် ထည့်ပါ။"));
        return;
      }
      setMatchError("");
      setMobileCreateStep(2);
      return;
    }

    const startsAt = new Date(`${matchForm.date}T${matchForm.time}:00+06:30`);
    if (!matchForm.location_id || !matchForm.venue.trim()) {
      setMatchError(copy("Choose the match location and enter the venue name.", "ပွဲတည်နေရာ ရွေးပြီး ကွင်းအမည် ထည့်ပါ။"));
      return;
    }
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now() + 10 * 60 * 1000) {
      setMatchError(copy("Choose a start time at least 10 minutes from now.", "အနည်းဆုံး ၁၀ မိနစ်အကြာ စတင်ချိန်ကို ရွေးပါ။"));
      return;
    }
    setMatchError("");
    setMobileCreateStep(3);
  }

  function requestSpot(match: Match) {
    if (isMyTeamMatch(match)) {
      focusMatchOnMap(match, true);
      return;
    }
    if (!user) {
      openAuth("signin");
      notify(language === "MM" ? "ပါဝင်ခွင့်တောင်းရန် အကောင့်ဝင်ပါ" : "Sign in to request a spot");
      return;
    }
    setJoinError("");
    setJoinMatch(match);
  }

  async function submitJoinRequest(requestType: "player" | "team", teamId: string | null = null) {
    if (!joinMatch) return;
    if (isMyTeamMatch(joinMatch)) {
      const ownMatch = joinMatch;
      setJoinMatch(null);
      focusMatchOnMap(ownMatch, true);
      return;
    }
    setJoinBusy(true);
    setJoinError("");
    const { error } = await supabase.rpc("rpc_request_match_join", {
      p_match_id: joinMatch.id,
      p_request_type: requestType,
      p_team_id: teamId,
    });
    setJoinBusy(false);
    if (error) {
      setJoinError(error.message);
      return;
    }
    setJoined((current) => [...new Set([...current, joinMatch.id])]);
    setJoinMatch(null);
    notify(copy("Request sent to the match captain.", "ပွဲကပ္ပတိန်ထံ တောင်းဆိုချက်ပို့ပြီးပါပြီ။"));
    if (selectedMatch?.id === joinMatch.id) await loadMatchRoomState(joinMatch.id);
  }

  async function decideMatchJoinRequest(requestId: string, approve: boolean) {
    if (!selectedMatch) return;
    setMatchRoomBusy(requestId);
    const { data, error } = await supabase.rpc("rpc_decide_match_join_request", { p_request_id: requestId, p_approve: approve });
    setMatchRoomBusy("");
    if (error) {
      notify(copy("Could not update this request.", "ဤတောင်းဆိုချက်ကို ပြင်ဆင်၍မရပါ။"));
      return;
    }
    const status = (data as { status?: string } | null)?.status;
    notify(status === "waitlisted" ? copy("The match is full, so this request joined the waiting list.", "ပွဲပြည့်နေသောကြောင့် စောင့်ဆိုင်းစာရင်းသို့ ထည့်ပြီးပါပြီ။") : approve ? copy("Participant confirmed.", "ပါဝင်သူကို အတည်ပြုပြီးပါပြီ။") : copy("Request rejected.", "တောင်းဆိုချက်ကို ငြင်းပယ်ပြီးပါပြီ။"));
    await loadMatchRoomState(selectedMatch.id);
  }

  async function cancelMatchParticipation(requestId: string) {
    if (!selectedMatch) return;
    setMatchRoomBusy(requestId);
    const { data, error } = await supabase.rpc("rpc_cancel_match_participation", { p_request_id: requestId });
    setMatchRoomBusy("");
    if (error) {
      notify(copy("Could not cancel this participation.", "ဤပါဝင်မှုကို ပယ်ဖျက်၍မရပါ။"));
      return;
    }
    const promotedRequestId = (data as { promotedRequestId?: string | null } | null)?.promotedRequestId;
    setJoined((current) => current.filter((id) => id !== selectedMatch.id));
    notify(promotedRequestId ? copy("Participation cancelled. The next waiting request was promoted.", "ပါဝင်မှုကို ပယ်ဖျက်ပြီး နောက်စောင့်ဆိုင်းသူကို အလိုအလျောက် အတည်ပြုပြီးပါပြီ။") : copy("Participation cancelled.", "ပါဝင်မှုကို ပယ်ဖျက်ပြီးပါပြီ။"));
    await loadMatchRoomState(selectedMatch.id);
  }

  async function toggleSaveMatch(match: Match) {
    if (!user) {
      openAuth("signin");
      notify(copy("Sign in to save a match.", "ပွဲသိမ်းရန် အကောင့်ဝင်ပါ။"));
      return;
    }

    const wasSaved = savedMatchIds.includes(match.id);
    if (!isDatabaseUuid(match.id)) {
      const next = wasSaved ? savedMatchIds.filter((id) => id !== match.id) : [...savedMatchIds, match.id];
      window.localStorage.setItem("ko-kyaw-gyi-demo-saved-matches", JSON.stringify(next.filter((id) => !isDatabaseUuid(id))));
      setSavedMatchIds(next);
      notify(wasSaved ? copy("Match removed from saved.", "သိမ်းထားသောပွဲမှ ဖယ်ရှားပြီးပါပြီ။") : copy("Match saved on this device.", "ဤစက်တွင် ပွဲသိမ်းပြီးပါပြီ။"));
      return;
    }

    setSavedMatchIds((current) => wasSaved ? current.filter((id) => id !== match.id) : [...current, match.id]);
    const { error } = wasSaved
      ? await supabase.from("saved_matches").delete().eq("user_id", user.id).eq("match_id", match.id)
      : await supabase.from("saved_matches").insert({ user_id: user.id, match_id: match.id });

    if (error) {
      setSavedMatchIds((current) => wasSaved ? [...current, match.id] : current.filter((id) => id !== match.id));
      notify(copy("Could not update saved matches. Please try again.", "သိမ်းထားသောပွဲများကို ပြင်ဆင်၍မရပါ။ ထပ်ကြိုးစားပါ။"));
      return;
    }
    notify(wasSaved ? copy("Match removed from saved.", "သိမ်းထားသောပွဲမှ ဖယ်ရှားပြီးပါပြီ။") : copy("Match saved.", "ပွဲသိမ်းပြီးပါပြီ။"));
  }

  async function shareMatch(match: Match) {
    const url = new URL(`/matches/${match.id}`, window.location.origin);
    const shareData = {
      title: `${match.title} · Ko Kyaw Gyi`,
      text: `${match.title} — ${match.date}, ${match.time} at ${match.venue}`,
      url: url.toString(),
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        notify(copy("Match link shared.", "ပွဲလင့်ခ် မျှဝေပြီးပါပြီ။"));
        return;
      }
      await navigator.clipboard.writeText(shareData.url);
      notify(copy("Match link copied.", "ပွဲလင့်ခ် ကူးယူပြီးပါပြီ။"));
    } catch (error) {
      if ((error as Error).name !== "AbortError") notify(copy("Could not share this match.", "ဤပွဲကို မျှဝေ၍မရပါ။"));
    }
  }

  async function createMatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !managedTeams.some((team) => team.id === matchForm.home_team_id)) {
      setMatchError(copy("Choose a team you manage before publishing.", "သင်စီမံခန့်ခွဲသည့် အသင်းကို ရွေးပါ။"));
      setMobileCreateStep(1);
      return;
    }
    if (matchForm.title.trim().length < 2) {
      setMatchError(copy("Add a match title before publishing.", "ပွဲမတင်မီ ပွဲအမည် ထည့်ပါ။"));
      setMobileCreateStep(1);
      return;
    }
    if (!matchForm.location_id || !matchForm.venue.trim()) {
      setMatchError(copy("Choose the match location and enter the venue name.", "ပွဲတည်နေရာ ရွေးပြီး ကွင်းအမည် ထည့်ပါ။"));
      setMobileCreateStep(2);
      return;
    }

    const startsAt = new Date(`${matchForm.date}T${matchForm.time}:00+06:30`);
    if (Number.isNaN(startsAt.getTime()) || startsAt.getTime() <= Date.now() + 10 * 60 * 1000) {
      setMatchError(copy("Choose a start time at least 10 minutes from now.", "အနည်းဆုံး ၁၀ မိနစ်အကြာ စတင်ချိန်ကို ရွေးပါ။"));
      setMobileCreateStep(2);
      return;
    }
    if (matchForm.open_player_slots === 0 && matchForm.open_team_slots === 0) {
      setMatchError(copy("Open at least one player or team slot.", "ကစားသမား သို့မဟုတ် အသင်းနေရာ အနည်းဆုံးတစ်နေရာ ဖွင့်ပါ။"));
      setMobileCreateStep(3);
      return;
    }

    setMatchBusy(true);
    setMatchError("");
    const { data: matchId, error } = await supabase.rpc("rpc_create_match_v2", {
      p_home_team_id: matchForm.home_team_id,
      p_title: matchForm.title.trim(),
      p_venue: matchForm.venue.trim(),
      p_location_id: matchForm.location_id,
      p_starts_at: startsAt.toISOString(),
      p_format: matchForm.format,
      p_level: matchForm.level,
      p_open_player_slots: matchForm.open_player_slots,
      p_open_team_slots: matchForm.open_team_slots,
      p_cost_amount: matchForm.cost_unit === "free" ? 0 : matchForm.cost_amount,
      p_cost_unit: matchForm.cost_unit,
      p_duration_minutes: matchForm.duration_minutes,
      p_court_type: matchForm.court_type,
      p_notes: matchForm.notes.trim() || null,
    });
    setMatchBusy(false);

    if (error || !matchId) {
      setMatchError(error?.message ?? copy("Could not publish this match. Please try again.", "ပွဲတင်၍မရပါ။ ထပ်ကြိုးစားပါ။"));
      return;
    }

    const team = managedTeams.find((item) => item.id === matchForm.home_team_id);
    const location = locations.find((item) => item.id === matchForm.location_id);
    const venueId = venues.find((venue) => venue.name.toLowerCase() === matchForm.venue.trim().toLowerCase())?.id
      ?? venues.find((venue) => venue.area === location?.township)?.id
      ?? venues[0].id;
    const formattedDate = new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
      weekday: "short", month: "short", day: "numeric", timeZone: "Asia/Yangon",
    }).format(startsAt);
    const formattedTime = new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
      hour: "numeric", minute: "2-digit", timeZone: "Asia/Yangon",
    }).format(startsAt);
    const need = [
      matchForm.open_player_slots > 0 ? `${matchForm.open_player_slots} ${matchForm.open_player_slots === 1 ? "player" : "players"} needed` : "",
      matchForm.open_team_slots > 0 ? `${matchForm.open_team_slots} ${matchForm.open_team_slots === 1 ? "team" : "teams"} needed` : "",
    ].filter(Boolean).join(" · ");
    const newMatch: Match = {
      id: String(matchId),
      homeTeamId: matchForm.home_team_id,
      venueId,
      locationId: matchForm.location_id,
      venue: matchForm.venue.trim(),
      area: location?.township ?? matchForm.area,
      latitude: Number(location?.latitude ?? selectedVenue.lat),
      longitude: Number(location?.longitude ?? selectedVenue.lng),
      startsAt: startsAt.toISOString(),
      date: formattedDate,
      time: formattedTime,
      title: matchForm.title.trim(),
      need,
      level: matchForm.level,
      fee: matchForm.cost_unit === "free" || matchForm.cost_amount === 0
        ? copy("Free", "အခမဲ့")
        : `${new Intl.NumberFormat("en-US").format(matchForm.cost_amount)} MMK / ${matchForm.cost_unit === "per_team" ? copy("team", "အသင်း") : copy("player", "ကစားသမား")}`,
      format: `${matchForm.format} · ${matchForm.duration_minutes} min · ${matchForm.court_type === "indoor" ? copy("Indoor", "အတွင်းကွင်း") : copy("Outdoor", "အပြင်ကွင်း")}`,
      organizer: team?.name ?? copy("Your team", "သင့်အသင်း"),
      teamNames: [team?.name ?? copy("Your team", "သင့်အသင်း")],
      openPlayerSlots: matchForm.open_player_slots,
      openTeamSlots: matchForm.open_team_slots,
      costAmount: matchForm.cost_unit === "free" ? 0 : matchForm.cost_amount,
      costUnit: matchForm.cost_unit,
      visibility: "public",
      accent: "lime",
    };

    setMatches((current) => [newMatch, ...current]);
    setSelectedVenueId(venueId);
    setCreateOpen(false);
    setActiveTab("explore");
    notify(copy("Your match is live", "သင့်ပွဲကို တင်ပြီးပါပြီ"));
  }

  const navItems: [string, string, string][] = [
    ["explore", "⌂", t("Explore")],
    ["teams", "♟", t("Teams")],
    ["create", "+", t("Create")],
    ["matches", "▣", t("Matches")],
    ["profile", "●", t("Profile")],
    ...(adminOverview ? [["admin", "⚙", copy("Admin", "အက်ဒမင်")] as [string, string, string]] : []),
  ];

  function navigate(tab: string) {
    if (window.location.pathname.startsWith("/matches/")) router.back();
    if (tab === "create") {
      openCreate();
      return;
    }
    if (!user && ["matches", "teams", "profile", "admin"].includes(tab)) {
      openAuth("signin");
      return;
    }
    if (tab === "admin" && !adminOverview) {
      notify(copy("Admin access is required.", "အက်ဒမင် ခွင့်ပြုချက် လိုအပ်ပါသည်။"));
      return;
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function focusMatchOnMap(match: Match, openRoom = false) {
    setSelectedMapMatchId(match.id);
    setSelectedVenueId(match.venueId);
    if (openRoom) router.push(`/matches/${match.id}`);
  }

  function showMatchOnMap(match: Match) {
    focusMatchOnMap(match);
    if (window.matchMedia("(max-width: 800px)").matches) {
      setDiscoverView("map");
      window.requestAnimationFrame(() => document.getElementById("match-board")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  function chooseMatchSearchSuggestion(index: number) {
    const suggestion = rankedMatchSuggestions[index];
    if (!suggestion) return;
    setMatchSearch(language === "MM" ? suggestion.labelMm || suggestion.labelEn : suggestion.labelEn);
    setMatchSearchOpen(false);
    setActiveMatchSuggestion(-1);
  }

  function handleMatchSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setMatchSearchOpen(true);
      setActiveMatchSuggestion((current) => Math.min(current + 1, rankedMatchSuggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveMatchSuggestion((current) => current <= 0 ? rankedMatchSuggestions.length - 1 : current - 1);
    } else if (event.key === "Enter" && activeMatchSuggestion >= 0) {
      event.preventDefault();
      chooseMatchSearchSuggestion(activeMatchSuggestion);
    } else if (event.key === "Escape") {
      setMatchSearchOpen(false);
      setActiveMatchSuggestion(-1);
    }
  }

  function isMyTeamMatch(match: Match) {
    return Boolean(
      (match.homeTeamId && teamMemberships[match.homeTeamId])
      || (match.awayTeamId && teamMemberships[match.awayTeamId]),
    );
  }

  function showMatchMap() {
    setActiveTab("explore");
    setDiscoverView("map");
    window.requestAnimationFrame(() => document.getElementById("match-board")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  return (
    <main id="main-content" className="app-shell" lang={language === "MM" ? "my" : "en"}>
      <header className="topbar">
        <button className="brand" onClick={() => navigate("explore")} aria-label={language === "MM" ? "ကိုကျော်ကြီး ပင်မစာမျက်နှာ" : "Ko Kyaw Gyi home"}>
          <span className="brand-mark">KG</span>
          <span>
            <b>{language === "MM" ? "ကိုကျော်ကြီး" : "KO KYAW GYI"}</b>
            <small>{language === "MM" ? "မြန်မာ ဖူဆယ်" : "MYANMAR FUTSAL"}</small>
          </span>
        </button>

        <nav className="desktop-nav" aria-label={language === "MM" ? "အဓိက လမ်းညွှန်" : "Primary navigation"}>
          <button className={activeTab === "explore" ? "active" : ""} onClick={() => navigate("explore")}>{t("Find matches")}</button>
          <button className={activeTab === "teams" ? "active" : ""} onClick={() => navigate("teams")}>{t("Teams")}</button>
          <button className={activeTab === "matches" ? "active" : ""} onClick={() => navigate("matches")}>{t("My matches")}</button>
          {adminOverview && <button className={activeTab === "admin" ? "active" : ""} onClick={() => navigate("admin")}>{copy("Admin", "အက်ဒမင်")}</button>}
        </nav>

        <div className="top-actions">
          <button className="language" onClick={() => setLanguage(language === "EN" ? "MM" : "EN")} aria-label={language === "MM" ? "ဘာသာစကားပြောင်းရန်" : "Change language"}>
            {language === "EN" ? "မြန်မာ" : "EN"}
          </button>
          <div className="notification-menu">
            <button
              className="notification"
              onClick={toggleNotifications}
              aria-label={language === "MM" ? "အသိပေးချက်များ" : "Notifications"}
              aria-expanded={notificationsOpen}
              aria-controls="notification-center"
            >
              {user && unreadNotificationCount > 0 && <span>{unreadNotificationCount > 99 ? "99+" : unreadNotificationCount}</span>}⌁
            </button>
            {notificationsOpen && (
              <section className="notification-center" id="notification-center" aria-label={copy("Notification center", "အသိပေးချက်စင်တာ")}>
                <header className="notification-center-header">
                  <div>
                    <span>{copy("IN-APP ALERTS", "အက်ပ်အတွင်း အသိပေးချက်များ")}</span>
                    <h2>{copy("NOTIFICATIONS", "အသိပေးချက်များ")}</h2>
                  </div>
                  <button
                    className="notification-mark-all"
                    onClick={() => void markNotificationsRead()}
                    disabled={!unreadNotificationCount || notificationsBusy || notificationsUnavailable}
                  >
                    {notificationsBusy ? copy("SAVING…", "သိမ်းနေသည်…") : copy("MARK ALL READ", "အားလုံးဖတ်ပြီး")}
                  </button>
                </header>

                <div className="notification-center-body">
                  {notificationsLoading && <p className="notification-center-state">{copy("Loading your latest alerts…", "နောက်ဆုံးအသိပေးချက်များကို တင်နေသည်…")}</p>}
                  {!notificationsLoading && notificationsUnavailable && <p className="notification-center-state">{copy("Notifications are being prepared. Refresh in a moment to try again.", "အသိပေးချက်များကို ပြင်ဆင်နေပါသည်။ ခဏနေရင် ပြန်လည်စစ်ဆေးပါ။")}</p>}
                  {!notificationsLoading && !notificationsUnavailable && !notifications.length && <p className="notification-center-state">{copy("You are all caught up. Match updates and reminders will appear here.", "အသိပေးချက်အသစ်မရှိသေးပါ။ ပွဲအပြောင်းအလဲများနှင့် သတိပေးချက်များကို ဤနေရာတွင် မြင်ရပါမည်။")}</p>}
                  {!notificationsLoading && !notificationsUnavailable && notificationGroups.map((group) => (
                    <section className="notification-group" key={group.key}>
                      <h3>{group.label}</h3>
                      <div>
                        {group.notifications.map((notification) => {
                          const item = getNotificationCopy(notification);
                          return (
                            <button
                              className={`notification-item ${notification.readAt ? "" : "unread"}`}
                              onClick={() => void openNotification(notification)}
                              key={notification.id}
                            >
                              <span className="notification-item-icon" aria-hidden="true">{item.icon}</span>
                              <span className="notification-item-copy">
                                <small>{item.label}</small>
                                <b>{item.title}</b>
                                <span className="notification-item-body">{item.body}</span>
                                <time dateTime={notification.createdAt}>{formatNotificationDate(notification.createdAt)}</time>
                              </span>
                              {notification.matchId && <i aria-hidden="true">→</i>}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </section>
            )}
          </div>
          <button className="avatar" onClick={() => navigate("profile")} aria-label={language === "MM" ? "ကိုယ်ရေးအကျဉ်းဖွင့်ရန်" : "Open profile"}>{user?.email?.slice(0, 1).toUpperCase() ?? "→"}</button>
        </div>
      </header>

      {activeTab === "explore" && (
        <>
          <section className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><span /> {t("YANGON · MATCHMAKING IS LIVE")}</div>
              <h1>
                {language === "MM" ? "ပွဲကစားမယ်" : t("FIND YOUR")}
                <em>{language === "MM" ? "နောက်ပွဲကိုရှာပါ" : t("NEXT MATCH")}</em>
              </h1>
              <p>{t("Discover futsal games near you, fill the last spots, and get on the court without the group-chat chaos.")}</p>
              <div className="hero-actions">
                <button className="primary-cta" onClick={() => document.getElementById("match-board")?.scrollIntoView({ behavior: "smooth" })}>
                  {t("FIND A MATCH")} <span>→</span>
                </button>
                <button className="secondary-cta" onClick={openCreate}>+ {t("CREATE MATCH")}</button>
              </div>
              <div className="trust-row">
                <div><b>24</b><span>{t("games this week")}</span></div>
                <div><b>380+</b><span>{t("active players")}</span></div>
                <div><b>18</b><span>{t("verified venues")}</span></div>
              </div>
            </div>

            <div className="hero-visual" aria-label={language === "MM" ? "တိုက်ရိုက်ပွဲ အကြိုကြည့်ရှုမှု" : "Live match preview"}>
              <div className="court-lines"><span className="court-circle" /></div>
              <div className="live-label"><span /> {t("LIVE IN THINGANGYUN")}</div>
              <div className="scoreboard">
                <small>{t("Friday Night Five").toUpperCase()}</small>
                <div><b>7</b><i>:</i><b>00</b><em>{language === "MM" ? "ည" : "PM"}</em></div>
                <span>{t("2 spots left").toUpperCase()}</span>
              </div>
              <div className="player-token p1">7</div>
              <div className="player-token p2">10</div>
              <div className="player-token p3">1</div>
              <button className="venue-ticket" onClick={showMatchMap}>
                <span>{t("TONIGHT")}</span>
                <b>{t("THUWUNNA")}</b>
                <small>{t("View on map")} →</small>
              </button>
            </div>
          </section>

          <section className="quick-search" aria-label={language === "MM" ? "ပွဲစစ်ထုတ်မှုများ" : "Match filters"}>
            <div
              className="match-search-field"
              ref={matchSearchFieldRef}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                  setMatchSearchOpen(false);
                  setActiveMatchSuggestion(-1);
                }
              }}
            >
              <label htmlFor="match-universal-search">
                <span>⌕ {copy("SEARCH", "ရှာဖွေရန်")}</span>
                <input
                  id="match-universal-search"
                  type="search"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={matchSearchOpen && rankedMatchSuggestions.length > 0}
                  aria-controls="match-search-suggestions"
                  aria-activedescendant={activeMatchSuggestion >= 0 ? `match-suggestion-${activeMatchSuggestion}` : undefined}
                  value={matchSearch}
                  onChange={(event) => {
                    setMatchSearch(event.target.value);
                    setMatchSearchOpen(Boolean(event.target.value.trim()));
                    setActiveMatchSuggestion(-1);
                  }}
                  onFocus={() => setMatchSearchOpen(Boolean(matchSearch.trim()))}
                  onKeyDown={handleMatchSearchKeyDown}
                  placeholder={copy("Search matches, teams, townships or venues.", "ပွဲ၊ အသင်း၊ မြို့နယ် သို့မဟုတ် ကွင်းရှာပါ။")}
                />
              </label>
              {matchSearchOpen && rankedMatchSuggestions.length > 0 && (
                <div className="match-search-suggestions" id="match-search-suggestions" role="listbox" aria-label={copy("Search suggestions", "ရှာဖွေရန်အကြံပြုချက်များ")}>
                  {(["township", "venue", "team", "match", "detail"] as MatchSearchCategory[]).map((category) => {
                    const suggestions = rankedMatchSuggestions.filter((suggestion) => suggestion.category === category);
                    if (!suggestions.length) return null;
                    const groupLabel = category === "township" ? copy("TOWNSHIPS", "မြို့နယ်များ")
                      : category === "venue" ? copy("VENUES", "ကွင်းများ")
                      : category === "team" ? copy("TEAMS", "အသင်းများ")
                      : category === "match" ? copy("MATCHES", "ပွဲများ")
                      : copy("MATCH DETAILS", "ပွဲအသေးစိတ်");
                    return <div className="match-search-group" role="group" aria-label={groupLabel} key={category}>
                      <span>{groupLabel}</span>
                      {suggestions.map((suggestion) => {
                        const index = rankedMatchSuggestions.indexOf(suggestion);
                        const primary = language === "MM" ? suggestion.labelMm || suggestion.labelEn : suggestion.labelEn;
                        const secondary = language === "MM" ? suggestion.labelEn : suggestion.labelMm;
                        const meta = language === "MM" ? suggestion.metaMm || suggestion.metaEn : suggestion.metaEn;
                        return <button
                          type="button"
                          id={`match-suggestion-${index}`}
                          role="option"
                          aria-selected={index === activeMatchSuggestion}
                          className={index === activeMatchSuggestion ? "active" : ""}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => chooseMatchSearchSuggestion(index)}
                          key={suggestion.id}
                        >
                          <b>{primary}</b>
                          {secondary && secondary !== primary && <small>{secondary}</small>}
                          {meta && <em>{meta}</em>}
                        </button>;
                      })}
                    </div>;
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              className="mobile-filter-toggle"
              aria-expanded={mobileFiltersOpen}
              aria-controls="mobile-match-filters"
              onClick={() => setMobileFiltersOpen((current) => !current)}
            >
              <span>{mobileFiltersOpen ? copy("HIDE FILTERS", "စစ်ထုတ်မှုများပိတ်ရန်") : copy("MORE FILTERS", "နောက်ထပ်စစ်ထုတ်ရန်")}</span>
              <b>{[dateFilter !== "any", level !== "All levels", costFilter !== "any", slotFilter !== "any"].filter(Boolean).length}</b>
            </button>
            <div id="mobile-match-filters" className={`quick-search-secondary ${mobileFiltersOpen ? "is-open" : ""}`}>
              <label>
                <span>◷ {t("WHEN")}</span>
                <select value={dateFilter} onChange={(event) => setDateFilter(event.target.value as DateFilter)} aria-label={language === "MM" ? "ပွဲရက်စွဲ" : "Match date"}>
                  <option value="any">{copy("Any date", "မည်သည့်ရက်မဆို")}</option>
                  <option value="today">{t("Today")}</option>
                  <option value="tomorrow">{t("Tomorrow")}</option>
                  <option value="this_week">{t("This week")}</option>
                  <option value="weekend">{t("Weekend")}</option>
                </select>
              </label>
              <label>
                <span>⚡ {t("LEVEL")}</span>
                <select value={level} onChange={(event) => setLevel(event.target.value)}>
                  <option value="All levels">{t("All levels")}</option>
                  <option value="Beginner">{t("Beginner")}</option>
                  <option value="Intermediate">{t("Intermediate")}</option>
                  <option value="Competitive">{t("Competitive")}</option>
                </select>
              </label>
              <label>
                <span>◈ {copy("COST", "ကုန်ကျစရိတ်")}</span>
                <select value={costFilter} onChange={(event) => setCostFilter(event.target.value as CostFilter)}>
                  <option value="any">{copy("Any cost", "ကုန်ကျစရိတ်အားလုံး")}</option>
                  <option value="free">{copy("Free", "အခမဲ့")}</option>
                  <option value="under_10000">{copy("Under 10,000 MMK", "၁၀,၀၀၀ ကျပ်အောက်")}</option>
                  <option value="under_20000">{copy("Under 20,000 MMK", "၂၀,၀၀၀ ကျပ်အောက်")}</option>
                </select>
              </label>
              <label>
                <span>+ {copy("OPEN SLOTS", "ဖွင့်ထားသည့်နေရာ")}</span>
                <select value={slotFilter} onChange={(event) => setSlotFilter(event.target.value as SlotFilter)}>
                  <option value="any">{copy("All matches", "ပွဲအားလုံး")}</option>
                  <option value="players">{copy("Players needed", "ကစားသမားလိုအပ်")}</option>
                  <option value="teams">{copy("Opponent needed", "ပြိုင်ဘက်အသင်းလိုအပ်")}</option>
                  <option value="either">{copy("Any open slot", "ဖွင့်ထားသည့်နေရာရှိ")}</option>
                </select>
              </label>
            </div>
            <button className="quick-search-submit" onClick={() => document.getElementById("match-board")?.scrollIntoView({ behavior: "smooth" })}>
              {matchesLoading
                ? (language === "MM" ? "ပွဲများတင်နေသည်..." : "LOADING MATCHES")
                : (language === "MM" ? `ကိုက်ညီသောပွဲ ${filteredMatches.length} ပွဲကြည့်မည်` : `SHOW ${filteredMatches.length} MATCHES`)}
            </button>
          </section>

          <section className="match-section" id="match-board">
            <div className="section-heading">
              <div>
                <span className="section-kicker">{t("OPEN GAMES")}</span>
                <h2>{t("PLAY THIS WEEK")}</h2>
              </div>
              <div className="view-switch" aria-label={language === "MM" ? "မြင်ကွင်းရွေးချယ်မှုများ" : "View options"}>
                <button className={discoverView === "list" ? "active" : ""} onClick={() => setDiscoverView("list")}>▤ {t("List")}</button>
                <button className={discoverView === "map" ? "active" : ""} onClick={() => setDiscoverView("map")}>⌖ {t("Map")}</button>
              </div>
            </div>

            {discoverView === "list" && <div className="discovery-grid">
              <div className={`match-list ${mobileShowAllMatches ? "mobile-expanded" : "mobile-collapsed"} ${desktopShowAllMatches ? "desktop-expanded" : "desktop-collapsed"}`}>
                {matchesLoading && (
                  <div className="empty-state loading-state"><b>{language === "MM" ? "ပွဲများတင်နေသည်..." : "Loading matches..."}</b><span>{language === "MM" ? "နေ့ရက်နှင့်အချိန်မှန်များကို ပြင်ဆင်နေသည်" : "Preparing the latest dates and times."}</span></div>
                )}
                {!matchesLoading && filteredMatches.length === 0 && (
                  <div className="empty-state"><b>{t("No exact matches yet.")}</b><span>{t("Try another area or level.")}</span></div>
                )}
                {!matchesLoading && filteredMatches.map((match) => {
                  const venue = venues.find((item) => item.id === match.venueId) ?? venues[0];
                  const requested = joined.includes(match.id);
                  const saved = savedMatchIds.includes(match.id);
                  const isOwnTeamMatch = isMyTeamMatch(match);
                  return (
                    <article className={`match-card ${match.accent}`} key={match.id}>
                      <button className="card-main" onClick={() => showMatchOnMap(match)}>
                        <div className="date-block"><b>{formatMatchCardDate(match.startsAt, language)}</b><span>{formatMatchCardTime(match.startsAt, language)}</span></div>
                        <div className="match-info">
                          <div className="match-tags">
                            <span>{t(matchLevelForFilter(match.level))}</span>
                            {isOwnTeamMatch && <em className="own-match">{copy("YOUR MATCH", "သင့်ပွဲ")}</em>}
                            {match.openPlayerSlots > 0 && <em>{copy(`${match.openPlayerSlots} ${match.openPlayerSlots === 1 ? "player" : "players"} needed`, `${match.openPlayerSlots} ဦး လိုအပ်`)}</em>}
                            {match.openTeamSlots > 0 && <em className="opponent-needed">{copy(`${match.openTeamSlots} ${match.openTeamSlots === 1 ? "opponent" : "opponents"} needed`, `${match.openTeamSlots} သင်း လိုအပ်`)}</em>}
                            {match.openPlayerSlots === 0 && match.openTeamSlots === 0 && <em>{t(match.need)}</em>}
                          </div>
                          <h3>{t(match.title)}</h3>
                          <p>⌖ {t(match.venue || venue.name)} · {t(match.format)}</p>
                          <div className="organizer"><span>{match.organizer.slice(0, 2).toUpperCase()}</span><b>{t(match.organizer)}</b><i>✓</i></div>
                        </div>
                      </button>
                      <div className="card-action">
                        <span>{isOwnTeamMatch ? copy("YOUR TEAM IS HOSTING", "သင့်အသင်း စီစဉ်သည်") : t("PER PLAYER")}</span>
                        <b>{t(match.fee)}</b>
                        {isOwnTeamMatch ? (
                          <button className="own-match-action" onClick={() => focusMatchOnMap(match, true)}>
                            {copy("OPEN MATCH ROOM", "ပွဲခန်းဖွင့်ရန်")} →
                          </button>
                        ) : (
                          <button className={requested ? "requested" : ""} onClick={() => requestSpot(match)}>
                            {requested ? `${t("REQUEST SENT")} ✓` : `${t("REQUEST SPOT")} →`}
                          </button>
                        )}
                        <div className="match-utility-actions">
                          <button className={saved ? "saved" : ""} onClick={() => toggleSaveMatch(match)} aria-label={saved ? copy("Remove saved match", "သိမ်းထားသောပွဲမှ ဖယ်ရှားရန်") : copy("Save match", "ပွဲသိမ်းရန်")}>{saved ? `★ ${copy("SAVED", "သိမ်းပြီး")}` : `☆ ${copy("SAVE", "သိမ်းရန်")}`}</button>
                          <button onClick={() => shareMatch(match)} aria-label={copy("Share match", "ပွဲမျှဝေရန်")}>↗ {copy("SHARE", "မျှဝေရန်")}</button>
                        </div>
                      </div>
                    </article>
                  );
                })}
                {!matchesLoading && filteredMatches.length > 3 && (
                  <button
                    type="button"
                    className="mobile-match-more"
                    aria-expanded={mobileShowAllMatches}
                    onClick={() => setMobileShowAllMatches((current) => !current)}
                  >
                    {mobileShowAllMatches
                      ? copy("SHOW FEWER MATCHES", "ပွဲအနည်းငယ်သာပြရန်")
                      : copy(`SHOW ${filteredMatches.length - 3} MORE MATCHES`, `နောက်ထပ် ${filteredMatches.length - 3} ပွဲပြရန်`)}
                    <span aria-hidden="true">{mobileShowAllMatches ? "↑" : "↓"}</span>
                  </button>
                )}
                {!matchesLoading && filteredMatches.length > 6 && (
                  <button
                    type="button"
                    className="desktop-match-more"
                    aria-expanded={desktopShowAllMatches}
                    onClick={() => setDesktopShowAllMatches((current) => !current)}
                  >
                    {desktopShowAllMatches
                      ? copy("SHOW FEWER MATCHES", "ပွဲအနည်းငယ်သာပြရန်")
                      : copy(`SHOW ${filteredMatches.length - 6} MORE MATCHES`, `နောက်ထပ် ${filteredMatches.length - 6} ပွဲပြရန်`)}
                    <span aria-hidden="true">{desktopShowAllMatches ? "↑" : "↓"}</span>
                  </button>
                )}
              </div>

              <aside className="map-panel">
                <div className="map-head">
                  <div><span>{copy("FILTERED MATCH MAP", "စစ်ထုတ်ထားသော ပွဲမြေပုံ")}</span><b>{copy(`${mapMatches.length} open ${mapMatches.length === 1 ? "match" : "matches"}`, `${mapMatches.length} ပွဲ ဖွင့်ထားသည်`)}</b></div>
                  <span className="powered">OpenStreetMap</span>
                </div>
                <div className="map-canvas compact-map-canvas">
                  {mapMatches.length ? <InteractiveMatchMap className="interactive-match-map" matches={mapMatches} focusedMatchId={focusedMapMatch?.id ?? null} onSelectMatch={(mapMatch) => { const match = mapMatches.find((item) => item.id === mapMatch.id); if (match) focusMatchOnMap(match); }} /> : <div className="map-no-results">{copy("No matches match these filters.", "ဤစစ်ထုတ်မှုနှင့် ကိုက်ညီသော ပွဲမရှိသေးပါ။")}</div>}
                </div>
                <div className="selected-venue">
                  {focusedMapMatch ? <div><small>{copy("SELECTED MATCH", "ရွေးထားသောပွဲ")}</small><b>{t(focusedMapMatch.title)}</b><span>{t(focusedMapMatch.venue)} · {t(focusedMapMatch.area)}</span></div> : <div><small>{copy("MATCH MAP", "ပွဲမြေပုံ")}</small><b>{copy("No matching games", "ကိုက်ညီသောပွဲမရှိ")}</b></div>}
                </div>
              </aside>
            </div>}

            {discoverView === "map" && (
              <div className="full-map-layout explore-map-layout">
                <div className="venue-list match-map-list">
                  {mapMatches.length ? mapMatches.map((match, index) => (
                    <button className={focusedMapMatch?.id === match.id ? "active" : ""} key={match.id} onClick={() => focusMatchOnMap(match)}>
                      <span>{String(index + 1).padStart(2, "0")}</span><div><b>{t(match.title)}</b><small>{t(match.venue)} · {t(match.area)}{isMyTeamMatch(match) ? ` · ${copy("Your match", "သင့်ပွဲ")}` : ""}</small></div><em>→</em>
                    </button>
                  )) : <div className="map-list-empty">{copy("No matches match the current filters.", "လက်ရှိစစ်ထုတ်မှုနှင့် ကိုက်ညီသော ပွဲမရှိပါ။")}</div>}
                </div>
                <div className="map-large">
                  <div className="map-canvas large-map-canvas">
                    {mapMatches.length ? <InteractiveMatchMap className="interactive-match-map" matches={mapMatches} focusedMatchId={focusedMapMatch?.id ?? null} onSelectMatch={(mapMatch) => { const match = mapMatches.find((item) => item.id === mapMatch.id); if (match) focusMatchOnMap(match); }} /> : <div className="map-no-results">{copy("Adjust your filters to see matches on the map.", "မြေပုံတွင် ပွဲများကြည့်ရန် စစ်ထုတ်မှုများကို ပြင်ပါ။")}</div>}
                  </div>
                  {focusedMapMatch && <div className="map-floating-card"><span>{t(focusedMapMatch.area)}</span><b>{t(focusedMapMatch.title)}</b><small>{t(focusedMapMatch.venue)} · {focusedMapMatch.time}</small><button onClick={() => focusMatchOnMap(focusedMapMatch, true)}>{copy("OPEN MATCH ROOM", "ပွဲခန်းဖွင့်ရန်")} →</button></div>}
                </div>
              </div>
            )}
          </section>

          <section className="how-it-works">
            <div><span>01</span><b>{t("FIND YOUR GAME")}</b><p>{t("Filter by area, time, level and budget.")}</p></div>
            <div><span>02</span><b>{t("REQUEST A SPOT")}</b><p>{t("The captain confirms your place.")}</p></div>
            <div><span>03</span><b>{t("SHOW UP & PLAY")}</b><p>{t("Get directions, reminders and your roster.")}</p></div>
          </section>
        </>
      )}

      {activeTab === "matches" && (
        <section className="standalone-view dashboard-view">
          <div className="view-intro"><span>{t("YOUR SCHEDULE")}</span><h1>{t("MY MATCHES")}</h1><p>{t("Requests, confirmed games and match-day details in one place.")}</p></div>
          <div className="status-row"><div><span>{t("REQUESTED")}</span><b>{joined.length}</b></div><div><span>{copy("UPCOMING", "လာမည့်ပွဲ")}</span><b>{myMatches.length}</b></div><div><span>{copy("HISTORY", "ပွဲမှတ်တမ်း")}</span><b>{myMatchHistory.length}</b></div><div><span>{copy("MVP AWARDS", "အကောင်းဆုံးဆု")}</span><b>{myMatchHistory.filter((match) => match.isMvp).length}</b></div></div>
          <div className="dashboard-tabs" role="tablist" aria-label={copy("Match views", "ပွဲကြည့်ရှုမှုများ")}><button className={myMatchView === "upcoming" ? "active" : ""} onClick={() => setMyMatchView("upcoming")} role="tab" aria-selected={myMatchView === "upcoming"}>{copy("UPCOMING", "လာမည့်ပွဲ")}</button><button className={myMatchView === "history" ? "active" : ""} onClick={() => setMyMatchView("history")} role="tab" aria-selected={myMatchView === "history"}>{copy("HISTORY", "ပွဲမှတ်တမ်း")}</button></div>
          {myMatchView === "upcoming" && (myMatches.length === 0 ? <div className="team-empty-state"><b>{copy("No confirmed team matches yet", "အတည်ပြုထားသော အသင်းပွဲ မရှိသေးပါ")}</b><p>{copy("Accepted challenges and matches hosted by your teams will appear here.", "လက်ခံထားသော စိန်ခေါ်ပွဲနှင့် သင့်အသင်းစီစဉ်သောပွဲများကို ဤနေရာတွင် မြင်ရမည်။")}</p><button className="primary-cta compact" onClick={() => navigate("teams")}>{copy("FIND A TEAM TO CHALLENGE", "စိန်ခေါ်ရန် အသင်းရှာမည်")}</button></div> : (
            <div className={`my-match-grid ${mobileShowAllUpcoming ? "mobile-expanded" : "mobile-collapsed"}`}>{myMatches.map((match) => <article className="my-match-card" key={match.id}>
              <div><span>{match.visibility === "teams" ? copy("DIRECT CHALLENGE · TEAMS ONLY", "တိုက်ရိုက်စိန်ခေါ်ပွဲ · အသင်းများသာ") : copy("YOUR TEAM MATCH", "သင့်အသင်းပွဲ")}</span><h2>{match.title}</h2><p>{match.date} · {match.time} · {match.venue}</p></div>
              <div className="my-match-meta"><b>{match.format}</b><b>{match.fee}</b></div>
              <button onClick={() => router.push(`/matches/${match.id}`)}>{copy("OPEN MATCH ROOM", "ပွဲခန်းဖွင့်မည်")} →</button>
            </article>)}{myMatches.length > 3 && <button className="mobile-list-more" type="button" aria-expanded={mobileShowAllUpcoming} onClick={() => setMobileShowAllUpcoming((current) => !current)}>{mobileShowAllUpcoming ? copy("SHOW FEWER MATCHES", "ပွဲအနည်းငယ်သာပြရန်") : copy(`SHOW ${myMatches.length - 3} MORE`, `နောက်ထပ် ${myMatches.length - 3} ပွဲပြရန်`)}</button>}</div>
          ))}
          {myMatchView === "history" && (myMatchHistoryLoading ? <div className="team-empty-state"><b>{copy("Loading match history…", "ပွဲမှတ်တမ်း ဖွင့်နေသည်…")}</b></div> : myMatchHistory.length === 0 ? <div className="team-empty-state"><b>{copy("No completed matches yet", "ပြီးဆုံးသောပွဲ မရှိသေးပါ")}</b><p>{copy("Ended matches and pending post-match actions will appear here.", "ပြီးဆုံးသောပွဲများနှင့် ပွဲပြီးနောက် လုပ်ဆောင်ရန်များကို ဤနေရာတွင် မြင်ရမည်။")}</p></div> : <div className={`match-history-list ${mobileShowAllHistory ? "mobile-expanded" : "mobile-collapsed"}`}>{myMatchHistory.map((history) => <article key={history.id}>
            <div className="history-result-mark"><span>{history.outcome === "no_contest" ? "—" : history.outcome === "played" ? `${history.homeScore}:${history.awayScore}` : history.resultState === "disputed" ? "!" : "…"}</span><small>{history.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : history.resultState === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : history.outcome === "played" ? copy("FINAL", "အတည်ပြု") : copy("ACTION NEEDED", "လုပ်ဆောင်ရန်")}</small></div>
            <div><span>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(history.startsAt))}</span><h3>{history.homeTeamName} <i>VS</i> {history.awayTeamName}</h3><p>{history.format}{history.attendanceStatus ? ` · ${copy("Attendance", "တက်ရောက်မှု")}: ${attendanceLabel(history.attendanceStatus)}` : ""}{history.isMvp ? ` · ${copy("MVP", "အကောင်းဆုံး")}` : ""}</p></div>
            {history.roomAccessible && <button onClick={() => router.push(`/matches/${history.id}`)}>{copy("OPEN MATCH ROOM", "ပွဲခန်းဖွင့်မည်")} →</button>}
          </article>)}{myMatchHistory.length > 5 && <button className="mobile-list-more" type="button" aria-expanded={mobileShowAllHistory} onClick={() => setMobileShowAllHistory((current) => !current)}>{mobileShowAllHistory ? copy("SHOW LESS HISTORY", "မှတ်တမ်းအနည်းငယ်သာပြရန်") : copy(`SHOW ${myMatchHistory.length - 5} MORE`, `နောက်ထပ် ${myMatchHistory.length - 5} ခုပြရန်`)}</button>}</div>)}
        </section>
      )}

      {activeTab === "teams" && (
        <section className="standalone-view team-view">
          <div className="view-intro team-intro">
            <div>
              <span>{copy("CLUB HOUSE", "အသင်းအိမ်")}</span>
              <h1>{copy("YOUR TEAMS", "သင့်အသင်းများ")}</h1>
              <p>{copy("Create a squad, keep the roster ready, and share a join link when you need more players.", "အသင်းဖန်တီးပြီး လူစာရင်းကို စီမံကာ ကစားသမားလိုအပ်လျှင် ဝင်ခွင့်လင့်ခ်ကို မျှဝေပါ။")}</p>
            </div>
            {user && <button className="primary-cta compact" onClick={() => openTeamModal("create")}><span>+</span>{copy("CREATE TEAM", "အသင်းဖန်တီးမည်")}</button>}
          </div>

          <section className="team-finder" aria-labelledby="team-finder-title">
            <div className="team-finder-heading">
              <div><span>{copy("FIND A SQUAD", "အသင်းရှာဖွေရန်")}</span><h2 id="team-finder-title">{copy("SEARCH TEAMS", "အသင်းများရှာမည်")}</h2><p>{copy("Find active teams by name, township, city, or state/region.", "အသင်းအမည်၊ မြို့နယ်၊ မြို့ သို့မဟုတ် တိုင်း/ပြည်နယ်ဖြင့် ဖွင့်ထားသောအသင်းများကို ရှာပါ။")}</p></div>
              <button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamSearchOpen} aria-controls="mobile-team-search" onClick={() => setMobileTeamSearchOpen((current) => !current)}><span>{mobileTeamSearchOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("SEARCH", "ရှာရန်")}</span><b aria-hidden="true">{mobileTeamSearchOpen ? "−" : "+"}</b></button>
            </div>
            <div id="mobile-team-search" className={`mobile-collapsible-content ${mobileTeamSearchOpen ? "is-open" : ""}`}>
              <form className="team-finder-form" onSubmit={searchTeams}>
                <input type="search" value={teamSearchQuery} onChange={(event) => setTeamSearchQuery(event.target.value)} placeholder={copy("Team name, township, city, or state", "အသင်းအမည်၊ မြို့နယ်၊ မြို့ သို့မဟုတ် တိုင်း/ပြည်နယ်")} aria-label={copy("Search teams by name or location", "အမည် သို့မဟုတ် တည်နေရာဖြင့် အသင်းရှာရန်")} />
                <button type="submit" disabled={teamSearchLoading}>{teamSearchLoading ? copy("SEARCHING…", "ရှာနေသည်…") : copy("SEARCH TEAMS →", "အသင်းများရှာမည် →")}</button>
              </form>
              {teamSearchError && <div className="auth-error team-search-error" role="alert">{teamSearchError}</div>}
              {teamSearchLoading && <div className="team-search-feedback">{copy("Searching active teams…", "ဖွင့်ထားသောအသင်းများကို ရှာနေသည်…")}</div>}
              {teamSearchPerformed && !teamSearchLoading && !teamSearchError && (teamSearchResults.length ? <div className="team-search-grid">{teamSearchResults.map((team) => {
                const teamLocation = locations.find((location) => location.id === team.location_id);
                const isOwnTeam = teams.some((ownedTeam) => ownedTeam.id === team.id);
                return <article className="team-search-card" key={team.id}>
                  <div className="team-crest small">{team.logo_path ? <img src={getTeamLogoUrl(team.logo_path)} alt={`${team.name} logo`} /> : team.name.slice(0, 2).toUpperCase()}</div>
                  <div><span>{isOwnTeam ? copy("YOUR TEAM", "သင့်အသင်း") : team.looking_for_players ? copy("RECRUITING", "ကစားသမားရှာနေသည်") : copy("ACTIVE TEAM", "ဖွင့်ထားသောအသင်း")}</span><h3>{team.name}</h3><p className="team-search-location">{teamLocation ? [teamLocation.region, teamLocation.district, teamLocation.township].join(" · ") : copy("Location not set", "တည်နေရာမသတ်မှတ်ရသေး")}</p>{team.description && <p className="team-search-description">{team.description}</p>}</div>
                  <div className="team-search-actions">
                    <button onClick={() => openTeamSearchResult(team)}>{isOwnTeam ? copy("OPEN TEAM", "အသင်းဖွင့်မည်") : copy("VIEW TEAM", "အသင်းကြည့်မည်")}</button>
                    {!isOwnTeam && managedTeams.length > 0 && <button className="challenge-team-button" onClick={() => openTeamChallengeModal(team)}>{copy("CHALLENGE TEAM", "အသင်းကို စိန်ခေါ်မည်")}</button>}
                  </div>
                </article>;
              })}</div> : <div className="team-search-feedback">{copy("No active team matches that search yet.", "ဤရှာဖွေမှုနှင့် ကိုက်ညီသော ဖွင့်ထားသည့်အသင်း မရှိသေးပါ။")}</div>)}
            </div>
          </section>

          {user && managedTeams.length > 0 && (
            <section className="team-challenge-hub" aria-labelledby="team-challenge-hub-title">
              <div className="team-section-heading challenge-hub-heading">
                <div><span>{copy("DIRECT CHALLENGES", "တိုက်ရိုက်စိန်ခေါ်မှုများ")}</span><h2 id="team-challenge-hub-title">{copy("CHALLENGE HUB", "စိန်ခေါ်မှုစင်တာ")}</h2><p>{copy("Negotiate one clear proposal, then create the Match Room when both teams agree.", "အဆိုပြုချက်ကို အသင်းနှစ်သင်း ညှိနှိုင်းပြီး သဘောတူပါက ပွဲခန်းဖန်တီးပါ။")}</p></div>
                <b>{teamChallenges.length}</b>
                <button type="button" className="mobile-section-toggle" aria-expanded={mobileChallengeHubOpen} aria-controls="mobile-challenge-hub" onClick={() => setMobileChallengeHubOpen((current) => !current)}><span>{mobileChallengeHubOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileChallengeHubOpen ? "−" : "+"}</b></button>
              </div>
              <div id="mobile-challenge-hub" className={`mobile-collapsible-content ${mobileChallengeHubOpen ? "is-open" : ""}`}>
                <div className="challenge-hub-tabs" role="tablist" aria-label={copy("Challenge direction", "စိန်ခေါ်မှုအမျိုးအစား")}>
                  <button className={teamChallengeHubView === "received" ? "active" : ""} onClick={() => setTeamChallengeHubView("received")} role="tab" aria-selected={teamChallengeHubView === "received"}>{copy("RECEIVED", "လက်ခံရရှိ")}</button>
                  <button className={teamChallengeHubView === "sent" ? "active" : ""} onClick={() => setTeamChallengeHubView("sent")} role="tab" aria-selected={teamChallengeHubView === "sent"}>{copy("SENT", "ပို့ထားသည်")}</button>
                </div>
                {teamChallengeError && <div className="auth-error challenge-hub-error" role="alert">{teamChallengeError}</div>}
                {teamChallengesLoading ? <div className="team-search-feedback">{copy("Loading team challenges…", "အသင်းစိန်ခေါ်မှုများကို ဖွင့်နေသည်…")}</div> : visibleTeamChallenges.length === 0 ? (
                  <div className="challenge-empty-state"><b>{teamChallengeHubView === "received" ? copy("No challenges received yet", "လက်ခံရရှိသော စိန်ခေါ်မှု မရှိသေးပါ") : copy("No challenges sent yet", "ပို့ထားသော စိန်ခေါ်မှု မရှိသေးပါ")}</b><p>{copy("Search for an active team above to start a direct challenge.", "တိုက်ရိုက်စိန်ခေါ်ရန် အပေါ်တွင် ဖွင့်ထားသောအသင်းကို ရှာပါ။")}</p></div>
                ) : <div className="team-challenge-list">{visibleTeamChallenges.map((challenge) => {
                const active = challenge.status === "pending" || challenge.status === "changes_requested";
                const respondingTeamId = challenge.lastProposedByTeamId === challenge.challengerTeamId ? challenge.challengedTeamId : challenge.challengerTeamId;
                const canRespond = active && managedTeamIds.has(respondingTeamId);
                const opponentName = teamChallengeHubView === "received" ? challenge.challengerTeamName : challenge.challengedTeamName;
                const statusLabel = challenge.status === "pending" ? copy("WAITING FOR REPLY", "တုံ့ပြန်မှုစောင့်နေသည်")
                  : challenge.status === "changes_requested" ? copy("PROPOSAL UPDATED", "အဆိုပြုချက် ပြင်ဆင်ထားသည်")
                  : challenge.status === "accepted" ? copy("ACCEPTED", "လက်ခံပြီး")
                  : challenge.status === "rejected" ? copy("DECLINED", "ငြင်းပယ်ပြီး")
                  : challenge.status === "withdrawn" ? copy("WITHDRAWN", "ပြန်ရုပ်သိမ်းပြီး")
                  : copy("EXPIRED", "သက်တမ်းကုန်");
                const costLabel = challenge.costUnit === "free" || challenge.costAmount === 0
                  ? copy("Free", "အခမဲ့")
                  : `${new Intl.NumberFormat("en-US").format(challenge.costAmount)} MMK / ${challenge.costUnit === "per_team" ? copy("team", "အသင်း") : copy("player", "ကစားသမား")}`;
                return <article className={`team-challenge-card ${challenge.status}`} id={`team-challenge-${challenge.id}`} key={challenge.id}>
                  <header><div><span>{statusLabel} · V{challenge.version}</span><h3>{challenge.challengerTeamName} <i>VS</i> {challenge.challengedTeamName}</h3><p>{copy("Opponent", "ပြိုင်ဘက်")}: {opponentName}</p></div><div className="challenge-status-mark">{challenge.status === "accepted" ? "✓" : active ? "↔" : "·"}</div></header>
                  <div className="challenge-proposal-grid">
                    <div><span>{copy("WHEN", "အချိန်")}</span><b>{formatNotificationDate(challenge.startsAt)}</b></div>
                    <div><span>{copy("VENUE", "ကွင်း")}</span><b>{challenge.venue}</b><small>{challenge.region} · {challenge.district} · {challenge.township}</small></div>
                    <div><span>{copy("MATCH", "ပွဲ")}</span><b>{challenge.format} · {challenge.durationMinutes} {copy("min", "မိနစ်")}</b><small>{costLabel}</small></div>
                  </div>
                  {(challenge.message || challenge.rules) && <div className="challenge-copy-grid">{challenge.message && <div><span>{copy("MESSAGE", "မက်ဆေ့ချ်")}</span><p>{challenge.message}</p></div>}{challenge.rules && <div><span>{copy("RULES", "စည်းကမ်း")}</span><p>{challenge.rules}</p></div>}</div>}
                  <footer className="challenge-card-actions">
                    {challenge.status === "accepted" && challenge.acceptedMatchId && <button className="primary" onClick={() => router.push(`/matches/${challenge.acceptedMatchId}`)}>{copy("OPEN MATCH ROOM", "ပွဲခန်းဖွင့်မည်")} →</button>}
                    {canRespond && <button className="primary" disabled={teamChallengeBusy} onClick={() => resolveTeamChallenge(challenge, "accept")}>{copy("ACCEPT", "လက်ခံမည်")}</button>}
                    {canRespond && <button disabled={teamChallengeBusy} onClick={() => openTeamChallengeModal(null, challenge)}>{copy("SUGGEST CHANGES", "ပြင်ဆင်ချက် အဆိုပြုမည်")}</button>}
                    {canRespond && <button disabled={teamChallengeBusy} onClick={() => resolveTeamChallenge(challenge, "reject")}>{copy("REJECT", "ငြင်းပယ်မည်")}</button>}
                    {active && <button className="danger" disabled={teamChallengeBusy} onClick={() => resolveTeamChallenge(challenge, "withdraw")}>{copy("WITHDRAW", "ပြန်ရုပ်သိမ်းမည်")}</button>}
                    {active && !canRespond && <small>{copy("The other team must respond to your latest proposal.", "သင့်နောက်ဆုံးအဆိုပြုချက်ကို အခြားအသင်းက တုံ့ပြန်ရမည်။")}</small>}
                  </footer>
                </article>;
                })}</div>}
              </div>
            </section>
          )}

          {sharedTeam && !teams.some((team) => team.id === sharedTeam.id) && (
            <><div className="team-invite-banner">
              <div className="team-crest small">
                {sharedTeam.logo_path ? <img src={getTeamLogoUrl(sharedTeam.logo_path)} alt="" /> : sharedTeam.name.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <span>{copy("TEAM INVITATION", "အသင်းဖိတ်ခေါ်မှု")}</span>
                <h2>{sharedTeam.name}</h2>
                {sharedTeam.description && <p className="team-description">{sharedTeam.description}</p>}
                <p>{user ? copy("Use this shared link to request a place. A captain or co-captain will confirm your roster spot.", "ဤမျှဝေထားသောလင့်ခ်မှ အသင်းဝင်ခွင့်တောင်းနိုင်ပါသည်။ အသင်းခေါင်းဆောင် သို့မဟုတ် တွဲဖက်ခေါင်းဆောင်က အတည်ပြုပါမည်။") : copy("Sign in to request a place on this team.", "ဤအသင်းသို့ ဝင်ခွင့်တောင်းရန် အကောင့်ဝင်ပါ။")}</p>
              </div>
              <div className="team-invite-actions">
                {managedTeams.length > 0 && <button className="primary-cta compact" onClick={() => openTeamChallengeModal(sharedTeam)}>{copy("CHALLENGE TEAM", "အသင်းကို စိန်ခေါ်မည်")}</button>}
                <button className="primary-cta compact outline" disabled={teamBusy || sharedJoinRequested} onClick={user ? requestToJoinSharedTeam : () => openAuth("signin")}>{sharedJoinRequested ? copy("REQUEST SENT", "တောင်းဆိုပြီးပါပြီ") : user ? copy("REQUEST TO JOIN", "အသင်းဝင်ခွင့်တောင်းမည်") : copy("SIGN IN TO JOIN", "အကောင့်ဝင်မည်")}</button>
              </div>
            </div>
            <div className="team-history-section public-team-history">
              <div className="team-section-heading"><div><span>{copy("PUBLIC MATCH HISTORY", "အများမြင် ပွဲမှတ်တမ်း")}</span><h2>{copy(`${sharedTeam.name} results`, `${sharedTeam.name} ရလဒ်များ`)}</h2></div><b>{teamMatchHistory.length}</b></div>
              {teamMatchHistoryLoading ? <p className="team-muted-copy">{copy("Loading team results…", "အသင်းရလဒ်များ ဖွင့်နေသည်…")}</p> : teamMatchHistory.length === 0 ? <p className="team-muted-copy">{copy("No completed results yet.", "အတည်ပြုပြီးသော ရလဒ် မရှိသေးပါ။")}</p> : <div className="team-history-list">{teamMatchHistory.map((history) => <article key={history.id}><span className={`team-form-mark ${history.result ?? "pending"}`}>{history.result === "win" ? copy("W", "နိုင်") : history.result === "draw" ? copy("D", "သ") : history.result === "loss" ? copy("L", "ရှုံး") : history.result === "no_contest" ? "—" : "…"}</span><div><b>{history.homeTeamName} <i>VS</i> {history.awayTeamName}</b><small>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(history.startsAt))} · {history.format}</small></div><strong>{history.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : history.outcome === "played" ? `${history.homeScore} — ${history.awayScore}` : copy("PENDING", "စောင့်နေ")}</strong>{history.roomAccessible && <button onClick={() => router.push(`/matches/${history.id}`)}>→</button>}</article>)}</div>}
            </div></>
          )}

          {incomingCaptainTransfers.length > 0 && (
            <div className="team-transfer-list">
              {incomingCaptainTransfers.map((transfer) => (
                <div key={transfer.id}>
                  <div><span>{copy("CAPTAINCY OFFER", "အသင်းခေါင်းဆောင်တာဝန် ကမ်းလှမ်းမှု")}</span><b>{transfer.team_name}</b><p>{copy("Accept to become this team’s captain.", "လက်ခံလျှင် ဤအသင်း၏ အသင်းခေါင်းဆောင် ဖြစ်ပါမည်။")}</p></div>
                  <button className="primary-cta compact" disabled={teamBusy} onClick={() => acceptCaptainTransfer(transfer)}>{copy("ACCEPT CAPTAINCY", "တာဝန်လက်ခံမည်")}</button>
                </div>
              ))}
            </div>
          )}

          {teamError && <div className="auth-error team-error" role="alert">{teamError}</div>}

          {!user ? (
            <div className="team-empty-state"><b>{copy("Sign in to manage your teams", "အသင်းများကို စီမံရန် အကောင့်ဝင်ပါ")}</b><p>{copy("You can create a team, receive shared links, and manage your roster after signing in.", "အကောင့်ဝင်ပြီးနောက် အသင်းဖန်တီးခြင်း၊ မျှဝေထားသောလင့်ခ်များလက်ခံခြင်းနှင့် လူစာရင်းစီမံခြင်းတို့ကို လုပ်နိုင်ပါသည်။")}</p><button className="primary-cta compact" onClick={() => openAuth("signin")}>{copy("SIGN IN", "အကောင့်ဝင်မည်")}</button></div>
          ) : teamsLoading ? (
            <div className="team-empty-state"><b>{copy("Loading your teams…", "သင့်အသင်းများကို ဖွင့်နေသည်…")}</b></div>
          ) : teams.length === 0 ? (
            <div className="team-empty-state"><b>{copy("No team yet", "အသင်းမရှိသေးပါ")}</b><p>{copy("Start a team in your township, then invite your first players with a shareable link.", "သင့်မြို့နယ်တွင် အသင်းစတင်ဖန်တီးပြီး မျှဝေနိုင်သောလင့်ခ်ဖြင့် ပထမဆုံးကစားသမားများကို ဖိတ်ခေါ်ပါ။")}</p><button className="primary-cta compact" onClick={() => openTeamModal("create")}><span>+</span>{copy("CREATE YOUR TEAM", "သင့်အသင်းဖန်တီးမည်")}</button></div>
          ) : selectedTeam && (
            <>
              {teams.length > 1 && <div className="team-switcher">{teams.map((team) => <button key={team.id} className={team.id === selectedTeam.id ? "active" : ""} onClick={() => { setSelectedTeamId(team.id); void loadTeamMatchHistory(team.id); setInviteLink(""); }}>{team.name}</button>)}</div>}

              <div className="team-card real-team-card">
                <div className="team-crest">
                  {selectedTeam.logo_path ? <img src={getTeamLogoUrl(selectedTeam.logo_path)} alt={`${selectedTeam.name} logo`} /> : selectedTeam.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <span>{selectedTeam.looking_for_players ? copy("LOOKING FOR PLAYERS", "ကစားသမားရှာနေသည်") : copy("TEAM READY", "အသင်းအဆင်သင့်")}</span>
                  <h2>{selectedTeam.name}</h2>
                  {selectedTeam.description && <p className="team-description">{selectedTeam.description}</p>}
                  <p>{[selectedTeam.skill_level ?? copy("Skill not set", "အဆင့်မသတ်မှတ်ရသေး"), selectedTeamLocation?.township ?? copy("Township not set", "မြို့နယ်မသတ်မှတ်ရသေး"), `${teamMembers.length} ${copy("active players", "အသင်းဝင်")}`].join(" · ")}</p>
                </div>
                <div className="team-card-actions">
                  {canManageSelectedTeam && <button onClick={copyTeamInviteLink}>{copy("INVITE PLAYER", "ကစားသမားဖိတ်မည်")}</button>}
                  {canManageSelectedTeam && <button className="outline" onClick={() => openTeamModal("edit", selectedTeam)}>{copy("EDIT TEAM", "အသင်းပြင်မည်")}</button>}
                </div>
              </div>

              <div className="team-facts">
                <div><span>{copy("STATE / REGION", "တိုင်း/ပြည်နယ်")}</span><b>{selectedTeamLocation?.region ?? "—"}</b></div>
                <div><span>{copy("DISTRICT / CITY", "ခရိုင်/မြို့")}</span><b>{selectedTeamLocation?.district ?? "—"}</b></div>
                <div><span>{copy("HOME TOWNSHIP", "အခြေစိုက်မြို့နယ်")}</span><b>{selectedTeamLocation?.township ?? "—"}</b></div>
                <div><span>{copy("TEAM LEVEL", "အသင်းအဆင့်")}</span><b>{selectedTeam.skill_level ?? "—"}</b></div>
              </div>

              {canManageSelectedTeam && <div className="team-management-bar">
                <div><b>{selectedTeam.looking_for_players ? copy("Recruiting is on", "ကစားသမားရှာဖွေမှု ဖွင့်ထားသည်") : copy("Recruiting is off", "ကစားသမားရှာဖွေမှု ပိတ်ထားသည်")}</b><small>{copy("Show a clear public signal when your squad needs players.", "အသင်းတွင် ကစားသမားလိုအပ်သည့်အခါ အများမြင်နိုင်သော အမှတ်အသား ပြပါ။")}</small></div>
                <button disabled={teamBusy} onClick={() => updateSelectedTeam(!selectedTeam.looking_for_players)}>{selectedTeam.looking_for_players ? copy("STOP RECRUITING", "ရှာဖွေမှုရပ်မည်") : copy("LOOKING FOR PLAYERS", "ကစားသမားရှာမည်")}</button>
              </div>}

              {inviteLink && <div className="team-share-link"><span>{copy("SHARE THIS LINK", "ဤလင့်ခ်ကို မျှဝေပါ")}</span><input readOnly value={inviteLink} aria-label={copy("Team invite link", "အသင်းဖိတ်ခေါ်လင့်ခ်")} /><button onClick={copyTeamInviteLink}>{copy("COPY AGAIN", "ထပ်ကူးမည်")}</button><small>{copy("Anyone with the link can request to join. A captain or co-captain must approve them.", "လင့်ခ်ရရှိသူတိုင်း ဝင်ခွင့်တောင်းနိုင်ပါသည်။ အသင်းခေါင်းဆောင် သို့မဟုတ် တွဲဖက်ခေါင်းဆောင်က အတည်ပြုရပါမည်။")}</small></div>}

              <div className="team-history-section">
                <div className="team-section-heading"><div><span>{copy("PUBLIC MATCH HISTORY", "အများမြင် ပွဲမှတ်တမ်း")}</span><h2>{copy("Results and form", "ရလဒ်များနှင့် အသင်းခြေစွမ်း")}</h2></div><b>{teamMatchHistory.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamHistoryOpen} aria-controls="mobile-team-history" onClick={() => setMobileTeamHistoryOpen((current) => !current)}><span>{mobileTeamHistoryOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileTeamHistoryOpen ? "−" : "+"}</b></button></div>
                <div id="mobile-team-history" className={`mobile-collapsible-content ${mobileTeamHistoryOpen ? "is-open" : ""}`}>
                  <div className="team-history-summary"><div><b>{teamMatchHistory.filter((item) => item.result === "win").length}</b><span>{copy("WINS", "နိုင်")}</span></div><div><b>{teamMatchHistory.filter((item) => item.result === "draw").length}</b><span>{copy("DRAWS", "သရေ")}</span></div><div><b>{teamMatchHistory.filter((item) => item.result === "loss").length}</b><span>{copy("LOSSES", "ရှုံး")}</span></div><div><b>{teamMatchHistory.filter((item) => item.result === "no_contest").length}</b><span>{copy("NO CONTEST", "ပွဲမဖြစ်")}</span></div></div>
                  {teamMatchHistoryLoading ? <p className="team-muted-copy">{copy("Loading team results…", "အသင်းရလဒ်များ ဖွင့်နေသည်…")}</p> : teamMatchHistory.length === 0 ? <p className="team-muted-copy">{copy("No completed results yet.", "အတည်ပြုပြီးသော ရလဒ် မရှိသေးပါ။")}</p> : <div className="team-history-list">{teamMatchHistory.map((history) => <article key={history.id}>
                    <span className={`team-form-mark ${history.result ?? "pending"}`}>{history.result === "win" ? copy("W", "နိုင်") : history.result === "draw" ? copy("D", "သ") : history.result === "loss" ? copy("L", "ရှုံး") : history.result === "no_contest" ? "—" : "…"}</span>
                    <div><b>{history.homeTeamName} <i>VS</i> {history.awayTeamName}</b><small>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(history.startsAt))} · {history.format}{history.mvpWinners.length ? ` · MVP: ${history.mvpWinners.join(", ")}` : ""}</small></div>
                    <strong>{history.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : history.outcome === "played" ? `${history.homeScore} — ${history.awayScore}` : history.resultState === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : copy("PENDING", "စောင့်နေ")}</strong>
                    {history.roomAccessible && <button onClick={() => router.push(`/matches/${history.id}`)}>→</button>}
                  </article>)}</div>}
                </div>
              </div>

              <div className="team-roster-section">
                <div className="team-section-heading"><div><span>{copy("TEAM ROSTER", "အသင်းလူစာရင်း")}</span><h2>{copy("Players on this team", "ဤအသင်းရှိ ကစားသမားများ")}</h2></div><b>{teamMembers.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamRosterOpen} aria-controls="mobile-team-roster" onClick={() => setMobileTeamRosterOpen((current) => !current)}><span>{mobileTeamRosterOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileTeamRosterOpen ? "−" : "+"}</b></button></div>
                <div id="mobile-team-roster" className={`mobile-collapsible-content ${mobileTeamRosterOpen ? "is-open" : ""}`}>
                  {teamRosterLoading ? <div className="team-empty-state compact-state"><b>{copy("Loading roster…", "လူစာရင်းဖွင့်နေသည်…")}</b></div> : <div className="team-roster-grid">
                    {teamMembers.map((member) => {
                      const memberName = member.profile?.display_name ?? copy("Player", "ကစားသမား");
                      const isCaptain = member.role === "captain";
                      const isCoCaptain = member.role === "co_captain";
                      return <article className="team-member-card" key={member.user_id}>
                        <div className="member-avatar">{member.profile?.photo_url ? <img src={member.profile.photo_url} alt={memberName} /> : memberName.slice(0, 1).toUpperCase()}</div>
                        <div><b>{memberName}</b><small>{isCaptain ? copy("Captain", "အသင်းခေါင်းဆောင်") : isCoCaptain ? copy("Co-captain", "တွဲဖက်ခေါင်းဆောင်") : member.profile?.preferred_position ? t(member.profile.preferred_position) : copy("Player", "ကစားသမား")}</small></div>
                        <span className={`role-badge ${member.role}`}>{isCaptain ? copy("CAPTAIN", "ခေါင်းဆောင်") : isCoCaptain ? copy("CO-CAPTAIN", "တွဲဖက်ခေါင်းဆောင်") : copy("PLAYER", "ကစားသမား")}</span>
                        {isSelectedTeamCaptain && !isCaptain && <div className="member-actions">
                          <button disabled={teamBusy} onClick={() => setCoCaptain(member, !isCoCaptain)}>{isCoCaptain ? copy("REMOVE CO-CAPTAIN", "တွဲဖက်တာဝန်ဖယ်မည်") : copy("MAKE CO-CAPTAIN", "တွဲဖက်ခေါင်းဆောင်လုပ်မည်")}</button>
                          <button disabled={teamBusy} onClick={() => requestCaptainTransfer(member)}>{copy("MAKE CAPTAIN", "ခေါင်းဆောင်လုပ်မည်")}</button>
                        </div>}
                        {canManageSelectedTeam && !isCaptain && member.user_id !== user.id && <button className="member-remove" disabled={teamBusy} onClick={() => removeTeamMember(member)}>{copy("REMOVE", "ဖယ်ရှားမည်")}</button>}
                      </article>;
                    })}
                  </div>}
                  {!isSelectedTeamCaptain && <button className="leave-team" disabled={teamBusy} onClick={leaveSelectedTeam}>{copy("LEAVE TEAM", "အသင်းမှထွက်မည်")}</button>}
                </div>
              </div>

              {canManageSelectedTeam && <div className="team-requests-section">
                <div className="team-section-heading"><div><span>{copy("JOIN REQUESTS", "အသင်းဝင်ခွင့်တောင်းဆိုချက်များ")}</span><h2>{copy("Players waiting for a reply", "အဖြေစောင့်နေသော ကစားသမားများ")}</h2></div><b>{teamRequests.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamRequestsOpen} aria-controls="mobile-team-requests" onClick={() => setMobileTeamRequestsOpen((current) => !current)}><span>{mobileTeamRequestsOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("REVIEW", "စစ်ဆေးရန်")}</span><b aria-hidden="true">{mobileTeamRequestsOpen ? "−" : "+"}</b></button></div>
                <div id="mobile-team-requests" className={`mobile-collapsible-content ${mobileTeamRequestsOpen ? "is-open" : ""}`}>
                  {teamRequests.length === 0 ? <p className="team-muted-copy">{copy("No pending requests right now.", "လက်ရှိ စောင့်ဆိုင်းနေသော တောင်းဆိုချက် မရှိပါ။")}</p> : <div className="team-request-list">{teamRequests.map((request) => <div key={request.id}><div className="member-avatar">{request.requester?.photo_url ? <img src={request.requester.photo_url} alt="" /> : (request.requester?.display_name ?? "P").slice(0, 1).toUpperCase()}</div><div><b>{request.requester?.display_name ?? copy("Player", "ကစားသမား")}</b><small>{request.requester?.preferred_position ? t(request.requester.preferred_position) : copy("Position not set", "ကစားနေရာမသတ်မှတ်ရသေး")}</small></div><div className="request-actions"><button disabled={teamBusy} onClick={() => decideTeamRequest(request.id, false)}>{copy("DECLINE", "ငြင်းမည်")}</button><button disabled={teamBusy} onClick={() => decideTeamRequest(request.id, true)}>{copy("APPROVE", "လက်ခံမည်")}</button></div></div>)}</div>}
                </div>
              </div>}
            </>
          )}
        </section>
      )}

      {activeTab === "admin" && adminOverview && (
        <section className="standalone-view admin-dashboard">
          <div className="admin-hero">
            <div>
              <span className="section-kicker">{copy("ADMIN CONTROL ROOM", "အက်ဒမင် ထိန်းချုပ်ခန်း")}</span>
              <h1>{copy("OPERATION OVERVIEW", "လုပ်ငန်း အခြေအနေ")}</h1>
              <p>{copy(
                "A live, privacy-safe view of Ko Kyaw Gyi's people, teams, matches, and trust signals.",
                "ကိုကျော်ကြီး၏ အသုံးပြုသူများ၊ အသင်းများ၊ ပွဲများနှင့် ယုံကြည်မှုအခြေအနေကို ကိုယ်ရေးလုံခြုံမှုရှိစွာ တစ်နေရာတည်းတွင် ကြည့်နိုင်ပါသည်။",
              )}</p>
            </div>
            <div className="admin-refresh-block">
              <small>{copy("UPDATED", "နောက်ဆုံးဖွင့်ချိန်")}</small>
              <b>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Yangon",
              }).format(new Date(adminOverview.generatedAt))}</b>
              <button disabled={adminOverviewLoading} onClick={() => loadAdminOverview(user, true)}>
                {adminOverviewLoading ? copy("REFRESHING…", "ပြန်ဖွင့်နေသည်…") : copy("REFRESH DATA ↻", "အချက်အလက် ပြန်ဖွင့်မည် ↻")}
              </button>
            </div>
          </div>

          {adminOverviewError && <div className="admin-error" role="alert">{adminOverviewError}</div>}

          <div className="admin-metric-grid">
            <article className="admin-metric-card lime"><span>{copy("USERS", "အသုံးပြုသူများ")}</span><b>{adminOverview.users.total}</b><small>+{adminOverview.users.new7Days} {copy("this week", "ယခုအပတ်")}</small></article>
            <article className="admin-metric-card"><span>{copy("ACTIVE TEAMS", "လှုပ်ရှားနေသော အသင်းများ")}</span><b>{adminOverview.teams.active}</b><small>{adminOverview.teams.total} {copy("total", "စုစုပေါင်း")}</small></article>
            <article className="admin-metric-card blue"><span>{copy("UPCOMING", "လာမည့်ပွဲများ")}</span><b>{adminOverview.matches.upcoming}</b><small>{copy("open or scheduled", "ဖွင့်ထား သို့မဟုတ် စီစဉ်ထား")}</small></article>
            <article className="admin-metric-card"><span>{copy("COMPLETED", "ပြီးဆုံးပွဲများ")}</span><b>{adminOverview.matches.completed}</b><small>{adminOverview.matches.completed30Days} {copy("in 30 days", "ရက် ၃၀ အတွင်း")}</small></article>
            <article className="admin-metric-card orange"><span>{copy("CANCELLED", "ဖျက်သိမ်းပွဲများ")}</span><b>{adminOverview.matches.cancelled}</b><small>{adminOverview.matches.cancelled30Days} {copy("in 30 days", "ရက် ၃၀ အတွင်း")}</small></article>
            <article className="admin-metric-card orange"><span>{copy("NO-SHOW RATE", "မလာသူ နှုန်း")}</span><b>{adminOverview.attendance.noShowRate}%</b><small>{adminOverview.attendance.noShows} {copy("recorded no-shows", "မလာသူ မှတ်တမ်း")}</small></article>
          </div>

          <nav className="admin-management-tabs" aria-label={copy("Admin management sections", "အက်ဒမင် စီမံခန့်ခွဲမှု ကဏ္ဍများ")}>
            <button className={adminManagementView === "users" ? "active" : ""} onClick={() => openAdminManagementView("users")}><span>01</span>{copy("USERS", "အသုံးပြုသူ")}</button>
            <button className={adminManagementView === "teams" ? "active" : ""} onClick={() => openAdminManagementView("teams")}><span>02</span>{copy("TEAMS", "အသင်း")}</button>
            <button className={adminManagementView === "matches" ? "active" : ""} onClick={() => openAdminManagementView("matches")}><span>03</span>{copy("MATCHES", "ပွဲ")}</button>
            <button className={adminManagementView === "venues" ? "active" : ""} onClick={() => openAdminManagementView("venues")}><span>04</span>{copy("VENUES", "ကွင်း")}</button>
            <button className={adminManagementView === "locations" ? "active" : ""} onClick={() => openAdminManagementView("locations")}><span>05</span>{copy("MIMU DATA", "MIMU ဒေတာ")}</button>
          </nav>

          {adminManagementView === "users" && <section className="admin-user-manager">
            <div className="admin-user-heading">
              <div>
                <span>{copy("USER MANAGEMENT", "အသုံးပြုသူ စီမံခန့်ခွဲမှု")}</span>
                <h2>{copy("FIND AND REVIEW ACCOUNTS", "အကောင့်များကို ရှာဖွေစစ်ဆေးရန်")}</h2>
                <p>{copy(
                  "Search account names or emails. Private contact details and authentication secrets are never shown here.",
                  "အကောင့်အမည် သို့မဟုတ် အီးမေးလ်ဖြင့် ရှာနိုင်ပါသည်။ ကိုယ်ပိုင်ဆက်သွယ်ရန်နှင့် အကောင့်လုံခြုံရေးအချက်အလက်များကို ဤနေရာတွင် မပြပါ။",
                )}</p>
              </div>
              <b>{adminUsersTotal}</b>
            </div>

            <form className="admin-user-search" onSubmit={searchAdminUsers}>
              <label>
                <span>{copy("NAME OR EMAIL", "အမည် သို့မဟုတ် အီးမေးလ်")}</span>
                <input
                  type="search"
                  maxLength={100}
                  value={adminUserQuery}
                  onChange={(event) => setAdminUserQuery(event.target.value)}
                  placeholder={copy("Search accounts…", "အကောင့်ရှာရန်…")}
                />
              </label>
              <button type="submit" disabled={adminUsersLoading}>{copy("SEARCH →", "ရှာမည် →")}</button>
            </form>

            <div className="admin-user-filters" aria-label={copy("Account status filters", "အကောင့်အခြေအနေ စစ်ထုတ်ရန်")}>
              {(["all", "active", "suspended"] as const).map((status) => <button
                type="button"
                key={status}
                className={adminUserStatus === status ? "active" : ""}
                onClick={() => filterAdminUsers(status)}
              >{status === "all" ? copy("ALL ACCOUNTS", "အကောင့်အားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနိုင်") : copy("SUSPENDED", "ဆိုင်းငံ့ထား")}</button>)}
            </div>

            {adminUsersError && <div className="admin-error" role="alert">{adminUsersError}</div>}
            {adminUsersLoading && adminUsers.length === 0 && <div className="admin-user-empty">{copy("Loading accounts…", "အကောင့်များ ဖွင့်နေသည်…")}</div>}
            {!adminUsersLoading && adminUsers.length === 0 && !adminUsersError && <div className="admin-user-empty"><b>{copy("NO ACCOUNTS FOUND", "အကောင့် မတွေ့ပါ")}</b><span>{copy("Try a different name, email, or status.", "အခြားအမည်၊ အီးမေးလ် သို့မဟုတ် အခြေအနေဖြင့် ရှာကြည့်ပါ။")}</span></div>}

            <div className="admin-user-list">
              {adminUsers.map((account) => <article className={`admin-user-card ${account.status}`} key={account.id}>
                <div className="admin-user-identity">
                  <div className="admin-user-avatar">{account.photoUrl ? <img src={account.photoUrl} alt="" /> : account.displayName.slice(0, 1).toUpperCase()}</div>
                  <div>
                    <div className="admin-user-title"><h3>{account.displayName}</h3>{account.isAdmin && <span className="admin-badge protected">{copy("ADMIN", "အက်ဒမင်")}</span>}<span className={`admin-badge ${account.status}`}>{account.status === "suspended" ? copy("SUSPENDED", "ဆိုင်းငံ့") : copy("ACTIVE", "အသုံးပြုနိုင်")}</span></div>
                    <p>{account.email ?? copy("No email", "အီးမေးလ်မရှိ")} {account.emailVerified ? "✓" : ""}</p>
                    <small>{account.township ?? copy("Township not set", "မြို့နယ် မသတ်မှတ်ရသေး")} · {copy("Joined", "စတင်ခဲ့")} {new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(account.createdAt))}</small>
                  </div>
                </div>

                <div className="admin-user-stats">
                  <div><b>{account.teamCount}</b><span>{copy("TEAMS", "အသင်း")}</span></div>
                  <div><b>{account.hostedMatchCount}</b><span>{copy("HOSTED", "စီစဉ်ပွဲ")}</span></div>
                  <div><b>{account.attendedCount}</b><span>{copy("ATTENDED", "တက်ရောက်")}</span></div>
                  <div><b>{account.noShowCount}</b><span>{copy("NO-SHOWS", "မလာ")}</span></div>
                  <div><b>{account.reportCount}</b><span>{copy("REPORTS", "တိုင်ကြား")}</span></div>
                </div>

                <div className="admin-user-meta">
                  <div><span>{copy("LAST SIGN-IN", "နောက်ဆုံးဝင်ချိန်")}</span><b>{account.lastSignInAt ? new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(new Date(account.lastSignInAt)) : copy("Never", "မဝင်ရသေး")}</b></div>
                  <div><span>{copy("STATUS DETAIL", "အခြေအနေ အသေးစိတ်")}</span><b>{account.status === "suspended" ? account.suspendedUntil ? copy(`Until ${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(account.suspendedUntil))}`, `${new Intl.DateTimeFormat("my-MM", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(account.suspendedUntil))} အထိ`) : copy("Until manually reactivated", "ကိုယ်တိုင် ပြန်ဖွင့်သည်အထိ") : copy("Account can use the app", "အက်ပ်ကို အသုံးပြုနိုင်သည်")}</b></div>
                </div>

                {account.moderationReason && <div className="admin-user-reason"><span>{copy("LATEST MODERATION REASON", "နောက်ဆုံး အရေးယူရသည့်အကြောင်း")}</span><p>{account.moderationReason}</p></div>}

                <div className="admin-user-actions">
                  <button type="button" onClick={() => loadAdminUserHistory(account.id)}>{selectedAdminUserId === account.id ? copy("HIDE HISTORY", "မှတ်တမ်းပိတ်မည်") : copy("VIEW AUDIT HISTORY", "အရေးယူမှုမှတ်တမ်း ကြည့်မည်")}</button>
                  <button
                    type="button"
                    className={account.status === "suspended" ? "reactivate" : "danger"}
                    disabled={account.isAdmin}
                    onClick={() => openAdminUserAction(account)}
                  >{account.isAdmin ? copy("PROTECTED ADMIN", "ကာကွယ်ထားသော အက်ဒမင်") : account.status === "suspended" ? copy("REACTIVATE ACCOUNT", "အကောင့် ပြန်ဖွင့်မည်") : copy("SUSPEND ACCOUNT", "အကောင့် ဆိုင်းငံ့မည်")}</button>
                </div>

                {selectedAdminUserId === account.id && <div className="admin-audit-history">
                  <div className="admin-audit-heading"><span>{copy("APPEND-ONLY AUDIT HISTORY", "ပြင်ဖျက်မရသော အရေးယူမှုမှတ်တမ်း")}</span><b>{adminUserHistory.length}</b></div>
                  {adminUserHistoryLoading ? <p>{copy("Loading history…", "မှတ်တမ်း ဖွင့်နေသည်…")}</p> : adminUserHistory.length === 0 ? <p>{copy("No moderation actions recorded for this account.", "ဤအကောင့်အတွက် အရေးယူမှုမှတ်တမ်း မရှိပါ။")}</p> : <div>{adminUserHistory.map((history) => <article key={history.id}>
                    <span className={`admin-audit-action ${history.action}`}>{history.action === "suspend" ? copy("SUSPENDED", "ဆိုင်းငံ့") : history.action === "unsuspend" ? copy("REACTIVATED", "ပြန်ဖွင့်") : history.action === "resolve" ? copy("REPORT RESOLVED", "တိုင်ကြားချက် ဖြေရှင်း") : copy("REPORT DISMISSED", "တိုင်ကြားချက် ပယ်ဖျက်")}</span>
                    <div><b>{history.reason ?? copy("No private notes recorded.", "သီးသန့်မှတ်ချက် မရှိပါ။")}</b><small>{history.moderatorName} · {new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yangon" }).format(new Date(history.createdAt))}</small></div>
                  </article>)}</div>}
                </div>}
              </article>)}
            </div>

            {adminUsers.length < adminUsersTotal && <button className="admin-load-more" disabled={adminUsersLoading} onClick={() => loadAdminUsers(adminUserQuery, adminUserStatus, adminUsers.length, true)}>{adminUsersLoading ? copy("LOADING…", "ဖွင့်နေသည်…") : copy("LOAD MORE ACCOUNTS", "နောက်ထပ်အကောင့်များ ဖွင့်မည်")}</button>}
          </section>}

          {adminManagementView === "teams" && <section className="admin-user-manager admin-entity-manager">
            <div className="admin-user-heading">
              <div><span>{copy("TEAM MODERATION", "အသင်း စိစစ်စီမံမှု")}</span><h2>{copy("REVIEW TEAM ACTIVITY", "အသင်းလှုပ်ရှားမှု စစ်ဆေးရန်")}</h2><p>{copy("Search teams by name, code, or township. Archive inactive or abusive teams without deleting their history.", "အသင်းအမည်၊ ကုဒ် သို့မဟုတ် မြို့နယ်ဖြင့် ရှာပါ။ မှတ်တမ်းမဖျက်ဘဲ အသုံးမပြုသော သို့မဟုတ် မသင့်လျော်သောအသင်းများကို သိမ်းဆည်းထားနိုင်သည်။")}</p></div>
              <b>{adminTeamsTotal}</b>
            </div>
            <form className="admin-user-search" onSubmit={searchAdminTeams}><label><span>{copy("NAME, CODE, OR TOWNSHIP", "အမည်၊ ကုဒ် သို့မဟုတ် မြို့နယ်")}</span><input type="search" maxLength={100} value={adminTeamQuery} onChange={(event) => setAdminTeamQuery(event.target.value)} placeholder={copy("Search teams…", "အသင်းရှာရန်…")} /></label><button type="submit" disabled={adminTeamsLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "archived"] as const).map((status) => <button key={status} className={adminTeamStatus === status ? "active" : ""} onClick={() => filterAdminTeams(status)}>{status === "all" ? copy("ALL TEAMS", "အသင်းအားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနေ") : copy("ARCHIVED", "သိမ်းထား")}</button>)}</div>
            {adminTeamsError && <div className="admin-error">{adminTeamsError}</div>}
            {adminTeamsLoading && adminTeams.length === 0 && <div className="admin-user-empty">{copy("Loading teams…", "အသင်းများ ဖွင့်နေသည်…")}</div>}
            {!adminTeamsLoading && adminTeams.length === 0 && !adminTeamsError && <div className="admin-user-empty"><b>{copy("NO TEAMS FOUND", "အသင်း မတွေ့ပါ")}</b><span>{copy("Try a different search or status.", "အခြားရှာဖွေမှု သို့မဟုတ် အခြေအနေဖြင့် စမ်းပါ။")}</span></div>}
            <div className="admin-entity-list">{adminTeams.map((team) => {
              const archiveBlocked = team.status === "active" && (team.upcomingMatchCount > 0 || team.activeChallengeCount > 0);
              return <article className={`admin-entity-card team ${team.status}`} key={team.id}>
                <header><div className="admin-entity-logo">{team.logoPath ? <img src={getTeamLogoUrl(team.logoPath)} alt="" /> : team.name.slice(0, 2).toUpperCase()}</div><div><div className="admin-user-title"><h3>{team.name}</h3><span className={`admin-badge ${team.status === "active" ? "active" : "suspended"}`}>{team.status === "active" ? copy("ACTIVE", "အသုံးပြုနေ") : copy("ARCHIVED", "သိမ်းထား")}</span></div><p>{team.teamCode} · {team.township ?? copy("Township not set", "မြို့နယ် မသတ်မှတ်ရသေး")}</p><small>{copy("Captain", "အသင်းခေါင်းဆောင်")}: {team.captainName} · {team.skillLevel ?? copy("Level not set", "အဆင့် မသတ်မှတ်ရသေး")}</small></div></header>
                {team.description && <p className="admin-entity-description">{team.description}</p>}
                <div className="admin-user-stats"><div><b>{team.memberCount}</b><span>{copy("MEMBERS", "အသင်းသား")}</span></div><div><b>{team.managerCount}</b><span>{copy("MANAGERS", "ခေါင်းဆောင်")}</span></div><div><b>{team.upcomingMatchCount}</b><span>{copy("UPCOMING", "လာမည့်ပွဲ")}</span></div><div><b>{team.totalMatchCount}</b><span>{copy("ALL MATCHES", "ပွဲအားလုံး")}</span></div><div><b>{team.activeChallengeCount}</b><span>{copy("CHALLENGES", "စိန်ခေါ်မှု")}</span></div></div>
                <div className="admin-user-meta"><div><span>{copy("CREATED", "ဖန်တီးချိန်")}</span><b>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(team.createdAt))}</b></div><div><span>{copy("RECRUITING", "ကစားသမားရှာနေ")}</span><b>{team.lookingForPlayers ? copy("Yes", "ရှာနေသည်") : copy("No", "မရှာပါ")}</b></div></div>
                {archiveBlocked && <div className="admin-entity-warning">{team.upcomingMatchCount > 0 ? copy("Cancel upcoming matches before archiving this team.", "ဤအသင်းကို သိမ်းဆည်းမထားမီ လာမည့်ပွဲများကို ဖျက်သိမ်းပါ။") : copy("Resolve active challenges before archiving this team.", "ဤအသင်းကို သိမ်းဆည်းမထားမီ လက်ရှိစိန်ခေါ်မှုများကို ဖြေရှင်းပါ။")}</div>}
                <div className="admin-user-actions"><button onClick={() => loadAdminEntityHistory("team", team.id)}>{selectedAdminEntity?.type === "team" && selectedAdminEntity.id === team.id ? copy("HIDE HISTORY", "မှတ်တမ်းပိတ်မည်") : copy("VIEW AUDIT HISTORY", "အရေးယူမှုမှတ်တမ်း")}</button><button className={team.status === "archived" ? "reactivate" : "danger"} disabled={archiveBlocked} onClick={() => openAdminTeamAction(team)}>{team.status === "archived" ? copy("RESTORE TEAM", "အသင်း ပြန်ဖွင့်မည်") : archiveBlocked ? copy("ACTION REQUIRED FIRST", "အခြားလုပ်ဆောင်ချက် လိုသည်") : copy("ARCHIVE TEAM", "အသင်း သိမ်းဆည်းမည်")}</button></div>
                {renderAdminEntityHistory("team", team.id)}
              </article>;
            })}</div>
            {adminTeams.length < adminTeamsTotal && <button className="admin-load-more" disabled={adminTeamsLoading} onClick={() => loadAdminTeams(adminTeamQuery, adminTeamStatus, adminTeams.length, true)}>{copy("LOAD MORE TEAMS", "နောက်ထပ်အသင်းများ ဖွင့်မည်")}</button>}
          </section>}

          {adminManagementView === "matches" && <section className="admin-user-manager admin-entity-manager">
            <div className="admin-user-heading"><div><span>{copy("MATCH MODERATION", "ပွဲ စိစစ်စီမံမှု")}</span><h2>{copy("REVIEW MATCH LISTINGS", "ပွဲစာရင်းများ စစ်ဆေးရန်")}</h2><p>{copy("Search by title, venue, township, or team. Administrative cancellation notifies participants and permanently records the reason.", "ပွဲအမည်၊ ကွင်း၊ မြို့နယ် သို့မဟုတ် အသင်းဖြင့် ရှာပါ။ အက်ဒမင်ဖျက်သိမ်းမှုသည် ပါဝင်သူများကို အသိပေးပြီး အကြောင်းပြချက်ကို အမြဲတမ်းမှတ်တမ်းတင်သည်။")}</p></div><b>{adminMatchesTotal}</b></div>
            <form className="admin-user-search" onSubmit={searchAdminMatches}><label><span>{copy("MATCH, VENUE, TOWNSHIP, OR TEAM", "ပွဲ၊ ကွင်း၊ မြို့နယ် သို့မဟုတ် အသင်း")}</span><input type="search" maxLength={100} value={adminMatchQuery} onChange={(event) => setAdminMatchQuery(event.target.value)} placeholder={copy("Search matches…", "ပွဲရှာရန်…")} /></label><button type="submit" disabled={adminMatchesLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "completed", "disputed", "cancelled"] as const).map((status) => <button key={status} className={adminMatchStatus === status ? "active" : ""} onClick={() => filterAdminMatches(status)}>{status === "all" ? copy("ALL MATCHES", "ပွဲအားလုံး") : status === "active" ? copy("OPEN / SCHEDULED", "ဖွင့် / စီစဉ်ထား") : status === "completed" ? copy("COMPLETED", "ပြီးဆုံး") : status === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : copy("CANCELLED", "ဖျက်သိမ်း")}</button>)}</div>
            {adminMatchesError && <div className="admin-error">{adminMatchesError}</div>}
            {adminMatchesLoading && adminMatches.length === 0 && <div className="admin-user-empty">{copy("Loading matches…", "ပွဲများ ဖွင့်နေသည်…")}</div>}
            {!adminMatchesLoading && adminMatches.length === 0 && !adminMatchesError && <div className="admin-user-empty"><b>{copy("NO MATCHES FOUND", "ပွဲ မတွေ့ပါ")}</b><span>{copy("Try a different search or status.", "အခြားရှာဖွေမှု သို့မဟုတ် အခြေအနေဖြင့် စမ်းပါ။")}</span></div>}
            <div className="admin-entity-list">{adminMatches.map((match) => {
              const canCancel = match.status === "open" || match.status === "scheduled";
              return <article className={`admin-entity-card match ${match.status}`} key={match.id}>
                <header><div className="admin-match-date"><b>{new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", timeZone: "Asia/Yangon" }).format(new Date(match.startsAt))}</b><span>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Yangon" }).format(new Date(match.startsAt))}</span></div><div><div className="admin-user-title"><h3>{match.title}</h3><span className={`admin-badge ${canCancel ? "active" : match.status === "cancelled" ? "suspended" : "protected"}`}>{match.status.toUpperCase()}</span></div><p>{match.homeTeamName} vs {match.awayTeamName ?? copy("Guests", "ဧည့်သည်များ")}</p><small>{match.venue} · {match.township ?? copy("Township not set", "မြို့နယ် မသတ်မှတ်ရသေး")} · {match.visibility === "teams" ? copy("Teams only", "အသင်းများသာ") : copy("Public", "အများမြင်")}</small></div></header>
                <div className="admin-user-stats"><div><b>{match.format}</b><span>{copy("FORMAT", "ပွဲပုံစံ")}</span></div><div><b>{match.confirmedParticipantCount}</b><span>{copy("CONFIRMED", "အတည်ပြု")}</span></div><div><b>{match.pendingRequestCount}</b><span>{copy("PENDING", "စောင့်ဆိုင်း")}</span></div><div><b>{match.openPlayerSlots + match.openTeamSlots}</b><span>{copy("OPEN SLOTS", "နေရာလွတ်")}</span></div><div><b>{match.officialOutcome === "played" ? `${match.homeScore}–${match.awayScore}` : match.officialOutcome === "no_contest" ? "NC" : "—"}</b><span>{copy("RESULT", "ရလဒ်")}</span></div></div>
                {match.lastAdminReason && <div className="admin-user-reason"><span>{copy("LATEST ADMIN ACTION", "နောက်ဆုံး အက်ဒမင်လုပ်ဆောင်ချက်")}</span><p>{match.lastAdminReason}</p></div>}
                <div className="admin-user-actions"><button onClick={() => loadAdminEntityHistory("match", match.id)}>{selectedAdminEntity?.type === "match" && selectedAdminEntity.id === match.id ? copy("HIDE HISTORY", "မှတ်တမ်းပိတ်မည်") : copy("VIEW AUDIT HISTORY", "အရေးယူမှုမှတ်တမ်း")}</button><button className="danger" disabled={!canCancel} onClick={() => openAdminMatchAction(match)}>{canCancel ? copy("CANCEL MATCH", "ပွဲ ဖျက်သိမ်းမည်") : copy("NO MODERATION ACTION", "အရေးယူရန် မရှိ")}</button></div>
                {renderAdminEntityHistory("match", match.id)}
              </article>;
            })}</div>
            {adminMatches.length < adminMatchesTotal && <button className="admin-load-more" disabled={adminMatchesLoading} onClick={() => loadAdminMatches(adminMatchQuery, adminMatchStatus, adminMatches.length, true)}>{copy("LOAD MORE MATCHES", "နောက်ထပ်ပွဲများ ဖွင့်မည်")}</button>}
          </section>}

          {adminManagementView === "venues" && <section className="admin-user-manager admin-entity-manager admin-data-manager">
            <div className="admin-user-heading"><div><span>{copy("VERIFIED VENUE DIRECTORY", "အတည်ပြုကွင်း စာရင်း")}</span><h2>{copy("MANAGE FUTSAL VENUES", "ဖူဆယ်ကွင်းများ စီမံရန်")}</h2><p>{copy("Create verified venues with exact map coordinates. Archived venues disappear from public suggestions while historical matches remain unchanged.", "တိကျသော မြေပုံကိုဩဒိနိတ်ဖြင့် အတည်ပြုကွင်း ဖန်တီးပါ။ သိမ်းဆည်းထားသောကွင်းများသည် အများသုံးအကြံပြုချက်မှ ပျောက်သော်လည်း ပွဲမှတ်တမ်းဟောင်းများ မပြောင်းပါ။")}</p></div><div className="admin-heading-action"><b>{adminVenuesTotal}</b><button onClick={() => openAdminVenueEditor()}>{copy("+ ADD VENUE", "+ ကွင်းထည့်မည်")}</button></div></div>
            <form className="admin-user-search" onSubmit={searchAdminVenues}><label><span>{copy("VENUE, ADDRESS, TOWNSHIP, OR PCODE", "ကွင်း၊ လိပ်စာ၊ မြို့နယ် သို့မဟုတ် PCode")}</span><input type="search" maxLength={100} value={adminVenueQuery} onChange={(event) => setAdminVenueQuery(event.target.value)} placeholder={copy("Search verified venues…", "အတည်ပြုကွင်း ရှာရန်…")} /></label><button type="submit" disabled={adminVenuesLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "archived"] as const).map((status) => <button key={status} className={adminVenueStatus === status ? "active" : ""} onClick={() => filterAdminVenues(status)}>{status === "all" ? copy("ALL VENUES", "ကွင်းအားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနိုင်") : copy("ARCHIVED", "သိမ်းဆည်းထား")}</button>)}</div>
            {adminVenuesError && <div className="admin-error">{adminVenuesError}</div>}
            {adminVenuesLoading && adminVenues.length === 0 && <div className="admin-user-empty">{copy("Loading venues…", "ကွင်းများ ဖွင့်နေသည်…")}</div>}
            {!adminVenuesLoading && adminVenues.length === 0 && !adminVenuesError && <div className="admin-user-empty"><b>{copy("NO VENUES FOUND", "ကွင်း မတွေ့ပါ")}</b><span>{copy("Create a verified venue or try another search.", "အတည်ပြုကွင်း ဖန်တီးပါ သို့မဟုတ် အခြားစကားလုံးဖြင့် ရှာပါ။")}</span></div>}
            <div className="admin-entity-list admin-data-list">{adminVenues.map((venue) => <article className={`admin-entity-card venue ${venue.status}`} key={venue.id}>
              <header><div className="admin-data-marker">⌖</div><div><div className="admin-user-title"><h3>{venue.name}</h3><span className={`admin-badge ${venue.status === "active" ? "active" : "suspended"}`}>{venue.status === "active" ? copy("VERIFIED", "အတည်ပြု") : copy("ARCHIVED", "သိမ်းဆည်း")}</span></div><p>{venue.address}</p><small>{venue.region} · {venue.district} · {venue.township} · {venue.pcode}</small></div></header>
              <div className="admin-user-stats"><div><b>{venue.courtType === "indoor" ? copy("Indoor", "မိုးလုံလေလုံ") : copy("Outdoor", "ပြင်ပ")}</b><span>{copy("COURT", "ကွင်းပုံစံ")}</span></div><div><b>{venue.matchCount}</b><span>{copy("MATCHES", "ပွဲ")}</span></div><div><b>{venue.upcomingMatchCount}</b><span>{copy("UPCOMING", "လာမည့်")}</span></div><div><b>{Number(venue.latitude).toFixed(4)}</b><span>LAT</span></div><div><b>{Number(venue.longitude).toFixed(4)}</b><span>LNG</span></div></div>
              <div className="admin-data-meta"><span>{copy("CONTACT", "ဆက်သွယ်ရန်")}: {venue.contactPhone ?? "—"}</span><span>{copy("VERIFIED", "အတည်ပြုချိန်")}: {new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(venue.verifiedAt))}</span></div>
              <div className="admin-user-actions three"><button onClick={() => openAdminVenueEditor(venue)}>{copy("EDIT DETAILS", "အချက်အလက်ပြင်မည်")}</button><button onClick={() => loadAdminEntityHistory("venue", venue.id)}>{selectedAdminEntity?.type === "venue" && selectedAdminEntity.id === venue.id ? copy("HIDE HISTORY", "မှတ်တမ်းပိတ်မည်") : copy("AUDIT HISTORY", "မှတ်တမ်း")}</button><button className={venue.status === "archived" ? "reactivate" : "danger"} onClick={() => openAdminVenueAction(venue)}>{venue.status === "archived" ? copy("RESTORE", "ပြန်ဖွင့်မည်") : copy("ARCHIVE", "သိမ်းဆည်းမည်")}</button></div>
              {renderAdminEntityHistory("venue", venue.id)}
            </article>)}</div>
            {adminVenues.length < adminVenuesTotal && <button className="admin-load-more" disabled={adminVenuesLoading} onClick={() => loadAdminVenues(adminVenueQuery, adminVenueStatus, adminVenues.length, true)}>{copy("LOAD MORE VENUES", "နောက်ထပ်ကွင်းများ ဖွင့်မည်")}</button>}
          </section>}

          {adminManagementView === "locations" && <section className="admin-user-manager admin-entity-manager admin-data-manager">
            <div className="admin-user-heading"><div><span>{copy("MIMU V9.4 TOWNSHIP METADATA", "MIMU V9.4 မြို့နယ်ဒေတာ")}</span><h2>{copy("CONTROL LOCATION DATA", "တည်နေရာဒေတာ စီမံရန်")}</h2><p>{copy("PCodes and source attribution are immutable. Correct display names or centroid coordinates with a reason; only completely unused records can be deactivated.", "PCode နှင့် မူရင်းရင်းမြစ်ကို မပြောင်းနိုင်ပါ။ အကြောင်းပြချက်ဖြင့် ပြသအမည် သို့မဟုတ် အလယ်မှတ်ကိုဩဒိနိတ်ကို ပြင်နိုင်ပြီး လုံးဝအသုံးမပြုသောမှတ်တမ်းကိုသာ ပိတ်နိုင်သည်။")}</p></div><b>{adminLocationsTotal}</b></div>
            <form className="admin-user-search" onSubmit={searchAdminLocations}><label><span>{copy("PCODE, REGION, DISTRICT, OR TOWNSHIP", "PCode၊ တိုင်း/ပြည်နယ်၊ ခရိုင် သို့မဟုတ် မြို့နယ်")}</span><input type="search" maxLength={100} value={adminLocationQuery} onChange={(event) => setAdminLocationQuery(event.target.value)} placeholder={copy("Search 330 MIMU records…", "MIMU မှတ်တမ်း ၃၃၀ တွင် ရှာရန်…")} /></label><button type="submit" disabled={adminLocationsLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "inactive"] as const).map((status) => <button key={status} className={adminLocationStatus === status ? "active" : ""} onClick={() => filterAdminLocations(status)}>{status === "all" ? copy("ALL LOCATIONS", "တည်နေရာအားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနိုင်") : copy("INACTIVE", "ပိတ်ထား")}</button>)}</div>
            {adminLocationsError && <div className="admin-error">{adminLocationsError}</div>}
            {adminLocationsLoading && adminLocations.length === 0 && <div className="admin-user-empty">{copy("Loading MIMU locations…", "MIMU တည်နေရာများ ဖွင့်နေသည်…")}</div>}
            {!adminLocationsLoading && adminLocations.length === 0 && !adminLocationsError && <div className="admin-user-empty"><b>{copy("NO LOCATIONS FOUND", "တည်နေရာ မတွေ့ပါ")}</b><span>{copy("Try another PCode or place name.", "အခြား PCode သို့မဟုတ် နေရာအမည်ဖြင့် ရှာပါ။")}</span></div>}
            <div className="admin-entity-list admin-data-list location-list">{adminLocations.map((location) => {
              const dependencyCount = location.profileCount + location.teamCount + location.matchCount + location.challengeCount + location.activeVenueCount;
              return <article className={`admin-entity-card location ${location.isActive ? "active" : "archived"}`} key={location.id}>
                <header><div className="admin-location-code">{location.pcode}</div><div><div className="admin-user-title"><h3>{location.township}</h3><span className={`admin-badge ${location.isActive ? "active" : "suspended"}`}>{location.isActive ? copy("ACTIVE", "အသုံးပြုနိုင်") : copy("INACTIVE", "ပိတ်ထား")}</span></div><p>{location.region} · {location.district}</p><small>{location.sourceDataset}</small></div></header>
                <div className="admin-user-stats"><div><b>{location.profileCount}</b><span>{copy("PROFILES", "ကိုယ်ရေး")}</span></div><div><b>{location.teamCount}</b><span>{copy("TEAMS", "အသင်း")}</span></div><div><b>{location.matchCount}</b><span>{copy("MATCHES", "ပွဲ")}</span></div><div><b>{location.activeVenueCount}</b><span>{copy("VENUES", "ကွင်း")}</span></div><div><b>{dependencyCount}</b><span>{copy("REFERENCES", "ချိတ်ဆက်မှု")}</span></div></div>
                <div className="admin-data-meta"><span>{Number(location.latitude).toFixed(6)}, {Number(location.longitude).toFixed(6)}</span><span>{location.adminNote ?? copy("No administrator note", "အက်ဒမင်မှတ်ချက် မရှိ")}</span></div>
                {location.isActive && dependencyCount > 0 && <div className="admin-entity-warning">{copy("Protected from deactivation because app records reference this township.", "အက်ပ်မှတ်တမ်းများက ဤမြို့နယ်ကို ချိတ်ဆက်ထားသောကြောင့် ပိတ်မရပါ။")}</div>}
                <div className="admin-user-actions three"><button onClick={() => openAdminLocationEditor(location)}>{copy("CORRECT METADATA", "ဒေတာပြင်မည်")}</button><button onClick={() => loadAdminEntityHistory("location", location.id)}>{selectedAdminEntity?.type === "location" && selectedAdminEntity.id === location.id ? copy("HIDE HISTORY", "မှတ်တမ်းပိတ်မည်") : copy("AUDIT HISTORY", "မှတ်တမ်း")}</button><button className={location.isActive ? "danger" : "reactivate"} disabled={location.isActive && dependencyCount > 0} onClick={() => openAdminLocationAction(location)}>{location.isActive ? copy("DEACTIVATE", "ပိတ်မည်") : copy("RESTORE", "ပြန်ဖွင့်မည်")}</button></div>
                {renderAdminEntityHistory("location", location.id)}
              </article>;
            })}</div>
            {adminLocations.length < adminLocationsTotal && <button className="admin-load-more" disabled={adminLocationsLoading} onClick={() => loadAdminLocations(adminLocationQuery, adminLocationStatus, adminLocations.length, true)}>{copy("LOAD MORE LOCATIONS", "နောက်ထပ်တည်နေရာများ ဖွင့်မည်")}</button>}
          </section>}

          <div className="admin-overview-grid">
            <article className="admin-panel">
              <header><span>{copy("30-DAY PULSE", "ရက် ၃၀ အခြေအနေ")}</span><b>30</b></header>
              <div className="admin-stat-list">
                <div><span>{copy("New users", "အသုံးပြုသူအသစ်")}</span><b>{adminOverview.users.new30Days}</b></div>
                <div><span>{copy("New teams", "အသင်းအသစ်")}</span><b>{adminOverview.teams.new30Days}</b></div>
                <div><span>{copy("New matches", "ပွဲအသစ်")}</span><b>{adminOverview.matches.new30Days}</b></div>
                <div><span>{copy("Completed matches", "ပြီးဆုံးပွဲ")}</span><b>{adminOverview.matches.completed30Days}</b></div>
                <div><span>{copy("Cancelled matches", "ဖျက်သိမ်းပွဲ")}</span><b>{adminOverview.matches.cancelled30Days}</b></div>
              </div>
            </article>

            <article className="admin-panel">
              <header><span>{copy("MATCH HEALTH", "ပွဲ အခြေအနေ")}</span><b>{adminOverview.matches.total}</b></header>
              <div className="admin-stat-list">
                <div><span>{copy("Played results", "ကစားပြီး ရလဒ်")}</span><b>{adminOverview.matches.playedResults}</b></div>
                <div><span>{copy("No contests", "ပွဲမဖြစ်ခဲ့")}</span><b>{adminOverview.matches.noContests}</b></div>
                <div><span>{copy("Awaiting a result", "ရလဒ် စောင့်ဆိုင်း")}</span><b>{adminOverview.matches.awaitingResult}</b></div>
                <div><span>{copy("Disputed", "ရလဒ် မကိုက်ညီ")}</span><b>{adminOverview.matches.disputed}</b></div>
              </div>
            </article>

            <article className="admin-panel trust-panel">
              <header><span>{copy("TRUST & SAFETY", "ယုံကြည်မှုနှင့် လုံခြုံရေး")}</span><b>{adminOverview.reports.open + adminOverview.reports.reviewing}</b></header>
              <div className="admin-stat-list">
                <div><span>{copy("Open reports", "ဖွင့်ထားသော တိုင်ကြားချက်")}</span><b>{adminOverview.reports.open}</b></div>
                <div><span>{copy("Under review", "စစ်ဆေးနေသည်")}</span><b>{adminOverview.reports.reviewing}</b></div>
                <div><span>{copy("Suspended users", "ဆိုင်းငံ့ထားသူ")}</span><b>{adminOverview.users.suspended}</b></div>
                <div><span>{copy("Resolved in 30 days", "ရက် ၃၀ အတွင်း ဖြေရှင်းပြီး")}</span><b>{adminOverview.reports.resolved30Days}</b></div>
              </div>
              <button onClick={() => router.push("/safety")}>{copy("OPEN MODERATION CENTER →", "စိစစ်ရေးစင်တာ ဖွင့်မည် →")}</button>
            </article>

            <article className="admin-panel">
              <header><span>{copy("DATA COVERAGE", "အချက်အလက် လွှမ်းခြုံမှု")}</span><b>KG</b></header>
              <div className="admin-stat-list">
                <div><span>{copy("Venues in matches", "ပွဲနေရာများ")}</span><b>{adminOverview.matches.venues}</b></div>
                <div><span>{copy("Townships in matches", "ပွဲရှိ မြို့နယ်များ")}</span><b>{adminOverview.matches.townships}</b></div>
                <div><span>{copy("Verified emails", "အတည်ပြု အီးမေးလ်များ")}</span><b>{adminOverview.users.emailVerified}</b></div>
                <div><span>{copy("Teams seeking players", "ကစားသမားရှာနေသော အသင်း")}</span><b>{adminOverview.teams.lookingForPlayers}</b></div>
              </div>
            </article>
          </div>

          {adminUserActionTarget && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminActionBusy && setAdminUserActionTarget(null)}>
            <section className="admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="admin-action-title" onMouseDown={(event) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminActionBusy} onClick={() => setAdminUserActionTarget(null)} aria-label={copy("Close account action", "အကောင့်အရေးယူမှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{adminUserActionTarget.status === "suspended" ? copy("REACTIVATE ACCOUNT", "အကောင့် ပြန်ဖွင့်ရန်") : copy("SUSPEND ACCOUNT", "အကောင့် ဆိုင်းငံ့ရန်")}</span>
              <h2 id="admin-action-title">{adminUserActionTarget.displayName}</h2>
              <p>{adminUserActionTarget.status === "suspended" ? copy("Restore this account's access to protected app actions.", "ဤအကောင့်ကို ကာကွယ်ထားသော အက်ပ်လုပ်ဆောင်ချက်များ ပြန်အသုံးပြုခွင့်ပေးမည်။") : copy("Block this account from protected app actions. The reason and administrator will be permanently audited.", "ဤအကောင့်ကို ကာကွယ်ထားသော အက်ပ်လုပ်ဆောင်ချက်များမှ ရပ်တန့်မည်။ အကြောင်းပြချက်နှင့် အက်ဒမင်ကို အမြဲတမ်း မှတ်တမ်းတင်ထားမည်။")}</p>
              <form onSubmit={submitAdminUserAction}>
                {adminUserActionTarget.status === "active" && <label>
                  {copy("SUSPENSION LENGTH", "ဆိုင်းငံ့မည့်ကာလ")}
                  <select value={adminSuspensionDays} onChange={(event) => setAdminSuspensionDays(event.target.value as typeof adminSuspensionDays)}>
                    <option value="1">{copy("1 day", "၁ ရက်")}</option>
                    <option value="7">{copy("7 days", "၇ ရက်")}</option>
                    <option value="30">{copy("30 days", "ရက် ၃၀")}</option>
                    <option value="indefinite">{copy("Until manually reactivated", "ကိုယ်တိုင် ပြန်ဖွင့်သည်အထိ")}</option>
                  </select>
                </label>}
                <label>
                  {copy("REQUIRED REASON", "လိုအပ်သော အကြောင်းပြချက်")}
                  <textarea required minLength={10} maxLength={1000} value={adminActionReason} onChange={(event) => setAdminActionReason(event.target.value)} placeholder={copy("Explain why this account status is changing…", "ဤအကောင့်အခြေအနေ ပြောင်းရသည့်အကြောင်း ရေးပါ…")} />
                  <small>{adminActionReason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small>
                </label>
                {adminActionError && <div className="admin-error" role="alert">{adminActionError}</div>}
                <button type="submit" className={adminUserActionTarget.status === "suspended" ? "reactivate" : "danger"} disabled={adminActionBusy}>{adminActionBusy ? copy("SAVING…", "သိမ်းနေသည်…") : adminUserActionTarget.status === "suspended" ? copy("CONFIRM REACTIVATION", "ပြန်ဖွင့်မှု အတည်ပြုမည်") : copy("CONFIRM SUSPENSION", "ဆိုင်းငံ့မှု အတည်ပြုမည်")}</button>
              </form>
            </section>
          </div>}

          {adminVenueEditorOpen && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminDataEditorBusy && setAdminVenueEditorOpen(false)}>
            <section className="admin-action-modal admin-data-editor" role="dialog" aria-modal="true" aria-labelledby="admin-venue-editor-title" onMouseDown={(event) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminDataEditorBusy} onClick={() => setAdminVenueEditorOpen(false)} aria-label={copy("Close venue editor", "ကွင်းပြင်ဆင်မှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{adminVenueForm.id ? copy("EDIT VERIFIED VENUE", "အတည်ပြုကွင်း ပြင်ရန်") : copy("NEW VERIFIED VENUE", "အတည်ပြုကွင်းအသစ်")}</span>
              <h2 id="admin-venue-editor-title">{adminVenueForm.id ? adminVenueForm.name : copy("Add a futsal venue", "ဖူဆယ်ကွင်း ထည့်ရန်")}</h2>
              <p>{copy("Use the venue's exact map pin, not only the township centroid.", "မြို့နယ်အလယ်မှတ်သာမက ကွင်း၏ တိကျသောမြေပုံနေရာကို အသုံးပြုပါ။")}</p>
              <form onSubmit={submitAdminVenue}>
                <label>{copy("MIMU TOWNSHIP", "MIMU မြို့နယ်")}<select required value={adminVenueForm.locationId} onChange={(event) => { const location = locations.find((item) => item.id === event.target.value); setAdminVenueForm((current) => ({ ...current, locationId: event.target.value, latitude: location ? String(location.latitude) : current.latitude, longitude: location ? String(location.longitude) : current.longitude })); }}><option value="">{copy("Choose a township", "မြို့နယ်ရွေးပါ")}</option>{locations.map((location) => <option key={location.id} value={location.id}>{location.region} · {location.district} · {location.township} · {location.pcode}</option>)}</select></label>
                <div className="admin-editor-grid"><label>{copy("VENUE NAME", "ကွင်းအမည်")}<input required minLength={2} maxLength={120} value={adminVenueForm.name} onChange={(event) => setAdminVenueForm((current) => ({ ...current, name: event.target.value }))} /></label><label>{copy("COURT TYPE", "ကွင်းပုံစံ")}<select value={adminVenueForm.courtType} onChange={(event) => setAdminVenueForm((current) => ({ ...current, courtType: event.target.value as "indoor" | "outdoor" }))}><option value="indoor">{copy("Indoor", "မိုးလုံလေလုံ")}</option><option value="outdoor">{copy("Outdoor", "ပြင်ပ")}</option></select></label></div>
                <label>{copy("FULL ADDRESS", "လိပ်စာအပြည့်အစုံ")}<textarea required minLength={5} maxLength={300} value={adminVenueForm.address} onChange={(event) => setAdminVenueForm((current) => ({ ...current, address: event.target.value }))} /></label>
                <div className="admin-editor-grid"><label>{copy("LATITUDE", "လတ္တီကျု")}<input type="number" step="any" min={-90} max={90} required value={adminVenueForm.latitude} onChange={(event) => setAdminVenueForm((current) => ({ ...current, latitude: event.target.value }))} /></label><label>{copy("LONGITUDE", "လောင်ဂျီကျု")}<input type="number" step="any" min={-180} max={180} required value={adminVenueForm.longitude} onChange={(event) => setAdminVenueForm((current) => ({ ...current, longitude: event.target.value }))} /></label></div>
                <div className="admin-editor-grid"><label>{copy("CONTACT PHONE (OPTIONAL)", "ဆက်သွယ်ရန်ဖုန်း (မဖြစ်မနေမဟုတ်)")}<input maxLength={30} value={adminVenueForm.contactPhone} onChange={(event) => setAdminVenueForm((current) => ({ ...current, contactPhone: event.target.value }))} /></label><label>{copy("MAPS URL (OPTIONAL)", "မြေပုံလင့်ခ် (မဖြစ်မနေမဟုတ်)")}<input type="url" maxLength={500} value={adminVenueForm.mapsUrl} onChange={(event) => setAdminVenueForm((current) => ({ ...current, mapsUrl: event.target.value }))} /></label></div>
                <label>{copy("REQUIRED AUDIT REASON", "လိုအပ်သော မှတ်တမ်းအကြောင်းပြချက်")}<textarea required minLength={10} maxLength={1000} value={adminVenueForm.reason} onChange={(event) => setAdminVenueForm((current) => ({ ...current, reason: event.target.value }))} placeholder={copy("Explain how this venue was verified or why it changed…", "ဤကွင်းကို မည်သို့အတည်ပြုခဲ့သည် သို့မဟုတ် ဘာကြောင့်ပြင်ရသည်ကို ရေးပါ…")} /><small>{adminVenueForm.reason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small></label>
                {adminDataEditorError && <div className="admin-error" role="alert">{adminDataEditorError}</div>}
                <button type="submit" disabled={adminDataEditorBusy}>{adminDataEditorBusy ? copy("SAVING…", "သိမ်းနေသည်…") : adminVenueForm.id ? copy("SAVE VERIFIED VENUE", "အတည်ပြုကွင်း သိမ်းမည်") : copy("CREATE VERIFIED VENUE", "အတည်ပြုကွင်း ဖန်တီးမည်")}</button>
              </form>
            </section>
          </div>}

          {adminLocationEditorOpen && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminDataEditorBusy && setAdminLocationEditorOpen(false)}>
            <section className="admin-action-modal admin-data-editor" role="dialog" aria-modal="true" aria-labelledby="admin-location-editor-title" onMouseDown={(event) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminDataEditorBusy} onClick={() => setAdminLocationEditorOpen(false)} aria-label={copy("Close location editor", "တည်နေရာပြင်ဆင်မှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{copy("CORRECT MIMU DISPLAY METADATA", "MIMU ပြသဒေတာ ပြင်ရန်")}</span>
              <h2 id="admin-location-editor-title">{adminLocationForm.township}</h2>
              <p>{copy("The authoritative PCode and source attribution are locked. Every correction is permanently audited.", "မူရင်း PCode နှင့် ရင်းမြစ်ကို ပြင်မရပါ။ ပြင်ဆင်မှုတိုင်းကို အမြဲတမ်း မှတ်တမ်းတင်ထားမည်။")}</p>
              <form onSubmit={submitAdminLocation}>
                <label>{copy("IMMUTABLE MIMU PCODE", "မပြောင်းနိုင်သော MIMU PCode")}<input value={adminLocationForm.pcode} readOnly /></label>
                <div className="admin-editor-grid"><label>{copy("STATE / REGION", "တိုင်း / ပြည်နယ်")}<input required minLength={2} maxLength={100} value={adminLocationForm.region} onChange={(event) => setAdminLocationForm((current) => ({ ...current, region: event.target.value }))} /></label><label>{copy("DISTRICT / CITY", "ခရိုင် / မြို့")}<input required minLength={2} maxLength={100} value={adminLocationForm.district} onChange={(event) => setAdminLocationForm((current) => ({ ...current, district: event.target.value }))} /></label></div>
                <label>{copy("TOWNSHIP", "မြို့နယ်")}<input required minLength={2} maxLength={100} value={adminLocationForm.township} onChange={(event) => setAdminLocationForm((current) => ({ ...current, township: event.target.value }))} /></label>
                <div className="admin-editor-grid"><label>{copy("CENTROID LATITUDE", "အလယ်မှတ် လတ္တီကျု")}<input type="number" step="any" min={-90} max={90} required value={adminLocationForm.latitude} onChange={(event) => setAdminLocationForm((current) => ({ ...current, latitude: event.target.value }))} /></label><label>{copy("CENTROID LONGITUDE", "အလယ်မှတ် လောင်ဂျီကျု")}<input type="number" step="any" min={-180} max={180} required value={adminLocationForm.longitude} onChange={(event) => setAdminLocationForm((current) => ({ ...current, longitude: event.target.value }))} /></label></div>
                <label>{copy("ADMIN NOTE (OPTIONAL)", "အက်ဒမင်မှတ်ချက် (မဖြစ်မနေမဟုတ်)")}<textarea maxLength={500} value={adminLocationForm.adminNote} onChange={(event) => setAdminLocationForm((current) => ({ ...current, adminNote: event.target.value }))} placeholder={copy("Document a local spelling or centroid correction…", "ဒေသအမည်စာလုံးပေါင်း သို့မဟုတ် အလယ်မှတ်ပြင်ဆင်မှုကို မှတ်တမ်းတင်ပါ…")} /></label>
                <label>{copy("REQUIRED AUDIT REASON", "လိုအပ်သော မှတ်တမ်းအကြောင်းပြချက်")}<textarea required minLength={10} maxLength={1000} value={adminLocationForm.reason} onChange={(event) => setAdminLocationForm((current) => ({ ...current, reason: event.target.value }))} placeholder={copy("State the evidence for this correction…", "ဤပြင်ဆင်မှုအတွက် အထောက်အထားကို ရေးပါ…")} /><small>{adminLocationForm.reason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small></label>
                {adminDataEditorError && <div className="admin-error" role="alert">{adminDataEditorError}</div>}
                <button type="submit" disabled={adminDataEditorBusy}>{adminDataEditorBusy ? copy("SAVING…", "သိမ်းနေသည်…") : copy("SAVE MIMU CORRECTION", "MIMU ပြင်ဆင်မှု သိမ်းမည်")}</button>
              </form>
            </section>
          </div>}

          {adminEntityActionTarget && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminEntityActionBusy && setAdminEntityActionTarget(null)}>
            <section className="admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="admin-entity-action-title" onMouseDown={(event) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminEntityActionBusy} onClick={() => setAdminEntityActionTarget(null)} aria-label={copy("Close moderation action", "စီမံအရေးယူမှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{adminEntityActionTarget.type === "match" ? copy("CANCEL MATCH", "ပွဲ ဖျက်သိမ်းရန်") : adminEntityActionTarget.type === "team" ? adminEntityActionTarget.action === "archive" ? copy("ARCHIVE TEAM", "အသင်း သိမ်းဆည်းရန်") : copy("RESTORE TEAM", "အသင်း ပြန်ဖွင့်ရန်") : adminEntityActionTarget.type === "venue" ? adminEntityActionTarget.action === "archive" ? copy("ARCHIVE VENUE", "ကွင်း သိမ်းဆည်းရန်") : copy("RESTORE VENUE", "ကွင်း ပြန်ဖွင့်ရန်") : adminEntityActionTarget.action === "deactivate" ? copy("DEACTIVATE MIMU LOCATION", "MIMU တည်နေရာ ပိတ်ရန်") : copy("RESTORE MIMU LOCATION", "MIMU တည်နေရာ ပြန်ဖွင့်ရန်")}</span>
              <h2 id="admin-entity-action-title">{adminEntityActionTarget.type === "match" ? adminEntityActionTarget.entity.title : adminEntityActionTarget.type === "location" ? `${adminEntityActionTarget.entity.township} · ${adminEntityActionTarget.entity.pcode}` : adminEntityActionTarget.entity.name}</h2>
              <p>{adminEntityActionTarget.type === "match" ? copy("This permanently cancels active participation and join requests. Every participant and team manager will be notified.", "ဤလုပ်ဆောင်ချက်သည် ပါဝင်မှုနှင့် ဝင်ခွင့်တောင်းဆိုချက်များကို အပြီးတိုင် ဖျက်သိမ်းပြီး ပါဝင်သူနှင့် အသင်းခေါင်းဆောင်အားလုံးကို အသိပေးမည်။") : adminEntityActionTarget.type === "team" ? adminEntityActionTarget.action === "archive" ? copy("The team disappears from active search while its history remains intact.", "အသင်းသည် ရှာဖွေမှုမှ ပျောက်သွားသော်လည်း မှတ်တမ်းများ မပျက်ပါ။") : copy("The team returns to active search and interactions.", "အသင်းသည် ရှာဖွေမှုနှင့် လုပ်ဆောင်ချက်များတွင် ပြန်ပေါ်လာမည်။") : adminEntityActionTarget.type === "venue" ? adminEntityActionTarget.action === "archive" ? copy("The venue disappears from public suggestions. Existing match history is preserved.", "ကွင်းသည် အများသုံးအကြံပြုချက်မှ ပျောက်သော်လည်း ပွဲမှတ်တမ်းဟောင်းများ မပျက်ပါ။") : copy("The verified venue becomes available in public suggestions again.", "အတည်ပြုကွင်းကို အများသုံးအကြံပြုချက်တွင် ပြန်အသုံးပြုနိုင်မည်။") : adminEntityActionTarget.action === "deactivate" ? copy("This unused MIMU record will be removed from every new location selector. Its PCode and audit history are preserved.", "အသုံးမပြုသော MIMU မှတ်တမ်းကို တည်နေရာရွေးချယ်မှုအသစ်များမှ ဖယ်ရှားမည်။ PCode နှင့် မှတ်တမ်းကို ဆက်လက်သိမ်းထားမည်။") : copy("This MIMU record returns to every location selector.", "ဤ MIMU မှတ်တမ်းကို တည်နေရာရွေးချယ်မှုများတွင် ပြန်အသုံးပြုနိုင်မည်။")}</p>
              <form onSubmit={submitAdminEntityAction}>
                <label>{copy("REQUIRED REASON", "လိုအပ်သော အကြောင်းပြချက်")}<textarea required minLength={10} maxLength={1000} value={adminEntityReason} onChange={(event) => setAdminEntityReason(event.target.value)} placeholder={copy("Explain why this moderation action is necessary…", "ဤစီမံအရေးယူမှု လိုအပ်ရသည့်အကြောင်း ရေးပါ…")} /><small>{adminEntityReason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small></label>
                {adminEntityActionError && <div className="admin-error" role="alert">{adminEntityActionError}</div>}
                <button type="submit" className={adminEntityActionTarget.action === "restore" ? "reactivate" : "danger"} disabled={adminEntityActionBusy}>{adminEntityActionBusy ? copy("SAVING…", "သိမ်းနေသည်…") : adminEntityActionTarget.type === "match" ? copy("CONFIRM MATCH CANCELLATION", "ပွဲဖျက်သိမ်းမှု အတည်ပြုမည်") : adminEntityActionTarget.type === "team" ? adminEntityActionTarget.action === "archive" ? copy("CONFIRM TEAM ARCHIVE", "အသင်းသိမ်းဆည်းမှု အတည်ပြုမည်") : copy("CONFIRM TEAM RESTORE", "အသင်းပြန်ဖွင့်မှု အတည်ပြုမည်") : adminEntityActionTarget.type === "venue" ? adminEntityActionTarget.action === "archive" ? copy("CONFIRM VENUE ARCHIVE", "ကွင်းသိမ်းဆည်းမှု အတည်ပြုမည်") : copy("CONFIRM VENUE RESTORE", "ကွင်းပြန်ဖွင့်မှု အတည်ပြုမည်") : adminEntityActionTarget.action === "deactivate" ? copy("CONFIRM LOCATION DEACTIVATION", "တည်နေရာပိတ်မှု အတည်ပြုမည်") : copy("CONFIRM LOCATION RESTORE", "တည်နေရာပြန်ဖွင့်မှု အတည်ပြုမည်")}</button>
              </form>
            </section>
          </div>}
        </section>
      )}

      {activeTab === "profile" && (
        <section className="standalone-view profile-view">
          <div className="profile-hero">
            <div className="profile-avatar">
              {profile?.photo_url ? <img src={profile.photo_url} alt={profile.display_name} /> : (profile?.display_name?.slice(0, 1).toUpperCase() ?? user?.email?.slice(0, 1).toUpperCase() ?? "P")}
            </div>
            <div>
              <span>{profileLoaded && profile?.onboarded_at ? copy("VERIFIED PLAYER PROFILE", "အတည်ပြုထားသော ကစားသမားအချက်အလက်") : copy("PROFILE SETUP NEEDED", "ကိုယ်ရေးအချက်အလက် ဖြည့်ရန်လိုအပ်သည်")}</span>
              <h1>{profile?.display_name ?? user?.email?.split("@")[0] ?? "Player"}</h1>
              <p>{user?.email}</p>
            </div>
            <div className={`profile-hero-actions ${mobileProfileMenuOpen ? "mobile-expanded" : ""}`}>
              <button className="profile-trust-action" onClick={() => router.push("/safety")}>{copy("TRUST & SAFETY", "ယုံကြည်မှုနှင့် လုံခြုံရေး")}</button>
              <button className="profile-edit-action" onClick={() => setProfileOpen(true)}>{copy("EDIT PROFILE", "ကိုယ်ရေးအချက်အလက် ပြင်မည်")}</button>
              <button className="profile-signout-action" onClick={signOut}>{copy("SIGN OUT", "အကောင့်ထွက်မည်")}</button>
              <button className="profile-more-action" type="button" aria-expanded={mobileProfileMenuOpen} onClick={() => setMobileProfileMenuOpen((current) => !current)}>{mobileProfileMenuOpen ? copy("LESS", "ပိတ်ရန်") : copy("MORE", "နောက်ထပ်")}</button>
            </div>
          </div>
          <div className="profile-stats">
            <div><b>{selectedProfileLocation?.region ?? "—"}</b><span>{copy("STATE / REGION", "တိုင်း/ပြည်နယ်")}</span></div>
            <div><b>{selectedProfileLocation?.district ?? "—"}</b><span>{copy("DISTRICT / CITY", "ခရိုင်/မြို့")}</span></div>
            <div><b>{selectedProfileLocation?.township ?? profile?.area ?? "—"}</b><span>{copy("TOWNSHIP", "မြို့နယ်")}</span></div>
            <div><b>{profile?.skill_level ?? "—"}</b><span>{copy("SKILL", "အဆင့်")}</span></div>
          </div>
          <section className="profile-details-block">
            <div className="profile-mobile-section-heading">
              <div><span>{copy("PLAYER DETAILS", "ကစားသမားအချက်အလက်")}</span><h2>{copy("Availability and position", "အားလပ်ချိန်နှင့် ကစားနေရာ")}</h2></div>
              <button type="button" className="mobile-section-toggle" aria-expanded={mobileProfileDetailsOpen} aria-controls="mobile-profile-details" onClick={() => setMobileProfileDetailsOpen((current) => !current)}><span>{mobileProfileDetailsOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileProfileDetailsOpen ? "−" : "+"}</b></button>
            </div>
            <div id="mobile-profile-details" className={`profile-panels mobile-collapsible-content ${mobileProfileDetailsOpen ? "is-open" : ""}`}>
              <div>
                <span>{t("AVAILABILITY")}</span>
                <h3>{availabilitySummary(profile?.availability_slots)}</h3>
                <p>{copy("Shown to captains when you request to join a match.", "ပွဲဝင်ခွင့်တောင်းသည့်အခါ အသင်းခေါင်းဆောင်များ မြင်နိုင်သည်။")}</p>
                <button onClick={() => setProfileOpen(true)}>{t("UPDATE")}</button>
              </div>
              <div>
                <span>{copy("PLAYER DETAILS", "ကစားသမားအချက်အလက်")}</span>
                <h3>{profile?.preferred_position ? t(profile.preferred_position) : copy("Position not set", "ကစားနေရာ မသတ်မှတ်ရသေးပါ")}</h3>
                <p>{privateContact?.contact_number ? copy("Private contact saved separately.", "ကိုယ်ပိုင်ဆက်သွယ်ရန်ကို သီးခြားသိမ်းထားသည်။") : copy("Emergency/contact information is stored separately and shown only to you in this MVP slice.", "အရေးပေါ်/ဆက်သွယ်ရန်အချက်အလက်များကို သီးခြားသိမ်းထားပြီး ဤအဆင့်တွင် သင်တစ်ဦးတည်းသာမြင်နိုင်သည်။")}</p>
                <button onClick={() => setProfileOpen(true)}>{copy("MANAGE PRIVATE INFO", "ကိုယ်ပိုင်အချက်အလက် စီမံမည်")}</button>
              </div>
            </div>
          </section>
          <div className="profile-history-section">
            <div className="team-section-heading"><div><span>{copy("PLAYER MATCH HISTORY", "ကစားသမား ပွဲမှတ်တမ်း")}</span><h2>{copy("Your completed games", "သင်ကစားပြီးသောပွဲများ")}</h2></div><b>{myMatchHistory.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileProfileHistoryOpen} aria-controls="mobile-profile-history" onClick={() => setMobileProfileHistoryOpen((current) => !current)}><span>{mobileProfileHistoryOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileProfileHistoryOpen ? "−" : "+"}</b></button></div>
            <div id="mobile-profile-history" className={`mobile-collapsible-content ${mobileProfileHistoryOpen ? "is-open" : ""}`}>
              <div className="profile-history-metrics"><div><b>{myMatchHistory.filter((item) => item.attendanceStatus === "attended").length}</b><span>{copy("ATTENDED", "တက်ရောက်")}</span></div><div><b>{myMatchHistory.filter((item) => item.attendanceStatus === "no_show").length}</b><span>{copy("NO-SHOW", "မလာ")}</span></div><div><b>{myMatchHistory.filter((item) => item.isMvp).length}</b><span>{copy("MVP AWARDS", "အကောင်းဆုံးဆု")}</span></div></div>
              {myMatchHistoryLoading ? <p className="team-muted-copy">{copy("Loading your history…", "သင့်ပွဲမှတ်တမ်း ဖွင့်နေသည်…")}</p> : myMatchHistory.length === 0 ? <p className="team-muted-copy">{copy("Your post-match records will appear here.", "သင့်ပွဲပြီးနောက် မှတ်တမ်းများကို ဤနေရာတွင် မြင်ရမည်။")}</p> : <div className="profile-history-list">{myMatchHistory.slice(0, 8).map((history) => <article key={history.id}>
                <div><span>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(history.startsAt))}</span><b>{history.homeTeamName} vs {history.awayTeamName}</b><small>{history.attendanceStatus ? copy(`Attendance: ${attendanceLabel(history.attendanceStatus)}`, `တက်ရောက်မှု: ${attendanceLabel(history.attendanceStatus)}`) : copy("Attendance pending", "တက်ရောက်မှု စောင့်နေသည်")}{history.isMvp ? ` · ${copy("MATCH MVP", "ပွဲစဉ်အကောင်းဆုံး")}` : ""}</small></div>
                <strong>{history.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : history.outcome === "played" ? `${history.homeScore} — ${history.awayScore}` : history.resultState === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : copy("PENDING", "စောင့်နေ")}</strong>
                {history.roomAccessible && <button onClick={() => router.push(`/matches/${history.id}`)}>→</button>}
              </article>)}</div>}
            </div>
          </div>
        </section>
      )}

      <nav className="mobile-nav" style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }} aria-label={language === "MM" ? "မိုဘိုင်း လမ်းညွှန်" : "Mobile navigation"}>
        {navItems.map(([id, icon, label]) => (
          <button className={`${activeTab === id ? "active" : ""} ${id === "create" ? "create" : ""}`} key={id} onClick={() => navigate(id)}>
            <span>{icon}</span><small>{label}</small>
          </button>
        ))}
      </nav>

      {authOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setAuthOpen(false)}>
          <section className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setAuthOpen(false)} aria-label={language === "MM" ? "အကောင့်ပုံစံပိတ်ရန်" : "Close account form"}>×</button>
            <span className="section-kicker">{language === "MM" ? "ကိုကျော်ကြီး အကောင့်" : "KO KYAW GYI ACCOUNT"}</span>
            <h2 id="auth-title">{authMode === "signin" ? (language === "MM" ? "ပြန်လည်ကြိုဆိုပါသည်" : "WELCOME BACK") : (language === "MM" ? "အကောင့်ဖန်တီးပါ" : "CREATE ACCOUNT")}</h2>
            <p>{language === "MM" ? "ပွဲဖန်တီးရန်၊ အသင်းဝင်ရန်နှင့် သင့်ပွဲများကို စီမံရန် အကောင့်ဝင်ပါ။" : "Sign in to create matches, join teams, and manage your games."}</p>
            <form onSubmit={submitAuth}>
              <label>
                {language === "MM" ? "အီးမေးလ်" : "EMAIL"}
                <input type="email" required autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" />
              </label>
              <label>
                {language === "MM" ? "စကားဝှက်" : "PASSWORD"}
                <input type="password" required minLength={8} autoComplete={authMode === "signin" ? "current-password" : "new-password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="••••••••" />
              </label>
              {authError && <div className="auth-error" role="alert">{authError}</div>}
              <button type="submit" disabled={authBusy}>{authBusy ? (language === "MM" ? "ခဏစောင့်ပါ..." : "PLEASE WAIT...") : authMode === "signin" ? (language === "MM" ? "အကောင့်ဝင်မည် →" : "SIGN IN →") : (language === "MM" ? "အကောင့်ဖန်တီးမည် →" : "CREATE ACCOUNT →")}</button>
            </form>
            <button className="auth-switch" onClick={() => { setAuthMode(authMode === "signin" ? "signup" : "signin"); setAuthError(""); }}>
              {authMode === "signin" ? (language === "MM" ? "အကောင့်မရှိသေးပါက အသစ်ဖန်တီးပါ" : "New here? Create an account") : (language === "MM" ? "အကောင့်ရှိပြီးသားလား? အကောင့်ဝင်ပါ" : "Already have an account? Sign in")}
            </button>
            <small className="auth-provider">{language === "MM" ? "Supabase Auth ဖြင့် လုံခြုံစွာအသုံးပြုထားသည်" : "Secured with Supabase Auth"}</small>
          </section>
        </div>
      )}

      {profileOpen && user && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => profile?.onboarded_at && setProfileOpen(false)}>
          <section className="profile-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title" onMouseDown={(event) => event.stopPropagation()}>
            {profile?.onboarded_at && <button className="modal-close" onClick={() => setProfileOpen(false)} aria-label={copy("Close profile form", "ကိုယ်ရေးအချက်အလက်ပုံစံ ပိတ်ရန်")}>×</button>}
            <span className="section-kicker">{copy("PLAYER SETUP", "ကစားသမားအချက်အလက်")}</span>
            <h2 id="profile-title">{profile?.onboarded_at ? copy("EDIT PROFILE", "ကိုယ်ရေးအချက်အလက် ပြင်မည်") : copy("COMPLETE YOUR PROFILE", "ကိုယ်ရေးအချက်အလက် ဖြည့်ပါ")}</h2>
            <p>{copy("This helps captains match you with the right games. Private contact details stay owner-only for now.", "သင့်အတွက် ကိုက်ညီသည့်ပွဲများ ချိတ်ဆက်နိုင်ရန် အသုံးပြုမည်။ ကိုယ်ပိုင်ဆက်သွယ်ရန်အချက်အလက်များကို ယခုအဆင့်တွင် သင်တစ်ဦးတည်းသာ မြင်နိုင်သည်။")}</p>
            <form className="profile-form" onSubmit={submitProfile}>
              <label className="wide">{copy("PLAYER NAME", "ကစားသမားအမည်")}<input required minLength={2} value={profileForm.display_name} onChange={(event) => setProfileForm((current) => ({ ...current, display_name: event.target.value }))} placeholder={copy("Ko Kyaw Gyi", "ကိုကျော်ကြီး")} /></label>
              <div className="photo-upload wide">
                <div className="profile-avatar">
                  {profileForm.photo_url ? <img src={profileForm.photo_url} alt={profileForm.display_name || "Profile"} /> : (profileForm.display_name.slice(0, 1).toUpperCase() || "KG")}
                </div>
                <label className="upload-button">
                  {photoUploading ? copy("UPLOADING...", "တင်နေသည်...") : copy("UPLOAD PHOTO", "ဓာတ်ပုံတင်မည်")}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={photoUploading} onChange={(event) => uploadProfilePhoto(event.target.files?.[0] ?? null)} />
                </label>
                <small>{copy("PNG, JPG, WebP or GIF. Max 5MB.", "PNG, JPG, WebP သို့မဟုတ် GIF။ အများဆုံး ၅MB။")}</small>
              </div>
              <label>{copy("STATE / REGION", "တိုင်း/ပြည်နယ်")}<select value={profileForm.region} onChange={(event) => updateProfileLocation({ region: event.target.value })}>{regionOptions.map((region) => <option value={region} key={region}>{region}</option>)}</select></label>
              <label>{copy("DISTRICT / CITY", "ခရိုင်/မြို့")}<select value={profileForm.district} onChange={(event) => updateProfileLocation({ district: event.target.value })}>{districtOptions.map((district) => <option value={district} key={district}>{district}</option>)}</select></label>
              <label>{copy("TOWNSHIP", "မြို့နယ်")}<select value={profileForm.location_id} onChange={(event) => updateProfileLocation({ location_id: event.target.value })}>{profileTownshipOptions.map((location) => <option value={location.id} key={location.id}>{location.township} · {location.pcode}</option>)}</select></label>
              <label>{copy("POSITION", "ကစားသည့်နေရာ")}<select value={profileForm.preferred_position} onChange={(event) => setProfileForm((current) => ({ ...current, preferred_position: event.target.value as PreferredPosition }))}>{positionOptions.map((position) => <option value={position} key={position}>{t(position)}</option>)}</select></label>
              <label>{copy("SKILL LEVEL", "ကစားအဆင့်")}<select value={profileForm.skill_level} onChange={(event) => setProfileForm((current) => ({ ...current, skill_level: event.target.value as SkillLevel }))}>{skillOptions.map((skill) => <option value={skill} key={skill}>{t(skill)}</option>)}</select></label>
              <button type="button" className="profile-form-section-toggle wide" aria-expanded={mobileProfileExtrasOpen} aria-controls="mobile-profile-availability" onClick={() => setMobileProfileExtrasOpen((current) => !current)}><span>{copy("AVAILABILITY", "အားလပ်ချိန်")}</span><b>{mobileProfileExtrasOpen ? "−" : "+"}</b></button>
              <div id="mobile-profile-availability" className={`availability-picker wide mobile-profile-extra ${mobileProfileExtrasOpen ? "is-open" : ""}`}>
                <span>{copy("AVAILABILITY", "အားလပ်ချိန်")}</span>
                <div>
                  {availabilityOptions.map((option) => (
                    <button type="button" className={profileForm.availability_slots.includes(option.id) ? "active" : ""} onClick={() => toggleAvailability(option.id)} key={option.id}>
                      {language === "MM" ? option.mm : option.en}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="profile-form-section-toggle wide" aria-expanded={mobileProfilePrivateOpen} aria-controls="mobile-profile-private" onClick={() => setMobileProfilePrivateOpen((current) => !current)}><span>{copy("PRIVATE CONTACT", "ကိုယ်ပိုင်ဆက်သွယ်ရန်")}</span><b>{mobileProfilePrivateOpen ? "−" : "+"}</b></button>
              <div id="mobile-profile-private" className={`private-fields wide mobile-profile-extra ${mobileProfilePrivateOpen ? "is-open" : ""}`}>
                <span>{copy("PRIVATE CONTACT", "ကိုယ်ပိုင်ဆက်သွယ်ရန်")}</span>
                <label>{copy("PHONE / CONTACT", "ဖုန်း / ဆက်သွယ်ရန်")}<input value={profileForm.contact_number} onChange={(event) => setProfileForm((current) => ({ ...current, contact_number: event.target.value }))} placeholder="+95..." /></label>
                <label>{copy("EMERGENCY NAME", "အရေးပေါ်ဆက်သွယ်ရန် အမည်")}<input value={profileForm.emergency_contact_name} onChange={(event) => setProfileForm((current) => ({ ...current, emergency_contact_name: event.target.value }))} /></label>
                <label>{copy("EMERGENCY PHONE", "အရေးပေါ်ဖုန်း")}<input value={profileForm.emergency_contact_phone} onChange={(event) => setProfileForm((current) => ({ ...current, emergency_contact_phone: event.target.value }))} /></label>
              </div>
              {profileError && <div className="auth-error wide" role="alert">{profileError}</div>}
              <button type="submit" disabled={profileBusy}>{profileBusy ? copy("SAVING...", "သိမ်းနေသည်...") : copy("SAVE PROFILE →", "ကိုယ်ရေးအချက်အလက် သိမ်းမည် →")}</button>
            </form>
          </section>
        </div>
      )}

      {teamModalOpen && user && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => !teamBusy && setTeamModalOpen(false)}>
          <section className="team-modal" role="dialog" aria-modal="true" aria-labelledby="team-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" disabled={teamBusy} onClick={() => setTeamModalOpen(false)} aria-label={copy("Close team form", "အသင်းပုံစံ ပိတ်ရန်")}>×</button>
            <span className="section-kicker">{teamModalMode === "create" ? copy("NEW SQUAD", "အသင်းအသစ်") : copy("TEAM SETTINGS", "အသင်းအချက်အလက်")}</span>
            <h2 id="team-modal-title">{teamModalMode === "create" ? copy("CREATE TEAM", "အသင်းဖန်တီးမည်") : copy("EDIT TEAM", "အသင်းပြင်မည်")}</h2>
            <p>{copy("Your name, township, skill level, and recruiting status make this team useful from day one.", "အသင်းအမည်၊ မြို့နယ်၊ ကစားအဆင့်နှင့် ကစားသမားရှာဖွေမှု အခြေအနေတို့ကို ဖြည့်သွင်းပါ။")}</p>
            <form className="team-form" onSubmit={submitTeam}>
              <label className="wide">{copy("TEAM NAME", "အသင်းအမည်")}<input required minLength={2} value={teamForm.name} onChange={(event) => setTeamForm((current) => ({ ...current, name: event.target.value }))} placeholder={copy("e.g. Yangon United Five", "ဥပမာ - Yangon United Five")} /></label>
              <label className="team-description-field wide">
                {copy("TEAM DESCRIPTION", "အသင်းအကြောင်း")}
                <textarea maxLength={400} rows={4} value={teamForm.description} onChange={(event) => setTeamForm((current) => ({ ...current, description: event.target.value }))} placeholder={copy("Tell players about your team’s style, pace, and who you want to play with.", "အသင်း၏ ကစားပုံ၊ စိတ်ဓာတ်နှင့် အတူကစားလိုသူများအကြောင်း ရေးပါ။")} />
                <small>{teamForm.description.length}/400 {copy("characters", "စာလုံး")}</small>
              </label>
              <div className="team-logo-editor wide">
                <div className="team-logo-editor-header">
                  <div><b>{copy("TEAM LOGO", "အသင်းလိုဂို")}</b><small>{copy("Upload an image, then drag it into place and zoom for a square team logo.", "ပုံတင်ပြီးနောက် စတုရန်းအသင်းလိုဂိုအတွက် နေရာရွှေ့ပြီး ချဲ့ပါ။")}</small></div>
                  <label className="upload-button">{teamLogoFile ? copy("CHANGE IMAGE", "ပုံပြောင်းမည်") : copy("UPLOAD IMAGE", "ပုံတင်မည်")}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => stageTeamLogo(event.target.files?.[0] ?? null)} /></label>
                </div>
                {teamLogoPreviewUrl ? (teamLogoRenderSize ? (
                  <div className="team-logo-crop-layout">
                    <div className="team-logo-crop-frame" onPointerDown={beginTeamLogoDrag} onPointerMove={moveTeamLogoDrag} onPointerUp={endTeamLogoDrag} onPointerCancel={endTeamLogoDrag} aria-label={copy("Drag image to reposition it", "ပုံကို နေရာရွှေ့ရန် ဆွဲပါ")}>
                      <img className="team-logo-crop-image" src={teamLogoPreviewUrl} alt={copy("Team logo crop preview", "အသင်းလိုဂို ဖြတ်တောက်မှု အစမ်းမြင်ကွင်း")} style={{ width: `${teamLogoRenderSize.width}px`, height: `${teamLogoRenderSize.height}px`, left: `${50 + (teamLogoCrop.x / TEAM_LOGO_CROP_FRAME_SIZE) * 100}%`, top: `${50 + (teamLogoCrop.y / TEAM_LOGO_CROP_FRAME_SIZE) * 100}%` }} />
                      <span>{copy("DRAG TO REPOSITION", "နေရာရွှေ့ရန် ဆွဲပါ")}</span>
                    </div>
                    <div className="team-logo-crop-controls">
                      <div><span>{copy("ADJUST IMAGE", "ပုံကို ချိန်ညှိပါ")}</span><b>{copy("Move and zoom your logo", "လိုဂို၏ နေရာနှင့် အရွယ်အစားကို ချိန်ညှိပါ")}</b></div>
                      <label className="team-logo-zoom-control"><span>{copy("ZOOM", "ချဲ့ရန်")}</span><input type="range" min="1" max="3" step="0.01" value={teamLogoCrop.zoom} onChange={(event) => updateTeamLogoCrop({ zoom: Number(event.target.value) })} aria-valuetext={`${Math.round(teamLogoCrop.zoom * 100)}%`} /><b>{Math.round(teamLogoCrop.zoom * 100)}%</b></label>
                      <button type="button" onClick={() => setTeamLogoCrop(defaultTeamLogoCrop)}>{copy("RESET POSITION", "နေရာပြန်သတ်မှတ်မည်")}</button>
                      <small>{copy("The adjusted square image is saved when you save the team.", "အသင်းကို သိမ်းဆည်းသည့်အခါ ချိန်ညှိထားသော စတုရန်းပုံကို သိမ်းဆည်းပေးပါမည်။")}</small>
                    </div>
                  </div>
                ) : <div className="team-logo-crop-loading">{copy("Loading image…", "ပုံဖွင့်နေသည်…")}</div>) : (
                  <div className="team-logo-current">
                    {selectedTeam?.logo_path ? <img src={getTeamLogoUrl(selectedTeam.logo_path)} alt={copy("Current team logo", "လက်ရှိအသင်းလိုဂို")} /> : <span>+</span>}
                    <small>{selectedTeam?.logo_path ? copy("Upload a new image to reposition or replace the current logo.", "လက်ရှိလိုဂိုကို အစားထိုးရန် သို့မဟုတ် နေရာပြောင်းရန် ပုံအသစ်တင်ပါ။") : copy("PNG, JPG, or WebP. Up to 5MB.", "PNG၊ JPG သို့မဟုတ် WebP။ ၅MB အထိ။")}</small>
                  </div>
                )}
              </div>
              <label>{copy("STATE / REGION", "တိုင်း/ပြည်နယ်")}<select value={teamForm.region} onChange={(event) => updateTeamLocation({ region: event.target.value })}>{regionOptions.map((region) => <option value={region} key={region}>{region}</option>)}</select></label>
              <label>{copy("DISTRICT / CITY", "ခရိုင်/မြို့")}<select value={teamForm.district} onChange={(event) => updateTeamLocation({ district: event.target.value })}>{teamDistrictOptions.map((district) => <option value={district} key={district}>{district}</option>)}</select></label>
              <label>{copy("HOME TOWNSHIP", "အခြေစိုက်မြို့နယ်")}<select required value={teamForm.location_id} onChange={(event) => updateTeamLocation({ location_id: event.target.value })}>{teamTownshipOptions.map((location) => <option value={location.id} key={location.id}>{location.township} · {location.pcode}</option>)}</select></label>
              <label>{copy("TEAM SKILL LEVEL", "အသင်းကစားအဆင့်")}<select value={teamForm.skill_level} onChange={(event) => setTeamForm((current) => ({ ...current, skill_level: event.target.value as SkillLevel }))}>{skillOptions.map((skill) => <option value={skill} key={skill}>{t(skill)}</option>)}</select></label>
              <label className="team-checkbox wide"><input type="checkbox" checked={teamForm.looking_for_players} onChange={(event) => setTeamForm((current) => ({ ...current, looking_for_players: event.target.checked }))} /><span><b>{copy("LOOKING FOR PLAYERS", "ကစားသမားရှာနေသည်")}</b><small>{copy("Show a public badge so players know your squad is recruiting.", "အသင်းကစားသမားလိုအပ်နေကြောင်း အများမြင်နိုင်သော အမှတ်အသား ပြပါ။")}</small></span></label>
              {teamModalMode === "edit" && selectedTeam && <div className="team-code wide"><span>{copy("SHARE CODE", "မျှဝေရန်ကုဒ်")}</span><b>{selectedTeam.team_code}</b><small>{copy("Use Invite player to create the shareable join link.", "မျှဝေနိုင်သော ဝင်ခွင့်လင့်ခ်ရရန် ကစားသမားဖိတ်ရန်ကို နှိပ်ပါ။")}</small></div>}
              {teamError && <div className="auth-error wide" role="alert">{teamError}</div>}
              <button type="submit" disabled={teamBusy}>{teamBusy ? copy("SAVING…", "သိမ်းနေသည်…") : teamModalMode === "create" ? copy("CREATE TEAM →", "အသင်းဖန်တီးမည် →") : copy("SAVE TEAM →", "အသင်းသိမ်းမည် →")}</button>
            </form>
          </section>
        </div>
      )}

      {teamChallengeModalOpen && user && teamChallengeTarget && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => !teamChallengeBusy && setTeamChallengeModalOpen(false)}>
          <section className="team-modal challenge-modal" role="dialog" aria-modal="true" aria-labelledby="challenge-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" disabled={teamChallengeBusy} onClick={() => setTeamChallengeModalOpen(false)} aria-label={copy("Close challenge form", "စိန်ခေါ်မှုပုံစံ ပိတ်ရန်")}>×</button>
            <span className="section-kicker">{editingTeamChallenge ? copy("COUNTER PROPOSAL", "ပြန်လည်အဆိုပြုချက်") : copy("DIRECT TEAM CHALLENGE", "တိုက်ရိုက်အသင်းစိန်ခေါ်မှု")}</span>
            <h2 id="challenge-modal-title">{editingTeamChallenge ? copy("SUGGEST CHANGES", "ပြင်ဆင်ချက် အဆိုပြုမည်") : copy("CHALLENGE TEAM", "အသင်းကို စိန်ခေါ်မည်")}</h2>
            <div className="challenge-versus"><div><span>{copy("YOUR TEAM", "သင့်အသင်း")}</span><b>{managedTeams.find((team) => team.id === teamChallengeForm.sendingTeamId)?.name ?? copy("Choose team", "အသင်းရွေးပါ")}</b></div><i>VS</i><div><span>{copy("OPPONENT", "ပြိုင်ဘက်")}</span><b>{teamChallengeTarget.name}</b></div></div>
            <form className="team-form challenge-form" onSubmit={submitTeamChallenge}>
              <label className="wide">{copy("SENDING TEAM", "စိန်ခေါ်မည့်အသင်း")}
                <select value={teamChallengeForm.sendingTeamId} disabled={Boolean(editingTeamChallenge)} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, sendingTeamId: event.target.value }))} required>
                  {managedTeams.map((team) => <option value={team.id} key={team.id}>{team.name} · {teamMemberships[team.id] === "co_captain" ? copy("Co-captain", "တွဲဖက်ခေါင်းဆောင်") : copy("Captain", "အသင်းခေါင်းဆောင်")}</option>)}
                </select>
              </label>
              <label>{copy("STATE / REGION", "တိုင်း/ပြည်နယ်")}<select value={teamChallengeForm.region} onChange={(event) => updateTeamChallengeLocation({ region: event.target.value })} required>{regionOptions.map((region) => <option value={region} key={region}>{region}</option>)}</select></label>
              <label>{copy("DISTRICT / CITY", "ခရိုင်/မြို့")}<select value={teamChallengeForm.district} onChange={(event) => updateTeamChallengeLocation({ district: event.target.value })} required>{challengeDistrictOptions.map((district) => <option value={district} key={district}>{district}</option>)}</select></label>
              <label>{copy("TOWNSHIP", "မြို့နယ်")}<select value={teamChallengeForm.locationId} onChange={(event) => updateTeamChallengeLocation({ locationId: event.target.value })} required>{challengeTownshipOptions.map((location) => <option value={location.id} key={location.id}>{location.township} · {location.pcode}</option>)}</select></label>
              <label>{copy("VENUE", "ကွင်း")}<input list="challenge-verified-venues" value={teamChallengeForm.venue} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, venue: event.target.value }))} maxLength={120} placeholder={copy("Choose a verified venue or type another court", "အတည်ပြုကွင်းရွေးပါ သို့မဟုတ် အခြားကွင်းရေးပါ")} required /><datalist id="challenge-verified-venues">{venues.filter((venue) => !venue.locationId || venue.locationId === teamChallengeForm.locationId).map((venue) => <option key={venue.id} value={venue.name}>{venue.address}</option>)}</datalist></label>
              <label>{copy("MATCH DATE", "ပွဲရက်")}<input type="date" min={new Date().toISOString().slice(0, 10)} value={teamChallengeForm.date} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, date: event.target.value }))} required /></label>
              <label>{copy("START TIME", "စတင်ချိန်")}<input type="time" value={teamChallengeForm.time} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, time: event.target.value }))} required /></label>
              <label>{copy("MATCH FORMAT", "ပွဲပုံစံ")}<select value={teamChallengeForm.format} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, format: event.target.value as TeamChallengeForm["format"] }))}><option value="5v5">5v5</option><option value="6v6">6v6</option><option value="7v7">7v7</option></select></label>
              <label>{copy("DURATION", "ပွဲကြာချိန်")}<select value={teamChallengeForm.durationMinutes} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, durationMinutes: Number(event.target.value) }))}><option value="60">60 {copy("minutes", "မိနစ်")}</option><option value="75">75 {copy("minutes", "မိနစ်")}</option><option value="90">90 {copy("minutes", "မိနစ်")}</option><option value="120">120 {copy("minutes", "မိနစ်")}</option></select></label>
              <label>{copy("COST TYPE", "ကုန်ကျစရိတ်ပုံစံ")}<select value={teamChallengeForm.costUnit} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, costUnit: event.target.value as TeamChallengeCostUnit }))}><option value="per_player">{copy("Per player", "ကစားသမားတစ်ဦးလျှင်")}</option><option value="per_team">{copy("Per team", "အသင်းတစ်သင်းလျှင်")}</option><option value="free">{copy("Free", "အခမဲ့")}</option></select></label>
              <label>{copy("COST (MMK)", "ကုန်ကျစရိတ် (ကျပ်)")}<input type="number" min="0" max="1000000" disabled={teamChallengeForm.costUnit === "free"} value={teamChallengeForm.costAmount} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, costAmount: Math.max(0, Math.min(1000000, Number(event.target.value))) }))} required /></label>
              <label className="wide">{copy("OPTIONAL MESSAGE", "မက်ဆေ့ချ် (မထည့်လည်းရ)")}<textarea maxLength={1000} rows={3} value={teamChallengeForm.message} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, message: event.target.value }))} placeholder={copy("Introduce your team or explain the proposed match.", "သင့်အသင်းကို မိတ်ဆက်ပါ သို့မဟုတ် အဆိုပြုပွဲအကြောင်း ရှင်းပြပါ။")} /><small>{teamChallengeForm.message.length}/1000</small></label>
              <label className="wide">{copy("RULES & NOTES", "စည်းကမ်းနှင့် မှတ်ချက်")}<textarea maxLength={2000} rows={4} value={teamChallengeForm.rules} onChange={(event) => setTeamChallengeForm((current) => ({ ...current, rules: event.target.value }))} placeholder={copy("Jersey colours, arrival time, payment, and match rules.", "အင်္ကျီအရောင်၊ ရောက်ချိန်၊ ငွေပေးချေမှုနှင့် ပွဲစည်းကမ်းများ။")} /><small>{teamChallengeForm.rules.length}/2000</small></label>
              <p className="match-form-note wide">{copy("The other team can accept, reject, or revise this proposal. Only the other side can accept the latest version.", "အခြားအသင်းက လက်ခံ၊ ငြင်းပယ် သို့မဟုတ် ပြင်ဆင်အဆိုပြုနိုင်သည်။ နောက်ဆုံးအဆိုပြုချက်ကို အခြားဘက်သာ လက်ခံနိုင်သည်။")}</p>
              {teamChallengeError && <div className="auth-error wide" role="alert">{teamChallengeError}</div>}
              <button type="submit" disabled={teamChallengeBusy}>{teamChallengeBusy ? copy("SENDING…", "ပို့နေသည်…") : editingTeamChallenge ? `${copy("SEND CHANGES", "ပြင်ဆင်ချက်ပို့မည်")} →` : `${copy("SEND CHALLENGE", "စိန်ခေါ်မှုပို့မည်")} →`}</button>
            </form>
          </section>
        </div>
      )}

      {createOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setCreateOpen(false)}>
          <section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setCreateOpen(false)} aria-label={language === "MM" ? "ပွဲဖန်တီးပုံစံ ပိတ်ရန်" : "Close create match form"}>×</button>
            <span className="section-kicker">{copy("TEAM CAPTAINS", "အသင်းကပ္ပတိန်များ")}</span>
            <h2 id="create-title">{t("CREATE A MATCH")}</h2>
            <p>{copy("Publish your team’s open game. Choose its location, the slots you need, and the match rules.", "အသင်း၏ ပွဲကို တင်ပါ။ တည်နေရာ၊ လိုအပ်သည့်နေရာများနှင့် စည်းကမ်းများကို ရွေးပါ။")}</p>
            <ol className="mobile-form-progress" aria-label={copy("Create match progress", "ပွဲဖန်တီးမှု အဆင့်များ")}>
              <li className={mobileCreateStep >= 1 ? "active" : ""}><b>1</b><span>{copy("MATCH", "ပွဲ")}</span></li>
              <li className={mobileCreateStep >= 2 ? "active" : ""}><b>2</b><span>{copy("WHEN & WHERE", "အချိန်နှင့်နေရာ")}</span></li>
              <li className={mobileCreateStep >= 3 ? "active" : ""}><b>3</b><span>{copy("DETAILS", "အသေးစိတ်")}</span></li>
            </ol>
            <form onSubmit={createMatch} noValidate className={`match-form mobile-step-${mobileCreateStep}`}>
              <label className="wide" data-mobile-step="1">{copy("PUBLISHING TEAM", "ပွဲတင်မည့်အသင်း")}
                <select value={matchForm.home_team_id} onChange={(event) => setMatchForm((current) => ({ ...current, home_team_id: event.target.value }))} required>
                  {managedTeams.map((team) => <option value={team.id} key={team.id}>{team.name} · {teamMemberships[team.id] === "co_captain" ? copy("Co-captain", "ပူးတွဲကပ္ပတိန်") : copy("Captain", "ကပ္ပတိန်")}</option>)}
                </select>
              </label>
              <label className="wide" data-mobile-step="1">{t("MATCH TITLE")}
                <input value={matchForm.title} onChange={(event) => setMatchForm((current) => ({ ...current, title: event.target.value }))} placeholder={copy("e.g. Friday Night Five", "ဥပမာ သောကြာည ၅ ယောက်ပွဲ")} maxLength={90} required />
              </label>
              <label data-mobile-step="2">{copy("STATE / REGION", "ပြည်နယ် / တိုင်း")}
                <select value={matchForm.region} onChange={(event) => {
                  const nextRegion = event.target.value;
                  const nextLocation = locations.find((location) => location.region === nextRegion);
                  setMatchForm((current) => ({ ...current, region: nextRegion, district: nextLocation?.district ?? "", area: nextLocation?.township ?? "", location_id: nextLocation?.id ?? "" }));
                }} required>
                  {regionOptions.map((item) => <option value={item} key={item}>{item}</option>)}
                </select>
              </label>
              <label data-mobile-step="2">{copy("CITY / DISTRICT", "ခရိုင် / မြို့")}
                <select value={matchForm.district} onChange={(event) => {
                  const nextDistrict = event.target.value;
                  const nextLocation = locations.find((location) => location.region === matchForm.region && location.district === nextDistrict);
                  setMatchForm((current) => ({ ...current, district: nextDistrict, area: nextLocation?.township ?? "", location_id: nextLocation?.id ?? "" }));
                }} required>
                  {matchDistrictOptions.map((item) => <option value={item} key={item}>{item}</option>)}
                </select>
              </label>
              <label data-mobile-step="2">{copy("TOWNSHIP", "မြို့နယ်")}
                <select value={matchForm.location_id} onChange={(event) => {
                  const nextLocation = locations.find((location) => location.id === event.target.value);
                  setMatchForm((current) => ({ ...current, location_id: event.target.value, area: nextLocation?.township ?? current.area }));
                }} required>
                  {matchTownshipOptions.map((location) => <option value={location.id} key={location.id}>{location.township}</option>)}
                </select>
              </label>
              <label data-mobile-step="2">{t("VENUE")}
                <input list="match-verified-venues" value={matchForm.venue} onChange={(event) => setMatchForm((current) => ({ ...current, venue: event.target.value }))} placeholder={copy("Choose a verified venue or type another court", "အတည်ပြုကွင်းရွေးပါ သို့မဟုတ် အခြားကွင်းရေးပါ")} maxLength={120} required />
                <datalist id="match-verified-venues">{venues.filter((venue) => !venue.locationId || venue.locationId === matchForm.location_id).map((venue) => <option key={venue.id} value={venue.name}>{venue.address}</option>)}</datalist>
              </label>
              <label data-mobile-step="2">{copy("MATCH DATE", "ပွဲရက်")}
                <input type="date" value={matchForm.date} min={new Date().toISOString().slice(0, 10)} onChange={(event) => setMatchForm((current) => ({ ...current, date: event.target.value }))} required />
              </label>
              <label data-mobile-step="2">{copy("START TIME", "စတင်ချိန်")}
                <input type="time" value={matchForm.time} onChange={(event) => setMatchForm((current) => ({ ...current, time: event.target.value }))} required />
              </label>
              <label data-mobile-step="3">{copy("MATCH FORMAT", "ပွဲပုံစံ")}
                <select value={matchForm.format} onChange={(event) => setMatchForm((current) => ({ ...current, format: event.target.value as MatchForm["format"] }))}>
                  <option value="5v5">5v5</option><option value="6v6">6v6</option><option value="7v7">7v7</option>
                </select>
              </label>
              <label data-mobile-step="3">{copy("MATCH LEVEL", "အဆင့်")}
                <select value={matchForm.level} onChange={(event) => setMatchForm((current) => ({ ...current, level: event.target.value as MatchForm["level"] }))}>
                  <option value="Casual">{copy("Casual", "ပျော်ပျော်ပါးပါး")}</option><option value="Balanced">{copy("Balanced", "မျှတ")}</option><option value="Competitive">{copy("Competitive", "ပြိုင်ပွဲဆန်")}</option>
                </select>
              </label>
              <label data-mobile-step="3">{copy("OPEN PLAYER SLOTS", "ဖွင့်ထားသည့် ကစားသမားနေရာ")}
                <input type="number" min="0" max="20" value={matchForm.open_player_slots} onChange={(event) => setMatchForm((current) => ({ ...current, open_player_slots: Math.max(0, Math.min(20, Number(event.target.value))) }))} required />
              </label>
              <label data-mobile-step="3">{copy("OPEN TEAM SLOTS", "ဖွင့်ထားသည့် အသင်းနေရာ")}
                <input type="number" min="0" max="1" value={matchForm.open_team_slots} onChange={(event) => setMatchForm((current) => ({ ...current, open_team_slots: Math.max(0, Math.min(1, Number(event.target.value))) }))} required />
              </label>
              <label data-mobile-step="3">{copy("COST TYPE", "ကုန်ကျစရိတ်ပုံစံ")}
                <select value={matchForm.cost_unit} onChange={(event) => setMatchForm((current) => ({ ...current, cost_unit: event.target.value as MatchForm["cost_unit"] }))}>
                  <option value="per_player">{copy("Per player", "ကစားသမားတစ်ဦးလျှင်")}</option><option value="per_team">{copy("Per team", "အသင်းတစ်သင်းလျှင်")}</option><option value="free">{copy("Free", "အခမဲ့")}</option>
                </select>
              </label>
              <label data-mobile-step="3">{copy("COST (MMK)", "ကုန်ကျစရိတ် (ကျပ်)")}
                <input type="number" min="0" max="1000000" value={matchForm.cost_amount} disabled={matchForm.cost_unit === "free"} onChange={(event) => setMatchForm((current) => ({ ...current, cost_amount: Math.max(0, Math.min(1000000, Number(event.target.value))) }))} required />
              </label>
              <label data-mobile-step="3">{copy("MATCH DURATION", "ပွဲကြာချိန်")}
                <select value={matchForm.duration_minutes} onChange={(event) => setMatchForm((current) => ({ ...current, duration_minutes: Number(event.target.value) }))}>
                  <option value="60">60 {copy("minutes", "မိနစ်")}</option><option value="75">75 {copy("minutes", "မိနစ်")}</option><option value="90">90 {copy("minutes", "မိနစ်")}</option><option value="120">120 {copy("minutes", "မိနစ်")}</option>
                </select>
              </label>
              <label data-mobile-step="3">{copy("COURT TYPE", "ကွင်းအမျိုးအစား")}
                <select value={matchForm.court_type} onChange={(event) => setMatchForm((current) => ({ ...current, court_type: event.target.value as MatchForm["court_type"] }))}>
                  <option value="indoor">{copy("Indoor", "အတွင်းကွင်း")}</option><option value="outdoor">{copy("Outdoor", "အပြင်ကွင်း")}</option>
                </select>
              </label>
              <label className="wide" data-mobile-step="3">{copy("RULES & ADDITIONAL NOTES", "စည်းကမ်းနှင့် အခြားမှတ်ချက်များ")}
                <textarea value={matchForm.notes} onChange={(event) => setMatchForm((current) => ({ ...current, notes: event.target.value }))} maxLength={2000} placeholder={copy("Jersey colours, arrival time, payment details, or anything players should know.", "အင်္ကျီအရောင်၊ ရောက်ရမည့်အချိန်၊ ငွေပေးချေမှုနှင့် သိထားသင့်သည့်အချက်များ။")} />
              </label>
              <p className="match-form-note wide" data-mobile-step="3">{copy("At least one player or team slot must be open. You can manage confirmations from the match room next.", "ကစားသမား သို့မဟုတ် အသင်းနေရာ အနည်းဆုံးတစ်နေရာ ဖွင့်ထားရမည်။ နောက်တစ်ဆင့်တွင် ပွဲခန်းမှ အတည်ပြုမှုများကို စီမံနိုင်မည်။")}</p>
              {matchError && <div className="auth-error wide" role="alert">{matchError}</div>}
              <button type="submit" className="desktop-match-submit" data-mobile-step="3" disabled={matchBusy}>{matchBusy ? copy("PUBLISHING…", "တင်နေသည်…") : `${copy("PUBLISH MATCH", "ပွဲတင်မည်")} →`}</button>
              <div className="mobile-form-navigation">
                {mobileCreateStep > 1 && <button type="button" onClick={() => { setMatchError(""); setMobileCreateStep((mobileCreateStep - 1) as 1 | 2); }}>{copy("← BACK", "← နောက်သို့")}</button>}
                {mobileCreateStep < 3
                  ? <button key="continue" type="button" className="primary" onClick={(event) => { event.preventDefault(); advanceMobileCreateStep(); }}>{copy("CONTINUE", "ဆက်မည်")} →</button>
                  : <button key="publish" type="submit" className="primary" disabled={matchBusy}>{matchBusy ? copy("PUBLISHING…", "တင်နေသည်…") : `${copy("PUBLISH MATCH", "ပွဲတင်မည်")} →`}</button>}
              </div>
            </form>
          </section>
        </div>
      )}

      {joinMatch && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setJoinMatch(null)}>
          <section className="join-modal" role="dialog" aria-modal="true" aria-labelledby="join-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setJoinMatch(null)} aria-label={copy("Close join options", "ပါဝင်မှုရွေးချယ်စရာများ ပိတ်ရန်")}>×</button>
            <span className="section-kicker">{copy("JOIN REQUEST", "ပါဝင်ခွင့်တောင်းဆိုမှု")}</span>
            <h2 id="join-title">{t(joinMatch.title)}</h2>
            <p>{copy("Choose whether you are joining on your own or representing one of your teams.", "ကိုယ်တိုင်ပါဝင်မည်လား သို့မဟုတ် အသင်းကိုယ်စားပြု ပါဝင်မည်လား ရွေးပါ။")}</p>
            <div className="join-options">
              {joinMatch.openPlayerSlots > 0 && <button onClick={() => submitJoinRequest("player")} disabled={joinBusy}><span>01</span><div><b>{copy("JOIN AS A PLAYER", "ကစားသမားအဖြစ် ပါဝင်မည်")}</b><small>{copy(`${joinMatch.openPlayerSlots} player slots are open`, `ကစားသမားနေရာ ${joinMatch.openPlayerSlots} နေရာ ဖွင့်ထားသည်`)}</small></div><em>→</em></button>}
              {joinMatch.openTeamSlots > 0 && <div className="join-team-options"><span>{copy("JOIN AS A TEAM", "အသင်းအဖြစ် ပါဝင်မည်")}</span>{managedTeams.length ? managedTeams.map((team) => <button key={team.id} onClick={() => submitJoinRequest("team", team.id)} disabled={joinBusy}><b>{team.name}</b><small>{copy("Request this team as the opponent", "ဤအသင်းဖြင့် ပြိုင်ဘက်အဖြစ် တောင်းဆိုမည်")}</small><em>→</em></button>) : <p>{copy("Create or manage a team first to request an opponent slot.", "ပြိုင်ဘက်အသင်းနေရာ တောင်းဆိုရန် အသင်းတစ်သင်း အရင်ဖန်တီးပါ။")}</p>}</div>}
            </div>
            {joinError && <div className="auth-error" role="alert">{joinError}</div>}
          </section>
        </div>
      )}

      {selectedMatch && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setSelectedMatch(null)}>
          <section className="match-room" role="dialog" aria-modal="true" aria-labelledby="room-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedMatch(null)} aria-label={language === "MM" ? "ပွဲခန်းပိတ်ရန်" : "Close match room"}>×</button>
            <span className="room-status">{t("MATCH ROOM")} · {t(selectedMatch.date)}</span>
            <h2 id="room-title">{t(selectedMatch.title)}</h2>
            <p>{selectedMatch.time} · {t(venues.find((venue) => venue.id === selectedMatch.venueId)?.name ?? "")}</p>
            <div className="room-grid"><div><span>{t("FORMAT")}</span><b>{t(selectedMatch.format)}</b></div><div><span>{t("LEVEL")}</span><b>{t(selectedMatch.level)}</b></div><div><span>{t("FEE")}</span><b>{t(selectedMatch.fee)}</b></div></div>
            <section className="match-participant-section">
              <div className="match-room-section-heading"><div><span>{copy("CONFIRMED PARTICIPANTS", "အတည်ပြုပြီး ပါဝင်သူများ")}</span><h3>{roomConfirmedParticipants.length} {copy("confirmed", "အတည်ပြုပြီး")}</h3></div><b>{matchRoomLoading ? "…" : roomConfirmedParticipants.length}</b></div>
              <div className="room-roster">
                <div><span>{selectedMatch.organizer.slice(0, 2).toUpperCase()}</span><b>{t(selectedMatch.organizer)}</b><small>{t("Organizer")} ✓</small></div>
                {roomConfirmedParticipants.map((participant) => <div key={participant.id}><span>{participant.name.slice(0, 2).toUpperCase()}</span><b>{participant.name}</b><small>{participant.type === "team" ? copy("TEAM CONFIRMED", "အသင်း အတည်ပြုပြီး") : t("CONFIRMED")}</small></div>)}
                <div className="open"><span>+</span><b>{t(selectedMatch.need)}</b><small>{copy("Open roster", "ဖွင့်ထားသောစာရင်း")}</small></div>
              </div>
            </section>
            {myMatchRequest && <section className={`match-request-status ${myMatchRequest.status}`}><div><span>{copy("YOUR REQUEST", "သင့်တောင်းဆိုချက်")}</span><b>{myMatchRequest.status === "confirmed" ? copy("Confirmed", "အတည်ပြုပြီး") : myMatchRequest.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Waiting for captain", "ကပ္ပတိန်၏ အတည်ပြုမှုကို စောင့်နေသည်")}</b><small>{myMatchRequest.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")}</small></div><button disabled={matchRoomBusy === myMatchRequest.id} onClick={() => cancelMatchParticipation(myMatchRequest.id)}>{copy("CANCEL", "ပယ်ဖျက်မည်")}</button></section>}
            {matchRoomState?.isManager && <section className="match-request-manager"><div className="match-room-section-heading"><div><span>{copy("CAPTAIN INBOX", "ကပ္ပတိန်တောင်းဆိုချက်များ")}</span><h3>{copy("Join requests", "ပါဝင်ခွင့်တောင်းဆိုချက်များ")}</h3></div><b>{captainActionRequests.length}</b></div>{captainActionRequests.length ? <div className="match-request-list">{captainActionRequests.map((request) => <div key={request.id}><div><b>{request.name}</b><small>{request.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")} · {request.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Pending", "စောင့်နေသည်")}</small></div><div><button disabled={matchRoomBusy === request.id} onClick={() => decideMatchJoinRequest(request.id, false)}>{copy("REJECT", "ငြင်းပယ်မည်")}</button><button disabled={matchRoomBusy === request.id} onClick={() => decideMatchJoinRequest(request.id, true)}>{request.status === "waitlisted" ? copy("CONFIRM", "အတည်ပြုမည်") : copy("ACCEPT", "လက်ခံမည်")}</button></div></div>)}</div> : <p>{copy("No requests waiting for a decision.", "ဆုံးဖြတ်ရန် စောင့်နေသော တောင်းဆိုချက်မရှိပါ။")}</p>}</section>}
            <div className="room-note"><span>{t("CAPTAIN'S NOTE")}</span><p>{t("Arrive 15 minutes early. Bring a dark jersey and indoor shoes.")}</p></div>
            <div className="room-actions"><a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedMatch.latitude},${selectedMatch.longitude}`} target="_blank" rel="noreferrer">{t("GET DIRECTIONS")} ↗</a><button className="room-secondary" onClick={() => toggleSaveMatch(selectedMatch)}>{savedMatchIds.includes(selectedMatch.id) ? `★ ${copy("SAVED", "သိမ်းပြီး")}` : `☆ ${copy("SAVE", "သိမ်းရန်")}`}</button><button className="room-secondary" onClick={() => shareMatch(selectedMatch)}>↗ {copy("SHARE", "မျှဝေရန်")}</button>{myMatchRequest ? <button onClick={() => cancelMatchParticipation(myMatchRequest.id)}>{copy("CANCEL REQUEST", "တောင်းဆိုချက် ပယ်ဖျက်မည်")}</button> : <button onClick={() => requestSpot(selectedMatch)}>{joined.includes(selectedMatch.id) ? `${t("REQUEST SENT")} ✓` : `${t("REQUEST SPOT")} →`}</button>}</div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </main>
  );
}
