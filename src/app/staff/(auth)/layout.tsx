import AuthShell from "@/components/layout/auth/AuthShell";
import SiteFooter from "@/components/layout/SiteFooter";

export default function StaffAuthLayout({ children }: LayoutProps<"/staff">) {
  return (
    <>
      <AuthShell>{children}</AuthShell>
      <SiteFooter />
    </>
  );
}
