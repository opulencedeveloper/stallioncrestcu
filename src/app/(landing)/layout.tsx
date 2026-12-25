import PublicHeader from "@/components/layout/landing/PublicHeader";
import SiteFooter from "@/components/layout/SiteFooter";
import PublicScope from "@/components/public/PublicScope";
import RevealBands from "@/components/public/RevealBands";
import LiveChat from "@/components/shared/LiveChat";

export default function LandingLayout({ children }: LayoutProps<"/">) {
  return (
    <PublicScope>
      <PublicHeader />
      {children}
      <SiteFooter />
      <RevealBands />
      <LiveChat />
    </PublicScope>
  );
}
