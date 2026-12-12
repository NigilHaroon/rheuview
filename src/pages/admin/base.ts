import { useLocation } from "react-router";

// The quiz and voice-over editors are shared by the admin console (/admin) and instructors (/instructor/edit).
export function useEditBase() {
  const { pathname } = useLocation();
  return pathname.startsWith("/admin") ? "/admin" : "/instructor/edit";
}
