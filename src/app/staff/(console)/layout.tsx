import StaffAppBar from "@/components/staff/StaffAppBar";

export default function StaffConsoleLayout({ children }: LayoutProps<"/staff">) {
  return (
    <>
      <StaffAppBar />
      {children}
    </>
  );
}
