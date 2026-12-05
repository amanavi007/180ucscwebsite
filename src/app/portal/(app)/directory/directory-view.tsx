"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PersonAvatar } from "@/components/person-avatar";
import { FilterChip } from "@/components/filter-chip";
import { ListSearch } from "@/components/list-search";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Copy, Download, Mail, X } from "lucide-react";
import { toast } from "sonner";
import { roleLabel, ROLE_LABELS, compareByRole, isExec } from "@/lib/auth/roles";
import { toCsv, downloadCsv } from "@/lib/csv";
import type { DirectoryRow } from "@/lib/data/directory";
import type { AttendanceRateResult } from "@/lib/attendance";
import { useEscapeToClose } from "@/lib/use-escape-to-close";
import { cn } from "@/lib/utils";

const ALL = "__all__";
const EXEC = "__exec__";
const NO_TEAM = "__no_team__";

const NO_TEAM_KEY = "__none__";

interface Group {
  key: string;
  label: string;
  projectId: string | null;
  rows: DirectoryRow[];
}

export function DirectoryView({
  rows,
  meId,
  rates,
  attendanceThreshold = 0.8,
  photos = {},
}: {
  rows: DirectoryRow[];
  /** The signed-in person, so their own team can sit on top. */
  meId: string;
  rates?: Record<string, AttendanceRateResult>;
  attendanceThreshold?: number;
  /** Approved profile photos by user id. People without one show their initials. */
  photos?: Record<string, string>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [roleFilter, setRoleFilter] = useState(ALL);
  const [query, setQuery] = useState("");
  const [teamFilter, setTeamFilter] = useState(ALL);
  const [grouping, setGrouping] = useState<"team" | "az">("team");

  // Who is open in the side panel lives in the address (?person=), so a link, ⌘K or the assistant can open someone directly.
  const personId = searchParams.get("person");
  const selected = rows.find((r) => r.user_id === personId) ?? null;
  function setPerson(id: string | null) {
    const next = new URLSearchParams(searchParams.toString());
    if (id) next.set("person", id);
    else next.delete("person");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const me = rows.find((r) => r.user_id === meId) ?? null;
  const myTeam = me?.project_id ? rows.filter((r) => r.project_id === me.project_id).sort(compareByRole) : [];

  const teams = useMemo(() => {
    const map = new Map<string, string>();
    rows.forEach((r) => {
      if (r.project_id && r.client_name) map.set(r.project_id, r.client_name);
    });
    return [...map.entries()];
  }, [rows]);

  const rolesPresent = useMemo(() => [...new Set(rows.map((r) => r.role))], [rows]);

  const filtered = rows.filter((r) => {
    if (query.trim() && !`${r.name} ${r.email} ${r.client_name ?? ""}`.toLowerCase().includes(query.trim().toLowerCase())) return false;
    if (roleFilter === EXEC) return isExec(r.role);
    if (roleFilter !== ALL && r.role !== roleFilter) return false;
    if (teamFilter === NO_TEAM && r.project_id) return false;
    if (teamFilter !== ALL && teamFilter !== NO_TEAM && r.project_id !== teamFilter) return false;
    return true;
  });

  const groups: Group[] = useMemo(() => {
    if (grouping === "az") {
      return [{ key: "all", label: "", projectId: null, rows: [...filtered].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })) }];
    }
    const byKey = new Map<string, Group>();
    for (const r of filtered) {
      const key = r.project_id ?? NO_TEAM_KEY;
      const g = byKey.get(key) ?? { key, label: r.client_name ?? "No team yet", projectId: r.project_id, rows: [] };
      g.rows.push(r);
      byKey.set(key, g);
    }
    const mine = me?.project_id ?? null;
    return [...byKey.values()]
      .map((g) => ({ ...g, rows: g.rows.sort(compareByRole) }))
      .sort((a, b) => {
        const rank = (g: Group) => (g.projectId && g.projectId === mine ? 0 : g.key === NO_TEAM_KEY ? 2 : 1);
        return rank(a) - rank(b) || a.label.localeCompare(b.label);
      });
  }, [filtered, grouping, me?.project_id]);

  function onExport() {
    const headers = rates
      ? ["Name", "Email", "Role", "Team", "Attendance %", "Present", "Tardy", "Excused", "Unexcused"]
      : ["Name", "Email", "Role", "Team"];
    const csvRows = [...filtered].sort(compareByRole).map((r) => {
      const base = [r.name, r.email, roleLabel(r.role), r.client_name ?? "No team"];
      if (!rates) return base;
      const result = rates[r.user_id];
      return [
        ...base,
        result && result.rate !== null ? Math.round(result.rate * 100) : "",
        result?.presentCount ?? "",
        result?.tardyCount ?? "",
        result?.excusedCount ?? "",
        result?.unexcusedCount ?? "",
      ];
    });
    downloadCsv(`directory-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(headers, csvRows));
  }

  const nonExecRoles = rolesPresent.filter((r) => !isExec(r)).sort((a, b) => compareByRole({ role: a, name: "" }, { role: b, name: "" }));
  const execCount = rows.filter((r) => isExec(r.role)).length;

  return (
    <div className="space-y-5">
      {me?.project_id && me.client_name && myTeam.length > 0 && (
        <section aria-label="Your team" className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[22px] bg-sidebar p-4 text-sidebar-foreground md:px-6">
          <div className="shrink-0">
            <p className="text-xs font-bold tracking-wider text-sidebar-primary uppercase">Your team</p>
            <h2 className="text-xl leading-tight text-sidebar-foreground">{me.client_name}</h2>
          </div>
          <ul className="flex min-w-0 flex-1 flex-wrap gap-2">
            {myTeam.map((m) => (
              <li key={m.user_id}>
                <button
                  type="button"
                  onClick={() => setPerson(m.user_id)}
                  className="flex items-center gap-2.5 rounded-2xl bg-sidebar-accent px-3 py-2 text-left outline-none hover:bg-sidebar-accent/80 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                >
                  <PersonAvatar name={m.name} src={photos[m.user_id]} className="size-8" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm leading-tight font-bold">{m.user_id === meId ? `${m.name} (you)` : m.name}</span>
                    <span className="block truncate text-xs text-sidebar-foreground/75">{roleLabel(m.role)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <Link href={`/portal/projects/${me.project_id}`} className="shrink-0 text-sm font-bold text-sidebar-primary underline-offset-4 hover:underline">
            Open project
          </Link>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <ListSearch value={query} onChange={setQuery} placeholder="Search name, team or email" className="w-64" />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by role">
          <FilterChip selected={roleFilter === ALL} onClick={() => setRoleFilter(ALL)} count={rows.length}>
            Everyone
          </FilterChip>
          {execCount > 0 && (
            <FilterChip selected={roleFilter === EXEC} onClick={() => setRoleFilter(EXEC)} count={execCount}>
              Exec board
            </FilterChip>
          )}
          {nonExecRoles.map((r) => (
            <FilterChip key={r} selected={roleFilter === r} onClick={() => setRoleFilter(r)} count={rows.filter((x) => x.role === r).length}>
              {ROLE_LABELS[r]}
            </FilterChip>
          ))}
        </div>

        <Select value={teamFilter} onValueChange={(v) => v && setTeamFilter(v)}>
          <SelectTrigger size="sm" className="w-48">
            <SelectValue placeholder="All teams">
              {(value: string) => {
                if (value === ALL) return "All teams";
                if (value === NO_TEAM) return "No team";
                return teams.find(([id]) => id === value)?.[1] ?? "All teams";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All teams</SelectItem>
            <SelectItem value={NO_TEAM}>No team</SelectItem>
            {teams.map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="ml-auto flex items-center gap-2">
          <div role="group" aria-label="Group by" className="inline-flex gap-1 rounded-full bg-muted p-1">
            {(["team", "az"] as const).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={grouping === g}
                onClick={() => setGrouping(g)}
                className={cn(
                  "rounded-full px-3.5 py-1 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  grouping === g ? "bg-foreground font-bold text-primary" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {g === "team" ? "By team" : "A to Z"}
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onExport}>
            <Download className="size-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className={cn("grid items-start gap-6", selected && "xl:grid-cols-[minmax(0,1fr)_410px]")}>
        {filtered.length === 0 ? (
          <p className="rounded-[22px] border bg-card py-14 text-center text-sm text-muted-foreground">No one matches that.</p>
        ) : (
          <div className="overflow-hidden rounded-[22px] border bg-card">
            {groups.map((g) => (
              <section key={g.key} aria-label={g.label || "Everyone"}>
                {g.label && (
                  <h3 className="border-t bg-background px-5 pt-3 pb-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase first:border-t-0">
                    {g.label} · {g.rows.length}
                  </h3>
                )}
                <ul>
                  {g.rows.map((r) => {
                    const result = rates?.[r.user_id];
                    const on = r.user_id === selected?.user_id;
                    return (
                      <li key={r.user_id} className="border-t first:border-t-0">
                        <button
                          type="button"
                          onClick={() => setPerson(on ? null : r.user_id)}
                          aria-pressed={on}
                          className={cn("flex w-full items-center gap-3.5 px-5 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", on ? "bg-accent" : "hover:bg-muted/60")}
                        >
                          <PersonAvatar name={r.name} src={photos[r.user_id]} className="size-10 text-sm" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[0.9375rem] leading-tight font-bold">{r.name}</span>
                            <span className="block truncate text-sm text-muted-foreground">
                              {roleLabel(r.role)}
                              {grouping === "az" && r.client_name ? ` · ${r.client_name}` : ""}
                            </span>
                          </span>
                          {r.user_id === meId && <Badge variant="info">You</Badge>}
                          {rates && result && result.rate !== null && (
                            <Badge variant={result.rate < attendanceThreshold ? "bad" : "ok"}>{Math.round(result.rate * 100)}%</Badge>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}

        {selected && (
          <PersonPanel
            person={selected}
            teammates={selected.project_id ? rows.filter((r) => r.project_id === selected.project_id && r.user_id !== selected.user_id).sort(compareByRole) : []}
            photo={photos[selected.user_id]}
            result={rates?.[selected.user_id]}
            attendanceThreshold={attendanceThreshold}
            showAttendance={!!rates}
            photos={photos}
            onPick={setPerson}
            onClose={() => setPerson(null)}
          />
        )}
      </div>
    </div>
  );
}

function PersonPanel({
  person,
  teammates,
  photo,
  result,
  attendanceThreshold,
  showAttendance,
  photos,
  onPick,
  onClose,
}: {
  person: DirectoryRow;
  teammates: DirectoryRow[];
  photo?: string;
  result?: AttendanceRateResult;
  attendanceThreshold: number;
  showAttendance: boolean;
  photos: Record<string, string>;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  useEscapeToClose(onClose);
  return (
    <aside aria-label={person.name} className="space-y-5 rounded-[22px] border bg-card p-6 xl:sticky xl:top-0">
      <div className="flex items-start gap-4">
        <PersonAvatar name={person.name} src={photo} className="size-[72px] text-2xl" />
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl leading-tight break-words">{person.name}</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant={isExec(person.role) ? "info" : "muted"}>{roleLabel(person.role)}</Badge>
            {person.project_id && person.client_name && <Badge variant="ok">{person.client_name}</Badge>}
          </div>
        </div>
        <Button variant="outline" size="icon-sm" onClick={onClose} aria-label="Close panel">
          <X className="size-4" />
        </Button>
      </div>

      <dl className="space-y-3 border-t pt-4 text-sm">
        <div>
          <dt className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Team</dt>
          <dd className="mt-0.5 font-semibold">
            {person.project_id && person.client_name ? (
              <Link href={`/portal/projects/${person.project_id}`} className="text-link underline-offset-4 hover:underline">
                {person.client_name}
              </Link>
            ) : (
              <span className="font-normal text-muted-foreground">No team yet</span>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Email</dt>
          <dd className="mt-0.5 font-semibold break-words">{person.email}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-2.5">
        <Button size="lg" nativeButton={false} render={<a href={`mailto:${person.email}`} />} className="flex-1">
          <Mail />
          Email {person.name.split(" ")[0]}
        </Button>
        <Button
          size="lg"
          variant="outline"
          onClick={() => {
            navigator.clipboard.writeText(person.email).then(
              () => toast.success("Email copied."),
              () => toast.error("Couldn't copy email."),
            );
          }}
        >
          <Copy />
          Copy email
        </Button>
      </div>

      {teammates.length > 0 && (
        <div className="border-t pt-4">
          <h3 className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Also on this team</h3>
          <ul className="mt-2 space-y-1">
            {teammates.map((m) => (
              <li key={m.user_id}>
                <button
                  type="button"
                  onClick={() => onPick(m.user_id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PersonAvatar name={m.name} src={photos[m.user_id]} className="size-8" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{m.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{roleLabel(m.role)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showAttendance && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-muted px-4 py-3">
          {result && result.rate !== null ? (
            <>
              <Badge variant={result.rate < attendanceThreshold ? "bad" : "ok"}>{Math.round(result.rate * 100)}% attendance</Badge>
              <span className="text-xs text-muted-foreground">
                {result.excusedCount} excused · {result.unexcusedCount} unexcused · {result.tardyCount} tardy
              </span>
              {result.missingSessionDates.length > 0 && (
                <AlertTriangle
                  className="size-3.5 text-status-warn-foreground"
                  aria-label={`Team hasn't logged ${result.missingSessionDates.length} session(s) other teams logged this quarter`}
                />
              )}
            </>
          ) : (
            <span className="text-sm text-muted-foreground">No attendance yet</span>
          )}
        </div>
      )}
    </aside>
  );
}
