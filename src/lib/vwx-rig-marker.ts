import type { VwxRigPointRole } from './vwx-screen-rig.ts';

export const rigMarkerStyle = {
	video: { color: '#174e84', fill: '#174e84', path: 'M0 -6L6 0L0 6L-6 0Z' },
	'suggested-video': { color: '#925700', fill: '#fff', path: 'M0 -6L6 5L-6 5Z' },
	other: { color: '#566470', fill: '#fff', path: 'M-4.5 0a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0 -9 0Z' }
} as const;

export function rigPointLabel(role: VwxRigPointRole, base: string) {
	if (role === 'video') return 'V · ' + base;
	if (role === 'suggested-video') return 'V? · ' + base;
	return base;
}

export function rigRoleName(role: VwxRigPointRole) {
	return { video: 'Video', 'suggested-video': 'Galimi video', other: 'Kiti' }[role];
}

export function rigRoleCounts(points: readonly {id:string}[], roles: ReadonlyMap<string,VwxRigPointRole>) {
	const counts: Record<VwxRigPointRole,number> = {video:0, 'suggested-video':0, other:0};
	for (const point of points) counts[roles.get(point.id) ?? 'other']++;
	return (['video','suggested-video','other'] as const)
		.filter(role => counts[role] > 0)
		.map(role => ({role,count:counts[role]}));
}
