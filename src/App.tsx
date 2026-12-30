import { useEffect, useState } from "react";
import Collection from "./features/collection/Collection";
import type { Route } from "./features/common";
import Competitions from "./features/competitions/Competitions";
import Home from "./features/home/Home";
import MatchCentre from "./features/match/MatchCentre";
import MatchScreen from "./features/match/MatchScreen";
import Profile from "./features/profile/Profile";
import Recruit from "./features/recruitment/Recruit";
import Rewards from "./features/rewards/Rewards";
import Settings from "./features/settings/Settings";
import StadiumScreen from "./features/stadium/StadiumScreen";
import Team from "./features/team/Team";
import Training from "./features/training/Training";

export default function App() {
  const [route, setRoute] = useState<Route>({ name: "home" });
  const [match, setMatch] = useState<{ opponent: string; competition: boolean } | null>(null);
  const go = (r: Route) => setRoute(r);
  useEffect(() => { window.scrollTo(0, 0); }, [route, match]);

  if (match) return <MatchScreen {...match} exit={() => setMatch(null)} />;
  switch (route.name) {
    case "profile": return <Profile key={route.id} id={route.id} from={route.from} go={go} />;
    case "match-centre": return <MatchCentre go={go} play={(opponent) => setMatch({ opponent, competition: false })} />;
    case "competitions": return <Competitions go={go} play={(opponent) => setMatch({ opponent, competition: true })} />;
    case "team": return <Team go={go} />;
    case "collection": return <Collection go={go} />;
    case "recruit": return <Recruit go={go} />;
    case "training": return <Training go={go} />;
    case "stadium": return <StadiumScreen go={go} />;
    case "rewards": return <Rewards go={go} />;
    case "settings": return <Settings go={go} />;
    default: return <Home go={go} />;
  }
}
