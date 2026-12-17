<script lang="ts">
 export let disabled=false;
 export let onupload:()=>void;
 export let onmanual:()=>void;
 export let onrigging:()=>void;
 export let ontransport:()=>void;
 export let onclear:(()=>void)|undefined;
 export let onundo:(()=>void)|undefined;
 export let onredo:(()=>void)|undefined;
</script>

<section class="project-start" aria-labelledby="start-title">
 <h1 id="start-title">Nuo ko pradėsime?</h1>
 <div class="choices">
  <button type="button" class="choice" {disabled} on:click={onupload} aria-label="Įkelti brėžinį">
   <svg viewBox="0 0 64 48" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 5h48v36H3z" fill="#192d31"/>
    <path d="M10 12h33M10 17h33M10 12l5.5 5 5.5-5 5.5 5 5.5-5 5.5 5 5.5-5M15 17v6m22-6v6M12 23h28v12H12z" opacity=".8"/>
    <circle cx="50" cy="33" r="12" fill="#204b48"/>
    <path d="M50 39V27m-5 5 5-5 5 5" stroke-width="2.2"/>
   </svg>
   <strong>Įkelti brėžinį</strong>
   <span>Atpažinkite ekranus arba pradėkite nuo riggingo.</span>
   <small>VWX, VWXW, PDF, JPG, PNG, WebP</small>
  </button>
  <button type="button" class="choice manual" {disabled} on:click={onmanual} aria-label="Konstruoti pačiam">
   <svg viewBox="0 0 64 48" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3 5h48v36H3z" fill="#203044"/>
    <path d="M15 5v36M27 5v36M39 5v36M3 17h48M3 29h48" opacity=".72"/>
    <rect x="38" y="21" width="24" height="24" rx="4" fill="#274665"/>
    <path d="M50 27v12m-6-6h12" stroke-width="2.2"/>
   </svg>
   <strong>Konstruoti pačiam</strong>
   <span>Pasirinkite panelės modelį ir nustatykite ekrano dydį.</span>
   <small>Atidaryti panelių katalogą →</small>
  </button>
 </div>
 <div class="links">
  <button type="button" {disabled} on:click={onrigging}>Planuoti riggingą be ekranų</button>
  <button type="button" {disabled} on:click={ontransport}>Transportas</button>
  {#if onclear}<button type="button" class="clear" {disabled} on:click={onclear}>Išvalyti visą projektą</button>{/if}
  {#if onundo}<button type="button" {disabled} on:click={onundo}>↶ Atšaukti</button>{/if}
  {#if onredo}<button type="button" {disabled} on:click={onredo}>↷ Pakartoti</button>{/if}
 </div>
</section>

<style>
 .project-start{max-width:48rem;margin:clamp(2rem,14vh,10rem) auto 2rem}
 h1{text-align:center;font-size:clamp(1.5rem,3vw,2.1rem);letter-spacing:-.03em;margin:0 0 2rem}
 .choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.15rem}
 .choice{--tint:var(--accent);display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;gap:.7rem;padding:1.8rem;border:1px solid #364553;border-radius:14px;background:#1a222d;text-align:left}
 .manual{--tint:#95c7ff}
 .choice:hover{border-color:var(--tint);background:#202d39}
 svg{width:3.75rem;height:auto;color:var(--tint);margin-bottom:.75rem;touch-action:auto}
 strong{font-size:1.2rem;color:#f2f7fc}
 span{font-size:.92rem;font-weight:400;line-height:1.5;color:#becbda}
 small{color:var(--tint);font-size:.76rem;margin-top:auto;padding-top:.7rem}
 .links{display:flex;justify-content:center;flex-wrap:wrap;gap:.5rem 1rem;margin-top:1.4rem}
 .links button{background:transparent;color:#9eb3c7;font-weight:500;padding:.5rem}
 .links .clear{color:#f0aaa7}
 .links button:hover{color:var(--accent)}
 @media(max-width:600px){
  .project-start{margin:1rem auto}
  h1{margin-bottom:1.2rem}
  .choices{grid-template-columns:1fr;gap:.8rem}
  .choice{padding:1.1rem;gap:.45rem}
  svg{width:2.5rem;margin-bottom:.3rem}
  small{padding-top:.25rem}
  .links{margin-top:.7rem}
 }
 @media print{.project-start{display:none}}
</style>
