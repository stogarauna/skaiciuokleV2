<script lang="ts">
 export let name:string;
 export let onrename:(value:string,firstChange:boolean)=>void;

 let original:string|null=null;
 let draft='';
 let firstChange=true;

 function begin(){
  original=name;
  draft=name;
  firstChange=true;
 }
 function typeName(value:string){
  draft=value;
  const next=value.trim()||original||'Naujas LED projektas';
  if(next===name)return;
  onrename(next,firstChange);
  firstChange=false;
 }
</script>

<label class="project-name">Projekto pavadinimas
 <input type="text" aria-label="Projekto pavadinimas" value={original===null?name:draft}
  on:focus={begin} on:input={e=>typeName(e.currentTarget.value)} on:blur={()=>original=null}
  on:keydown={e=>{if(e.key==='Enter'&&!e.isComposing)e.currentTarget.blur();}} />
</label>

<style>
 .project-name{display:grid;gap:3px;width:min(100%,25rem);min-width:0;color:#b4c5d0;font-size:.76rem}
 .project-name input{box-sizing:border-box;width:100%;min-width:0;border:1px solid #435766;border-radius:5px;background:#172530;color:#edf5f9;padding:.4em .65em;font:inherit;font-size:.9rem}
 .project-name input:focus-visible{outline:2px solid #83e3cf;outline-offset:1px}
</style>
