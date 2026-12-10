import "./organizer.css";
import OrganizerShell from "./OrganizerShell";

export default function OrganizerLayout({ children }: { children: React.ReactNode }) {
  return <OrganizerShell>{children}</OrganizerShell>;
}