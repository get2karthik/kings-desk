import { createFileRoute } from "@tanstack/react-router";
import { handleBoard } from "@/lib/classroom/board-relay.server";

const handle = ({ request }: { request: Request }) => handleBoard(request);

export const Route = createFileRoute("/api/board")({
  server: { handlers: { GET: handle, POST: handle } },
});
