import Landing from "@/components/landing/Landing";
import { publicFacts } from "@/lib/server/public-site/facts";

export default async function HomePage() {
  return <Landing facts={await publicFacts()} />;
}
