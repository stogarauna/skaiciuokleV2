<script lang="ts">
 export let label:string;
 export let value:string;
 export let fallback:string;
 export let maxlength:number|undefined=undefined;
 export let onchange:(value:string,firstChange:boolean)=>void;

 let original:string|null=null;
 let draft='';
 let firstChange=true;

 function begin(){
  original=value;
  draft=value;
  firstChange=true;
 }
 function edit(input:string){
  draft=input;
  const next=input.trim()||original||fallback;
  if(next===value)return;
  onchange(next,firstChange);
  firstChange=false;
 }
</script>

<label class="project-field">{label}
 <input type="text" aria-label={label} {maxlength} value={original===null?value:draft}
  on:focus={begin} on:input={e=>edit(e.currentTarget.value)} on:blur={()=>original=null}
  on:keydown={e=>{if(e.key==='Enter'&&!e.isComposing)e.currentTarget.blur();}} />
</label>

<style>
 .project-field{display:grid;gap:3px;width:min(100%,25rem);min-width:0;color:#b4c5d0;font-size:.76rem}
 .project-field input{box-sizing:border-box;width:100%;min-width:0;border:1px solid #435766;border-radius:5px;background:#172530;color:#edf5f9;padding:.4em .65em;font:inherit;font-size:.9rem}
 .project-field input:focus-visible{outline:2px solid #83e3cf;outline-offset:1px}
</style>
