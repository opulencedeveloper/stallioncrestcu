import AuthShell from "@/components/layout/auth/AuthShell";
import SiteFooter from "@/components/layout/SiteFooter";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <AuthShell>{children}</AuthShell>
      <SiteFooter />
    </>
  );
}
