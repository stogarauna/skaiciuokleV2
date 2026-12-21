<script lang="ts">
 import StudioWorkspace from '$lib/StudioWorkspace.svelte';
 import FohDiagram from '$lib/FohDiagram.svelte';
 import Bridle from '$lib/Bridle.svelte';
 import type {PageData} from './$types';
 export let data:PageData;
 let fohView:import('$lib/project-export').FohView|undefined;
</script>

<StudioWorkspace {data} betaTitle={data.tool.name} {fohView}>
 {#snippet children({project,updateBeta,undo,redo,canUndo,canRedo})}
 {#if data.tool.id==='foh' && data.deviceLibrary}
  <FohDiagram deviceLibrary={data.deviceLibrary} canManageLibrary={!data.catalogNotice} bind:exportView={fohView} diagram={project.fohDiagram}
   onchange={fohDiagram=>updateBeta({fohDiagram})} onundo={undo} onredo={redo} {canUndo} {canRedo}/>
 {:else if data.tool.id==='bridle'}
  <Bridle value={project.bridle??{}} onchange={bridle=>updateBeta({bridle})}/>
 {/if}
 {/snippet}
</StudioWorkspace>
