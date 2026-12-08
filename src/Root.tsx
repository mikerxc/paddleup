import { useEffect, useState } from "react";
import App from "./App.tsx";
import { sessionIdFromHash } from "./live/route.ts";
import { LiveScreen } from "./screens/LiveScreen.tsx";

export function Root() {
  const [sessionId, setSessionId] = useState(() => sessionIdFromHash(window.location.hash));
  useEffect(() => {
    const onHash = () => setSessionId(sessionIdFromHash(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  if (sessionId) return <LiveScreen sessionId={sessionId} />;
  return <App />;
}
