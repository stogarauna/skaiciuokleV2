export const defaultProjectRevision = '1.0';
export const maxRevisionLength = 32;
export const projectCopyright = '© Video Projektai';

export function getProjectRevision(project?: {revision?: string}): string {
 const value = project?.revision;
 if (typeof value !== 'string') return defaultProjectRevision;
 // A revision stays on a single line in all drawings and file formats.
 const revision = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').trim();
 return [...revision].slice(0, maxRevisionLength).join('') || defaultProjectRevision;
}

export function exportMark(project?: {revision?: string}): string {
 return `${projectCopyright} · Projekto versija ${getProjectRevision(project)}`;
}

export function reportDateVersion(date: Date, project?: {revision?: string}): string {
 const day = date.toLocaleDateString('lt-LT', {timeZone: 'Europe/Vilnius'});
 return `${day} · Projekto versija ${getProjectRevision(project)}`;
}
