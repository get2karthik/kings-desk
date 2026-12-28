import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Classroom } from "@/components/desk/classroom";
import { isRoomCode } from "@/lib/classroom/desk";

export const Route = createFileRoute("/room/$code")({
  component: RoomPage,
});

function RoomPage() {
  const { code: raw } = Route.useParams();
  const navigate = useNavigate();
  const code = raw.toLowerCase();
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState("");
  const [role, setRole] = useState<"coach" | "student">("student");

  useEffect(() => {
    if (raw !== code) {
      void navigate({ to: "/room/$code", params: { code }, replace: true });
      return;
    }
    const storedRole = sessionStorage.getItem(`kd-role:${code}`);
    const nextRole = storedRole === "coach" ? "coach" : "student";
    sessionStorage.setItem(`kd-role:${code}`, nextRole);
    setRole(nextRole);
    const storedName = sessionStorage.getItem("kd-name") ?? "";
    setName(storedName);
    setDraft(storedName);
    setReady(true);
  }, [code, navigate, raw]);

  if (!isRoomCode(code)) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-6 text-center">
        <div>
          <h1 className="text-3xl">That link is not a classroom</h1>
          <p className="mt-2 text-muted">Ask for the link again.</p>
        </div>
      </main>
    );
  }

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink">
        <p className="text-muted">Opening the classroom…</p>
      </main>
    );
  }

  if (!name) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink px-4">
        <form
          className="w-full max-w-sm rounded-desk border border-line bg-panel p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = draft.trim().slice(0, 40);
            if (!clean) return;
            sessionStorage.setItem("kd-name", clean);
            setName(clean);
          }}
        >
          <p className="text-xs font-semibold tracking-widest text-brass uppercase">{code}</p>
          <h1 className="mt-2 text-3xl">What should they call you?</h1>
          <p className="mt-2 text-sm text-muted">Your name shows next to the moves. Then you can turn the microphone on.</p>
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={40}
            placeholder={role === "coach" ? "Coach" : "Your name"}
            className="mt-4 min-h-11 w-full rounded-lg border border-line bg-ink px-3 text-ivory placeholder:text-muted"
          />
          <button type="submit" className="mt-4 min-h-12 w-full rounded-full bg-brass font-semibold text-ink">
            Enter the classroom
          </button>
        </form>
      </main>
    );
  }

  return <Classroom key={`${code}:${name}:${role}`} code={code} name={name} role={role} />;
}
