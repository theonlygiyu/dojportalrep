import { FileText, Gavel, Home, Scale, Search, ShieldAlert, Siren } from "lucide-react";
import type { FilingType, Role, User } from "./types";

export interface FilingMeta {
  code: FilingType;
  name: string;
  blurb: string;
  warrant: boolean;
  Icon: typeof Gavel;
  subjectLabel: string;
  titlePlaceholder: string;
  descriptionLabel: string;
  showLocation: boolean;
  chargesLabel: string;
}

export const FILING_TYPES: FilingMeta[] = [
  {
    code: "SBA", name: "Subpoena", blurb: "Compel a person to testify or hand over evidence.", warrant: false, Icon: FileText,
    subjectLabel: "Person / entity subpoenaed", titlePlaceholder: "Subpoena for bank records of …", descriptionLabel: "What is requested and why",
    showLocation: false, chargesLabel: "Related case / matters (comma separated)",
  },
  {
    code: "CIS", name: "Civil Suit", blurb: "Sue a person or business for damages or relief.", warrant: false, Icon: Scale,
    subjectLabel: "Defendant", titlePlaceholder: "Plaintiff v. Defendant", descriptionLabel: "Claim, damages and relief sought",
    showLocation: false, chargesLabel: "Claims (comma separated)",
  },
  {
    code: "RSO", name: "Restraining Order", blurb: "Ask the court to keep someone away from you.", warrant: false, Icon: ShieldAlert,
    subjectLabel: "Respondent (person to restrain)", titlePlaceholder: "Restraining order against …", descriptionLabel: "Incidents and why protection is needed",
    showLocation: false, chargesLabel: "Incidents / behaviour (comma separated)",
  },
  {
    code: "SWR", name: "Search Warrant", blurb: "Search a person, vehicle or property.", warrant: true, Icon: Search,
    subjectLabel: "Subject of the search", titlePlaceholder: "Search of residence at …", descriptionLabel: "Probable cause",
    showLocation: true, chargesLabel: "Suspected offenses (comma separated)",
  },
  {
    code: "AWR", name: "Arrest Warrant", blurb: "Arrest a named suspect.", warrant: true, Icon: Siren,
    subjectLabel: "Suspect", titlePlaceholder: "Arrest of …", descriptionLabel: "Probable cause",
    showLocation: false, chargesLabel: "Charges (comma separated)",
  },
  {
    code: "RWR", name: "Raid Warrant", blurb: "Forced entry raid on a location.", warrant: true, Icon: Home,
    subjectLabel: "Target (person / group)", titlePlaceholder: "Raid of warehouse at …", descriptionLabel: "Probable cause and risk assessment",
    showLocation: true, chargesLabel: "Suspected offenses (comma separated)",
  },
];

export const FILING_BY_CODE = Object.fromEntries(FILING_TYPES.map((f) => [f.code, f])) as Record<FilingType, FilingMeta>;
export const WARRANT_CODES: FilingType[] = ["SWR", "AWR", "RWR"];

export const hasRole = (user: User | undefined, role: Role) => !!user && user.roles.includes(role);
export const canRequestWarrants = (user: User | undefined) => hasRole(user, "lscso");
export const canSeeWarrants = (user: User | undefined) => hasRole(user, "lscso") || hasRole(user, "judge");

export function linkLabel(url: string): string {
  try {
    const h = new URL(url).hostname.replace(/^www\./, "");
    if (h.includes("youtube.com") || h === "youtu.be") return "YouTube";
    if (h.includes("medal.tv")) return "Medal";
    return h;
  } catch {
    return "Link";
  }
}

export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, "");
    if (h === "youtu.be") return u.pathname.slice(1) || null;
    if (h.endsWith("youtube.com")) {
      if (u.pathname.startsWith("/shorts/")) return u.pathname.split("/")[2] || null;
      return u.searchParams.get("v");
    }
  } catch {
    /* not a url */
  }
  return null;
}

// Mirrors the backend allowlist (by extension). SVG is deliberately excluded.
const ALLOWED_EXT = ["docx", "png", "jpg", "jpeg", "gif", "webp", "bmp", "heic", "heif", "tif", "tiff", "avif"];
export const ACCEPT_FILES = ALLOWED_EXT.map((e) => `.${e}`).join(",");
export const MAX_FILE_MB = 10;

export function fileAllowed(f: File): boolean {
  const ext = f.name.includes(".") ? f.name.split(".").pop()!.toLowerCase() : "";
  return ALLOWED_EXT.includes(ext);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
