export function isSeoulGyeonggi(post) {
  // Use the location field, not company names or unrelated place names in titles.
  return /^(서울|경기)(특별시|도|전체|\s|$)/.test(String(post.location || '').trim());
}

export const PRIVATE_SCOPE = '서울·경기 근무지역으로 표시된 공고만 제공합니다. 전국 키워드 검색의 앞 3페이지에서 선별하며, 인천·그 밖의 지역·지역 미확인 공고는 제외합니다. 전체 공고 목록은 아닙니다.';

export function limitPrivateScan(scan) {
  return {...scan,scope:PRIVATE_SCOPE,
    items:(scan.items || []).filter(isSeoulGyeonggi),
    searches:(scan.searches || []).map(s=>({...s,items:(s.items || []).filter(isSeoulGyeonggi)}))};
}
