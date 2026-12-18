/** Projects open inside the admin Projects place when the viewer is in Admin, and on the member side otherwise. */
export function projectsBase(pathname: string | null | undefined): string {
  return pathname?.startsWith("/portal/admin") ? "/portal/admin/projects" : "/portal/projects";
}
