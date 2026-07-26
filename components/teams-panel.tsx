"use client";

/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element -- This lazy UI boundary receives the existing typed page controller and renders Supabase images. */

export type TeamsPanelContext = Record<string, any>;

export default function TeamsPanel({ context }: { context: TeamsPanelContext }) {
  const { copy, user, openTeamModal, mobileTeamSearchOpen, setMobileTeamSearchOpen, searchTeams, teamSearchQuery, setTeamSearchQuery, teamSearchLoading, teamSearchError, teamSearchPerformed, teamSearchResults, locations, teams, getTeamLogoUrl, openTeamSearchResult, managedTeams, openTeamChallengeModal, teamChallenges, mobileChallengeHubOpen, setMobileChallengeHubOpen, teamChallengeHubView, setTeamChallengeHubView, teamChallengeError, teamChallengesLoading, visibleTeamChallenges, managedTeamIds, formatNotificationDate, router, teamChallengeBusy, resolveTeamChallenge, sharedTeam, teamBusy, sharedJoinRequested, requestToJoinSharedTeam, openAuth, teamMatchHistory, teamMatchHistoryLoading, language, incomingCaptainTransfers, acceptCaptainTransfer, teamError, teamsLoading, selectedTeam, setSelectedTeamId, loadTeamMatchHistory, setInviteLink, selectedTeamLocation, teamMembers, canManageSelectedTeam, copyTeamInviteLink, updateSelectedTeam, inviteLink, mobileTeamHistoryOpen, setMobileTeamHistoryOpen, t, mobileTeamRosterOpen, setMobileTeamRosterOpen, teamRosterLoading, isSelectedTeamCaptain, setCoCaptain, requestCaptainTransfer, removeTeamMember, leaveSelectedTeam, deleteSelectedTeam, teamRequests, mobileTeamRequestsOpen, setMobileTeamRequestsOpen, decideTeamRequest } = context;
  return (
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
        <button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamSearchOpen} aria-controls="mobile-team-search" onClick={() => setMobileTeamSearchOpen((current: boolean) => !current)}><span>{mobileTeamSearchOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("SEARCH", "ရှာရန်")}</span><b aria-hidden="true">{mobileTeamSearchOpen ? "−" : "+"}</b></button>
      </div>
      <div id="mobile-team-search" className={`mobile-collapsible-content ${mobileTeamSearchOpen ? "is-open" : ""}`}>
        <form className="team-finder-form" onSubmit={searchTeams}>
          <input type="search" value={teamSearchQuery} onChange={(event: any) => setTeamSearchQuery(event.target.value)} placeholder={copy("Team name, township, city, or state", "အသင်းအမည်၊ မြို့နယ်၊ မြို့ သို့မဟုတ် တိုင်း/ပြည်နယ်")} aria-label={copy("Search teams by name or location", "အမည် သို့မဟုတ် တည်နေရာဖြင့် အသင်းရှာရန်")} />
          <button type="submit" disabled={teamSearchLoading}>{teamSearchLoading ? copy("SEARCHING…", "ရှာနေသည်…") : copy("SEARCH TEAMS →", "အသင်းများရှာမည် →")}</button>
        </form>
        {teamSearchError && <div className="auth-error team-search-error" role="alert">{teamSearchError}</div>}
        {teamSearchLoading && <div className="team-search-feedback">{copy("Searching active teams…", "ဖွင့်ထားသောအသင်းများကို ရှာနေသည်…")}</div>}
        {teamSearchPerformed && !teamSearchLoading && !teamSearchError && (teamSearchResults.length ? <div className="team-search-grid">{teamSearchResults.map((team: any) => {
          const teamLocation = locations.find((location: any) => location.id === team.location_id);
          const isOwnTeam = teams.some((ownedTeam: any) => ownedTeam.id === team.id);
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
          <button type="button" className="mobile-section-toggle" aria-expanded={mobileChallengeHubOpen} aria-controls="mobile-challenge-hub" onClick={() => setMobileChallengeHubOpen((current: boolean) => !current)}><span>{mobileChallengeHubOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileChallengeHubOpen ? "−" : "+"}</b></button>
        </div>
        <div id="mobile-challenge-hub" className={`mobile-collapsible-content ${mobileChallengeHubOpen ? "is-open" : ""}`}>
          <div className="challenge-hub-tabs" role="tablist" aria-label={copy("Challenge direction", "စိန်ခေါ်မှုအမျိုးအစား")}>
            <button className={teamChallengeHubView === "received" ? "active" : ""} onClick={() => setTeamChallengeHubView("received")} role="tab" aria-selected={teamChallengeHubView === "received"}>{copy("RECEIVED", "လက်ခံရရှိ")}</button>
            <button className={teamChallengeHubView === "sent" ? "active" : ""} onClick={() => setTeamChallengeHubView("sent")} role="tab" aria-selected={teamChallengeHubView === "sent"}>{copy("SENT", "ပို့ထားသည်")}</button>
          </div>
          {teamChallengeError && <div className="auth-error challenge-hub-error" role="alert">{teamChallengeError}</div>}
          {teamChallengesLoading ? <div className="team-search-feedback">{copy("Loading team challenges…", "အသင်းစိန်ခေါ်မှုများကို ဖွင့်နေသည်…")}</div> : visibleTeamChallenges.length === 0 ? (
            <div className="challenge-empty-state"><b>{teamChallengeHubView === "received" ? copy("No challenges received yet", "လက်ခံရရှိသော စိန်ခေါ်မှု မရှိသေးပါ") : copy("No challenges sent yet", "ပို့ထားသော စိန်ခေါ်မှု မရှိသေးပါ")}</b><p>{copy("Search for an active team above to start a direct challenge.", "တိုက်ရိုက်စိန်ခေါ်ရန် အပေါ်တွင် ဖွင့်ထားသောအသင်းကို ရှာပါ။")}</p></div>
          ) : <div className="team-challenge-list">{visibleTeamChallenges.map((challenge: any) => {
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

    {sharedTeam && !teams.some((team: any) => team.id === sharedTeam.id) && (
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
        {teamMatchHistoryLoading ? <p className="team-muted-copy">{copy("Loading team results…", "အသင်းရလဒ်များ ဖွင့်နေသည်…")}</p> : teamMatchHistory.length === 0 ? <p className="team-muted-copy">{copy("No completed results yet.", "အတည်ပြုပြီးသော ရလဒ် မရှိသေးပါ။")}</p> : <div className="team-history-list">{teamMatchHistory.map((history: any) => <article key={history.id}><span className={`team-form-mark ${history.result ?? "pending"}`}>{history.result === "win" ? copy("W", "နိုင်") : history.result === "draw" ? copy("D", "သ") : history.result === "loss" ? copy("L", "ရှုံး") : history.result === "no_contest" ? "—" : "…"}</span><div><b>{history.homeTeamName} <i>VS</i> {history.awayTeamName}</b><small>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(history.startsAt))} · {history.format}</small></div><strong>{history.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : history.outcome === "played" ? `${history.homeScore} — ${history.awayScore}` : copy("PENDING", "စောင့်နေ")}</strong>{history.roomAccessible && <button onClick={() => router.push(`/matches/${history.id}`)}>→</button>}</article>)}</div>}
      </div></>
    )}

    {incomingCaptainTransfers.length > 0 && (
      <div className="team-transfer-list">
        {incomingCaptainTransfers.map((transfer: any) => (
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
        {teams.length > 1 && <div className="team-switcher">{teams.map((team: any) => <button key={team.id} className={team.id === selectedTeam.id ? "active" : ""} onClick={() => { setSelectedTeamId(team.id); void loadTeamMatchHistory(team.id); setInviteLink(""); }}>{team.name}</button>)}</div>}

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

        {isSelectedTeamCaptain && <div className="team-delete-zone">
          <div><b>{copy("DELETE TEAM", "အသင်းဖျက်မည်")}</b><small>{copy("Only the captain can retire this team. Active matches and challenges must be resolved first; completed history stays intact.", "အသင်းခေါင်းဆောင်သာ အသင်းကို ဖျက်နိုင်သည်။ လက်ရှိပွဲနှင့် စိန်ခေါ်မှုများကို အရင်ဖြေရှင်းရပြီး ပြီးဆုံးသောမှတ်တမ်းများကို ဆက်သိမ်းထားမည်။")}</small></div>
          <button className="danger" disabled={teamBusy} onClick={deleteSelectedTeam}>{copy("DELETE TEAM", "အသင်းဖျက်မည်")}</button>
        </div>}

        {inviteLink && <div className="team-share-link"><span>{copy("SHARE THIS LINK", "ဤလင့်ခ်ကို မျှဝေပါ")}</span><input readOnly value={inviteLink} aria-label={copy("Team invite link", "အသင်းဖိတ်ခေါ်လင့်ခ်")} /><button onClick={copyTeamInviteLink}>{copy("COPY AGAIN", "ထပ်ကူးမည်")}</button><small>{copy("Anyone with the link can request to join. A captain or co-captain must approve them.", "လင့်ခ်ရရှိသူတိုင်း ဝင်ခွင့်တောင်းနိုင်ပါသည်။ အသင်းခေါင်းဆောင် သို့မဟုတ် တွဲဖက်ခေါင်းဆောင်က အတည်ပြုရပါမည်။")}</small></div>}

        <div className="team-history-section">
          <div className="team-section-heading"><div><span>{copy("PUBLIC MATCH HISTORY", "အများမြင် ပွဲမှတ်တမ်း")}</span><h2>{copy("Results and form", "ရလဒ်များနှင့် အသင်းခြေစွမ်း")}</h2></div><b>{teamMatchHistory.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamHistoryOpen} aria-controls="mobile-team-history" onClick={() => setMobileTeamHistoryOpen((current: boolean) => !current)}><span>{mobileTeamHistoryOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileTeamHistoryOpen ? "−" : "+"}</b></button></div>
          <div id="mobile-team-history" className={`mobile-collapsible-content ${mobileTeamHistoryOpen ? "is-open" : ""}`}>
            <div className="team-history-summary"><div><b>{teamMatchHistory.filter((item: any) => item.result === "win").length}</b><span>{copy("WINS", "နိုင်")}</span></div><div><b>{teamMatchHistory.filter((item: any) => item.result === "draw").length}</b><span>{copy("DRAWS", "သရေ")}</span></div><div><b>{teamMatchHistory.filter((item: any) => item.result === "loss").length}</b><span>{copy("LOSSES", "ရှုံး")}</span></div><div><b>{teamMatchHistory.filter((item: any) => item.result === "no_contest").length}</b><span>{copy("NO CONTEST", "ပွဲမဖြစ်")}</span></div></div>
            {teamMatchHistoryLoading ? <p className="team-muted-copy">{copy("Loading team results…", "အသင်းရလဒ်များ ဖွင့်နေသည်…")}</p> : teamMatchHistory.length === 0 ? <p className="team-muted-copy">{copy("No completed results yet.", "အတည်ပြုပြီးသော ရလဒ် မရှိသေးပါ။")}</p> : <div className="team-history-list">{teamMatchHistory.map((history: any) => <article key={history.id}>
              <span className={`team-form-mark ${history.result ?? "pending"}`}>{history.result === "win" ? copy("W", "နိုင်") : history.result === "draw" ? copy("D", "သ") : history.result === "loss" ? copy("L", "ရှုံး") : history.result === "no_contest" ? "—" : "…"}</span>
              <div><b>{history.homeTeamName} <i>VS</i> {history.awayTeamName}</b><small>{new Intl.DateTimeFormat(language === "MM" ? "my-MM" : "en-US", { dateStyle: "medium", timeZone: "Asia/Yangon" }).format(new Date(history.startsAt))} · {history.format}{history.mvpWinners.length ? ` · MVP: ${history.mvpWinners.join(", ")}` : ""}</small></div>
              <strong>{history.outcome === "no_contest" ? copy("NO CONTEST", "ပွဲမဖြစ်") : history.outcome === "played" ? `${history.homeScore} — ${history.awayScore}` : history.resultState === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : copy("PENDING", "စောင့်နေ")}</strong>
              {history.roomAccessible && <button onClick={() => router.push(`/matches/${history.id}`)}>→</button>}
            </article>)}</div>}
          </div>
        </div>

        <div className="team-roster-section">
          <div className="team-section-heading"><div><span>{copy("TEAM ROSTER", "အသင်းလူစာရင်း")}</span><h2>{copy("Players on this team", "ဤအသင်းရှိ ကစားသမားများ")}</h2></div><b>{teamMembers.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamRosterOpen} aria-controls="mobile-team-roster" onClick={() => setMobileTeamRosterOpen((current: boolean) => !current)}><span>{mobileTeamRosterOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("VIEW", "ကြည့်ရန်")}</span><b aria-hidden="true">{mobileTeamRosterOpen ? "−" : "+"}</b></button></div>
          <div id="mobile-team-roster" className={`mobile-collapsible-content ${mobileTeamRosterOpen ? "is-open" : ""}`}>
            {teamRosterLoading ? <div className="team-empty-state compact-state"><b>{copy("Loading roster…", "လူစာရင်းဖွင့်နေသည်…")}</b></div> : <div className="team-roster-grid">
              {teamMembers.map((member: any) => {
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
          <div className="team-section-heading"><div><span>{copy("JOIN REQUESTS", "အသင်းဝင်ခွင့်တောင်းဆိုချက်များ")}</span><h2>{copy("Players waiting for a reply", "အဖြေစောင့်နေသော ကစားသမားများ")}</h2></div><b>{teamRequests.length}</b><button type="button" className="mobile-section-toggle" aria-expanded={mobileTeamRequestsOpen} aria-controls="mobile-team-requests" onClick={() => setMobileTeamRequestsOpen((current: boolean) => !current)}><span>{mobileTeamRequestsOpen ? copy("CLOSE", "ပိတ်ရန်") : copy("REVIEW", "စစ်ဆေးရန်")}</span><b aria-hidden="true">{mobileTeamRequestsOpen ? "−" : "+"}</b></button></div>
          <div id="mobile-team-requests" className={`mobile-collapsible-content ${mobileTeamRequestsOpen ? "is-open" : ""}`}>
            {teamRequests.length === 0 ? <p className="team-muted-copy">{copy("No pending requests right now.", "လက်ရှိ စောင့်ဆိုင်းနေသော တောင်းဆိုချက် မရှိပါ။")}</p> : <div className="team-request-list">{teamRequests.map((request: any) => <div key={request.id}><div className="member-avatar">{request.requester?.photo_url ? <img src={request.requester.photo_url} alt="" /> : (request.requester?.display_name ?? "P").slice(0, 1).toUpperCase()}</div><div><b>{request.requester?.display_name ?? copy("Player", "ကစားသမား")}</b><small>{request.requester?.preferred_position ? t(request.requester.preferred_position) : copy("Position not set", "ကစားနေရာမသတ်မှတ်ရသေး")}</small></div><div className="request-actions"><button disabled={teamBusy} onClick={() => decideTeamRequest(request.id, false)}>{copy("DECLINE", "ငြင်းမည်")}</button><button disabled={teamBusy} onClick={() => decideTeamRequest(request.id, true)}>{copy("APPROVE", "လက်ခံမည်")}</button></div></div>)}</div>}
          </div>
        </div>}
      </>
    )}
  </section>
  );
}
