/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element -- incremental boundary for the legacy admin controller */
"use client";

export type AdminPanelContext = Record<string, any>;

export default function AdminPanel({ context }: { context: AdminPanelContext }) {
  const {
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
  } = context;

  return (
    <>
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
                  onChange={(event: any) => setAdminUserQuery(event.target.value)}
                  placeholder={copy("Search accounts…", "အကောင့်ရှာရန်…")}
                />
              </label>
              <button type="submit" disabled={adminUsersLoading}>{copy("SEARCH →", "ရှာမည် →")}</button>
            </form>

            <div className="admin-user-filters" aria-label={copy("Account status filters", "အကောင့်အခြေအနေ စစ်ထုတ်ရန်")}>
              {(["all", "active", "suspended"] as const).map((status: any) => <button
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
              {adminUsers.map((account: any) => <article className={`admin-user-card ${account.status}`} key={account.id}>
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
                  {adminUserHistoryLoading ? <p>{copy("Loading history…", "မှတ်တမ်း ဖွင့်နေသည်…")}</p> : adminUserHistory.length === 0 ? <p>{copy("No moderation actions recorded for this account.", "ဤအကောင့်အတွက် အရေးယူမှုမှတ်တမ်း မရှိပါ။")}</p> : <div>{adminUserHistory.map((history: any) => <article key={history.id}>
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
            <form className="admin-user-search" onSubmit={searchAdminTeams}><label><span>{copy("NAME, CODE, OR TOWNSHIP", "အမည်၊ ကုဒ် သို့မဟုတ် မြို့နယ်")}</span><input type="search" maxLength={100} value={adminTeamQuery} onChange={(event: any) => setAdminTeamQuery(event.target.value)} placeholder={copy("Search teams…", "အသင်းရှာရန်…")} /></label><button type="submit" disabled={adminTeamsLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "archived"] as const).map((status: any) => <button key={status} className={adminTeamStatus === status ? "active" : ""} onClick={() => filterAdminTeams(status)}>{status === "all" ? copy("ALL TEAMS", "အသင်းအားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနေ") : copy("ARCHIVED", "သိမ်းထား")}</button>)}</div>
            {adminTeamsError && <div className="admin-error">{adminTeamsError}</div>}
            {adminTeamsLoading && adminTeams.length === 0 && <div className="admin-user-empty">{copy("Loading teams…", "အသင်းများ ဖွင့်နေသည်…")}</div>}
            {!adminTeamsLoading && adminTeams.length === 0 && !adminTeamsError && <div className="admin-user-empty"><b>{copy("NO TEAMS FOUND", "အသင်း မတွေ့ပါ")}</b><span>{copy("Try a different search or status.", "အခြားရှာဖွေမှု သို့မဟုတ် အခြေအနေဖြင့် စမ်းပါ။")}</span></div>}
            <div className="admin-entity-list">{adminTeams.map((team: any) => {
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
            <form className="admin-user-search" onSubmit={searchAdminMatches}><label><span>{copy("MATCH, VENUE, TOWNSHIP, OR TEAM", "ပွဲ၊ ကွင်း၊ မြို့နယ် သို့မဟုတ် အသင်း")}</span><input type="search" maxLength={100} value={adminMatchQuery} onChange={(event: any) => setAdminMatchQuery(event.target.value)} placeholder={copy("Search matches…", "ပွဲရှာရန်…")} /></label><button type="submit" disabled={adminMatchesLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "completed", "disputed", "cancelled"] as const).map((status: any) => <button key={status} className={adminMatchStatus === status ? "active" : ""} onClick={() => filterAdminMatches(status)}>{status === "all" ? copy("ALL MATCHES", "ပွဲအားလုံး") : status === "active" ? copy("OPEN / SCHEDULED", "ဖွင့် / စီစဉ်ထား") : status === "completed" ? copy("COMPLETED", "ပြီးဆုံး") : status === "disputed" ? copy("DISPUTED", "မကိုက်ညီ") : copy("CANCELLED", "ဖျက်သိမ်း")}</button>)}</div>
            {adminMatchesError && <div className="admin-error">{adminMatchesError}</div>}
            {adminMatchesLoading && adminMatches.length === 0 && <div className="admin-user-empty">{copy("Loading matches…", "ပွဲများ ဖွင့်နေသည်…")}</div>}
            {!adminMatchesLoading && adminMatches.length === 0 && !adminMatchesError && <div className="admin-user-empty"><b>{copy("NO MATCHES FOUND", "ပွဲ မတွေ့ပါ")}</b><span>{copy("Try a different search or status.", "အခြားရှာဖွေမှု သို့မဟုတ် အခြေအနေဖြင့် စမ်းပါ။")}</span></div>}
            <div className="admin-entity-list">{adminMatches.map((match: any) => {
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
            <form className="admin-user-search" onSubmit={searchAdminVenues}><label><span>{copy("VENUE, ADDRESS, TOWNSHIP, OR PCODE", "ကွင်း၊ လိပ်စာ၊ မြို့နယ် သို့မဟုတ် PCode")}</span><input type="search" maxLength={100} value={adminVenueQuery} onChange={(event: any) => setAdminVenueQuery(event.target.value)} placeholder={copy("Search verified venues…", "အတည်ပြုကွင်း ရှာရန်…")} /></label><button type="submit" disabled={adminVenuesLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "archived"] as const).map((status: any) => <button key={status} className={adminVenueStatus === status ? "active" : ""} onClick={() => filterAdminVenues(status)}>{status === "all" ? copy("ALL VENUES", "ကွင်းအားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနိုင်") : copy("ARCHIVED", "သိမ်းဆည်းထား")}</button>)}</div>
            {adminVenuesError && <div className="admin-error">{adminVenuesError}</div>}
            {adminVenuesLoading && adminVenues.length === 0 && <div className="admin-user-empty">{copy("Loading venues…", "ကွင်းများ ဖွင့်နေသည်…")}</div>}
            {!adminVenuesLoading && adminVenues.length === 0 && !adminVenuesError && <div className="admin-user-empty"><b>{copy("NO VENUES FOUND", "ကွင်း မတွေ့ပါ")}</b><span>{copy("Create a verified venue or try another search.", "အတည်ပြုကွင်း ဖန်တီးပါ သို့မဟုတ် အခြားစကားလုံးဖြင့် ရှာပါ။")}</span></div>}
            <div className="admin-entity-list admin-data-list">{adminVenues.map((venue: any) => <article className={`admin-entity-card venue ${venue.status}`} key={venue.id}>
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
            <form className="admin-user-search" onSubmit={searchAdminLocations}><label><span>{copy("PCODE, REGION, DISTRICT, OR TOWNSHIP", "PCode၊ တိုင်း/ပြည်နယ်၊ ခရိုင် သို့မဟုတ် မြို့နယ်")}</span><input type="search" maxLength={100} value={adminLocationQuery} onChange={(event: any) => setAdminLocationQuery(event.target.value)} placeholder={copy("Search 330 MIMU records…", "MIMU မှတ်တမ်း ၃၃၀ တွင် ရှာရန်…")} /></label><button type="submit" disabled={adminLocationsLoading}>{copy("SEARCH →", "ရှာမည် →")}</button></form>
            <div className="admin-user-filters">{(["all", "active", "inactive"] as const).map((status: any) => <button key={status} className={adminLocationStatus === status ? "active" : ""} onClick={() => filterAdminLocations(status)}>{status === "all" ? copy("ALL LOCATIONS", "တည်နေရာအားလုံး") : status === "active" ? copy("ACTIVE", "အသုံးပြုနိုင်") : copy("INACTIVE", "ပိတ်ထား")}</button>)}</div>
            {adminLocationsError && <div className="admin-error">{adminLocationsError}</div>}
            {adminLocationsLoading && adminLocations.length === 0 && <div className="admin-user-empty">{copy("Loading MIMU locations…", "MIMU တည်နေရာများ ဖွင့်နေသည်…")}</div>}
            {!adminLocationsLoading && adminLocations.length === 0 && !adminLocationsError && <div className="admin-user-empty"><b>{copy("NO LOCATIONS FOUND", "တည်နေရာ မတွေ့ပါ")}</b><span>{copy("Try another PCode or place name.", "အခြား PCode သို့မဟုတ် နေရာအမည်ဖြင့် ရှာပါ။")}</span></div>}
            <div className="admin-entity-list admin-data-list location-list">{adminLocations.map((location: any) => {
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
            <section className="admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="admin-action-title" onMouseDown={(event: any) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminActionBusy} onClick={() => setAdminUserActionTarget(null)} aria-label={copy("Close account action", "အကောင့်အရေးယူမှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{adminUserActionTarget.status === "suspended" ? copy("REACTIVATE ACCOUNT", "အကောင့် ပြန်ဖွင့်ရန်") : copy("SUSPEND ACCOUNT", "အကောင့် ဆိုင်းငံ့ရန်")}</span>
              <h2 id="admin-action-title">{adminUserActionTarget.displayName}</h2>
              <p>{adminUserActionTarget.status === "suspended" ? copy("Restore this account's access to protected app actions.", "ဤအကောင့်ကို ကာကွယ်ထားသော အက်ပ်လုပ်ဆောင်ချက်များ ပြန်အသုံးပြုခွင့်ပေးမည်။") : copy("Block this account from protected app actions. The reason and administrator will be permanently audited.", "ဤအကောင့်ကို ကာကွယ်ထားသော အက်ပ်လုပ်ဆောင်ချက်များမှ ရပ်တန့်မည်။ အကြောင်းပြချက်နှင့် အက်ဒမင်ကို အမြဲတမ်း မှတ်တမ်းတင်ထားမည်။")}</p>
              <form onSubmit={submitAdminUserAction}>
                {adminUserActionTarget.status === "active" && <label>
                  {copy("SUSPENSION LENGTH", "ဆိုင်းငံ့မည့်ကာလ")}
                  <select value={adminSuspensionDays} onChange={(event: any) => setAdminSuspensionDays(event.target.value as typeof adminSuspensionDays)}>
                    <option value="1">{copy("1 day", "၁ ရက်")}</option>
                    <option value="7">{copy("7 days", "၇ ရက်")}</option>
                    <option value="30">{copy("30 days", "ရက် ၃၀")}</option>
                    <option value="indefinite">{copy("Until manually reactivated", "ကိုယ်တိုင် ပြန်ဖွင့်သည်အထိ")}</option>
                  </select>
                </label>}
                <label>
                  {copy("REQUIRED REASON", "လိုအပ်သော အကြောင်းပြချက်")}
                  <textarea required minLength={10} maxLength={1000} value={adminActionReason} onChange={(event: any) => setAdminActionReason(event.target.value)} placeholder={copy("Explain why this account status is changing…", "ဤအကောင့်အခြေအနေ ပြောင်းရသည့်အကြောင်း ရေးပါ…")} />
                  <small>{adminActionReason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small>
                </label>
                {adminActionError && <div className="admin-error" role="alert">{adminActionError}</div>}
                <button type="submit" className={adminUserActionTarget.status === "suspended" ? "reactivate" : "danger"} disabled={adminActionBusy}>{adminActionBusy ? copy("SAVING…", "သိမ်းနေသည်…") : adminUserActionTarget.status === "suspended" ? copy("CONFIRM REACTIVATION", "ပြန်ဖွင့်မှု အတည်ပြုမည်") : copy("CONFIRM SUSPENSION", "ဆိုင်းငံ့မှု အတည်ပြုမည်")}</button>
              </form>
            </section>
          </div>}

          {adminVenueEditorOpen && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminDataEditorBusy && setAdminVenueEditorOpen(false)}>
            <section className="admin-action-modal admin-data-editor" role="dialog" aria-modal="true" aria-labelledby="admin-venue-editor-title" onMouseDown={(event: any) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminDataEditorBusy} onClick={() => setAdminVenueEditorOpen(false)} aria-label={copy("Close venue editor", "ကွင်းပြင်ဆင်မှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{adminVenueForm.id ? copy("EDIT VERIFIED VENUE", "အတည်ပြုကွင်း ပြင်ရန်") : copy("NEW VERIFIED VENUE", "အတည်ပြုကွင်းအသစ်")}</span>
              <h2 id="admin-venue-editor-title">{adminVenueForm.id ? adminVenueForm.name : copy("Add a futsal venue", "ဖူဆယ်ကွင်း ထည့်ရန်")}</h2>
              <p>{copy("Use the venue's exact map pin, not only the township centroid.", "မြို့နယ်အလယ်မှတ်သာမက ကွင်း၏ တိကျသောမြေပုံနေရာကို အသုံးပြုပါ။")}</p>
              <form onSubmit={submitAdminVenue}>
                <label>{copy("MIMU TOWNSHIP", "MIMU မြို့နယ်")}<select required value={adminVenueForm.locationId} onChange={(event: any) => { const location = locations.find((item: any) => item.id === event.target.value); setAdminVenueForm((current: any) => ({ ...current, locationId: event.target.value, latitude: location ? String(location.latitude) : current.latitude, longitude: location ? String(location.longitude) : current.longitude })); }}><option value="">{copy("Choose a township", "မြို့နယ်ရွေးပါ")}</option>{locations.map((location: any) => <option key={location.id} value={location.id}>{location.region} · {location.district} · {location.township} · {location.pcode}</option>)}</select></label>
                <div className="admin-editor-grid"><label>{copy("VENUE NAME", "ကွင်းအမည်")}<input required minLength={2} maxLength={120} value={adminVenueForm.name} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, name: event.target.value }))} /></label><label>{copy("COURT TYPE", "ကွင်းပုံစံ")}<select value={adminVenueForm.courtType} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, courtType: event.target.value as "indoor" | "outdoor" }))}><option value="indoor">{copy("Indoor", "မိုးလုံလေလုံ")}</option><option value="outdoor">{copy("Outdoor", "ပြင်ပ")}</option></select></label></div>
                <label>{copy("FULL ADDRESS", "လိပ်စာအပြည့်အစုံ")}<textarea required minLength={5} maxLength={300} value={adminVenueForm.address} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, address: event.target.value }))} /></label>
                <div className="admin-editor-grid"><label>{copy("LATITUDE", "လတ္တီကျု")}<input type="number" step="any" min={-90} max={90} required value={adminVenueForm.latitude} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, latitude: event.target.value }))} /></label><label>{copy("LONGITUDE", "လောင်ဂျီကျု")}<input type="number" step="any" min={-180} max={180} required value={adminVenueForm.longitude} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, longitude: event.target.value }))} /></label></div>
                <div className="admin-editor-grid"><label>{copy("CONTACT PHONE (OPTIONAL)", "ဆက်သွယ်ရန်ဖုန်း (မဖြစ်မနေမဟုတ်)")}<input maxLength={30} value={adminVenueForm.contactPhone} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, contactPhone: event.target.value }))} /></label><label>{copy("MAPS URL (OPTIONAL)", "မြေပုံလင့်ခ် (မဖြစ်မနေမဟုတ်)")}<input type="url" maxLength={500} value={adminVenueForm.mapsUrl} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, mapsUrl: event.target.value }))} /></label></div>
                <label>{copy("REQUIRED AUDIT REASON", "လိုအပ်သော မှတ်တမ်းအကြောင်းပြချက်")}<textarea required minLength={10} maxLength={1000} value={adminVenueForm.reason} onChange={(event: any) => setAdminVenueForm((current: any) => ({ ...current, reason: event.target.value }))} placeholder={copy("Explain how this venue was verified or why it changed…", "ဤကွင်းကို မည်သို့အတည်ပြုခဲ့သည် သို့မဟုတ် ဘာကြောင့်ပြင်ရသည်ကို ရေးပါ…")} /><small>{adminVenueForm.reason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small></label>
                {adminDataEditorError && <div className="admin-error" role="alert">{adminDataEditorError}</div>}
                <button type="submit" disabled={adminDataEditorBusy}>{adminDataEditorBusy ? copy("SAVING…", "သိမ်းနေသည်…") : adminVenueForm.id ? copy("SAVE VERIFIED VENUE", "အတည်ပြုကွင်း သိမ်းမည်") : copy("CREATE VERIFIED VENUE", "အတည်ပြုကွင်း ဖန်တီးမည်")}</button>
              </form>
            </section>
          </div>}

          {adminLocationEditorOpen && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminDataEditorBusy && setAdminLocationEditorOpen(false)}>
            <section className="admin-action-modal admin-data-editor" role="dialog" aria-modal="true" aria-labelledby="admin-location-editor-title" onMouseDown={(event: any) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminDataEditorBusy} onClick={() => setAdminLocationEditorOpen(false)} aria-label={copy("Close location editor", "တည်နေရာပြင်ဆင်မှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{copy("CORRECT MIMU DISPLAY METADATA", "MIMU ပြသဒေတာ ပြင်ရန်")}</span>
              <h2 id="admin-location-editor-title">{adminLocationForm.township}</h2>
              <p>{copy("The authoritative PCode and source attribution are locked. Every correction is permanently audited.", "မူရင်း PCode နှင့် ရင်းမြစ်ကို ပြင်မရပါ။ ပြင်ဆင်မှုတိုင်းကို အမြဲတမ်း မှတ်တမ်းတင်ထားမည်။")}</p>
              <form onSubmit={submitAdminLocation}>
                <label>{copy("IMMUTABLE MIMU PCODE", "မပြောင်းနိုင်သော MIMU PCode")}<input value={adminLocationForm.pcode} readOnly /></label>
                <div className="admin-editor-grid"><label>{copy("STATE / REGION", "တိုင်း / ပြည်နယ်")}<input required minLength={2} maxLength={100} value={adminLocationForm.region} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, region: event.target.value }))} /></label><label>{copy("DISTRICT / CITY", "ခရိုင် / မြို့")}<input required minLength={2} maxLength={100} value={adminLocationForm.district} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, district: event.target.value }))} /></label></div>
                <label>{copy("TOWNSHIP", "မြို့နယ်")}<input required minLength={2} maxLength={100} value={adminLocationForm.township} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, township: event.target.value }))} /></label>
                <div className="admin-editor-grid"><label>{copy("CENTROID LATITUDE", "အလယ်မှတ် လတ္တီကျု")}<input type="number" step="any" min={-90} max={90} required value={adminLocationForm.latitude} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, latitude: event.target.value }))} /></label><label>{copy("CENTROID LONGITUDE", "အလယ်မှတ် လောင်ဂျီကျု")}<input type="number" step="any" min={-180} max={180} required value={adminLocationForm.longitude} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, longitude: event.target.value }))} /></label></div>
                <label>{copy("ADMIN NOTE (OPTIONAL)", "အက်ဒမင်မှတ်ချက် (မဖြစ်မနေမဟုတ်)")}<textarea maxLength={500} value={adminLocationForm.adminNote} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, adminNote: event.target.value }))} placeholder={copy("Document a local spelling or centroid correction…", "ဒေသအမည်စာလုံးပေါင်း သို့မဟုတ် အလယ်မှတ်ပြင်ဆင်မှုကို မှတ်တမ်းတင်ပါ…")} /></label>
                <label>{copy("REQUIRED AUDIT REASON", "လိုအပ်သော မှတ်တမ်းအကြောင်းပြချက်")}<textarea required minLength={10} maxLength={1000} value={adminLocationForm.reason} onChange={(event: any) => setAdminLocationForm((current: any) => ({ ...current, reason: event.target.value }))} placeholder={copy("State the evidence for this correction…", "ဤပြင်ဆင်မှုအတွက် အထောက်အထားကို ရေးပါ…")} /><small>{adminLocationForm.reason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small></label>
                {adminDataEditorError && <div className="admin-error" role="alert">{adminDataEditorError}</div>}
                <button type="submit" disabled={adminDataEditorBusy}>{adminDataEditorBusy ? copy("SAVING…", "သိမ်းနေသည်…") : copy("SAVE MIMU CORRECTION", "MIMU ပြင်ဆင်မှု သိမ်းမည်")}</button>
              </form>
            </section>
          </div>}

          {adminEntityActionTarget && <div className="modal-backdrop" role="presentation" onMouseDown={() => !adminEntityActionBusy && setAdminEntityActionTarget(null)}>
            <section className="admin-action-modal" role="dialog" aria-modal="true" aria-labelledby="admin-entity-action-title" onMouseDown={(event: any) => event.stopPropagation()}>
              <button className="modal-close" type="button" disabled={adminEntityActionBusy} onClick={() => setAdminEntityActionTarget(null)} aria-label={copy("Close moderation action", "စီမံအရေးယူမှု ပိတ်မည်")}>×</button>
              <span className="section-kicker">{adminEntityActionTarget.type === "match" ? copy("CANCEL MATCH", "ပွဲ ဖျက်သိမ်းရန်") : adminEntityActionTarget.type === "team" ? adminEntityActionTarget.action === "archive" ? copy("ARCHIVE TEAM", "အသင်း သိမ်းဆည်းရန်") : copy("RESTORE TEAM", "အသင်း ပြန်ဖွင့်ရန်") : adminEntityActionTarget.type === "venue" ? adminEntityActionTarget.action === "archive" ? copy("ARCHIVE VENUE", "ကွင်း သိမ်းဆည်းရန်") : copy("RESTORE VENUE", "ကွင်း ပြန်ဖွင့်ရန်") : adminEntityActionTarget.action === "deactivate" ? copy("DEACTIVATE MIMU LOCATION", "MIMU တည်နေရာ ပိတ်ရန်") : copy("RESTORE MIMU LOCATION", "MIMU တည်နေရာ ပြန်ဖွင့်ရန်")}</span>
              <h2 id="admin-entity-action-title">{adminEntityActionTarget.type === "match" ? adminEntityActionTarget.entity.title : adminEntityActionTarget.type === "location" ? `${adminEntityActionTarget.entity.township} · ${adminEntityActionTarget.entity.pcode}` : adminEntityActionTarget.entity.name}</h2>
              <p>{adminEntityActionTarget.type === "match" ? copy("This permanently cancels active participation and join requests. Every participant and team manager will be notified.", "ဤလုပ်ဆောင်ချက်သည် ပါဝင်မှုနှင့် ဝင်ခွင့်တောင်းဆိုချက်များကို အပြီးတိုင် ဖျက်သိမ်းပြီး ပါဝင်သူနှင့် အသင်းခေါင်းဆောင်အားလုံးကို အသိပေးမည်။") : adminEntityActionTarget.type === "team" ? adminEntityActionTarget.action === "archive" ? copy("The team disappears from active search while its history remains intact.", "အသင်းသည် ရှာဖွေမှုမှ ပျောက်သွားသော်လည်း မှတ်တမ်းများ မပျက်ပါ။") : copy("The team returns to active search and interactions.", "အသင်းသည် ရှာဖွေမှုနှင့် လုပ်ဆောင်ချက်များတွင် ပြန်ပေါ်လာမည်။") : adminEntityActionTarget.type === "venue" ? adminEntityActionTarget.action === "archive" ? copy("The venue disappears from public suggestions. Existing match history is preserved.", "ကွင်းသည် အများသုံးအကြံပြုချက်မှ ပျောက်သော်လည်း ပွဲမှတ်တမ်းဟောင်းများ မပျက်ပါ။") : copy("The verified venue becomes available in public suggestions again.", "အတည်ပြုကွင်းကို အများသုံးအကြံပြုချက်တွင် ပြန်အသုံးပြုနိုင်မည်။") : adminEntityActionTarget.action === "deactivate" ? copy("This unused MIMU record will be removed from every new location selector. Its PCode and audit history are preserved.", "အသုံးမပြုသော MIMU မှတ်တမ်းကို တည်နေရာရွေးချယ်မှုအသစ်များမှ ဖယ်ရှားမည်။ PCode နှင့် မှတ်တမ်းကို ဆက်လက်သိမ်းထားမည်။") : copy("This MIMU record returns to every location selector.", "ဤ MIMU မှတ်တမ်းကို တည်နေရာရွေးချယ်မှုများတွင် ပြန်အသုံးပြုနိုင်မည်။")}</p>
              <form onSubmit={submitAdminEntityAction}>
                <label>{copy("REQUIRED REASON", "လိုအပ်သော အကြောင်းပြချက်")}<textarea required minLength={10} maxLength={1000} value={adminEntityReason} onChange={(event: any) => setAdminEntityReason(event.target.value)} placeholder={copy("Explain why this moderation action is necessary…", "ဤစီမံအရေးယူမှု လိုအပ်ရသည့်အကြောင်း ရေးပါ…")} /><small>{adminEntityReason.trim().length}/1000 · {copy("minimum 10 characters", "အနည်းဆုံး စာလုံး ၁၀ လုံး")}</small></label>
                {adminEntityActionError && <div className="admin-error" role="alert">{adminEntityActionError}</div>}
                <button type="submit" className={adminEntityActionTarget.action === "restore" ? "reactivate" : "danger"} disabled={adminEntityActionBusy}>{adminEntityActionBusy ? copy("SAVING…", "သိမ်းနေသည်…") : adminEntityActionTarget.type === "match" ? copy("CONFIRM MATCH CANCELLATION", "ပွဲဖျက်သိမ်းမှု အတည်ပြုမည်") : adminEntityActionTarget.type === "team" ? adminEntityActionTarget.action === "archive" ? copy("CONFIRM TEAM ARCHIVE", "အသင်းသိမ်းဆည်းမှု အတည်ပြုမည်") : copy("CONFIRM TEAM RESTORE", "အသင်းပြန်ဖွင့်မှု အတည်ပြုမည်") : adminEntityActionTarget.type === "venue" ? adminEntityActionTarget.action === "archive" ? copy("CONFIRM VENUE ARCHIVE", "ကွင်းသိမ်းဆည်းမှု အတည်ပြုမည်") : copy("CONFIRM VENUE RESTORE", "ကွင်းပြန်ဖွင့်မှု အတည်ပြုမည်") : adminEntityActionTarget.action === "deactivate" ? copy("CONFIRM LOCATION DEACTIVATION", "တည်နေရာပိတ်မှု အတည်ပြုမည်") : copy("CONFIRM LOCATION RESTORE", "တည်နေရာပြန်ဖွင့်မှု အတည်ပြုမည်")}</button>
              </form>
            </section>
          </div>}
        </section>
      )}

    </>
  );
}
