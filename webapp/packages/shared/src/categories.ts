export const JAV_FOLDER_NAME = "JAV";

function hasFolderSegment(filePath: string, folderName: string): boolean {
  const needle = folderName.toLowerCase();
  return filePath.split(/[\\/]+/).some((segment) => segment.toLowerCase() === needle);
}

export function isJavPath(filePath: string): boolean {
  return hasFolderSegment(filePath, JAV_FOLDER_NAME);
}
