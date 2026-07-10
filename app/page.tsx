"use client";

import { FormEvent, useMemo, useState } from "react";

type Venue = {
  id: string;
  name: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
};

type Match = {
  id: string;
  venueId: string;
  area: string;
  date: string;
  time: string;
  title: string;
  need: string;
  level: "Beginner" | "Intermediate" | "Competitive";
  fee: string;
  format: string;
  organizer: string;
  accent: "lime" | "orange" | "blue";
};

const venues: Venue[] = [
  {
    id: "thuwunna",
    name: "Thuwunna Futsal Arena",
    area: "Thingangyun",
    address: "Waizayantar Road, Thingangyun, Yangon",
    lat: 16.8218,
    lng: 96.1866,
  },
  {
    id: "hlaing",
    name: "Hlaing Indoor Court",
    area: "Hlaing",
    address: "Insein Road, Hlaing Township, Yangon",
    lat: 16.8486,
    lng: 96.1325,
  },
  {
    id: "sanchaung",
    name: "Sanchaung Sports Hub",
    area: "Sanchaung",
    address: "Baho Road, Sanchaung Township, Yangon",
    lat: 16.8057,
    lng: 96.1378,
  },
];

const starterMatches: Match[] = [
  {
    id: "m1",
    venueId: "thuwunna",
    area: "Thingangyun",
    date: "Today",
    time: "7:00 PM",
    title: "Friday Night Five",
    need: "2 spots left",
    level: "Intermediate",
    fee: "8,000 MMK",
    format: "5v5 · 90 min",
    organizer: "Ko Min Thant",
    accent: "lime",
  },
  {
    id: "m2",
    venueId: "hlaing",
    area: "Hlaing",
    date: "Tomorrow",
    time: "6:30 PM",
    title: "Hlaing Challengers",
    need: "Opponent needed",
    level: "Competitive",
    fee: "35,000 MMK / team",
    format: "5v5 · 60 min",
    organizer: "Falcon FC",
    accent: "orange",
  },
  {
    id: "m3",
    venueId: "sanchaung",
    area: "Sanchaung",
    date: "Saturday",
    time: "8:00 PM",
    title: "Weekend Kickabout",
    need: "1 goalkeeper needed",
    level: "Beginner",
    fee: "7,000 MMK",
    format: "5v5 · 90 min",
    organizer: "May Zin Oo",
    accent: "blue",
  },
];

function mapUrl(venue: Venue) {
  const pad = 0.014;
  const bbox = `${venue.lng - pad},${venue.lat - pad},${venue.lng + pad},${venue.lat + pad}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${venue.lat}%2C${venue.lng}`;
}

export default function Home() {
  const [matches, setMatches] = useState(starterMatches);
  const [selectedVenueId, setSelectedVenueId] = useState("thuwunna");
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [activeTab, setActiveTab] = useState("explore");
  const [area, setArea] = useState("All Yangon");
  const [level, setLevel] = useState("All levels");
  const [joined, setJoined] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [language, setLanguage] = useState<"EN" | "MM">("EN");
  const [toast, setToast] = useState("");

  const selectedVenue = venues.find((venue) => venue.id === selectedVenueId) ?? venues[0];
  const filteredMatches = useMemo(
    () =>
      matches.filter(
        (match) =>
          (area === "All Yangon" || match.area === area) &&
          (level === "All levels" || match.level === level),
      ),
    [area, level, matches],
  );

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }

  function requestSpot(match: Match) {
    if (!joined.includes(match.id)) {
      setJoined((current) => [...current, match.id]);
      notify(`Request sent to ${match.organizer}`);
    }
  }

  function createMatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const venueId = String(data.get("venue"));
    const venue = venues.find((item) => item.id === venueId) ?? venues[0];
    const newMatch: Match = {
      id: `m${Date.now()}`,
      venueId,
      area: venue.area,
      date: String(data.get("date") || "This week"),
      time: String(data.get("time") || "7:00 PM"),
      title: String(data.get("title") || "New Futsal Match"),
      need: String(data.get("need") || "Players needed"),
      level: String(data.get("level")) as Match["level"],
      fee: `${String(data.get("fee") || "8,000")} MMK`,
      format: "5v5 · 90 min",
      organizer: "You",
      accent: "lime",
    };
    setMatches((current) => [newMatch, ...current]);
    setSelectedVenueId(venueId);
    setCreateOpen(false);
    setActiveTab("explore");
    notify("Your match is live");
  }

  const navItems = [
    ["explore", "⌂", language === "MM" ? "ရှာဖွေ" : "Explore"],
    ["map", "⌖", language === "MM" ? "မြေပုံ" : "Map"],
    ["create", "+", language === "MM" ? "ဖန်တီး" : "Create"],
    ["matches", "▣", language === "MM" ? "ပွဲများ" : "Matches"],
    ["profile", "●", language === "MM" ? "ကိုယ်ရေး" : "Profile"],
  ];

  function navigate(tab: string) {
    if (tab === "create") {
      setCreateOpen(true);
      return;
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate("explore")} aria-label="Pwal Kya Mal home">
          <span className="brand-mark">PK</span>
          <span>
            <b>PWAL KYA MAL</b>
            <small>MYANMAR FUTSAL</small>
          </span>
        </button>

        <nav className="desktop-nav" aria-label="Primary navigation">
          <button className={activeTab === "explore" ? "active" : ""} onClick={() => navigate("explore")}>Find matches</button>
          <button className={activeTab === "map" ? "active" : ""} onClick={() => navigate("map")}>Venues</button>
          <button className={activeTab === "teams" ? "active" : ""} onClick={() => navigate("teams")}>Teams</button>
          <button className={activeTab === "matches" ? "active" : ""} onClick={() => navigate("matches")}>My matches</button>
        </nav>

        <div className="top-actions">
          <button className="language" onClick={() => setLanguage(language === "EN" ? "MM" : "EN")} aria-label="Change language">
            {language === "EN" ? "မြန်မာ" : "EN"}
          </button>
          <button className="notification" onClick={() => notify("You're all caught up")} aria-label="Notifications">
            <span>3</span>⌁
          </button>
          <button className="avatar" onClick={() => navigate("profile")} aria-label="Open profile">MT</button>
        </div>
      </header>

      {activeTab === "explore" && (
        <>
          <section className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><span /> YANGON · MATCHMAKING IS LIVE</div>
              <h1>
                {language === "MM" ? "ပွဲကစားမယ်" : "FIND YOUR"}
                <em>{language === "MM" ? "ကွင်းထဲမှာဆုံမယ်" : "NEXT MATCH"}</em>
              </h1>
              <p>
                {language === "MM"
                  ? "ရန်ကုန်မြို့အနီးဆုံး ဖူဆယ်ပွဲများကို ရှာဖွေပြီး အသင်းနှင့်ကစားသမားများကို ချိတ်ဆက်ပါ။"
                  : "Discover futsal games near you, fill the last spots, and get on the court without the group-chat chaos."}
              </p>
              <div className="hero-actions">
                <button className="primary-cta" onClick={() => document.getElementById("match-board")?.scrollIntoView({ behavior: "smooth" })}>
                  FIND A MATCH <span>→</span>
                </button>
                <button className="secondary-cta" onClick={() => setCreateOpen(true)}>+ CREATE MATCH</button>
              </div>
              <div className="trust-row">
                <div><b>24</b><span>games this week</span></div>
                <div><b>380+</b><span>active players</span></div>
                <div><b>18</b><span>verified venues</span></div>
              </div>
            </div>

            <div className="hero-visual" aria-label="Live match preview">
              <div className="court-lines"><span className="court-circle" /></div>
              <div className="live-label"><span /> LIVE IN THINGANGYUN</div>
              <div className="scoreboard">
                <small>FRIDAY NIGHT FIVE</small>
                <div><b>7</b><i>:</i><b>00</b><em>PM</em></div>
                <span>2 SPOTS LEFT</span>
              </div>
              <div className="player-token p1">7</div>
              <div className="player-token p2">10</div>
              <div className="player-token p3">1</div>
              <button className="venue-ticket" onClick={() => setActiveTab("map")}>
                <span>TONIGHT</span>
                <b>THUWUNNA</b>
                <small>View on map →</small>
              </button>
            </div>
          </section>

          <section className="quick-search" aria-label="Match filters">
            <label>
              <span>⌖ LOCATION</span>
              <select value={area} onChange={(event) => setArea(event.target.value)}>
                <option>All Yangon</option>
                <option>Thingangyun</option>
                <option>Hlaing</option>
                <option>Sanchaung</option>
              </select>
            </label>
            <label>
              <span>◷ WHEN</span>
              <select aria-label="Match date">
                <option>This week</option>
                <option>Today</option>
                <option>Tomorrow</option>
                <option>Weekend</option>
              </select>
            </label>
            <label>
              <span>⚡ LEVEL</span>
              <select value={level} onChange={(event) => setLevel(event.target.value)}>
                <option>All levels</option>
                <option>Beginner</option>
                <option>Intermediate</option>
                <option>Competitive</option>
              </select>
            </label>
            <button onClick={() => document.getElementById("match-board")?.scrollIntoView({ behavior: "smooth" })}>
              SHOW {filteredMatches.length} MATCHES
            </button>
          </section>

          <section className="match-section" id="match-board">
            <div className="section-heading">
              <div>
                <span className="section-kicker">OPEN GAMES</span>
                <h2>PLAY THIS WEEK</h2>
              </div>
              <div className="view-switch" aria-label="View options">
                <button className="active">▤ List</button>
                <button onClick={() => setActiveTab("map")}>⌖ Map</button>
              </div>
            </div>

            <div className="discovery-grid">
              <div className="match-list">
                {filteredMatches.length === 0 && (
                  <div className="empty-state"><b>No exact matches yet.</b><span>Try another area or level.</span></div>
                )}
                {filteredMatches.map((match) => {
                  const venue = venues.find((item) => item.id === match.venueId) ?? venues[0];
                  const requested = joined.includes(match.id);
                  return (
                    <article className={`match-card ${match.accent}`} key={match.id}>
                      <button className="card-main" onClick={() => { setSelectedMatch(match); setSelectedVenueId(match.venueId); }}>
                        <div className="date-block"><b>{match.date.slice(0, 3).toUpperCase()}</b><span>{match.time}</span></div>
                        <div className="match-info">
                          <div className="match-tags"><span>{match.level}</span><em>{match.need}</em></div>
                          <h3>{match.title}</h3>
                          <p>⌖ {venue.name} · {match.format}</p>
                          <div className="organizer"><span>{match.organizer.slice(0, 2).toUpperCase()}</span><b>{match.organizer}</b><i>✓</i></div>
                        </div>
                      </button>
                      <div className="card-action">
                        <span>PER PLAYER</span>
                        <b>{match.fee}</b>
                        <button className={requested ? "requested" : ""} onClick={() => requestSpot(match)}>
                          {requested ? "REQUEST SENT ✓" : "REQUEST SPOT →"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <aside className="map-panel">
                <div className="map-head">
                  <div><span>LIVE MAP</span><b>{selectedVenue.name}</b></div>
                  <span className="powered">OpenStreetMap</span>
                </div>
                <iframe
                  key={selectedVenue.id}
                  src={mapUrl(selectedVenue)}
                  title={`Map showing ${selectedVenue.name}`}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                <div className="venue-selector">
                  {venues.map((venue, index) => (
                    <button
                      className={selectedVenueId === venue.id ? "active" : ""}
                      key={venue.id}
                      onClick={() => setSelectedVenueId(venue.id)}
                    >
                      <span>{index + 1}</span><b>{venue.area}</b>
                    </button>
                  ))}
                </div>
                <div className="selected-venue">
                  <div><small>SELECTED VENUE</small><b>{selectedVenue.name}</b><span>{selectedVenue.address}</span></div>
                  <a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedVenue.lat},${selectedVenue.lng}`} target="_blank" rel="noreferrer">DIRECTIONS ↗</a>
                </div>
              </aside>
            </div>
          </section>

          <section className="how-it-works">
            <div><span>01</span><b>FIND YOUR GAME</b><p>Filter by area, time, level and budget.</p></div>
            <div><span>02</span><b>REQUEST A SPOT</b><p>The captain confirms your place.</p></div>
            <div><span>03</span><b>SHOW UP & PLAY</b><p>Get directions, reminders and your roster.</p></div>
          </section>
        </>
      )}

      {activeTab === "map" && (
        <section className="standalone-view map-view">
          <div className="view-intro"><span>YANGON VENUES</span><h1>FIND YOUR COURT</h1><p>Browse verified futsal venues and see open games nearby.</p></div>
          <div className="full-map-layout">
            <div className="venue-list">
              {venues.map((venue, index) => (
                <button className={selectedVenueId === venue.id ? "active" : ""} key={venue.id} onClick={() => setSelectedVenueId(venue.id)}>
                  <span>{String(index + 1).padStart(2, "0")}</span><div><b>{venue.name}</b><small>{venue.address}</small></div><em>→</em>
                </button>
              ))}
            </div>
            <div className="map-large">
              <iframe key={selectedVenue.id} src={mapUrl(selectedVenue)} title={`Interactive map of ${selectedVenue.name}`} referrerPolicy="no-referrer" />
              <div className="map-floating-card"><span>{selectedVenue.area}</span><b>{selectedVenue.name}</b><small>{matches.filter((match) => match.venueId === selectedVenue.id).length} open match today</small><a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedVenue.lat},${selectedVenue.lng}`} target="_blank" rel="noreferrer">GET DIRECTIONS ↗</a></div>
            </div>
          </div>
        </section>
      )}

      {activeTab === "matches" && (
        <section className="standalone-view dashboard-view">
          <div className="view-intro"><span>YOUR SCHEDULE</span><h1>MY MATCHES</h1><p>Requests, confirmed games and match-day details in one place.</p></div>
          <div className="status-row"><div><span>REQUESTED</span><b>{joined.length}</b></div><div><span>CONFIRMED</span><b>2</b></div><div><span>PLAYED</span><b>18</b></div><div><span>RELIABILITY</span><b>96%</b></div></div>
          <div className="dashboard-grid">
            <div className="next-match">
              <span className="live-badge">NEXT MATCH · CONFIRMED</span>
              <h2>FRIDAY NIGHT FIVE</h2>
              <p>Today · 7:00 PM · Thuwunna Futsal Arena</p>
              <div className="roster"><span>MT</span><span>KA</span><span>ZN</span><span>HP</span><span className="open">+2</span></div>
              <button onClick={() => setSelectedMatch(matches[0])}>OPEN MATCH ROOM →</button>
            </div>
            <div className="activity-panel"><span>RECENT ACTIVITY</span><ul><li><b>Spot confirmed</b><small>Friday Night Five · 12 min ago</small></li><li><b>Captain sent an update</b><small>Bring a dark jersey · 1 hr ago</small></li><li><b>Fair-play rating received</b><small>Weekend Kickabout · 2 days ago</small></li></ul></div>
          </div>
        </section>
      )}

      {activeTab === "teams" && (
        <section className="standalone-view team-view">
          <div className="view-intro"><span>CLUB HOUSE</span><h1>YOUR TEAM</h1><p>Keep the squad ready and find your next opponent.</p></div>
          <div className="team-card">
            <div className="team-crest">F9</div>
            <div><span>INTERMEDIATE · HLAING</span><h2>FALCON NINE FC</h2><p>8 active players · Captain: Min Thant</p></div>
            <button onClick={() => notify("Invite link copied")}>+ INVITE PLAYER</button>
          </div>
          <div className="squad-grid">
            {["Min Thant · Captain", "Aung Ko · Pivot", "Zin Nyi · Winger", "Htet Paing · Fixo", "Kyaw Swar · Goalkeeper", "Open spot · Invite"].map((player, index) => <div className={index === 5 ? "open" : ""} key={player}><span>{index === 5 ? "+" : player.split(" ").map((word) => word[0]).slice(0, 2).join("")}</span><b>{player.split(" · ")[0]}</b><small>{player.split(" · ")[1]}</small></div>)}
          </div>
        </section>
      )}

      {activeTab === "profile" && (
        <section className="standalone-view profile-view">
          <div className="profile-hero"><div className="profile-avatar">MT</div><div><span>VERIFIED PLAYER ✓</span><h1>MIN THANT</h1><p>Pivot / Winger · Intermediate · Hlaing</p></div><button onClick={() => notify("Profile editing is ready")}>EDIT PROFILE</button></div>
          <div className="profile-stats"><div><b>46</b><span>MATCHES</span></div><div><b>4.9</b><span>FAIR PLAY</span></div><div><b>96%</b><span>ATTENDANCE</span></div><div><b>12</b><span>MVP VOTES</span></div></div>
          <div className="profile-panels"><div><span>AVAILABILITY</span><h3>Ready to play</h3><p>Weekdays after 6 PM · Weekends</p><button onClick={() => notify("Availability updated")}>UPDATE</button></div><div><span>TEAM</span><h3>Falcon Nine FC</h3><p>Captain · 8 active players</p><button onClick={() => setActiveTab("teams")}>VIEW TEAM</button></div></div>
        </section>
      )}

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navItems.map(([id, icon, label]) => (
          <button className={`${activeTab === id ? "active" : ""} ${id === "create" ? "create" : ""}`} key={id} onClick={() => navigate(id)}>
            <span>{icon}</span><small>{label}</small>
          </button>
        ))}
      </nav>

      {createOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setCreateOpen(false)}>
          <section className="create-modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setCreateOpen(false)} aria-label="Close create match form">×</button>
            <span className="section-kicker">CAPTAINS & ORGANIZERS</span>
            <h2 id="create-title">CREATE A MATCH</h2>
            <p>Publish an open game and start filling your roster.</p>
            <form onSubmit={createMatch}>
              <label className="wide">MATCH TITLE<input name="title" required defaultValue="Friday Night Five" /></label>
              <label>VENUE<select name="venue" defaultValue="thuwunna">{venues.map((venue) => <option value={venue.id} key={venue.id}>{venue.name}</option>)}</select></label>
              <label>SKILL LEVEL<select name="level" defaultValue="Intermediate"><option>Beginner</option><option>Intermediate</option><option>Competitive</option></select></label>
              <label>DATE<input name="date" required defaultValue="Friday" /></label>
              <label>START TIME<input name="time" required defaultValue="7:00 PM" /></label>
              <label>FEE PER PLAYER<input name="fee" inputMode="numeric" defaultValue="8000" /></label>
              <label>OPEN SPOTS<input name="need" defaultValue="2 spots left" /></label>
              <button type="submit">PUBLISH MATCH →</button>
            </form>
          </section>
        </div>
      )}

      {selectedMatch && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setSelectedMatch(null)}>
          <section className="match-room" role="dialog" aria-modal="true" aria-labelledby="room-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedMatch(null)} aria-label="Close match room">×</button>
            <span className="room-status">MATCH ROOM · {selectedMatch.date.toUpperCase()}</span>
            <h2 id="room-title">{selectedMatch.title}</h2>
            <p>{selectedMatch.time} · {venues.find((venue) => venue.id === selectedMatch.venueId)?.name}</p>
            <div className="room-grid"><div><span>FORMAT</span><b>{selectedMatch.format}</b></div><div><span>LEVEL</span><b>{selectedMatch.level}</b></div><div><span>FEE</span><b>{selectedMatch.fee}</b></div></div>
            <div className="room-roster"><div><span>MT</span><b>{selectedMatch.organizer}</b><small>Organizer ✓</small></div><div><span>AK</span><b>Aung Ko</b><small>Confirmed</small></div><div><span>ZN</span><b>Zin Nyi</b><small>Confirmed</small></div><div className="open"><span>+</span><b>{selectedMatch.need}</b><small>Open roster</small></div></div>
            <div className="room-note"><span>CAPTAIN'S NOTE</span><p>Arrive 15 minutes early. Bring a dark jersey and indoor shoes.</p></div>
            <div className="room-actions"><a href={`https://www.google.com/maps/dir/?api=1&destination=${selectedVenue.lat},${selectedVenue.lng}`} target="_blank" rel="noreferrer">GET DIRECTIONS ↗</a><button onClick={() => requestSpot(selectedMatch)}>{joined.includes(selectedMatch.id) ? "REQUEST SENT ✓" : "REQUEST SPOT →"}</button></div>
          </section>
        </div>
      )}

      {toast && <div className="toast" role="status"><span>✓</span>{toast}</div>}
    </main>
  );
}
