import MemberNav from "@/components/dashboard/MemberNav";
import LiveChat from "@/components/shared/LiveChat";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <MemberNav />
      {children}
      <LiveChat />
    </>
  );
}
