(()=>{let t;try{t=localStorage.getItem('theme')}catch{}
const r=document.documentElement;r.dataset.theme=t||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
addEventListener('DOMContentLoaded',()=>{const b=document.createElement('button');b.id='themeBtn';b.type='button';
const label=()=>b.textContent=r.dataset.theme==='dark'?'☀️ Terang':'🌙 Gelap';label();
b.onclick=()=>{r.dataset.theme=r.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem('theme',r.dataset.theme)}catch{}label()};
document.body.append(b)})})();
