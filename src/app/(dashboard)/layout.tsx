import MemberAppBar from "@/components/dashboard/MemberAppBar";

export default function DashboardLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <MemberAppBar />
      {children}
    </>
  );
}
