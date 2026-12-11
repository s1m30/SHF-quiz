import { useState, useEffect } from "react";
import { supabase } from "./lib/supabase";
import { WeekdayQuiz } from "./components/WeekdayQuiz";
import { LivePlayer } from "./components/LivePlayer";
import { HostController } from "./components/HostController";

export default function App() {
  const [authStatus, setAuthStatus] = useState<"checking" | "authorized" | "denied" | "error">("checking");
  const [user, setUser] = useState<{ id: number; first_name: string } | null>(null);
  const [tab, setTab] = useState<"weekday" | "sunday">("weekday");
  const [showHost, setShowHost] = useState(false);
  const [deniedReason, setDeniedReason] = useState<string | null>(null);

  useEffect(() => {
    const tg = (window as any).Telegram?.WebApp;
    tg?.ready?.();
    tg?.expand?.();

    // Local dev fallback when testing in a normal desktop browser
    if (!tg?.initData) {
      setUser({ id: 999999, first_name: "Demo Member" });
      setAuthStatus("authorized");
      return;
    }

    const verifyMembership = async () => {
      try {
        const { data, error } = await supabase.functions.invoke("verify-member", {
          body: { initData: tg.initData }
        });

        if (data?.authorized === false) {
          setDeniedReason(data.reason ?? null);
          setAuthStatus("denied");
          return;
        }

        if (error) throw error;

        if (data?.authorized) {
          setUser(data.user);
          setAuthStatus("authorized");
        } else {
          setDeniedReason(data?.reason ?? null);
          setAuthStatus("denied");
        }
      } catch (error) {
        console.error("Membership verification failed:", error);
        setAuthStatus("error");
      }
    };

    void verifyMembership();
  }, []);

  if (authStatus === "checking") {
    return (
      <div className="status-screen">
        <div className="status-card">
          <div className="brand-mark" aria-hidden="true">S</div>
          <p className="eyebrow">Shelter Fellowship</p>
          <h1>One moment</h1>
          <p>Verifying your membership...</p>
          <div className="loading-indicator" aria-hidden="true" />
        </div>
      </div>
    );
  }

  if (authStatus === "error") {
    return (
      <div className="status-screen">
        <div className="status-card">
          <div className="brand-mark" aria-hidden="true">S</div>
          <p className="eyebrow">Shelter Fellowship</p>
          <h1 className="text-xl font-bold">Membership check failed</h1>
          <p>Please check your connection and reload the app.</p>
        </div>
      </div>
    );
  }

  if (authStatus === "denied") {
    return (
      <div className="status-screen">
        <div className="status-card">
          <div className="brand-mark" aria-hidden="true">S</div>
          <p className="eyebrow">Shelter Fellowship</p>
          <h1>Members only</h1>
          <p>Please join our Telegram group to access weekly quizzes and Sunday games.</p>
          {deniedReason && <p className="debug-reason">Debug reason: {deniedReason}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">S</div>
          <div>
            <p className="eyebrow">Shelter Fellowship</p>
            <p className="welcome-line">Welcome back, {user?.first_name}</p>
          </div>
        </div>
        <button
          onClick={() => setShowHost(!showHost)}
          className={`host-toggle ${showHost ? "is-active" : ""}`}
          aria-pressed={showHost}
        >
          <span aria-hidden="true">✦</span> {showHost ? "Hide controls" : "Host mode"}
        </button>
      </header>

      <section className="welcome-panel">
        <div className="welcome-copy">
          <p className="eyebrow">A little time in the Word</p>
          <h1>Grow your faith,<br />one day at a time.</h1>
          <p>Reflect, remember, and stay connected with your community.</p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <span className="art-sun" />
          <span className="art-book">✧</span>
          <span className="art-leaf">⌁</span>
        </div>
      </section>

      <nav className="mode-switcher" aria-label="Choose a study mode">
        <button
          onClick={() => setTab("weekday")}
          className={`mode-tab ${tab === "weekday" ? "is-selected" : ""}`}
          aria-pressed={tab === "weekday"}
        >
          <span className="tab-icon" aria-hidden="true">◷</span>
          <span><strong>Weekday study</strong><small>Daily reflection</small></span>
        </button>
        <button
          onClick={() => setTab("sunday")}
          className={`mode-tab ${tab === "sunday" ? "is-selected" : ""}`}
          aria-pressed={tab === "sunday"}
        >
          <span className="tab-icon" aria-hidden="true">⌁</span>
          <span><strong>Sunday live</strong><small>Play together</small></span>
        </button>
      </nav>

      {showHost && <HostController />}

      <main className="activity-area">
        {user && (tab === "weekday" ? <WeekdayQuiz user={user} /> : <LivePlayer user={user} />)}
      </main>
      <footer className="app-footer">Made for our community <span aria-hidden="true">♥</span></footer>
    </div>
  );
}

