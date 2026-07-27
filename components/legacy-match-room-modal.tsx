/* eslint-disable @typescript-eslint/no-explicit-any -- compatibility boundary for the legacy Match Room overlay */
"use client";

export type LegacyMatchRoomContext = Record<string, any>;

export default function LegacyMatchRoomModal({ context }: { context: LegacyMatchRoomContext }) {
  const {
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
  } = context;

  return (
    <>
      {selectedMatch && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setSelectedMatch(null)}>
          <section className={`match-room ${selectedMatch.isDemo ? "demo-match-room" : ""}`} role="dialog" aria-modal="true" aria-labelledby="room-title" onMouseDown={(event: any) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedMatch(null)} aria-label={language === "MM" ? "ပွဲခန်းပိတ်ရန်" : "Close match room"}>×</button>
            <span className="room-status">{t("MATCH ROOM")} · {t(selectedMatch.date)}</span>
            <h2 id="room-title">{t(selectedMatch.title)}</h2>
            {selectedMatch.isDemo && <div className="demo-room-notice" role="status">{copy("DEMO MATCH · Joining is disabled", "သရုပ်ပြပွဲ · ပါဝင်ခွင့်တောင်း၍ မရပါ")}</div>}
            <p>{selectedMatch.time} · {t(venues.find((venue: any) => venue.id === selectedMatch.venueId)?.name ?? "")}</p>
            <div className="room-grid"><div><span>{t("FORMAT")}</span><b>{t(selectedMatch.format)}</b></div><div><span>{t("LEVEL")}</span><b>{t(selectedMatch.level)}</b></div><div><span>{t("FEE")}</span><b>{t(selectedMatch.fee)}</b></div></div>
            <section className="match-participant-section">
              <div className="match-room-section-heading"><div><span>{copy("CONFIRMED PARTICIPANTS", "အတည်ပြုပြီး ပါဝင်သူများ")}</span><h3>{roomConfirmedParticipants.length} {copy("confirmed", "အတည်ပြုပြီး")}</h3></div><b>{matchRoomLoading ? "…" : roomConfirmedParticipants.length}</b></div>
              <div className="room-roster">
                <div><span>{selectedMatch.organizer.slice(0, 2).toUpperCase()}</span><b>{t(selectedMatch.organizer)}</b><small>{t("Organizer")} ✓</small></div>
                {roomConfirmedParticipants.map((participant: any) => <div key={participant.id}><span>{participant.name.slice(0, 2).toUpperCase()}</span><b>{participant.name}</b><small>{participant.type === "team" ? copy("TEAM CONFIRMED", "အသင်း အတည်ပြုပြီး") : t("CONFIRMED")}</small></div>)}
                <div className="open"><span>+</span><b>{t(selectedMatch.need)}</b><small>{copy("Open roster", "ဖွင့်ထားသောစာရင်း")}</small></div>
              </div>
            </section>
            {myMatchRequest && <section className={`match-request-status ${myMatchRequest.status}`}><div><span>{copy("YOUR REQUEST", "သင့်တောင်းဆိုချက်")}</span><b>{myMatchRequest.status === "confirmed" ? copy("Confirmed", "အတည်ပြုပြီး") : myMatchRequest.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Waiting for captain", "ကပ္ပတိန်၏ အတည်ပြုမှုကို စောင့်နေသည်")}</b><small>{myMatchRequest.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")}</small></div><button disabled={matchRoomBusy === myMatchRequest.id} onClick={() => cancelMatchParticipation(myMatchRequest.id)}>{copy("CANCEL", "ပယ်ဖျက်မည်")}</button></section>}
            {matchRoomState?.isManager && <section className="match-request-manager"><div className="match-room-section-heading"><div><span>{copy("CAPTAIN INBOX", "ကပ္ပတိန်တောင်းဆိုချက်များ")}</span><h3>{copy("Join requests", "ပါဝင်ခွင့်တောင်းဆိုချက်များ")}</h3></div><b>{captainActionRequests.length}</b></div>{captainActionRequests.length ? <div className="match-request-list">{captainActionRequests.map((request: any) => <div key={request.id}><div><b>{request.name}</b><small>{request.type === "team" ? copy("Team request", "အသင်းတောင်းဆိုချက်") : copy("Player request", "ကစားသမားတောင်းဆိုချက်")} · {request.status === "waitlisted" ? copy("Waiting list", "စောင့်ဆိုင်းစာရင်း") : copy("Pending", "စောင့်နေသည်")}</small></div><div><button disabled={matchRoomBusy === request.id} onClick={() => decideMatchJoinRequest(request.id, false)}>{copy("REJECT", "ငြင်းပယ်မည်")}</button><button disabled={matchRoomBusy === request.id} onClick={() => decideMatchJoinRequest(request.id, true)}>{request.status === "waitlisted" ? copy("CONFIRM", "အတည်ပြုမည်") : copy("ACCEPT", "လက်ခံမည်")}</button></div></div>)}</div> : <p>{copy("No requests waiting for a decision.", "ဆုံးဖြတ်ရန် စောင့်နေသော တောင်းဆိုချက်မရှိပါ။")}</p>}</section>}
            <div className="room-note"><span>{t("CAPTAIN'S NOTE")}</span><p>{t("Arrive 15 minutes early. Bring a dark jersey and indoor shoes.")}</p></div>
            <div className="room-actions"><a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedMatch.latitude},${selectedMatch.longitude}`} target="_blank" rel="noreferrer">{t("GET DIRECTIONS")} ↗</a><button className="room-secondary" onClick={() => toggleSaveMatch(selectedMatch)}>{savedMatchIds.includes(selectedMatch.id) ? `★ ${copy("SAVED", "သိမ်းပြီး")}` : `☆ ${copy("SAVE", "သိမ်းရန်")}`}</button><button className="room-secondary" onClick={() => shareMatch(selectedMatch)}>↗ {copy("SHARE", "မျှဝေရန်")}</button>{myMatchRequest ? <button onClick={() => cancelMatchParticipation(myMatchRequest.id)}>{copy("CANCEL REQUEST", "တောင်းဆိုချက် ပယ်ဖျက်မည်")}</button> : <button onClick={() => requestSpot(selectedMatch)}>{joined.includes(selectedMatch.id) ? `${t("REQUEST SENT")} ✓` : `${t("REQUEST SPOT")} →`}</button>}</div>
          </section>
        </div>
      )}

    </>
  );
}
