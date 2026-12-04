import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SEARCHES,parseSearch,collect,mergeResults } from './monitor_private_jobs.mjs';
import { privatePosts,privateRegionMatches,privateDetail,privateSearchPanel } from '../ui/private-jobs.js';
import { filteredPosts,statusOf } from '../ui/core.js';
import { isSeoulGyeonggi,limitPrivateScan } from '../ui/job-region.js';
const html=provider=>readFileSync(new URL(`./fixtures/private-${provider}.html`,import.meta.url),'utf8');
const checked='2026-12-04T07:00:00.000Z';

test('공개 검색 HTML에서 업체·제목·지역·조건을 읽고 학교로 분류하지 않는다',()=>{
  const saramin=parseSearch(html('saramin'),SEARCHES[1],checked)[0];
  assert.equal(saramin.company,'(주)코더랜드');
  assert.equal(saramin.title,'[재택] 초중등 온라인 1:1 코딩강사 (화상수업 튜터)');
  assert.equal(saramin.location,'서울 강남구');
  assert.equal(saramin.deadlineText,'상시채용');
  assert.equal(saramin.postedDate,'2026-11-12');
  assert.ok(saramin.conditions.includes('20,000 원'));
  assert.equal(saramin.schoolId,null);
  assert.equal(statusOf(saramin).key,'unknown');
  const jk=parseSearch(html('jobkorea'),SEARCHES[2],checked)[0];
  assert.equal(jk.company,'㈜교학사');
  assert.equal(jk.location,'서울 마포구');
  assert.match(jk.title,/2027학년도/);
  assert.equal(jk.url,'https://www.jobkorea.co.kr/Recruit/GI_Read/50300906');
  assert.equal(jk.deadlineDate,null);
  const noLocation=html('saramin').replace(/<span><a target="_blank" href="\/zf_user\/area-recruit[\s\S]*?<\/span>/,'');
  const missing=parseSearch(noLocation,SEARCHES[1],checked)[0];
  assert.equal(missing.location,'');
  assert.ok(missing.conditions.includes('경력무관'));
});

test('두 키워드에 나온 동일 플랫폼 공고는 하나로 합치고 검색 분야를 보존한다',()=>{
  const row=parseSearch(html('saramin'),SEARCHES[0],checked)[0];
  const rows=mergeResults(SEARCHES.slice(0,2).map((s,i)=>({...s,status:i?'ok':'error',items:[row]})));
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].categories,['방과후','코딩강사']);
  assert.equal(rows[0].stale,false);
  assert.equal(filteredPosts(rows,[],{category:'코딩강사',source:'사람인'}).length,1);
});

test('접근 실패나 HTML 변경 시 기존 자료와 성공 시각을 유지하고 실패를 표시한다',async()=>{
  const previous=await collect({},async url=>html(url.includes('saramin')?'saramin':'jobkorea'),checked);
  assert.ok(previous.searches.every(s=>s.status==='ok'));
  const broken=await collect(previous,async()=>'<html>Access denied</html>','2026-12-05T07:00:00.000Z');
  assert.equal(broken.items.length,previous.items.length);
  assert.ok(broken.searches.every(s=>s.status==='error'&&s.lastSuccessAt===checked));
  assert.ok(broken.items.every(p=>p.stale&&p.checkedAt===checked));
  assert.match(privateSearchPanel(broken),/갱신 실패/);
  assert.throws(()=>parseSearch('<div data-sentry-component="CardJob">broken',SEARCHES[2],checked));
});

test('운영직을 보존하고 지역·출처·키워드 검색과 안전한 상세 표시를 지원한다',()=>{
  const row={...parseSearch(html('saramin'),SEARCHES[0],checked)[0],title:'방과후 운영팀장',company:'성남교육',location:'경기 성남시',conditions:['정규직'],stale:true};
  const posts=privatePosts({items:[row]});
  assert.equal(filteredPosts(posts,[],{query:'운영팀장'}).length,1);
  assert.equal(filteredPosts(posts,[],{query:'정규직'}).length,1);
  assert.equal(privateRegionMatches(row,'seongnam'),true);
  assert.equal(privateRegionMatches({...row,location:'부산',company:'부산교육',title:'강사'},'capital'),false);
  assert.match(privateDetail(row),/이전에 확인한 공고/);
  assert.doesNotMatch(privateDetail({...row,title:'<script>alert(1)</script>',url:'javascript:alert(1)'}),/<script>|href="javascript:/);
});

test('서울·경기 제한은 제목의 지역명과 무관하며 초기화·이전 자료에도 적용된다',async()=>{
  const base=parseSearch(html('saramin'),SEARCHES[0],checked)[0];
  for(const location of ['서울 강남구','서울특별시 마포구','경기 성남시','경기도 수원시','경기전체']) {
    assert.equal(isSeoulGyeonggi({...base,location}),true,location);
  }
  for(const location of ['인천 서구','부산 강서구','경남 창원시','전국','']) {
    assert.equal(isSeoulGyeonggi({...base,location,title:'서울 코딩강사 재택 모집'}),false,location);
  }
  const rows=[base,{...base,id:'outside',location:'인천 서구'},{...base,id:'unknown',location:''}];
  const old={items:rows,searches:[{...SEARCHES[0],items:rows,lastSuccessAt:checked}]};
  assert.equal(limitPrivateScan(old).searches[0].items.length,1);
  assert.equal(privatePosts(old).length,1);
  assert.equal(filteredPosts(privatePosts(old),[],{}).length,1);
  const failed=await collect(old,async()=>{throw Error('network failure');});
  assert.equal(failed.items.length,1);
  assert.equal(failed.items[0].id,base.id);
  assert.equal(privateRegionMatches({...base,location:'인천 서구'},'capital'),false);
  assert.equal(privateRegionMatches(base,'seoul'),true);
  assert.equal(privateRegionMatches(base,'gyeonggi'),false);
});
