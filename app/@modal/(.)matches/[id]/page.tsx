import MatchRoomPage from "@/app/matches/[id]/page";
import MatchRoomOverlay from "@/components/match-room-overlay";

export default function InterceptedMatchRoomPage() {
  return (
    <MatchRoomOverlay>
      <MatchRoomPage />
    </MatchRoomOverlay>
  );
}
