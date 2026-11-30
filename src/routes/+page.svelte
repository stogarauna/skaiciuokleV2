<script lang="ts">
 import StudioWorkspace from '$lib/StudioWorkspace.svelte';
 import type {PageData} from './$types';
 export let data:PageData;
</script>

<StudioWorkspace {data}/>
