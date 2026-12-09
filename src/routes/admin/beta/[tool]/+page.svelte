<script lang="ts">
 import StudioWorkspace from '$lib/StudioWorkspace.svelte';
 import FohDiagram from '$lib/FohDiagram.svelte';
 import Transport from '$lib/Transport.svelte';
 import Bridle from '$lib/Bridle.svelte';
 import type {PageData} from './$types';
 export let data:PageData;
</script>

<StudioWorkspace {data} betaTitle={data.tool.name} let:project let:updateBeta let:download let:undo let:redo let:canUndo let:canRedo>
 {#if data.tool.id==='foh' && data.deviceLibrary}
  <FohDiagram deviceLibrary={data.deviceLibrary} canManageLibrary={!data.catalogNotice} projectName={project.name} revision={project.revision} diagram={project.fohDiagram}
   onchange={fohDiagram=>updateBeta({fohDiagram})} ondownload={download} onundo={undo} onredo={redo} {canUndo} {canRedo}/>
 {:else if data.tool.id==='transport'}
  <Transport boxes={data.cargo} admin={!data.catalogNotice} plan={project.transport??{vehicle:0,lines:[]}} onchange={transport=>updateBeta({transport})}/>
 {:else if data.tool.id==='bridle'}
  <Bridle value={project.bridle??{}} onchange={bridle=>updateBeta({bridle})}/>
 {/if}
</StudioWorkspace>
