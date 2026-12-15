import MemberNav from "@/components/dashboard/MemberNav";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <MemberNav />
      {children}
    </>
  );
}
