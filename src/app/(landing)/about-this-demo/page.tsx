import type { Metadata } from "next";
import AboutDemo from "@/components/landing/AboutDemo";
import config from "@/lib/server/config";

export const metadata: Metadata = {
  title: "About this demo",
  description: "Demo project. What Stallion Crest simulates, what it never does, and how it is built.",
};

export default function AboutThisDemoPage() {
  const { routingNumber, routingLabel } = config.demo;
  return <AboutDemo routingNumber={routingNumber} routingLabel={routingLabel} />;
}
