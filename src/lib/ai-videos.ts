import { unstable_cache } from "next/cache";
import { supabase } from "@/lib/supabase";

/**
 * [2026-12-20] 제작자가 제목·태그에 AI 로 만들었다고 적은 영상 목록 (게시판 요청, 12-22 부터 해외도).
 * 고르는 규칙과 적재는 utube_rank/ai_videos.py — 순위를 싣는 시각마다 public.ai_video 를 고친다.
 * 유튜브 API 는 남의 영상의 AI 표시를 주지 않아서, 우리가 추측하지 않고 제작자가 적은 말만 쓴다.
 */
export type AiKind = "drama" | "music" | "ani" | "other";

const PAGE = 1000; // Supabase 가 한 번에 주는 최대 행 수
const MAX_PAGES = 10;

/** 목록 전체. syncedAt 이 열쇠라 목록이 바뀔 때만 다시 읽는다. */
const loadList = (syncedAt: string) => unstable_cache(
    async () => {
        const all: { video_id: string; kind: AiKind }[] = [];
        for (let i = 0; i < MAX_PAGES; i++) {
            const { data, error } = await supabase().from("ai_video").select("video_id,kind")
                .order("video_id").range(i * PAGE, (i + 1) * PAGE - 1);
            if (error) throw new Error(`AI 영상 목록 조회 실패: ${error.message}`);
            all.push(...((data ?? []) as { video_id: string; kind: AiKind }[]));
            if ((data ?? []).length < PAGE) break;
        }
        return all;
    },
    ["ai-video-list-v1", syncedAt],
    { revalidate: 3600 },
)();

export async function loadAiVideos(kind: AiKind | "all"): Promise<{ key: string; syncedAt: string; ids: string[] }> {
    const { data, error } = await supabase().from("ai_video").select("synced_at").limit(1).maybeSingle();
    if (error || !data) throw new Error(`AI 영상 목록 조회 실패: ${error?.message ?? "비어 있음"}`);
    const syncedAt = (data as { synced_at: string }).synced_at;
    const list = await loadList(syncedAt);
    return {
        key: `ai-${kind}-${syncedAt}`,
        syncedAt,
        ids: list.filter((v) => kind === "all" || v.kind === kind).map((v) => v.video_id),
    };
}
