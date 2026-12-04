import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const SEARCHES = ['saramin','jobkorea'].flatMap(provider => ['방과후','코딩강사'].map(keyword => ({
  id:`${provider}:${keyword}`, provider, name:provider==='saramin'?'사람인':'잡코리아', keyword,
  url:searchUrl(provider,keyword,1)
})));
export function searchUrl(provider, keyword, page) {
  return provider==='saramin'
    ? `https://www.saramin.co.kr/zf_user/search?searchword=${encodeURIComponent(keyword)}&recruitPage=${page}&recruitPageCount=40`
    : `https://www.jobkorea.co.kr/Search/?stext=${encodeURIComponent(keyword)}&Page_No=${page}`;
}
function text(html='') {
  return html.replace(/<[^>]*>/g,' ').replace(/&#(x[\da-f]+|\d+);/gi,(_,n)=>String.fromCodePoint(n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_,n)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '}[n])).replace(/\s+/g,' ').trim();
}
const field = (html, pattern) => text(html.match(pattern)?.[1]);

export function parseSearch(html, search, checkedAt) {
  const chunks = search.provider==='saramin'
    ? html.split(/<div\b[^>]*class="item_recruit"/).slice(1)
    : html.split(/<div\b[^>]*data-sentry-component="CardJob"/).slice(1);
  if (!chunks.length) throw Error('검색 공고를 확인하지 못했습니다. 검색 화면 변경 또는 접근 제한 여부를 확인해야 합니다.');
  return chunks.map(chunk => {
    let id,title,company,location,conditions=[],deadlineText='',postedDate=null;
    if(search.provider==='saramin') {
      id=chunk.match(/^\s*value="(\d+)"/)?.[1];
      title=field(chunk,/<h2\b[^>]*class="job_tit"[^>]*>([\s\S]*?)<\/h2>/);
      company=field(chunk,/<strong\b[^>]*class="corp_name"[^>]*>([\s\S]*?)<\/strong>/);
      const condition=chunk.match(/<div\b[^>]*class="job_condition"[^>]*>([\s\S]*?)<\/div>/)?.[1] || '';
      const spans=[...condition.matchAll(/<span\b[^>]*>([\s\S]*?)<\/span>/g)].map(m=>m[1]);
      location=text(spans.find(s=>s.includes('/area-recruit/')) || '');
      conditions=spans.filter(s=>!s.includes('/area-recruit/')).map(text);
      deadlineText=field(chunk,/<span\b[^>]*class="date"[^>]*>([\s\S]*?)<\/span>/);
      const date=chunk.match(/등록일\s+(\d{2})\/(\d{2})\/(\d{2})/);
      if(date) postedDate=`20${date[1]}-${date[2]}-${date[3]}`;
    } else {
      id=chunk.match(/\/Recruit\/GI_Read\/(\d+)/)?.[1];
      title=field(chunk,/<a\b[^>]*data-sentry-component="Title"[^>]*>([\s\S]*?)<\/a>/);
      company=field(chunk,/<span\b[^>]*class="truncate text-gray700 text-typo-b2-16"[^>]*>([\s\S]*?)<\/span>/);
      location=field(chunk,/<span\b[^>]*class="truncate text-gray900 text-typo-b4-14"[^>]*>([\s\S]*?)<\/span>/);
      conditions=[...chunk.matchAll(/<span\b[^>]*class="flex-shrink-0 text-gray700 text-typo-c1-13"[^>]*>([\s\S]*?)<\/span>/g)].map(m=>text(m[1]));
    }
    if(!id || !title || !company) throw Error('검색 공고 형식이 변경되어 이번 검색 결과를 반영하지 않았습니다.');
    return {id:`${search.provider}:${id}`,kind:'private',provider:search.provider,company,schoolName:company,schoolId:null,title,
      location,conditions,deadlineText,postedDate,deadlineDate:null,startDate:null,checkedAt,
      url:search.provider==='saramin'?`https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=${id}`:`https://www.jobkorea.co.kr/Recruit/GI_Read/${id}`,
      searchIds:[search.id],categories:[search.keyword],sources:[{name:search.name,url:search.url}]};
  });
}

export function mergeResults(searches) {
  const items=new Map();
  for(const search of searches) for(const row of search.items || []) {
    const existing=items.get(row.id);
    if(!existing) { items.set(row.id,{...row,searchIds:[search.id],categories:[search.keyword],stale:search.status!=='ok'}); continue; }
    const searchIds=[...new Set([...existing.searchIds,search.id])],categories=[...new Set([...existing.categories,search.keyword])];
    const stale=existing.stale && search.status!=='ok';
    if(row.checkedAt>existing.checkedAt) Object.assign(existing,row);
    Object.assign(existing,{searchIds,categories,stale});
  }
  return [...items.values()];
}

export async function collect(previous={}, fetchPage=async url=>{
  const response=await fetch(url,{signal:AbortSignal.timeout(30000),headers:{'User-Agent':'Mozilla/5.0','Accept-Language':'ko-KR,ko;q=0.9'}});
  if(!response.ok) throw Error(`HTTP ${response.status}`);
  return response.text();
}, checkedAt=new Date().toISOString()) {
  const searches=[];
  for(const search of SEARCHES) {
    const old=previous.searches?.find(s=>s.id===search.id);
    try {
      const items=new Map(); let pages=0;
      for(let page=1;page<=3;page++) {
        const html=await fetchPage(searchUrl(search.provider,search.keyword,page));
        const rows=parseSearch(html,search,checkedAt);
        const newRows=rows.filter(r=>!items.has(r.id));
        if(!newRows.length) throw Error('페이지 이동 결과를 확인하지 못했습니다. 이전 수집 자료를 유지합니다.');
        rows.forEach(r=>items.set(r.id,r)); pages++;
        const hasNext=search.provider==='saramin'?new RegExp(`page="${page+1}"`).test(html):new RegExp(`Page_No=${page+1}(?:["&])`).test(html);
        if(!hasNext) break;
      }
      searches.push({...search,status:'ok',checkedAt,lastSuccessAt:checkedAt,pages,items:[...items.values()]});
    } catch(error) {
      searches.push({...search,status:'error',checkedAt,lastSuccessAt:old?.lastSuccessAt || null,pages:old?.pages || 0,error:String(error.message),items:old?.items || []});
    }
  }
  return {generatedAt:checkedAt,scope:'전국 키워드 검색 결과의 앞 3페이지까지 수집합니다. 전체 공고 목록이 아니며 광고·유사 키워드 공고가 포함될 수 있습니다.',searches,items:mergeResults(searches)};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const path=new URL('../data/private_jobs.json',import.meta.url);
  const previous=JSON.parse(await readFile(path,'utf8').catch(()=>'{}'));
  const data=await collect(previous);
  await writeFile(path,JSON.stringify(data,null,2)+'\n');
  console.log(JSON.stringify({count:data.items.length,searches:data.searches.map(({name,keyword,status,pages,items,error})=>({name,keyword,status,pages,count:items.length,error}))},null,2));
}
