<script lang="ts">
 import type {VwxRigPointRole} from './vwx-screen-rig';
 import {rigMarkerStyle} from './vwx-rig-marker';
 export let role:VwxRigPointRole;
 $: style=rigMarkerStyle[role];
</script>

<path d={style.path} fill={style.fill} stroke={style.color} stroke-width="1.5" stroke-linejoin="round"/>
{#if role==='video'}<circle r="1.45" fill="white"/>{/if}
