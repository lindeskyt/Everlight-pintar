const CATS=['Announcement','Server Update','Community','Event','Maintenance','Development','Other'];
const db=window.CFG?.url?supabase.createClient(CFG.url,CFG.key):null;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=d=>d?new Date(d).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'}):'';
const clean=h=>DOMPurify.sanitize(h,{ALLOWED_TAGS:['h2','h3','p','div','br','b','strong','i','em','ul','ol','li','a','img','figure','figcaption'],ALLOWED_ATTR:['href','src','alt']});
const card=a=>`<a class="card" href="/evernews/${esc(a.slug)}">${a.cover_url?`<img src="${esc(a.cover_url)}" alt="" loading="lazy">`:''}<div class="meta"><span class="tag">${esc(a.category)}</span> · ${date(a.published_at)}</div><h3>${esc(a.title)}</h3><p>${esc(a.summary)}</p><div class="meta">${esc(a.author_name)}</div></a>`;
