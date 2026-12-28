import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChessBoard } from "@/components/desk/board";
import { START_FEN, isRoomCode, makeRoomCode } from "@/lib/classroom/desk";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  function remember(nextName: string) {
    const clean = nextName.trim().slice(0, 40);
    if (!clean) {
      setError("Add your name so the other person knows who moved.");
      return "";
    }
    sessionStorage.setItem("kd-name", clean);
    setError("");
    return clean;
  }

  function openClassroom() {
    const clean = remember(name);
    if (!clean) return;
    const room = makeRoomCode();
    sessionStorage.setItem(`kd-role:${room}`, "coach");
    void navigate({ to: "/room/$code", params: { code: room } });
  }

  function joinClassroom() {
    const clean = remember(name);
    if (!clean) return;
    const room = code.trim().toLowerCase();
    if (!isRoomCode(room)) {
      setError("That code should be the short one from the link.");
      return;
    }
    sessionStorage.setItem(`kd-role:${room}`, "student");
    void navigate({ to: "/room/$code", params: { code: room } });
  }

  return (
    <main className="min-h-screen bg-ink">
      <div className="mx-auto grid max-w-5xl items-center gap-8 px-4 py-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,22rem)] lg:py-14">
        <section>
          <p className="text-xs font-semibold tracking-widest text-brass uppercase">Private classroom</p>
          <h1 className="mt-2 text-5xl text-ivory sm:text-6xl">King's Desk</h1>
          <p className="mt-3 max-w-lg text-lg text-muted">
            Share one link with your student. You both see the same board, and you can talk on the microphone.
          </p>
          <div className="mt-6 max-w-md" aria-hidden>
            <ChessBoard
              fen={START_FEN}
              orientation="white"
              marks={[]}
              arrows={[]}
              lastMove={null}
              tool="move"
              arrowFrom={null}
              canMove={false}
              onMove={() => {}}
              onSquare={() => {}}
            />
          </div>
          <p className="mt-3 text-xs text-muted">Pieces modelled in Blender for King's Desk.</p>
        </section>
        <div className="rounded-desk border border-line bg-panel">
        <form
          className="p-5"
          onSubmit={(event) => {
            event.preventDefault();
            openClassroom();
          }}
        >
          <label className="block">
            <span className="text-sm font-semibold text-ivory">Your name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              autoComplete="nickname"
              placeholder="Karthik"
              className="mt-2 min-h-11 w-full rounded-lg border border-line bg-ink px-3 text-ivory placeholder:text-muted"
            />
          </label>
          {error ? <p className="mt-3 text-sm text-alert">{error}</p> : null}
          <button
            type="submit"
            className="mt-4 min-h-12 w-full rounded-full bg-brass px-4 text-base font-semibold text-ink"
          >
            Open a classroom
          </button>
          <p className="mt-3 text-sm text-muted">You will be the coach. Send the link, then turn the microphone on.</p>
        </form>
        <form
          className="border-t border-line px-5 pt-4 pb-5"
          onSubmit={(event) => {
            event.preventDefault();
            joinClassroom();
          }}
        >
          <label className="block">
            <span className="text-sm font-semibold text-ivory">Have a code?</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="abc123"
              autoCapitalize="none"
              className="mt-2 min-h-11 w-full rounded-lg border border-line bg-ink px-3 text-ivory uppercase placeholder:text-muted placeholder:normal-case"
            />
          </label>
          <button
            type="submit"
            className="mt-3 min-h-11 w-full rounded-full border border-line bg-panel-2 px-4 text-sm font-semibold text-ivory"
          >
            Join as the student
          </button>
        </form>
        </div>
      </div>
    </main>
  );
}
