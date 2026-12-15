import type { Metadata } from "next";
import AboutDemo from "@/components/landing/AboutDemo";

export const metadata: Metadata = {
  title: "About this demo",
  description: "Demo project. What Stallion Crest simulates, what it never does, and how it is built.",
};

export default function AboutThisDemoPage() {
  return <AboutDemo />;
}
