"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ListSearch } from "@/components/list-search";
import { FilterChip } from "@/components/filter-chip";
import { useFilteredList } from "@/lib/use-filtered-list";
import { projectsBase } from "@/lib/project-paths";
import { pmNames } from "@/lib/project-leads";
import { ProjectBoard } from "./project-board";
import { ProjectTable } from "./project-table";
import { NewProjectDialog } from "./new-project-dialog";
import type { Database } from "@/lib/supabase/database.types";
import type { ProjectWithRelations } from "@/lib/data/types";

type Quarter = Database["public"]["Tables"]["quarters"]["Row"];
type Profile = Pick<Database["public"]["Tables"]["profiles"]["Row"], "id" | "name" | "role">;

export function ProjectsView({
  projects,
  quarters,
  selectedQuarterId,
  members,
  canCreate,
  currentUserId,
  myProjectIds,
  isExec,
  view,
}: {
  projects: ProjectWithRelations[];
  quarters: Quarter[];
  selectedQuarterId: string | null;
  members: Profile[];
  canCreate: boolean;
  currentUserId: string;
  /** Projects the viewer is a member of. */
  myProjectIds: string[];
  isExec: boolean;
  view: "board" | "table";
}) {
  const router = useRouter();
  const base = projectsBase(usePathname());
  const [mineOnly, setMineOnly] = useState(false);
  const mine = new Set(myProjectIds);

  // Quarter and view are independent URL params on the same page -- changing
  // one should carry the other along instead of resetting it.
  function navigate(next: { quarter?: string; view?: string }) {
    const params = new URLSearchParams();
    const nextQuarter = next.quarter ?? selectedQuarterId;
    const nextView = next.view ?? view;
    if (nextQuarter) params.set("quarter", nextQuarter);
    if (nextView) params.set("view", nextView);
    router.push(`${base}?${params.toString()}`);
  }

  const { query, setQuery, filtered } = useFilteredList<ProjectWithRelations>(projects, [
    "client_name",
    (p) => pmNames(p).join(" "),
    (p) => p.senior_consultant?.name,
  ]);
  const shown = mineOnly ? filtered.filter((p) => mine.has(p.id)) : filtered;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Select
            value={selectedQuarterId ?? undefined}
            onValueChange={(value) => value && navigate({ quarter: value })}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Select a quarter">
                {(value: string) => {
                  const q = quarters.find((q) => q.id === value);
                  return q ? `${q.name}${q.is_active ? " (active)" : ""}` : "Select a quarter";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {quarters.map((q) => (
                <SelectItem key={q.id} value={q.id}>
                  {q.name}
                  {q.is_active ? " (active)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {myProjectIds.length > 0 && (
            <FilterChip selected={mineOnly} onClick={() => setMineOnly((v) => !v)} count={myProjectIds.length}>
              My projects
            </FilterChip>
          )}

          <ListSearch
            value={query}
            onChange={setQuery}
            placeholder="Search client or PM..."
            className="w-64"
          />
        </div>

        {canCreate && (
          <NewProjectDialog
            quarters={quarters}
            members={members}
            defaultQuarterId={selectedQuarterId}
          />
        )}
      </div>

      <Tabs value={view} onValueChange={(value) => value && navigate({ view: value as string })}>
        <TabsList>
          <TabsTrigger value="board">Board</TabsTrigger>
          <TabsTrigger value="table">Table</TabsTrigger>
        </TabsList>
        <TabsContent value="board" data-tour="board">
          <ProjectBoard key={shown.map((p) => p.id).join(",")} projects={shown} currentUserId={currentUserId} myProjectIds={myProjectIds} isExec={isExec} />
        </TabsContent>
        <TabsContent value="table">
          <ProjectTable projects={shown} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
