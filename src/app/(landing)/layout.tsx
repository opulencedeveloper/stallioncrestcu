import PublicHeader from "@/components/layout/landing/PublicHeader";
import SiteFooter from "@/components/layout/SiteFooter";

export default function LandingLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <PublicHeader />
      {children}
      <SiteFooter />
    </>
  );
}
