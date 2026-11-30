import type { Role } from "@/lib/session";

/** The one project-specific file of the shell: brand, public navigation and the admin menu per role. */
export const brand = { name: "De Linde", initial: "L", tagline: "Vet clinic · Ghent" };

export const publicNav: { path: string; key: string }[] = [
  { path: "/services", key: "services" },
  { path: "/team", key: "team" },
  { path: "/book", key: "book" },
  { path: "/contact", key: "contact" },
];

export function adminItems(role: Role): [string, string][] {
  const base: [string, string][] = [["", "dashboard"], ["/appointments", "appts"], ["/pets", "pets"], ["/messages", "messages"]];
  if (role === "OWNER") return [...base, ["/team", "team"], ["/types", "types"], ["/activity", "activity"]];
  return base;
}
