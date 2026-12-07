// Read-only feed extraction. Serialized for page.evaluate: no module closures.
export function extractMonitorItems(target) {
  const out=[];const seen=new Set();
  for(const article of document.querySelectorAll('[role="article"]')){
    const comment=/comment|תגובה|תגובת/i.test(article.getAttribute('aria-label')||'');
    const anchors=Array.from(article.querySelectorAll('a[href]'));
    const sourceLink=anchors.find(a=>comment?/comment_id=\d+/.test(a.href):/\/posts\/|\/permalink\/|story_fbid=/.test(a.href));
    if(!sourceLink)continue;
    const permalink=new URL(sourceLink.href);const commentId=permalink.searchParams.get('comment_id');
    const postId=permalink.searchParams.get('story_fbid')||(permalink.pathname.match(/\/(?:posts|permalink)\/([^/]+)/)||[])[1];
    if(!postId&&!commentId)continue;
    const external_id=commentId||postId;if(seen.has(external_id))continue;seen.add(external_id);
    const ownAuto=Array.from(article.querySelectorAll('[dir="auto"]')).filter(el=>el.closest('[role="article"]')===article&&!el.closest('a')&&!el.closest('[role="button"]'));
    const content=ownAuto.map(el=>String(el.textContent||'').trim()).filter(Boolean).sort((a,b)=>b.length-a.length)[0]||'';if(!content)continue;
    const authorLink=anchors.find(a=>a.closest('[role="article"]')===article && (/\/user\/\d+|profile.php\?id=\d+/.test(a.href)||(!/\/posts\/|comment_id=|\/groups\/|\/permalink\//.test(a.href)&&a.querySelector('strong,h2,h3,span'))));
    const authorUrl=authorLink?.href||'';const author_id=(authorUrl.match(/(?:[?&]id=|\/user\/)(\d+)/)||[])[1]||null;
    const post_url=new URL(permalink);post_url.searchParams.delete('comment_id');post_url.searchParams.delete('reply_comment_id');
    out.push({external_id,source_kind:comment?'comment':'post',content:content.slice(0,4000),permalink:permalink.href,post_url:post_url.href,author_name:String(authorLink?.textContent||'').trim().slice(0,120)||null,author_id,group_name:target.kind==='group'?target.name:null,post_title:target.kind==='page'?target.name:null});
  }
  return out.slice(0,100);
}
// Count only exact displayed message blocks, not the input composer or quoted content.
export function verifyOutgoingText(text) {
  const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
  return Array.from(document.querySelectorAll('[role="main"] [role="row"]')).filter(row=>{
    const label=String(row.querySelector('h4,h5')?.textContent||row.getAttribute('aria-label')||'');
    return /You sent|שלחת|אתה שלחת|את שלחת/i.test(label) && Array.from(row.querySelectorAll('[dir="auto"]')).some(el=>clean(el.textContent)===clean(text));
  }).length;
}
export function verifyCommittedComment(text){
 const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
 return Array.from(document.querySelectorAll('[role="article"] [dir="auto"]')).filter(el=>!el.closest('[contenteditable="true"]')&&!el.closest('a')&&clean(el.textContent)===clean(text)).length;
}
export async function scanMonitorTargets(job,page,onBatch,pause) {
  const targets=Array.isArray(job.targets)?job.targets:[];const errors=[];
  for(const target of targets){
    let url;try{url=new URL(target.url);}catch{errors.push('invalid_target');continue;}
    if(url.protocol!=='https:'||url.hostname!=='www.facebook.com'||!/^\/(?:groups\/\d+|\d+)\/?$/.test(url.pathname)){errors.push('invalid_target');continue;}
    try{
      await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:45000});await pause(3000);
      if(/\/login|\/checkpoint/.test(page.url()))return {status:'session_expired',items:[],error:'חיבור פייסבוק פג במהלך הסריקה'};
      const collected=new Map();
      for(let i=0;i<3;i++){const rows=await page.evaluate(extractMonitorItems,target);for(const row of rows)collected.set(row.external_id,row);await page.evaluate(()=>window.scrollBy(0,1400));await pause(1000);}
      const posts=[...collected.values()].filter(r=>r.source_kind==='post').slice(0,8);
      for(const post of posts){await page.goto(post.post_url,{waitUntil:'domcontentloaded',timeout:30000});await pause(1500);for(const row of await page.evaluate(extractMonitorItems,target))collected.set(row.external_id,row);}
      await onBatch({status:'processing',items:[...collected.values()].slice(0,500)});
    }catch(error){if(String(error?.message).includes('callback_not_persisted'))throw error;errors.push(`${target.name}: ${String(error?.message||'scan_failed').slice(0,250)}`);}
  }
  return {status:errors.length?'failed':'completed',items:[],...(errors.length?{error:errors.join(' · ').slice(0,1000)}:{})};
}
