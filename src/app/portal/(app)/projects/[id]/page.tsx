import type { Metadata } from "next";
import { ProjectDetail, projectMetadata } from "./project-detail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return projectMetadata({ params });
}

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetail id={id} backHref="/portal/projects" />;
}
