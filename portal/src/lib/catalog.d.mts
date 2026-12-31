export type CategoryId = "all" | "game" | "design" | "tool" | "learning";
export type SortOption = "newest" | "oldest" | "title";

export interface ProjectItem {
  id: string;
  slug: string;
  date: string;
  title: string;
  description: string;
  tags: string[];
  category?: Exclude<CategoryId, "all"> | null;
  pagesUrl: string;
  repoUrl: string;
  readmeUrl: string | null;
  relativePath: string;
}

export const CATEGORIES: ReadonlyArray<{ id: CategoryId; label: string }>;
export const CATEGORY_LABELS: Record<CategoryId, string>;

export function cleanDescription(text?: string | null): string;
export function inferCategory(project: ProjectItem): Exclude<CategoryId, "all">;
export function getCategoryCounts(projects: ProjectItem[]): Record<CategoryId, number>;
export function filterAndSortProjects(
  projects: ProjectItem[],
  options?: {
    query?: string;
    category?: CategoryId;
    sort?: SortOption;
  }
): ProjectItem[];
