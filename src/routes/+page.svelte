<script lang="ts">
 import {onMount} from 'svelte';
 import {updated} from '$app/state';
 import StudioWorkspace from '$lib/StudioWorkspace.svelte';
 import type {PageData} from './$types';
 export let data:PageData;
 let updateAvailable=false;
 onMount(()=>{
  // Tabs often stay open through a deployment. Only check the static version file.
  let lastCheck=0,checking=false;
  async function check(){
   if(document.hidden||checking||updateAvailable||Date.now()-lastCheck<60_000)return;
   checking=true;
   lastCheck=Date.now();
   try{updateAvailable=await updated.check();}
   finally{checking=false;}
  }
  const timer=setInterval(check,5*60_000);
  window.addEventListener('focus',check);
  document.addEventListener('visibilitychange',check);
  return ()=>{
   clearInterval(timer);
   window.removeEventListener('focus',check);
   document.removeEventListener('visibilitychange',check);
  };
 });
</script>

<StudioWorkspace {data} {updateAvailable}/>
