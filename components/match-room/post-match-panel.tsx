"use client";

/* eslint-disable @next/next/no-img-element -- MVP photos are remote Supabase avatars in fixed-size frames. */

import type { Dispatch, FormEvent, SetStateAction } from "react";

type Copy = (english: string, myanmar: string) => string;
type Language = "EN" | "MM";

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
  matchStatus: "open" | "scheduled" | "completed" | "disputed" | "cancelled";
  homeTeam: { id: string; name: string };
  awayTeam: { id: string; name: string } | null;
  awayLabel: string;
  managerTeamId: string | null;
  isParticipant: boolean;
  canSubmit: boolean;
  canCorrect: boolean;
  requiredReports: number;
  officialResult: {
    roundId: string;
    version: number;
    outcome: "played" | "no_contest";
    homeScore: number | null;
    awayScore: number | null;
    confirmedAt: string;
  } | null;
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

type PostMatchPanelProps = {
  loading: boolean;
  state: PostMatchState | null;
  isOpen: boolean;
  copy: Copy;
  language: Language;
  resultForm: ResultForm;
  setResultForm: Dispatch<SetStateAction<ResultForm>>;
  correctionOpen: boolean;
  setCorrectionOpen: Dispatch<SetStateAction<boolean>>;
  actionBusy: string;
  feedback: string;
  formatDateTime: (value: string, language: Language) => string;
  onToggle: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  onVote: (candidate: MvpCandidate) => void | Promise<void>;
};

export default function PostMatchPanel({
  loading,
  state,
  isOpen,
  copy,
  language,
  resultForm,
  setResultForm,
  correctionOpen,
  setCorrectionOpen,
  actionBusy,
  feedback,
  formatDateTime,
  onToggle,
  onSubmit,
  onVote,
}: PostMatchPanelProps) {
  if (!loading && !state?.ended) return null;

  return <section className={`room-page-section post-match-panel room-mobile-collapsible ${isOpen ? "is-open" : ""}`}>
    <div className="room-section-title">
      <span>{copy("POST-MATCH", "ပွဲပြီးနောက်")}</span>
      <h2>{copy("Result and player of the match", "ရလဒ်နှင့် ပွဲစဉ်အကောင်းဆုံးကစားသမား")}</h2>
      <button type="button" className="room-mobile-toggle" aria-expanded={isOpen} onClick={onToggle}>{isOpen ? "−" : "+"}<span className="sr-only">{copy("Toggle post-match tools", "ပွဲပြီးနောက် ကိရိယာများ ဖွင့်ပိတ်ရန်")}</span></button>
    </div>

    {loading && <p className="room-muted">{copy("Loading the post-match desk…", "ပွဲပြီးနောက် အချက်အလက်များ ဖွင့်နေသည်…")}</p>}

    {state && <>
      <div className="post-match-scoreboard">
        <div><small>{copy("HOME", "အိမ်ရှင်")}</small><b>{state.homeTeam.name}</b></div>
        <strong>{state.officialResult?.outcome === "no_contest"
          ? copy("NO CONTEST", "ပွဲမဖြစ်ခဲ့")
          : state.officialResult
            ? `${state.officialResult.homeScore} — ${state.officialResult.awayScore}`
            : copy("— : —", "— : —")}</strong>
        <div><small>{copy("AWAY", "ဧည့်သည်")}</small><b>{state.awayLabel}</b></div>
      </div>

      {state.officialResult && <div className="post-match-official">
        <b>✓ {state.officialResult.outcome === "no_contest" ? copy("OFFICIAL NO CONTEST", "ပွဲမဖြစ်ခဲ့ကြောင်း အတည်ပြုပြီး") : copy("OFFICIAL RESULT", "အတည်ပြုရလဒ်")}</b>
        <span>{copy(`Version ${state.officialResult.version}`, `ဗားရှင်း ${state.officialResult.version}`)} · {formatDateTime(state.officialResult.confirmedAt, language)}</span>
      </div>}

      {state.activeRound && <div className={`post-match-round ${state.activeRound.state}`}>
        <div><b>{state.activeRound.state === "disputed" ? copy("RESULTS DO NOT MATCH", "ရလဒ်များ မကိုက်ညီပါ") : state.activeRound.isCorrection ? copy("CORRECTION WAITING", "ပြင်ဆင်ချက် စောင့်နေသည်") : copy("WAITING FOR AGREEMENT", "နှစ်သင်းသဘောတူမှု စောင့်နေသည်")}</b><span>{copy(`Proposal version ${state.activeRound.version}`, `အဆိုပြုဗားရှင်း ${state.activeRound.version}`)}</span></div>
        {state.activeRound.proposals.length > 0 && <div className="post-match-proposals">{state.activeRound.proposals.map((proposal) => <article key={`${proposal.teamId}-${proposal.revision}`}>
          <small>{proposal.teamName}{proposal.isMine ? copy(" · YOUR TEAM", " · သင့်အသင်း") : ""}</small>
          <b>{proposal.outcome === "no_contest" ? copy("No contest", "ပွဲမဖြစ်ခဲ့") : `${proposal.homeScore} — ${proposal.awayScore}`}</b>
        </article>)}</div>}
      </div>}

      {state.canSubmit && ((!state.officialResult || state.activeRound) || correctionOpen) && <form className="post-match-result-form" onSubmit={onSubmit}>
        <div className="post-match-outcome-toggle">
          <button type="button" className={resultForm.outcome === "played" ? "active" : ""} onClick={() => setResultForm((current) => ({ ...current, outcome: "played" }))}>{copy("MATCH PLAYED", "ပွဲကစားခဲ့သည်")}</button>
          <button type="button" className={resultForm.outcome === "no_contest" ? "active" : ""} onClick={() => setResultForm((current) => ({ ...current, outcome: "no_contest" }))}>{copy("NO CONTEST", "ပွဲမဖြစ်ခဲ့")}</button>
        </div>
        {resultForm.outcome === "played" && <div className="post-match-score-inputs">
          <label>{state.homeTeam.name}<input type="number" min="0" max="99" required value={resultForm.homeScore} onChange={(event) => setResultForm((current) => ({ ...current, homeScore: Math.max(0, Math.min(99, Number(event.target.value))) }))} /></label>
          <span>—</span>
          <label>{state.awayLabel}<input type="number" min="0" max="99" required value={resultForm.awayScore} onChange={(event) => setResultForm((current) => ({ ...current, awayScore: Math.max(0, Math.min(99, Number(event.target.value))) }))} /></label>
        </div>}
        <div className="post-match-form-actions">
          {correctionOpen && <button type="button" onClick={() => setCorrectionOpen(false)}>{copy("CANCEL", "မလုပ်တော့")}</button>}
          <button type="submit" disabled={actionBusy === "result-submit" || actionBusy === "result-correction"}>{actionBusy.startsWith("result-") ? copy("SUBMITTING…", "တင်နေသည်…") : correctionOpen ? copy("PROPOSE CORRECTION", "ပြင်ဆင်ချက် အဆိုပြုမည်") : state.activeRound ? copy("CONFIRM OR REVISE", "အတည်ပြု သို့မဟုတ် ပြင်မည်") : copy("SUBMIT RESULT", "ရလဒ်တင်မည်")}</button>
        </div>
      </form>}

      {state.officialResult && state.canCorrect && !correctionOpen && <button className="post-match-correction-button" onClick={() => {
        setResultForm({ outcome: state.officialResult!.outcome, homeScore: state.officialResult!.homeScore ?? 0, awayScore: state.officialResult!.awayScore ?? 0 });
        setCorrectionOpen(true);
      }}>{copy("PROPOSE A RESULT CORRECTION", "ရလဒ်ပြင်ဆင်ချက် အဆိုပြုမည်")}</button>}

      {state.officialResult?.outcome === "played" && <div className="mvp-voting-panel">
        <div><span>{copy("PLAYER OF THE MATCH", "ပွဲစဉ်အကောင်းဆုံးကစားသမား")}</span><h3>{state.mvp.isClosed ? copy("Voting result", "မဲရလဒ်") : copy("Cast your vote", "သင့်မဲပေးပါ")}</h3></div>
        {!state.attendanceFinalizedAt && <p>{copy("MVP voting opens after attendance is finalized.", "တက်ရောက်မှုစာရင်း အပြီးသတ်ပြီးနောက် အကောင်းဆုံးကစားသမားမဲ ဖွင့်ပါမည်။")}</p>}
        {state.attendanceFinalizedAt && !state.mvp.openedAt && <p>{copy("MVP voting is preparing to open.", "အကောင်းဆုံးကစားသမားမဲ ဖွင့်ရန် ပြင်ဆင်နေသည်။")}</p>}
        {state.mvp.isOpen && <>
          <p>{copy("Choose another attended player. Totals stay hidden until voting closes.", "တက်ရောက်ခဲ့သော အခြားကစားသမားတစ်ဦးကို ရွေးပါ။ မဲပိတ်ချိန်အထိ စုစုပေါင်းမဲကို ဖျောက်ထားပါမည်။")}</p>
          <div className="mvp-candidate-grid">{state.mvp.candidates.filter((candidate) => !candidate.isMe).map((candidate) => <button type="button" className={state.mvp.myVoteId === candidate.userId ? "active" : ""} disabled={actionBusy === `mvp-${candidate.userId}`} key={candidate.userId} onClick={() => onVote(candidate)}><span>{candidate.photoUrl ? <img src={candidate.photoUrl} alt="" /> : candidate.name.slice(0, 2).toUpperCase()}</span><b>{candidate.name}</b><small>{state.mvp.myVoteId === candidate.userId ? copy("YOUR VOTE", "သင့်မဲ") : copy("VOTE", "မဲပေးမည်")}</small></button>)}</div>
          <small>{copy("Voting closes", "မဲပိတ်ချိန်")} · {state.mvp.closesAt ? formatDateTime(state.mvp.closesAt, language) : ""}</small>
        </>}
        {state.mvp.isClosed && <div className="mvp-winner-grid">{state.mvp.winners.length ? state.mvp.winners.map((winner) => <article key={winner.userId}><span>{winner.photoUrl ? <img src={winner.photoUrl} alt="" /> : winner.name.slice(0, 2).toUpperCase()}</span><div><small>{state.mvp.winners.length > 1 ? copy("JOINT MVP", "ပူးတွဲအကောင်းဆုံး") : copy("MATCH MVP", "ပွဲစဉ်အကောင်းဆုံး")}</small><b>{winner.name}</b></div></article>) : <p>{copy("No MVP votes were cast.", "အကောင်းဆုံးကစားသမားမဲ မပေးခဲ့ပါ။")}</p>}</div>}
      </div>}

      {feedback && <p className="room-success" role="status">{feedback}</p>}
    </>}
  </section>;
}
