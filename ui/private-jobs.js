import { escapeHtml as h, safeUrl, seoulDate } from './core.js?v=20261204-private';
import { isSeoulGyeonggi, PRIVATE_SCOPE } from './job-region.js';

export function privatePosts(scan) {
  return (scan.items || []).filter(isSeoulGyeonggi).map(p=>({...p,kind:'private',schoolId:null,schoolName:p.company,
    url:safeUrl(p.url),year:Number(p.postedDate?.slice(0,4)) || null}));
}
export function privateRegionMatches(post,region) {
  if(!region) return true;
  const text=[post.location,post.title].join(' ');
  if(!isSeoulGyeonggi(post)) return false;
  if(region==='capital') return true;
  if(region==='seoul') return /^서울/.test(post.location);
  if(region==='gyeonggi') return /^경기/.test(post.location);
  if(region==='seongnam') return /성남|분당|판교/.test(text);
  if(region==='remote') return /재택|비대면|온라인/.test(text);
  return false;
}
const link=(url,label,cls='')=>safeUrl(url)?`<a class="${cls}" href="${h(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`:'';
const date=value=>value?seoulDate(new Date(value)).replaceAll('-','.'):'성공 이력 없음';
export function privateSearchPanel(scan) {
  return `<p>방과후 운영팀장·교육사업 담당자·강사와 코딩강사 공고를 함께 찾습니다. ${h(PRIVATE_SCOPE)}</p><div class="private-searches">${(scan.searches || []).map(s=>`<div>${link(s.url,`${s.name} · ${s.keyword} 원본 검색(전국) ↗`)}<small class="${s.status==='ok'?'':'scan-fail'}">${s.status==='ok'?`서울·경기 ${s.items.length}건 · ${s.pages}페이지 확인`:'갱신 실패 · 이전 자료 유지'}<br>최근 성공 ${date(s.lastSuccessAt)}</small>${s.status!=='ok'?`<small>${h(s.error)}</small>`:''}</div>`).join('')}</div><label class="private-region-label" for="privateRegion">업체 근무지역 <select id="privateRegion"><option value="">서울·경기 전체</option><option value="seoul">서울</option><option value="gyeonggi">경기</option><option value="seongnam">성남·분당·판교</option><option value="remote">재택·온라인</option></select></label><p class="detail-note">서울·경기 포함 여부는 검색 결과의 근무지역 표기로 판단합니다. 성남·재택 세부 필터에는 제목도 참고합니다. 실제 배치 학교와 출근 장소는 원문에서 확인하세요. 다른 채용 사이트에 같은 업체 공고가 올라온 경우에는 각각 표시합니다.</p>`;
}
export function privateDetail(post) {
  return `<p class="detail-kicker">업체 채용 상세</p><div class="tags"><span class="tag source">${h(post.sources[0]?.name)}</span>${post.categories.map(c=>`<span class="tag">검색: ${h(c)}</span>`).join('')}</div><h3>${h(post.company)}</h3><p class="detail-address">${h(post.location || '지역은 원문에서 확인하세요.')}</p><p class="detail-title">${h(post.title)}</p><dl><div><dt>검색 결과 조건</dt><dd>${h(post.conditions?.join(' · ') || '원문 확인')}</dd></div><div><dt>마감 표기</dt><dd>${h(post.deadlineText || '검색 결과에 표시되지 않음')}</dd></div><div><dt>게시일</dt><dd>${post.postedDate?h(post.postedDate):'미확인'}</dd></div><div><dt>수집 확인</dt><dd>${date(post.checkedAt)}</dd></div></dl>${post.stale?'<p class="notice warn">최근 검색 갱신에 실패하여 이전에 확인한 공고를 표시합니다.</p>':''}${link(post.url,'채용 공고 원문 보기 ↗','primary-button')}<p class="detail-note">검색 결과에 표시된 정보입니다. 연봉·시급의 지급 단위, 근무형태, 실제 배치 학교와 자격요건은 원문에서 확인하세요. 마감일의 연도·시각을 확인하지 못한 공고는 모집 중으로 단정하지 않습니다.</p>`;
}
