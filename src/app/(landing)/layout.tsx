import PublicHeader from "@/components/layout/landing/PublicHeader";

export default function LandingLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <PublicHeader />
      {children}
    </>
  );
}
