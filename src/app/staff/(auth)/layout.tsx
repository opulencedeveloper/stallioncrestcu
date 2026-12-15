import AuthShell from "@/components/layout/auth/AuthShell";

export default function StaffAuthLayout({ children }: LayoutProps<"/staff">) {
  return <AuthShell>{children}</AuthShell>;
}
