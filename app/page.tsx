"use client";

/* eslint-disable @next/next/no-img-element -- Supabase user uploads and draggable local crop previews intentionally use native image elements. */

import { FormEvent, KeyboardEvent as ReactKeyboardEvent, startTransition, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserClient } from "@supabase/ssr";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useAppLanguage } from "@/lib/use-app-language";
import { useFormControlNames } from "@/lib/use-form-control-names";
import { normalizeSearchValue, rankMatchSearchFacet } from "@/lib/match-search";
import type { MatchSearchCategory, MatchSearchFacet } from "@/lib/match-search";
import { ImageUploadError, inspectImageFile, sanitizeProfilePhoto } from "@/lib/image-upload";

const InteractiveMatchMap = dynamic(() => import("@/components/interactive-match-map"), { ssr: false });
const ProfilePanel = dynamic(() => import("@/components/profile-panel"));
const CreateMatchModal = dynamic(() => import("@/components/create-match-modal"));
const TeamsPanel = dynamic(() => import("@/components/teams-panel"));
const AdminPanel = dynamic(() => import("@/components/admin-panel"));
const LegacyMatchRoomModal = dynamic(() => import("@/components/legacy-match-room-modal"));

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
  isDemo: boolean;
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
  date_of_birth: string | null;
};

type PublicDiscoveryStats = {
  gamesThisWeek: number;
  activePlayers: number;
  verifiedVenues: number;
};

type ProfileForm = {
  display_name: string;
  photo_url: string;
  date_of_birth: string;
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
  date_of_birth: "",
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

async function createCroppedSquareImage(file: File, crop: TeamLogoCrop, filePrefix: "profile" | "team-logo") {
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
    return new File([blob], `${filePrefix}-${Date.now()}.png`, { type: "image/png" });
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

function ageFromBirthDate(value: string) {
  if (!value) return null;
  const birthDate = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(birthDate.getTime())) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday = today.getUTCMonth() < birthDate.getUTCMonth()
    || (today.getUTCMonth() === birthDate.getUTCMonth() && today.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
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
  const [selectedVenueId, setSelectedVenueId] = useState("");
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
  const [publicDiscoveryStats, setPublicDiscoveryStats] = useState<PublicDiscoveryStats | null>(null);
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
  const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null);
  const [profilePhotoPreviewUrl, setProfilePhotoPreviewUrl] = useState("");
  const [profilePhotoDimensions, setProfilePhotoDimensions] = useState<TeamLogoDimensions | null>(null);
  const [profilePhotoCrop, setProfilePhotoCrop] = useState<TeamLogoCrop>(defaultTeamLogoCrop);
  const profilePhotoDragRef = useRef<TeamLogoDrag | null>(null);
  const profilePhotoPreviewUrlRef = useRef("");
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
  const [venues, setVenues] = useState<Venue[]>([]);
  const [venuesLoaded, setVenuesLoaded] = useState(false);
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
      date_of_birth: nextPrivate?.date_of_birth ?? "",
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
        .select("user_id,contact_number,emergency_contact_name,emergency_contact_phone,date_of_birth")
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

  async function loadPublicDiscoveryStats() {
    const { data, error } = await supabase.rpc("rpc_get_public_discovery_stats");
    if (error || !data) return;
    const value = data as Partial<PublicDiscoveryStats>;
    startTransition(() => setPublicDiscoveryStats({
      gamesThisWeek: Math.max(0, Number(value.gamesThisWeek ?? 0)),
      activePlayers: Math.max(0, Number(value.activePlayers ?? 0)),
      verifiedVenues: Math.max(0, Number(value.verifiedVenues ?? 0)),
    }));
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
    void loadPublicDiscoveryStats();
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
    const { data, error } = await supabase
      .from("venues")
      .select("id,location_id,name,name_mm,address,address_mm,latitude,longitude,court_type,location:locations!venues_location_id_fkey(township,township_mm)")
      .order("name", { ascending: true });
    setVenuesLoaded(true);
    if (error || !data) {
      setVenues([]);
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
    void loadPublicDiscoveryStats();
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
    void loadPublicDiscoveryStats();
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

    const loadViewer = (currentUser: User | null, openIncomplete = false) => {
      setUser(currentUser);
      loadProfile(currentUser, openIncomplete);
      loadSavedMatches(currentUser);
      loadTeams(currentUser);
      loadIncomingCaptainTransfers(currentUser);
      loadTeamChallenges(currentUser);
      loadNotifications(currentUser);
      loadMyMatchHistory(currentUser);
      loadAdminOverview(currentUser);
    };

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === "INITIAL_SESSION") return;
      const nextUser = session?.user ?? null;
      loadViewer(nextUser, Boolean(nextUser));
    });

    async function loadMatches() {
      const { data, error } = await supabase
        .from("matches")
        .select("id,is_demo,home_team_id,away_team_id,location_id,status,visibility,title,venue,starts_at,area,format,level,open_player_slots,open_team_slots,cost_amount,cost_unit,duration_minutes,court_type,home_team:teams!matches_home_team_id_fkey!inner(name,status),away_team:teams!matches_away_team_id_fkey(name,status),match_location:locations!matches_location_id_fkey(latitude,longitude)")
        .eq("visibility", "public")
        .eq("home_team.status", "active")
        .in("status", ["open", "scheduled"])
        .gte("starts_at", new Date().toISOString())
        .order("starts_at", { ascending: true })
        .limit(60);

      if (!mounted) return;

      if (error || !data) {
        setMatches([]);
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
        const latitude = Number(matchLocation?.latitude);
        const longitude = Number(matchLocation?.longitude);
        const mappedVenue = venues.find((venue) => venue.name.toLowerCase() === String(row.venue).trim().toLowerCase())
          ?? venues.find((venue) => venue.area === normalizedArea)
          ?? {
            id: `match-${row.id}`,
            locationId: typeof row.location_id === "string" ? row.location_id : undefined,
            name: String(row.venue),
            area: normalizedArea,
            address: "",
            lat: Number.isFinite(latitude) ? latitude : 16.8409,
            lng: Number.isFinite(longitude) ? longitude : 96.1735,
          };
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
          isDemo: row.is_demo === true,
          homeTeamId: typeof row.home_team_id === "string" ? row.home_team_id : null,
          awayTeamId: typeof row.away_team_id === "string" ? row.away_team_id : null,
          visibility: row.visibility === "teams" ? "teams" : "public",
          venueId,
          locationId: typeof row.location_id === "string" ? row.location_id : mappedVenue.locationId ?? null,
          venue: String(row.venue),
          area: normalizedArea,
          latitude: Number.isFinite(latitude) ? latitude : mappedVenue.lat,
          longitude: Number.isFinite(longitude) ? longitude : mappedVenue.lng,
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

      startTransition(() => {
        setMatches(remoteMatches);
        const sharedMatchId = new URLSearchParams(window.location.search).get("match");
        const sharedMatch = remoteMatches.find((match) => match.id === sharedMatchId);
        if (sharedMatch) {
          setSelectedMatch(sharedMatch);
          setSelectedVenueId(sharedMatch.venueId);
        }
        setMatchesLoading(false);
      });
    }

    let bootTimer = 0;
    const bootFrame = window.requestAnimationFrame(() => {
      bootTimer = window.setTimeout(() => {
        void supabase.auth.getUser().then(({ data }) => {
          if (mounted) loadViewer(data.user, false);
        });
        void loadMatches();
        void loadPublicDiscoveryStats();
      }, 0);
    });
    let secondaryDataStarted = false;
    const loadSecondaryData = () => {
      if (secondaryDataStarted) return;
      secondaryDataStarted = true;
      void loadLocations();
      void loadVerifiedVenues();
    };
    const secondaryDataTimer = window.setTimeout(loadSecondaryData, 6000);
    window.addEventListener("pointerdown", loadSecondaryData, { once: true, passive: true });
    window.addEventListener("keydown", loadSecondaryData, { once: true });
    const handleMatchesChanged = () => {
      setMatchesLoading(true);
      void loadMatches();
      void loadPublicDiscoveryStats();
      void loadMyMatchHistory(user);
      void loadTeamMatchHistory(selectedTeamId);
    };
    window.addEventListener("ko-kyaw-gyi-matches-changed", handleMatchesChanged);
    return () => {
      mounted = false;
      window.cancelAnimationFrame(bootFrame);
      window.clearTimeout(bootTimer);
      window.clearTimeout(secondaryDataTimer);
      window.removeEventListener("pointerdown", loadSecondaryData);
      window.removeEventListener("keydown", loadSecondaryData);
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
  const featuredMatch = useMemo(() => matches.find((match) => match.visibility === "public") ?? null, [matches]);
  const featuredMatchTime = useMemo(() => {
    if (!featuredMatch) return null;
    const parts = new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Yangon",
    }).formatToParts(new Date(featuredMatch.startsAt));
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
    return { hour: part("hour"), minute: part("minute"), period: part("dayPeriod") };
  }, [featuredMatch, language]);
  const localGamesThisWeek = matches.filter((match) => match.visibility === "public" && matchesDateFilter(match.startsAt, "this_week")).length;
  const gamesThisWeekCount = publicDiscoveryStats?.gamesThisWeek ?? localGamesThisWeek;
  const activePlayerCount = publicDiscoveryStats?.activePlayers
    ?? (adminOverview ? Math.max(0, adminOverview.users.total - adminOverview.users.suspended) : null);
  const verifiedVenueCount = publicDiscoveryStats?.verifiedVenues ?? (venuesLoaded ? venues.length : null);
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
  const profilePhotoRenderSize = profilePhotoDimensions
    ? getTeamLogoRenderSize(profilePhotoDimensions, profilePhotoCrop.zoom)
    : null;
  const roomConfirmedParticipants = matchRoomState?.confirmed ?? [];
  const roomRequests = matchRoomState?.requests ?? [];
  const myMatchRequest = roomRequests.find((request) => request.isMine) ?? null;
  const captainActionRequests = roomRequests.filter((request) => request.status === "pending" || request.status === "waitlisted");

  function getTeamLogoUrl(path: string | null | undefined) {
    if (!path) return "";
    return supabase.storage.from("team-logos").getPublicUrl(path).data.publicUrl;
  }

  async function stageTeamLogo(file: File | null) {
    setTeamLogoFile(file);
    setTeamLogoCrop(defaultTeamLogoCrop);
    setTeamLogoDimensions(null);
    setTeamError("");

    if (!file) {
      teamLogoPreviewUrlRef.current = "";
      setTeamLogoPreviewUrl("");
      return;
    }

    try {
      await inspectImageFile(file);
    } catch (error) {
      teamLogoPreviewUrlRef.current = "";
      setTeamLogoFile(null);
      setTeamLogoPreviewUrl("");
      setTeamError(formatImageUploadError(error, "team"));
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
      .filter((row): row is { team: Team; role: TeamRole } => Boolean(row.team && row.team.status === "active"))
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
    setTeamError("");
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

  useEffect(() => () => {
    if (profilePhotoPreviewUrl) URL.revokeObjectURL(profilePhotoPreviewUrl);
  }, [profilePhotoPreviewUrl]);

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

  function formatImageUploadError(error: unknown, subject: "profile" | "team") {
    const code = error instanceof ImageUploadError ? error.code : "decode_failed";
    if (code === "file_too_large") {
      return subject === "profile"
        ? copy("Profile photo must be under 5MB.", "ဓာတ်ပုံသည် ၅MB အောက်ဖြစ်ရပါမည်။")
        : copy("Team logo must be under 5MB.", "အသင်းလိုဂိုသည် ၅MB အောက် ဖြစ်ရမည်။");
    }
    if (code === "image_too_large") {
      return copy("Please choose an image smaller than 32 megapixels.", "၃၂ မီဂါပစ်ဆယ်အောက်ရှိ ပုံကို ရွေးပါ။");
    }
    if (code === "unsupported_type" || code === "signature_mismatch") {
      return copy("Please upload a genuine PNG, JPG, or WebP image.", "စစ်မှန်သော PNG၊ JPG သို့မဟုတ် WebP ပုံကိုသာ တင်ပါ။");
    }
    return copy("Could not safely read that image. Please choose another file.", "ဤပုံကို လုံခြုံစွာ ဖတ်၍မရပါ။ အခြားဖိုင်တစ်ခု ရွေးပါ။");
  }

  async function stageProfilePhoto(file: File | null) {
    setProfilePhotoFile(file);
    setProfilePhotoCrop(defaultTeamLogoCrop);
    setProfilePhotoDimensions(null);
    setProfileError("");

    if (!file) {
      profilePhotoPreviewUrlRef.current = "";
      setProfilePhotoPreviewUrl("");
      return;
    }

    try {
      await inspectImageFile(file);
    } catch (error) {
      profilePhotoPreviewUrlRef.current = "";
      setProfilePhotoFile(null);
      setProfilePhotoPreviewUrl("");
      setProfileError(formatImageUploadError(error, "profile"));
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const image = new Image();
    profilePhotoPreviewUrlRef.current = previewUrl;
    image.onload = () => {
      if (profilePhotoPreviewUrlRef.current !== previewUrl) return;
      setProfilePhotoDimensions({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      if (profilePhotoPreviewUrlRef.current !== previewUrl) return;
      profilePhotoPreviewUrlRef.current = "";
      setProfilePhotoFile(null);
      setProfilePhotoPreviewUrl("");
      setProfileError(copy("Could not read that image. Please choose another file.", "ဤပုံကို ဖတ်၍မရပါ။ အခြားဖိုင်တစ်ခု ရွေးပါ။"));
    };
    image.src = previewUrl;
    setProfilePhotoPreviewUrl(previewUrl);
  }

  function updateProfilePhotoCrop(next: Partial<TeamLogoCrop>) {
    if (!profilePhotoDimensions) return;
    setProfilePhotoCrop((current) => clampTeamLogoCrop(profilePhotoDimensions, {
      zoom: next.zoom ?? current.zoom,
      x: next.x ?? current.x,
      y: next.y ?? current.y,
    }));
  }

  function beginProfilePhotoDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (!profilePhotoPreviewUrl || !profilePhotoDimensions) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    profilePhotoDragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      cropX: profilePhotoCrop.x,
      cropY: profilePhotoCrop.y,
    };
  }

  function moveProfilePhotoDrag(event: React.PointerEvent<HTMLDivElement>) {
    const drag = profilePhotoDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    updateProfilePhotoCrop({
      x: drag.cropX + event.clientX - drag.clientX,
      y: drag.cropY + event.clientY - drag.clientY,
    });
  }

  function endProfilePhotoDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (profilePhotoDragRef.current?.pointerId !== event.pointerId) return;
    profilePhotoDragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  async function uploadProfilePhoto(file: File) {
    if (!user) throw new Error("Sign in before uploading a profile photo.");
    const safePhoto = await sanitizeProfilePhoto(file);
    const path = `${user.id}/${safePhoto.name}`;
    const { error: uploadError } = await supabase.storage
      .from("profile-photos")
      .upload(path, safePhoto, { cacheControl: "3600", contentType: safePhoto.type, upsert: false });
    if (uploadError) throw uploadError;
    return supabase.storage.from("profile-photos").getPublicUrl(path).data.publicUrl;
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
      account_suspended: ["This action is unavailable while your account is suspended.", "သင့်အကောင့် ဆိုင်းငံ့ထားစဉ် ဤလုပ်ဆောင်ချက်ကို အသုံးမပြုနိုင်ပါ။"],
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
    const inspected = await inspectImageFile(file);
    const path = `${teamId}/logo-${Date.now()}.${inspected.extension}`;
    const { error } = await supabase.storage
      .from("team-logos")
      .upload(path, file, { cacheControl: "3600", contentType: inspected.mimeType, upsert: false });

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
      const logoToUpload = teamLogoFile ? await createCroppedSquareImage(teamLogoFile, teamLogoCrop, "team-logo") : null;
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

  async function deleteSelectedTeam() {
    if (!user || !selectedTeam || !isSelectedTeamCaptain) return;
    const confirmed = window.confirm(copy(
      `Delete ${selectedTeam.name}? The team will disappear from active use, but completed match history will be preserved.`,
      `${selectedTeam.name} ကို ဖျက်မည်လား။ အသင်းကို ဆက်အသုံးမပြုနိုင်တော့သော်လည်း ပြီးဆုံးသောပွဲမှတ်တမ်းများကို ဆက်သိမ်းထားမည်။`,
    ));
    if (!confirmed) return;

    setTeamBusy(true);
    setTeamError("");
    const { error } = await supabase.rpc("rpc_delete_my_team", { p_team_id: selectedTeam.id });
    setTeamBusy(false);
    if (error) {
      const message = error.message.includes("active_match_exists")
        ? copy("Cancel or finish this team’s active matches before deleting it.", "အသင်းကို မဖျက်မီ လက်ရှိပွဲများကို အဆုံးသတ်ပါ သို့မဟုတ် ပယ်ဖျက်ပါ။")
        : error.message.includes("active_challenge_exists")
          ? copy("Resolve or withdraw active team challenges before deleting this team.", "အသင်းကို မဖျက်မီ လက်ရှိစိန်ခေါ်မှုများကို ဖြေရှင်းပါ သို့မဟုတ် ပြန်ရုပ်သိမ်းပါ။")
          : formatTeamError(error.message);
      setTeamError(message);
      return;
    }
    await loadTeams(user);
    notify(copy("Team deleted. Match history was preserved.", "အသင်းကို ဖျက်ပြီး ပွဲမှတ်တမ်းများကို ဆက်သိမ်းထားသည်။"));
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

    const email = authEmail.trim().toLowerCase();
    if (email.length > 254 || authPassword.length > 128) {
      setAuthBusy(false);
      setAuthError(copy(
        "Please check your email and password, then try again.",
        "အီးမေးလ်နှင့် စကားဝှက်ကို စစ်ဆေးပြီး ထပ်ကြိုးစားပါ။",
      ));
      return;
    }

    const result = authMode === "signin"
      ? await supabase.auth.signInWithPassword({ email, password: authPassword })
      : await supabase.auth.signUp({ email, password: authPassword });

    setAuthBusy(false);
    if (result.error) {
      setAuthError(authMode === "signin"
        ? copy(
          "We couldn't sign you in. Check your email and password, then try again.",
          "အကောင့်ဝင်၍ မရပါ။ အီးမေးလ်နှင့် စကားဝှက်ကို စစ်ဆေးပြီး ထပ်ကြိုးစားပါ။",
        )
        : copy(
          "We couldn't create the account. Check your details or try again later.",
          "အကောင့်ဖန်တီး၍ မရပါ။ အချက်အလက်များကို စစ်ဆေးပါ သို့မဟုတ် နောက်မှ ထပ်ကြိုးစားပါ။",
        ));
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
    if (!profileForm.date_of_birth) {
      setProfileError(copy("Enter your birthday.", "မွေးနေ့ကို ထည့်ပါ။"));
      return;
    }
    const birthDate = new Date(`${profileForm.date_of_birth}T00:00:00Z`);
    if (Number.isNaN(birthDate.getTime()) || birthDate > new Date() || birthDate < new Date("1900-01-01T00:00:00Z")) {
      setProfileError(copy("Choose a valid birthday.", "မှန်ကန်သော မွေးနေ့ကို ရွေးပါ။"));
      return;
    }

    setProfileBusy(true);
    setPhotoUploading(Boolean(profilePhotoFile));
    setProfileError("");

    let photoUrl = profileForm.photo_url.trim() || null;
    try {
      if (profilePhotoFile) {
        const croppedPhoto = await createCroppedSquareImage(profilePhotoFile, profilePhotoCrop, "profile");
        photoUrl = await uploadProfilePhoto(croppedPhoto);
      }
    } catch (error) {
      setProfileBusy(false);
      setPhotoUploading(false);
      setProfileError(error instanceof ImageUploadError ? formatImageUploadError(error, "profile") : error instanceof Error ? error.message : String(error));
      return;
    }

    const publicPayload = {
      id: user.id,
      display_name: trimmedName,
      photo_url: photoUrl,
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
      date_of_birth: profileForm.date_of_birth,
    };

    const { error: profileSaveError } = await supabase
      .from("profiles")
      .upsert(publicPayload, { onConflict: "id" });

    const { error: privateSaveError } = await supabase
      .from("profile_private_contacts")
      .upsert(privatePayload, { onConflict: "user_id" });

    setProfileBusy(false);
    setPhotoUploading(false);

    if (profileSaveError || privateSaveError) {
      setProfileError(profileSaveError?.message ?? privateSaveError?.message ?? copy("Could not save profile.", "ကိုယ်ရေးအချက်အလက် မသိမ်းနိုင်ပါ။"));
      return;
    }

    await loadProfile(user, false);
    await stageProfilePhoto(null);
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
    setMobileCreateStep(window.matchMedia("(max-width: 800px)").matches ? 1 : 3);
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
    if (match.isDemo) {
      notify(copy("This is a presentation demo. Joining is disabled.", "ဤပွဲသည် သရုပ်ပြပွဲဖြစ်၍ ပါဝင်ခွင့်တောင်း၍ မရပါ။"));
      return;
    }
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
    if (joinMatch.isDemo) {
      setJoinError(copy("This is a presentation demo. Joining is disabled.", "ဤပွဲသည် သရုပ်ပြပွဲဖြစ်၍ ပါဝင်ခွင့်တောင်း၍ မရပါ။"));
      return;
    }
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
      isDemo: false,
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
                <div><b>{gamesThisWeekCount}</b><span>{t("games this week")}</span></div>
                <div><b>{activePlayerCount ?? "—"}</b><span>{t("active players")}</span></div>
                <div><b>{verifiedVenueCount ?? "—"}</b><span>{t("verified venues")}</span></div>
              </div>
            </div>

            <div className={`hero-visual ${featuredMatch ? "" : "hero-visual-empty"}`} aria-label={featuredMatch ? copy("Upcoming match preview", "လာမည့်ပွဲ အကြိုကြည့်ရှုမှု") : copy("No open matches", "ဖွင့်ထားသောပွဲ မရှိသေးပါ")}>
              <div className="court-lines"><span className="court-circle" /></div>
              <div className="live-label"><span /> {featuredMatch ? copy(`NEXT IN ${featuredMatch.area.toUpperCase()}`, `${t(featuredMatch.area)} · လာမည့်ပွဲ`) : copy("COMMUNITY BOARD", "အသိုင်းအဝိုင်းပွဲစာရင်း")}</div>
              <div className="scoreboard">
                <small>{featuredMatch ? t(featuredMatch.title).toUpperCase() : copy("OPEN MATCHES", "ဖွင့်ထားသောပွဲများ")}</small>
                {featuredMatch && featuredMatchTime ? <div><b>{featuredMatchTime.hour}</b><i>:</i><b>{featuredMatchTime.minute}</b><em>{featuredMatchTime.period}</em></div> : <div><b>0</b></div>}
                <span>{featuredMatch ? copy(`${featuredMatch.openPlayerSlots + featuredMatch.openTeamSlots} OPEN ${featuredMatch.openPlayerSlots + featuredMatch.openTeamSlots === 1 ? "SPOT" : "SPOTS"}`, `နေရာလွတ် ${featuredMatch.openPlayerSlots + featuredMatch.openTeamSlots}`) : copy("READY FOR THE FIRST MATCH", "ပထမဆုံးပွဲကို ဖန်တီးနိုင်ပါပြီ")}</span>
              </div>
              {featuredMatch && <div className="player-token p1">7</div>}
              {featuredMatch && <div className="player-token p2">10</div>}
              {featuredMatch && <div className="player-token p3">1</div>}
              <button className="venue-ticket" onClick={featuredMatch ? () => { setSelectedMapMatchId(featuredMatch.id); showMatchMap(); } : openCreate}>
                <span>{featuredMatch ? formatMatchCardDate(featuredMatch.startsAt, language) : copy("NO GAMES YET", "ပွဲမရှိသေးပါ")}</span>
                <b>{featuredMatch ? t(featuredMatch.venue) : copy("CREATE A MATCH", "ပွဲဖန်တီးမည်")}</b>
                <small>{featuredMatch ? t("View on map") : copy("Open the match form", "ပွဲပုံစံကို ဖွင့်မည်")} →</small>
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

            {discoverView === "list" && <div className="discovery-grid list-only">
              <div className={`match-list ${mobileShowAllMatches ? "mobile-expanded" : "mobile-collapsed"} ${desktopShowAllMatches ? "desktop-expanded" : "desktop-collapsed"}`}>
                {matchesLoading && (
                  <div className="empty-state loading-state"><b>{language === "MM" ? "ပွဲများတင်နေသည်..." : "Loading matches..."}</b><span>{language === "MM" ? "နေ့ရက်နှင့်အချိန်မှန်များကို ပြင်ဆင်နေသည်" : "Preparing the latest dates and times."}</span></div>
                )}
                {!matchesLoading && filteredMatches.length === 0 && (
                  <div className="empty-state"><b>{matches.length === 0 ? copy("No open matches yet.", "ဖွင့်ထားသောပွဲ မရှိသေးပါ။") : t("No exact matches yet.")}</b><span>{matches.length === 0 ? copy("Create the first community match or check again later.", "အသိုင်းအဝိုင်း၏ ပထမဆုံးပွဲကို ဖန်တီးပါ သို့မဟုတ် နောက်မှ ပြန်ကြည့်ပါ။") : t("Try another area or level.")}</span></div>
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
                            {match.isDemo && <em className="demo-match-tag">{copy("DEMO · JOINING DISABLED", "သရုပ်ပြ · ပါဝင်၍မရပါ")}</em>}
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
                        {match.isDemo ? (
                          <button className="demo-match-action" disabled>
                            {copy("DEMO ONLY", "သရုပ်ပြသာ")}
                          </button>
                        ) : isOwnTeamMatch ? (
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

            </div>}

            {discoverView === "map" && (
              <div className="full-map-layout explore-map-layout">
                <div className="venue-list match-map-list">
                  {mapMatches.length ? mapMatches.map((match, index) => (
                    <button className={`${focusedMapMatch?.id === match.id ? "active" : ""} ${match.isDemo ? "demo-match-map-item" : ""}`} key={match.id} onClick={() => focusMatchOnMap(match)}>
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

      {activeTab === "teams" && <TeamsPanel context={{
        copy,
        user,
        openTeamModal,
        mobileTeamSearchOpen,
        setMobileTeamSearchOpen,
        searchTeams,
        teamSearchQuery,
        setTeamSearchQuery,
        teamSearchLoading,
        teamSearchError,
        teamSearchPerformed,
        teamSearchResults,
        locations,
        teams,
        getTeamLogoUrl,
        openTeamSearchResult,
        managedTeams,
        openTeamChallengeModal,
        teamChallenges,
        mobileChallengeHubOpen,
        setMobileChallengeHubOpen,
        teamChallengeHubView,
        setTeamChallengeHubView,
        teamChallengeError,
        teamChallengesLoading,
        visibleTeamChallenges,
        managedTeamIds,
        formatNotificationDate,
        router,
        teamChallengeBusy,
        resolveTeamChallenge,
        sharedTeam,
        teamBusy,
        sharedJoinRequested,
        requestToJoinSharedTeam,
        openAuth,
        teamMatchHistory,
        teamMatchHistoryLoading,
        language,
        incomingCaptainTransfers,
        acceptCaptainTransfer,
        teamError,
        teamsLoading,
        selectedTeam,
        setSelectedTeamId,
        loadTeamMatchHistory,
        setInviteLink,
        selectedTeamLocation,
        teamMembers,
        canManageSelectedTeam,
        copyTeamInviteLink,
        updateSelectedTeam,
        inviteLink,
        mobileTeamHistoryOpen,
        setMobileTeamHistoryOpen,
        t,
        mobileTeamRosterOpen,
        setMobileTeamRosterOpen,
        teamRosterLoading,
        isSelectedTeamCaptain,
        setCoCaptain,
        requestCaptainTransfer,
        removeTeamMember,
        leaveSelectedTeam,
        deleteSelectedTeam,
        teamRequests,
        mobileTeamRequestsOpen,
        setMobileTeamRequestsOpen,
        decideTeamRequest,
      }} />}

      {activeTab === "admin" && adminOverview && <AdminPanel context={{
        activeTab,
        copy,
        language,
        locations,
        router,
        user,
        getTeamLogoUrl,
        adminActionBusy,
        adminActionError,
        adminActionReason,
        adminDataEditorBusy,
        adminDataEditorError,
        adminEntityActionBusy,
        adminEntityActionError,
        adminEntityActionTarget,
        adminEntityReason,
        adminLocationEditorOpen,
        adminLocationForm,
        adminLocationQuery,
        adminLocations,
        adminLocationsError,
        adminLocationsLoading,
        adminLocationStatus,
        adminLocationsTotal,
        adminManagementView,
        adminMatches,
        adminMatchesError,
        adminMatchesLoading,
        adminMatchesTotal,
        adminMatchQuery,
        adminMatchStatus,
        adminOverview,
        adminOverviewError,
        adminOverviewLoading,
        adminSuspensionDays,
        adminTeamQuery,
        adminTeams,
        adminTeamsError,
        adminTeamsLoading,
        adminTeamStatus,
        adminTeamsTotal,
        adminUserActionTarget,
        adminUserHistory,
        adminUserHistoryLoading,
        adminUserQuery,
        adminUsers,
        adminUsersError,
        adminUsersLoading,
        adminUserStatus,
        adminUsersTotal,
        adminVenueEditorOpen,
        adminVenueForm,
        adminVenueQuery,
        adminVenues,
        adminVenuesError,
        adminVenuesLoading,
        adminVenueStatus,
        adminVenuesTotal,
        filterAdminLocations,
        filterAdminMatches,
        filterAdminTeams,
        filterAdminUsers,
        filterAdminVenues,
        loadAdminEntityHistory,
        loadAdminLocations,
        loadAdminMatches,
        loadAdminOverview,
        loadAdminTeams,
        loadAdminUserHistory,
        loadAdminUsers,
        loadAdminVenues,
        openAdminLocationAction,
        openAdminLocationEditor,
        openAdminManagementView,
        openAdminMatchAction,
        openAdminTeamAction,
        openAdminUserAction,
        openAdminVenueAction,
        openAdminVenueEditor,
        renderAdminEntityHistory,
        searchAdminLocations,
        searchAdminMatches,
        searchAdminTeams,
        searchAdminUsers,
        searchAdminVenues,
        setAdminActionReason,
        setAdminEntityActionTarget,
        setAdminEntityReason,
        setAdminLocationEditorOpen,
        setAdminLocationForm,
        setAdminLocationQuery,
        setAdminMatchQuery,
        setAdminSuspensionDays,
        setAdminTeamQuery,
        setAdminUserActionTarget,
        setAdminUserQuery,
        setAdminVenueEditorOpen,
        setAdminVenueForm,
        setAdminVenueQuery,
        submitAdminEntityAction,
        submitAdminLocation,
        submitAdminUserAction,
        submitAdminVenue,
        selectedAdminEntity,
        selectedAdminUserId,
      }} />}
      {activeTab === "profile" && <ProfilePanel
        language={language}
        copy={copy}
        t={t}
        email={user?.email ?? null}
        profile={profile}
        profileLoaded={profileLoaded}
        selectedLocation={selectedProfileLocation ?? null}
        hasPrivateContact={Boolean(privateContact?.contact_number)}
        dateOfBirth={privateContact?.date_of_birth ?? null}
        history={myMatchHistory}
        historyLoading={myMatchHistoryLoading}
        menuOpen={mobileProfileMenuOpen}
        detailsOpen={mobileProfileDetailsOpen}
        historyOpen={mobileProfileHistoryOpen}
        availabilitySummary={availabilitySummary}
        attendanceLabel={attendanceLabel}
        onToggleMenu={() => setMobileProfileMenuOpen((current) => !current)}
        onToggleDetails={() => setMobileProfileDetailsOpen((current) => !current)}
        onToggleHistory={() => setMobileProfileHistoryOpen((current) => !current)}
        onEdit={() => setProfileOpen(true)}
        onSignOut={signOut}
        onOpenSafety={() => router.push("/safety")}
        onOpenMatchRoom={(id) => router.push(`/matches/${id}`)}
      />}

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
                <input type="email" required maxLength={254} autoComplete="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" />
              </label>
              <label>
                {language === "MM" ? "စကားဝှက်" : "PASSWORD"}
                <input type="password" required minLength={8} maxLength={128} autoComplete={authMode === "signin" ? "current-password" : "new-password"} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder="••••••••" />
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
              <label className="wide">{copy("BIRTHDAY", "မွေးနေ့")}<input type="date" required min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={profileForm.date_of_birth} onChange={(event) => setProfileForm((current) => ({ ...current, date_of_birth: event.target.value }))} /><small>{ageFromBirthDate(profileForm.date_of_birth) !== null ? copy(`Age ${ageFromBirthDate(profileForm.date_of_birth)}`, `အသက် ${ageFromBirthDate(profileForm.date_of_birth)} နှစ်`) : copy("Your exact birthday stays private.", "မွေးနေ့အတိအကျကို ကိုယ်ပိုင်အချက်အလက်အဖြစ် ထားမည်။")}</small></label>
              <div className="team-logo-editor profile-photo-editor wide">
                <div className="team-logo-editor-header">
                  <div><b>{copy("PROFILE PHOTO", "ကိုယ်ရေးဓာတ်ပုံ")}</b><small>{copy("Upload a photo, then drag and zoom it before saving.", "ဓာတ်ပုံတင်ပြီး သိမ်းမီ နေရာရွှေ့ကာ ချဲ့နိုင်သည်။")}</small></div>
                  <label className="upload-button">
                    {photoUploading ? copy("PROCESSING...", "ပြင်ဆင်နေသည်...") : profilePhotoFile ? copy("CHANGE PHOTO", "ဓာတ်ပုံပြောင်းမည်") : copy("UPLOAD PHOTO", "ဓာတ်ပုံတင်မည်")}
                    <input type="file" accept="image/png,image/jpeg,image/webp" disabled={profileBusy} onChange={(event) => void stageProfilePhoto(event.target.files?.[0] ?? null)} />
                  </label>
                </div>
                {profilePhotoPreviewUrl ? (profilePhotoRenderSize ? <div className="team-logo-crop-layout">
                  <div className="team-logo-crop-frame profile-photo-crop-frame" onPointerDown={beginProfilePhotoDrag} onPointerMove={moveProfilePhotoDrag} onPointerUp={endProfilePhotoDrag} onPointerCancel={endProfilePhotoDrag} aria-label={copy("Drag photo to reposition it", "ဓာတ်ပုံနေရာရွှေ့ရန် ဆွဲပါ")}>
                    <img className="team-logo-crop-image" src={profilePhotoPreviewUrl} alt={copy("Profile photo crop preview", "ကိုယ်ရေးဓာတ်ပုံ အစမ်းမြင်ကွင်း")} style={{ width: `${profilePhotoRenderSize.width}px`, height: `${profilePhotoRenderSize.height}px`, left: `${50 + (profilePhotoCrop.x / TEAM_LOGO_CROP_FRAME_SIZE) * 100}%`, top: `${50 + (profilePhotoCrop.y / TEAM_LOGO_CROP_FRAME_SIZE) * 100}%` }} />
                    <span>{copy("DRAG TO REPOSITION", "နေရာရွှေ့ရန် ဆွဲပါ")}</span>
                  </div>
                  <div className="team-logo-crop-controls">
                    <div><span>{copy("ADJUST PHOTO", "ဓာတ်ပုံကို ချိန်ညှိပါ")}</span><b>{copy("Choose how your avatar will look", "ကိုယ်ပုံမြင်ကွင်းကို ရွေးပါ")}</b></div>
                    <label className="team-logo-zoom-control"><span>{copy("ZOOM", "ချဲ့ရန်")}</span><input type="range" min="1" max="3" step="0.01" value={profilePhotoCrop.zoom} onChange={(event) => updateProfilePhotoCrop({ zoom: Number(event.target.value) })} aria-valuetext={`${Math.round(profilePhotoCrop.zoom * 100)}%`} /><b>{Math.round(profilePhotoCrop.zoom * 100)}%</b></label>
                    <button type="button" onClick={() => setProfilePhotoCrop(defaultTeamLogoCrop)}>{copy("RESET POSITION", "နေရာပြန်သတ်မှတ်မည်")}</button>
                    <small>{copy("The adjusted square photo uploads only when you save the profile.", "ချိန်ညှိထားသောပုံကို ကိုယ်ရေးအချက်အလက်သိမ်းမှသာ တင်မည်။")}</small>
                  </div>
                </div> : <div className="team-logo-crop-loading">{copy("Loading image…", "ပုံဖွင့်နေသည်…")}</div>) : <div className="team-logo-current profile-photo-current">
                  {profileForm.photo_url ? <img src={profileForm.photo_url} alt={profileForm.display_name || "Profile"} /> : <span>{profileForm.display_name.slice(0, 1).toUpperCase() || "KG"}</span>}
                  <small>{copy("PNG, JPG or WebP. Maximum 5MB. Upload a photo to reposition or replace it.", "PNG၊ JPG သို့မဟုတ် WebP။ အများဆုံး ၅MB။ နေရာချိန်ရန် သို့မဟုတ် အစားထိုးရန် ပုံတင်ပါ။")}</small>
                </div>}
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

      {createOpen && <CreateMatchModal
        language={language}
        copy={copy}
        t={t}
        step={mobileCreateStep}
        form={matchForm}
        teams={managedTeams}
        memberships={teamMemberships}
        locations={locations}
        regions={regionOptions}
        districts={matchDistrictOptions}
        townships={matchTownshipOptions}
        venues={venues}
        error={matchError}
        busy={matchBusy}
        onClose={() => setCreateOpen(false)}
        onChange={(patch) => setMatchForm((current) => ({ ...current, ...patch }))}
        onBack={() => { setMatchError(""); setMobileCreateStep((mobileCreateStep - 1) as 1 | 2); }}
        onContinue={advanceMobileCreateStep}
        onSubmit={createMatch}
      />}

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

      {selectedMatch && <LegacyMatchRoomModal context={{
        selectedMatch,
        setSelectedMatch,
        language,
        t,
        venues,
        copy,
        roomConfirmedParticipants,
        matchRoomLoading,
        myMatchRequest,
        matchRoomBusy,
        cancelMatchParticipation,
        matchRoomState,
        captainActionRequests,
        decideMatchJoinRequest,
        toggleSaveMatch,
        savedMatchIds,
        shareMatch,
        requestSpot,
        joined,
      }} />}
      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </main>
  );
}
