import { LENGTHS, type LengthKey } from "@/lib/video-length";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ViralVideo } from "@/lib/viral-types";

/**
 * Supabase 읽기 계층.
 *
 * 이 파일은 서버(API Route)에서만 쓴다. 브라우저는 여기를 거치지 않고
 * /api/* 를 부른다 — 이유는 datasource.ts 주석 참조.
 *
 * 쓰기는 파이프라인(utube_rank/sync_supabase.py)이 매시간 TRUNCATE + COPY 로
 * 통째로 갈아끼운다. 프론트는 읽기만 하며, anon 키는 RLS 로 SELECT 만 허용된다.
 */

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let _client: SupabaseClient | null = null;

/**
 * [2026-12-16] Supabase 요청 하나가 기다리는 최대 시간(ms).
 *
 * 12-16 06:05~07:24 Supabase(Nano)가 멈췄을 때 요청이 답을 못 받고 매달려, 채널 상세 한 번이
 * 평소 1초 → 200초 넘게 걸렸다(Vercel 'Function Duration 22배' 경고, 실행 시간만큼 요금).
 * 평소 조회는 수십 ms~2초 안쪽이고 DB 쪽 anon 제한도 3초라, 10초를 넘기면 이미 고장으로 보고 끊는다.
 * 끊으면 호출부는 평소 실패와 똑같이 처리한다(오류 화면 또는 저장된 화면).
 */
const REQUEST_TIMEOUT_MS = 10_000;

/**
 * 시간 제한을 붙인 fetch.
 *
 * AbortController.abort() 로 끊어 'AbortError' 가 나게 한다. postgrest-js 는 AbortError 면 다시
 * 시도하지 않고 바로 던진다(다른 네트워크 오류는 1·2·4초 쉬며 3번 더 시도해, 끊고 또 기다리게 된다).
 * 520·503 처럼 빨리 돌아오는 일시 오류의 재시도는 그대로 둔다.
 */
function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
    const outer = init?.signal;
    if (outer) {
        if (outer.aborted) ctrl.abort();
        else outer.addEventListener("abort", () => ctrl.abort(), { once: true });
    }
    return fetch(input, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

/** 클라이언트를 만들어 재사용한다. 환경변수가 없으면 명확히 실패시킨다. */
export function supabase(): SupabaseClient {
    if (!URL || !ANON) {
        throw new Error(
            "Supabase 환경변수가 없습니다. " +
            "NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY 를 확인하세요.",
        );
    }
    if (!_client) {
        _client = createClient(URL, ANON, {
            auth: { persistSession: false },
            global: { fetch: fetchWithTimeout },
        });
    }
    return _client;
}

/** 대시보드가 쓰는 구독자 구간 키. GitHub 파일 분할과 이름을 맞춘다. */
export type TierKey = "all" | "tier1" | "tier2" | "tier3" | "micro";

/**
 * PostgREST 한 번에 가져올 수 있는 최대 행 수.
 *
 * Supabase 기본 상한이 1,000행이라 그 이상은 range 로 나눠 받아야 한다.
 * 대시보드는 화면에 수백 개를 넘게 뿌리지 않으므로 여기서 상한을 두고,
 * 더 깊이 보는 것은 페이지네이션으로 푼다(5단계 이후).
 */
const MAX_ROWS = 1000;

/** ViralVideo 로 그대로 매핑되도록 컬럼을 고정한다. 순서가 아니라 이름으로 받는다. */
const VIDEO_COLUMNS =
    "video_id,title,channel_title,channel_id,video_type,origin_type," +
    "category_name,sub_tier,total_views,total_likes,total_comments," +
    "hourly_view_increase,hourly_like_increase,hourly_comment_increase,updated_at," +
    "audio_lang,published_at,duration_sec";

export interface RankingRow extends ViralVideo {
    /** GitHub JSON 에는 없던 값. 영상 카드에서 채널 페이지로 이동할 때 쓴다. */
    channel_id: string | null;
    sub_tier: string;
    /** 오디오 언어 기본 코드. 파이프라인이 채우기 전 행은 null. */
    audio_lang: string | null;
}

/**
 * [2026-11-08] 순위 범위. 'new' 는 지금까지의 순위(video_ranking = 매일 오후 5시 수집 + 매시간 새 영상),
 * '7d' 는 올라온 지 7일 안 된 영상 전체(video_ranking_7d = video_ranking + 7일 추적 영상,
 * utube_rank/sql/steps/22_video_ranking_week.sql). 다른 페이지는 모두 'new' 를 읽는다.
 */
export type RankingPeriod = "new" | "7d";
const RANKING_SOURCE: Record<RankingPeriod, string> = {
    new: "video_ranking",
    "7d": "video_ranking_7d",
};

/**
 * 급상승 랭킹.
 *
 * GitHub 파일은 조합별 상위 50위만 담고 있어 전체의 12% 만 나갔다.
 * 여기서는 컷 없이 정렬해 원하는 만큼 잘라 쓴다.
 */
/** 랭킹 정렬 기준 → 컬럼. 화면의 SortKey 와 같은 이름을 쓴다. */
export const RANKING_SORT_COLUMNS = {
    hourly_views: "hourly_view_increase",
    total_views: "total_views",
    hourly_likes: "hourly_like_increase",
    hourly_comments: "hourly_comment_increase",
} as const;
export type RankingSort = keyof typeof RANKING_SORT_COLUMNS;

export async function fetchRanking(opts: {
    tier?: TierKey;
    /**
     * 지역 필터. 서버에서 걸러야 하는 이유가 있다.
     *
     * 시간당 증가 상위는 해외가 압도한다(실측: 상위 1,000건 중 해외 943건 = 94%).
     * 지역 구분 없이 1,000건을 받아 화면에서 걸러내면 국내는 57건만 남아,
     * 없앴던 50위 컷이 사실상 되살아난다. 대시보드 기본값이 국내라 더 문제다.
     */
    origin?: "DOMESTIC" | "IMPORTED";
    /**
     * 오디오 언어 기본 코드 (en, hi, ja ...). 해외 탭의 언어 칩.
     *
     * 지역과 같은 이유로 서버에서 거른다 — 해외 상위 1,000건은 영어·힌디가
     * 절반이라, 화면에서 걸러내면 일본어 같은 언어는 몇 건 안 남는다.
     */
    lang?: string[];
    /** [2026-12-19] 뺄 언어. 언어를 모르는 영상(null)은 남긴다. lang 이 있으면 쓰지 않는다. */
    exceptLang?: string[];
    /**
     * [2026-10-16] 형식·카테고리·정렬도 서버에서 고른다.
     *
     * 전에는 (구간·지역·언어) 상위 1,000건을 받아 화면에서 걸렀다. 그러면 1,000건
     * 밖의 영상은 카테고리를 골라도 안 나왔다 — 국내 Education 339건 중 24건만,
     * Gaming 996건 중 72건만 보였다(국내 1,000위 컷이 시간당 5,700회). '누적 조회수'
     * 정렬도 그 1,000건 안에서만 줄을 세워 진짜 순서가 아니었다.
     * 이제 조합마다 그 조건 안의 상위 1,000건을 받는다. 캐시가 조합×데이터 버전이라
     * 조회는 조합당 시간에 한 번이고, 기존 색인으로 30ms 안팎이다.
     */
    format?: "Shorts" | "Long-form";
    category?: string;
    sort?: RankingSort;
    /** [2026-11-08] 'new'(기본) 또는 '7d'. RankingPeriod 주석 참고. */
    period?: RankingPeriod;
    /** [2026-12-20] 이 영상들만 (AI 영상 목록). 주소 길이 때문에 나눠 묻고 합쳐서 다시 줄 세운다. */
    ids?: string[];
    /** [2026-12-23] 영상 길이 구간 (video-length.ts). */
    length?: LengthKey;
    limit?: number;
    offset?: number;
}): Promise<RankingRow[]> {
    const limit = Math.min(opts.limit ?? 500, MAX_ROWS);
    const offset = Math.max(opts.offset ?? 0, 0);
    const sortColumn = RANKING_SORT_COLUMNS[opts.sort ?? "hourly_views"];

    if (opts.ids) {
        const { ids, ...rest } = opts;
        const chunks: string[][] = [];
        for (let i = 0; i < ids.length; i += ID_CHUNK) chunks.push(ids.slice(i, i + ID_CHUNK));
        const parts = await Promise.all(chunks.map((c) => queryRanking({ ...rest, limit: MAX_ROWS, offset: 0 }, c)));
        return parts.flat()
            .sort((a, b) => (b[sortColumn] ?? 0) - (a[sortColumn] ?? 0))
            .slice(offset, offset + limit);
    }
    return queryRanking(opts);
}

/** .in() 은 주소에 실려서 한 번에 너무 많이 넣을 수 없다 (영상 ID 11자 × 300 ≈ 3.6KB). */
const ID_CHUNK = 300;

async function queryRanking(opts: Omit<Parameters<typeof fetchRanking>[0], "ids">, ids?: string[]): Promise<RankingRow[]> {
    const tier = opts.tier ?? "all";
    const limit = Math.min(opts.limit ?? 500, MAX_ROWS);
    const offset = Math.max(opts.offset ?? 0, 0);
    const sortColumn = RANKING_SORT_COLUMNS[opts.sort ?? "hourly_views"];

    let q = supabase()
        .from(RANKING_SOURCE[opts.period ?? "new"])
        .select(VIDEO_COLUMNS)
        .order(sortColumn, { ascending: false })
        .range(offset, offset + limit - 1);

    // 'all' 은 구간 구분 없이 전체. 나머지는 sub_tier 로 좁힌다.
    if (tier !== "all") q = q.eq("sub_tier", tier);
    if (opts.origin) q = q.eq("origin_type", opts.origin);
    if (opts.lang?.length) q = q.in("audio_lang", opts.lang);
    // 값은 API 라우트가 소문자 2~3자 코드만 통과시킨다. NOT IN 만 쓰면 null 행이 함께 빠진다.
    else if (opts.exceptLang?.length) q = q.or(`audio_lang.is.null,audio_lang.not.in.(${opts.exceptLang.join(",")})`);
    if (opts.format) q = q.eq("is_shorts", opts.format === "Shorts");
    if (opts.category) q = q.eq("category_name", opts.category);
    const len = opts.length && LENGTHS.find((l) => l.key === opts.length);
    if (len) {
        q = q.gte("duration_sec", len.min);
        if (len.max) q = q.lt("duration_sec", len.max);
    }
    if (ids) q = q.in("video_id", ids);

    const { data, error } = await q;
    if (error) throw new Error(`Supabase ranking 조회 실패: ${error.message}`);
    return (data ?? []) as unknown as RankingRow[];
}

/**
 * 랭킹 데이터의 현재 버전.
 *
 * video_ranking 은 매시간 TRUNCATE + COPY 로 통째로 바뀌므로 모든 행의
 * updated_at 이 같다. 아무 행 하나만 읽으면 지금 어느 시각 스냅샷인지 안다
 * (정렬·집계 없이 1행이라 수 ms).
 *
 * [2026-09-18] 캐시를 이 버전으로 잠근다.
 *   전에는 "30분마다 갱신"이었는데 데이터는 매시 25분에 바뀌니 서로 어긋나,
 *   운 나쁘면 한 시간 넘게 옛 스냅샷이 나갔다. 버전을 캐시 키에 넣으면
 *   데이터가 바뀐 직후 첫 요청부터 새 스냅샷이고, 안 바뀌면 캐시가 그대로
 *   쓰인다. 파이프라인이 늦어도(18시는 18:47 에 들어온다) 잘못된 걸 오래
 *   보여주는 일이 없다.
 *
 * 실패하면 빈 문자열 — 호출부는 그냥 시간 기준 캐시로 동작한다.
 */
export async function fetchRankingVersion(): Promise<{ version: string; syncedAt: string }> {
    const { data, error } = await supabase()
        .from("video_ranking")
        .select("updated_at,synced_at")
        .limit(1)
        .maybeSingle();
    if (error || !data) return { version: "", syncedAt: "" };
    const row = data as unknown as { updated_at: string | null; synced_at: string | null };
    return { version: row.updated_at ?? "", syncedAt: row.synced_at ?? "" };
}

/**
 * [2026-11-08] '7일 안' 쪽 표(video_ranking_week)가 언제 바뀌었는지.
 *
 * 기본 순위는 매시 2분 무렵, 이 표는 7일 추적이 끝난 매시 6분 무렵에 바뀐다. 그래서 '7일 안'
 * 응답의 캐시 키에는 두 시각이 모두 들어가야 한다. 한 번에 통째로 넣어 모든 행이 같은 값이라 1행만 읽는다.
 * 실패하거나 비어 있으면 빈 문자열 — 호출부는 기본 순위 버전만으로 캐시한다.
 */
export async function fetchWeekVersion(): Promise<string> {
    const { data, error } = await supabase()
        .from("video_ranking_week")
        .select("synced_at")
        .limit(1)
        .maybeSingle();
    if (error || !data) return "";
    return (data as unknown as { synced_at: string | null }).synced_at ?? "";
}

/**
 * 랭킹 응답의 CDN 캐시 시간(초).
 *
 * 다음 스냅샷은 마지막 적재 + 1시간 무렵에 들어온다. 그때까지는 캐시해도
 * 손해가 없고, 그 뒤로는 새 버전이 언제 올지 모르니 짧게 잡아 자주 확인한다.
 * 확인 한 번은 버전 조회(수 ms) + 캐시 히트라 비용이 거의 없다.
 *
 *   막 적재됨(0분 경과)  → 다음 정각 27분까지 (최대 ~62분)
 *   50분 경과            → ~12분
 *   1시간 넘게 안 옴     → 2분마다 재확인 (파이프라인이 늦는 중)
 *
 * [2026-09-19] "직전 적재 + 62분"만 보면 직전 적재가 늦었던 시간(예: 12시가
 * 12:46 에 끝남)에 다음 스냅샷(13:24)이 제때 와도 13:48 까지 옛 캐시를 문다.
 * 파이프라인은 매시 25분경에 적재하므로 다음 정각 27분도 함께 상한으로 둔다.
 */
export function rankingCacheSeconds(syncedAt: string, now: Date = new Date()): number {
    const t = Date.parse(syncedAt);
    if (!Number.isFinite(t)) return 300;
    const nowMs = now.getTime();

    // 다음 스냅샷 예상 시각 = 이번 적재가 속한 정각 + 1시간 27분.
    // (13:24 적재 → 14:27, 12:46 처럼 늦게 끝난 적재도 → 13:27)
    // 분 단위 경계는 UTC 로 계산해도 KST 와 같다.
    const h = new Date(t);
    h.setUTCMinutes(0, 0, 0);
    const nextExpected = h.getTime() + (60 + 27) * 60 * 1000;

    if (nowMs >= nextExpected) return 120;          // 늦는 중 — 자주 확인
    return Math.min(Math.floor((nextExpected - nowMs) / 1000), 3600);
}

/**
 * 카테고리 목록.
 *
 * 지역·구간과 무관한 '전체 기준'이어야 한다. 사용자가 필터를 바꿨을 때
 * 선택지가 사라지면 안 되기 때문이다.
 *
 * PostgREST 는 DISTINCT 를 직접 지원하지 않아 한 컬럼만 넉넉히 받아 중복을
 * 없앤다. 텍스트 한 컬럼 1,000행이라 응답이 수십 KB 수준으로 가볍다.
 */
export async function fetchCategories(): Promise<string[]> {
    const { data, error } = await supabase()
        .from("video_ranking")
        .select("category_name")
        .not("category_name", "is", null)
        .limit(MAX_ROWS);
    if (error) throw new Error(`Supabase 카테고리 조회 실패: ${error.message}`);

    const set = new Set<string>();
    for (const r of (data ?? []) as { category_name: string | null }[]) {
        if (r.category_name) set.add(r.category_name);
    }
    return Array.from(set).sort();
}

/**
 * 벤치마킹 페이지용 채널 전체.
 *
 * 이 화면은 필터(리그·지역·구간·카테고리)와 정렬을 브라우저에서 하므로
 * 성장 중인 채널을 전부 들고 있어야 한다. 6,800개 안팎이라 요청당 1,000행
 * 상한을 넘어 range 로 나눠 받는다. 캐시(30분)를 끼고 있어 이 비용은
 * 한 번만 든다.
 *
 * sparkline_data 는 뺀다. 목록도 카드도 쓰지 않는데 전체의 대부분(7MB)을
 * 차지한다. GitHub 파일(1.4MB gzip)이 무거웠던 이유가 이것이다.
 */
const BENCH_COLUMNS =
    "channel_id,channel_title,target_date,tier,league_group,origin_type," +
    "main_category,is_new_channel,subscriber_count,total_view_count," +
    "damped_score,avg_daily_view_increase,avg_daily_sub_increase," +
    "top_video_views,video_thumbnail,channel_created_at";

/**
 * 벤치마킹 채널 한 페이지(최대 1,000행).
 *
 * 페이지 단위로 노출하는 이유: 전량(6,800행 ≈ 3.2MB)을 한 캐시 항목에 넣으면
 * Vercel Data Cache 의 항목당 2MB 제한에 걸려 캐시가 아예 안 된다. 페이지마다
 * 따로 캐시하면 항목당 470KB 라 안전하고, 호출부가 이어 붙이면 전량이 된다.
 *
 * 상위 N개로 잘라서 줄이는 방법은 쓰지 않는다. damped_score 상위 2,000개를
 * 재보니 국내 tier2·tier3 가 0개였다 — 필터를 걸면 빈 화면이 된다.
 */
export async function fetchBenchmarkPage(from: number): Promise<Record<string, unknown>[]> {
    const { data, error } = await supabase()
        .from("channel_ranking")
        .select(BENCH_COLUMNS)
        .gt("avg_daily_view_increase", 0)
        // 정렬 키가 있어야 페이지가 겹치거나 빠지지 않는다.
        .order("damped_score", { ascending: false })
        .order("channel_id")
        .range(from, from + MAX_ROWS - 1);
    if (error) throw new Error(`Supabase 벤치마킹 채널 조회 실패: ${error.message}`);
    // 스키마 타입을 안 넣은 클라이언트라 select 결과 타입이 어긋난다. unknown 을 거친다.
    return (data ?? []) as unknown as Record<string, unknown>[];
}

/** 페이지 크기. 호출부가 이 간격으로 fetchBenchmarkPage 를 돈다. */
export const BENCH_PAGE_SIZE = MAX_ROWS;

/** 벤치마킹 대상 채널 수. 몇 페이지를 받아야 하는지 정할 때 쓴다. */
export async function fetchBenchmarkCount(): Promise<number> {
    const { count, error } = await supabase()
        .from("channel_ranking")
        .select("channel_id", { count: "exact", head: true })
        .gt("avg_daily_view_increase", 0);
    if (error) throw new Error(`Supabase 벤치마킹 채널 수 조회 실패: ${error.message}`);
    return count ?? 0;
}

/**
 * 벤치마킹 페이지용 채널 전체.
 *
 * 개수를 먼저 세고 페이지를 한꺼번에 요청한다. 순차로 받으면 페이지당
 * 뭄바이 왕복이 쌓여 7페이지에 5초 가까이 걸렸다(실측 4.9s). 병렬이면
 * 가장 느린 한 페이지 시간으로 끝난다.
 *
 * pageLoader 를 넘기면 페이지 단위 캐시를 끼울 수 있다. API 라우트가
 * unstable_cache 로 감싼 로더를 넘겨 페이지마다 따로 캐시한다.
 */
export async function fetchBenchmarkChannels(
    pageLoader: (from: number) => Promise<Record<string, unknown>[]> = fetchBenchmarkPage,
): Promise<Record<string, unknown>[]> {
    const total = await fetchBenchmarkCount();
    const starts: number[] = [];
    for (let from = 0; from < total; from += BENCH_PAGE_SIZE) starts.push(from);
    const pages = await Promise.all(starts.map((from) => pageLoader(from)));
    return pages.flat();
}

/**
 * 이 스냅샷이 몇 시 기준인지. 화면에 "N시 기준"으로 표시된다.
 *
 * [2026-10-22] 정렬을 뺐다. 모든 행이 같은 값이라 아무 행이면 되는데, updated_at 에
 * 인덱스가 없어 정렬하면 8만 행을 다 훑었고 가끔 3초 제한에 걸려 실패했다.
 */
export async function fetchUpdatedAt(): Promise<string | null> {
    const { data, error } = await supabase()
        .from("video_ranking")
        .select("updated_at")
        .limit(1);
    if (error) throw new Error(`Supabase updated_at 조회 실패: ${error.message}`);
    return data?.[0]?.updated_at ?? null;
}
