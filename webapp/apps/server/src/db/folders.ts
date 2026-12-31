import path from "node:path";
import type { LibraryFolderDto, LibraryRootFolderDto } from "@xmo/shared";
import type { Db } from "./database";
import { listRoots } from "./misc";

interface MutableFolder {
  name: string;
  path: string;
  videos: Set<number>;
  children: Map<string, MutableFolder>;
}

function createFolder(name: string, folderPath: string): MutableFolder {
  return { name, path: folderPath, videos: new Set(), children: new Map() };
}

function toDto(node: MutableFolder): LibraryFolderDto {
  return {
    name: node.name,
    path: node.path,
    videos: node.videos.size,
    children: [...node.children.values()]
      .map((child) => toDto(child))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
  };
}

export function getFolderTree(db: Db): LibraryRootFolderDto[] {
  const roots = listRoots(db);
  const files = db
    .prepare(
      `SELECT f.path AS path, f.video_id AS video_id
       FROM files f JOIN videos v ON v.id = f.video_id
       WHERE f.status = 'present' AND v.deleted_at IS NULL`,
    )
    .all() as { path: string; video_id: number }[];

  return roots.map((root) => {
    const tree = createFolder(root.name, "");
    const rootPath = path.resolve(root.path);
    for (const file of files) {
      const rel = path.relative(rootPath, path.resolve(file.path));
      if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) continue;
      const segments = rel.split(path.sep).slice(0, -1).filter(Boolean);
      const videoId = Number(file.video_id);
      tree.videos.add(videoId);
      let current = tree;
      let currentPath = "";
      for (const segment of segments) {
        currentPath = currentPath ? `${currentPath}/${segment}` : segment;
        let child = current.children.get(segment);
        if (!child) {
          child = createFolder(segment, currentPath);
          current.children.set(segment, child);
        }
        child.videos.add(videoId);
        current = child;
      }
    }
    return {
      ...toDto(tree),
      rootId: root.id,
      rootPath: root.path,
    };
  });
}
