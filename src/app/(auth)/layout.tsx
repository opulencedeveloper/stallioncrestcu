import AuthShell from "@/components/layout/auth/AuthShell";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <AuthShell>{children}</AuthShell>;
}
