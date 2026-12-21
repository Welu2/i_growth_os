import { parseVideo, type GrowthState } from '../../domain/model';
import type { Transcript } from '../../domain/transcripts';

export type Resource = GrowthState['resources'][number];

export function indexLibrary(allResources: Resource[], sources: Transcript[]) {
  const resources = allResources.filter((resource) => !resource.deleted);
  const resourceIds = new Set(allResources.map((resource) => resource.id));
  return {
    resources,
    collections: [...new Set(resources.map((resource) => resource.collection).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    sourcesByResource: new Map(sources.map((source) => [source.resourceId, source])),
    resourcesByVideo: new Map(resources.map((resource) => [parseVideo(resource.url).embed, resource])),
    unlinkedSources: sources.filter((source) => !resourceIds.has(source.resourceId)),
  };
}

export function matchingResourceIds(resources: Resource[], query: string, collection: string) {
  const search = query.toLocaleLowerCase();
  return new Set(resources.filter((resource) =>
    (!collection || resource.collection === collection)
    && `${resource.title} ${resource.notes} ${resource.collection}`.toLocaleLowerCase().includes(search),
  ).map((resource) => resource.id));
}

export function findDuplicate(url: string, resourcesByVideo: Map<string, Resource>) {
  try { return resourcesByVideo.get(parseVideo(url).embed); }
  catch { return undefined; /* Invalid links are reported by the validated save command. */ }
}

export function personalPracticeTasks(state: GrowthState) {
  const courseTaskIds = new Set([
    ...state.curricula.flatMap((course) => course.lessons.map((lesson) => lesson.id)),
    ...state.researchCourses.flatMap((course) => course.modules.flatMap((module) => module.lessons.map((lesson) => lesson.id))),
  ]);
  return state.exercises.filter((task) => !courseTaskIds.has(task.id));
}
