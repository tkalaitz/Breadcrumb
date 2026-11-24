import { useEffect, useState } from "react";
import { Home } from "./pages/Home";
import { WritePage } from "./pages/WritePage";

type Route = { name: "home" } | { name: "write"; assignmentId: string };

function parse(hash: string): Route {
  const m = hash.match(/^#\/write\/([^/]+)$/);
  return m ? { name: "write", assignmentId: decodeURIComponent(m[1]!) } : { name: "home" };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  useEffect(() => {
    const onHash = () => setRoute(parse(location.hash));
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  return route.name === "write" ? <WritePage key={route.assignmentId} assignmentId={route.assignmentId} /> : <Home />;
}
