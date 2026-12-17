<script lang="ts">
 import {usageDays} from '$lib/usage';
 import type {PageData} from './$types';
 export let data:PageData;
 const dateTime=new Intl.DateTimeFormat('lt-LT',{timeZone:'Europe/Vilnius',dateStyle:'short',timeStyle:'short',hour12:false});
 const numberFormat=new Intl.NumberFormat('lt-LT');
</script>

<svelte:head><title>Naudojimo statistika · LED Studija</title></svelte:head>

<main class="usage">
 <a class="button secondary" href="/admin">← Administravimas</a>
 <h1>Naudojimo statistika</h1>
 <p>Paskutinės {usageDays} dienų · Lietuvos laikas</p>
 <section aria-labelledby="accounts-title">
  <h2 id="accounts-title">Unikalūs vartotojai</h2>
  <p>Kiekviena sėkmingai prisijungusi paskyra per laikotarpį skaičiuojama vieną kartą. Įtraukiami ir administratoriai.</p>
  {#if data.accounts}
   <dl class="totals">
    <div><dt>Šiandien</dt><dd>{numberFormat.format(data.accounts.today)}</dd></div>
    <div><dt>Per 7 dienas</dt><dd>{numberFormat.format(data.accounts.week)}</dd></div>
    <div><dt>Per {usageDays} dienų</dt><dd>{numberFormat.format(data.accounts.period)}</dd></div>
   </dl>
   <h2>Prisijungimai pagal vartotoją</h2>
   <p>Skaičiuojamas kiekvienas sėkmingas prisijungimas nuo statistikos atnaujinimo. Iš ankstesnių įrašų žinoma tik paskutinė diena.</p>
   <div class="scroll">
    <table aria-label="Esamų paskyrų prisijungimai">
     <thead><tr><th>Vartotojas</th><th>Šiandien</th><th>Per 7 d.</th><th>Per {usageDays} d.</th><th>Paskutinis per {usageDays} d.</th></tr></thead>
     <tbody>
      {#each data.accounts.rows as row}
       <tr>
        <th scope="row">{row.username}</th>
        <td>{row.today}</td><td>{row.week}</td><td>{row.period}</td>
        <td>{row.last ? dateTime.format(row.last) : row.previous ?? '—'}</td>
       </tr>
      {/each}
     </tbody>
    </table>
   </div>
  {:else}
   <p role="alert">Prisijungusių vartotojų statistikos įkelti nepavyko.</p>
  {/if}
 </section>
</main>

<style>
 .usage{width:min(100% - 32px,960px);margin:auto;padding:28px 0 52px}
 h1{margin:24px 0 8px;font-size:clamp(24px,4vw,34px)}
 h2{font-size:20px;margin:0 0 8px}
 p{margin:0 0 20px;color:#a0afbc}
 .totals{display:flex;gap:12px;margin:0 0 20px}
 .totals div{flex:1;background:#1b222c;border:1px solid #354352;border-radius:10px;padding:14px 18px}
 dt{color:#a0afbc;font-size:12px}
 dd{margin:3px 0 0;font-size:26px;font-weight:700}
 .scroll{overflow-x:auto;border:1px solid #354352;border-radius:10px}
 table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;white-space:nowrap}
 th,td{padding:13px 15px;text-align:right}
 th:first-child{text-align:left}
 thead{background:#1b222c;color:#c1ceda;font-size:13px}
 tbody tr{border-top:1px solid #354352}
 tbody tr:hover{background:#202b36}
 td:nth-child(4){font-weight:700;color:#72d6cf}
 @media(max-width:600px){.totals{gap:5px}.totals div{padding:10px 6px}}
</style>
