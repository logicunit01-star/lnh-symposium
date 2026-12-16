import "server-only";
import type { Staff } from "./auth";
import { can, deptsWith } from "./permissions";

/**
 * Committee and admins (global "attendance" permission) see every department; a focal person sees only the
 * departments where they are the focal person. departments = null means all.
 */
export async function attendanceScope(u: Staff) {
  // 16 Dec 2026: decided by the GLOBAL role only; a department role (Head, focal person) always stays within its departments
  if (can(u.role, "attendance")) return { departments: null as string[] | null };
  return { departments: deptsWith(u.depts, "attendance") };
}

/** Check-in desk scope (16 Dec 2026): global roles see every registration; a Head or focal person only the workshop tickets
 *  of their own department's workshops (no symposium entry, no other workshops). departments = null means all. */
export async function checkinScope(u: Staff) {
  if (can(u.role, "checkin")) return { departments: null as string[] | null };
  return { departments: deptsWith(u.depts, "checkin") };
}
