import { unstable_cache } from "next/cache";
import {
    fetchRanking, fetchRankingVersion, fetchWeekVersion, rankingCacheSeconds, RANKING_SORT_COLUMNS,
    type TierKey, type RankingSort, type RankingPeriod,
} from "@/lib/supabase";
import { loadAiVideos, type AiKind } from "@/lib/ai-videos";
import { parseLength, type LengthKey } from "@/lib/video-length";

/**
 * 대시보드 랭킹 API.
 *
 * 브라우저 → 이 라우트(캐시) → Supabase 구조의 가운데 층이다.
 * 방문자가 몇 명이든 DB 조회는 캐시가 만료될 때만 일어나므로,
 * 트래픽이 늘어도 DB 부하가 늘지 않는다.
 *
 * 응답 형태는 기존 GitHub JSON 과 같은 ViralVideo[] 라서,
 * 화면 코드는 fetch 주소만 바꾸면 된다. (channel_id, sub_tier 가 추가로 붙지만
 * 기존 화면은 쓰지 않으므로 무시된다)
 */

// 데이터가 매시간 갱신되므로 요청 시점에 캐시 여부를 판단한다.
export const dynamic = "force-dynamic";

const AI_KINDS: AiKind[] = ["drama", "music", "ani", "other"];

const VALID_TIERS: TierKey[] = ["all", "tier1", "tier2", "tier3", "micro"];

/**
 * 캐시는 tier·origin·lang·format·category·sort·limit·offset 조합 + 데이터 버전마다 따로 잡는다.
 * (format·category·sort 는 2026-10-16 추가. fetchRanking 주석 참고)
 *
 * [2026-09-18] 버전(updated_at)을 키에 넣었다. 전에는 30분 고정이라 매시
 * 25분에 바뀌는 데이터와 어긋나 한 시간 넘게 옛 스냅샷이 나가곤 했다.
 * 버전 조회는 1행짜리라 수 ms 이고, 그마저도 앞단 CDN 캐시가 대부분 막는다.
 * revalidate 는 옛 버전 항목을 치우기 위한 상한일 뿐이다.
 */
const REVALIDATE_SECONDS = 3600;

type Origin = "DOMESTIC" | "IMPORTED" | undefined;

type Format = "Shorts" | "Long-form" | undefined;

// [2026-12-23] v7: 응답에 duration_sec 이 붙고 길이 구간(len)이 생겼다.
// [2026-11-08] v6: 응답에 published_at 이 붙고 '7일 안'(period=7d)이 생겼다. 옛 항목을 쓰지 않게 올린다.
const cachedRanking = (
    version: string, tier: TierKey, origin: Origin, lang: string[], exceptLang: string[],
    format: Format, category: string | undefined, sort: RankingSort, period: RankingPeriod,
    limit: number, offset: number, ai: { key: string; ids: string[] } | null, length: LengthKey | null,
) =>
    unstable_cache(
        () => fetchRanking({ tier, origin, lang, exceptLang, format, category, sort, period, limit, offset, ids: ai?.ids, length: length ?? undefined }),
        ["api-ranking-v7", version, period, tier, origin ?? "all",
         lang.length ? lang.join(",") : exceptLang.length ? `-${exceptLang.join(",")}` : "any",
         format ?? "any", category ?? "any", sort, String(limit), String(offset), ...(ai ? [ai.key] : []), ...(length ? [`len-${length}`] : [])],
        { revalidate: REVALIDATE_SECONDS },
    )();

// 언어 코드는 'en', 'hi', 'zh' 처럼 소문자 2~3자다. 그 밖의 값은 캐시 키만
// 늘리고 결과는 빈 배열이라 받지 않는다.
const LANG_RE = /^[a-z]{2,3}$/;
const MAX_LANGS = 20;

// [2026-12-19] 쉼표로 여러 개를 받는다. 고른 순서가 달라도 같은 캐시를 쓰게 정렬한다.
function parseLangs(raw: string | null): string[] {
    if (!raw) return [];
    return [...new Set(raw.split(",").filter((v) => LANG_RE.test(v)))].sort().slice(0, MAX_LANGS);
}

// 카테고리는 YouTube 영문 이름('People & Blogs' 등)이다. 그 밖의 값은 캐시 키만 늘린다.
const CATEGORY_RE = /^[A-Za-z &]{2,40}$/;

function toInt(v: string | null, fallback: number): number {
    // Number(null) 은 0 이라, 값이 없을 때 limit 이 0(빈 응답)이 되던 것을 막는다.
    if (v === null || v.trim() === "") return fallback;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);

    const rawTier = searchParams.get("tier") ?? "all";
    const tier = (VALID_TIERS as string[]).includes(rawTier)
        ? (rawTier as TierKey)
        : "all";

    // 지역 필터. 값이 없거나 이상하면 전체로 둔다.
    const rawOrigin = searchParams.get("origin");
    const origin: Origin =
        rawOrigin === "DOMESTIC" || rawOrigin === "IMPORTED" ? rawOrigin : undefined;

    // 언어 필터. 해외 탭에서만 의미가 있지만 서버는 조합을 제한하지 않는다.
    // lang = 이 언어만, langx = 이 언어 빼고. 둘 다 오면 lang 만 쓴다.
    const lang = parseLangs(searchParams.get("lang"));
    const exceptLang = lang.length ? [] : parseLangs(searchParams.get("langx"));

    const rawFormat = searchParams.get("format");
    const format: Format = rawFormat === "Shorts" || rawFormat === "Long-form" ? rawFormat : undefined;

    const rawCategory = searchParams.get("category");
    const category = rawCategory && CATEGORY_RE.test(rawCategory) ? rawCategory : undefined;

    const rawSort = searchParams.get("sort") ?? "hourly_views";
    const sort: RankingSort = Object.hasOwn(RANKING_SORT_COLUMNS, rawSort) ? (rawSort as RankingSort) : "hourly_views";

    // [2026-11-08] 범위. '7d' 만 받고 나머지는 지금까지의 순위로 본다.
    const period: RankingPeriod = searchParams.get("period") === "7d" ? "7d" : "new";

    // 상한을 두지 않으면 한 번에 수만 행을 요청해 응답이 커진다.
    const limit = Math.min(toInt(searchParams.get("limit"), 500), 1000);
    const offset = toInt(searchParams.get("offset"), 0);

    // [2026-12-20] 제작자가 AI 라고 적은 영상만. 'all' 또는 종류 하나.
    const rawAi = searchParams.get("ai");
    const aiKind = rawAi === "all" || AI_KINDS.includes(rawAi as AiKind) ? (rawAi as AiKind | "all") : null;

    // [2026-12-23] 영상 길이 구간
    const length = parseLength(searchParams.get("len"));

    try {
        const ai = aiKind ? await loadAiVideos(aiKind) : null;
        const { version: baseVersion, syncedAt } = await fetchRankingVersion();
        // '7일 안'은 두 표를 합친 것이라 7일 쪽 표가 바뀐 시각도 버전에 넣는다.
        const weekSyncedAt = period === "7d" ? await fetchWeekVersion() : "";
        const version = period === "7d" ? `${baseVersion}|${weekSyncedAt}` : baseVersion;
        const rows = await cachedRanking(version, tier, origin, lang, exceptLang, format, category, sort, period, limit, offset, ai, length);
        // CDN 캐시는 다음 스냅샷이 올 때까지만. 그 뒤엔 짧게 잡아 자주 확인한다.
        // stale-while-revalidate 를 두지 않는 이유: 만료 뒤 옛 응답을 내보내며
        // 뒤에서 갱신하면, 그 옛 응답이 또 한 시간 캐시되는 일이 있었다.
        // '7일 안': 기본 순위는 바뀌었는데 7일 쪽이 아직이면(매시 2~6분 사이) 2분 뒤 다시 확인한다.
        const weekBehind = period === "7d" && (!weekSyncedAt || Date.parse(weekSyncedAt) < Date.parse(syncedAt));
        // AI 목록은 순위 적재 몇 분 뒤에 바뀐다. 아직이면 같은 방식으로 자주 확인한다.
        const aiBehind = ai !== null && Date.parse(ai.syncedAt) < Date.parse(syncedAt);
        const sMaxAge = weekBehind || aiBehind ? 120 : rankingCacheSeconds(syncedAt);
        return new Response(JSON.stringify(rows), {
            status: 200,
            headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": `public, max-age=60, s-maxage=${sMaxAge}`,
                "X-Data-Version": version,
            },
        });
    } catch (e) {
        // 화면이 빈 배열을 받으면 "데이터 없음"으로 오해할 수 있으므로
        // 실패는 명시적으로 500 으로 알린다. 호출부가 에러 메시지를 띄운다.
        const msg = e instanceof Error ? e.message : String(e);
        return new Response(JSON.stringify({ error: msg }), {
            status: 500,
            headers: { "Content-Type": "application/json; charset=utf-8" },
        });
    }
}
