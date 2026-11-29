import {test} from 'node:test';
import assert from 'node:assert/strict';
import {layoutRigLabels} from '../src/lib/vwx-rig-labels.ts';

test('coincident hoists keep separate labels with priority for video, independently of drawing order',()=>{
	const video={id:'v',role:'video' as const,caption:'V · T5',screen:{x:210,y:120}};
	const other={id:'a',role:'other' as const,caption:'T34',screen:video.screen};
	const offsets=layoutRigLabels([other,video]);
	assert.deepEqual(offsets,layoutRigLabels([video,other]));
	assert.deepEqual(offsets.get('v'),layoutRigLabels([video]).get('v'));
	assert.notDeepEqual(offsets.get('a'),offsets.get('v'));
	const border=layoutRigLabels([{...video,screen:{x:1199,y:300}}]);
	assert.equal(border.get('v')?.left,true);
});
