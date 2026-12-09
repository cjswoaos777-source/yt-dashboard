import { unstable_cache } from "next/cache";
import { isSupabase } from "@/lib/datasource";
import { supabase } from "@/lib/supabase";

/**
 * [2026-12-09] 쿠팡 쇼핑 영상 순위 (/shopping).
 *
 * 파이프라인(utube_rank/shop_page.py)이 2시간마다 Supabase shopping_reports 'latest' 한 행을 덮어쓴다.
 * 원본은 BigQuery shopping(쿠팡 파트너스 문구·링크가 설명란에 있는 영상, 30일 보관)이고,
 * 사람이 확인한 제품 채널만 들어 있다(새 채널은 매일 08:30 예약 작업이 확인).
 */

export interface ShopVideo {
    id: string; t: string; ch: string; cid: string; subs: number; views: number; likes: number;
    gain24: number; s: boolean; age_d: number; cats: string[];
}
export interface ShopChannel { cid: string; ch: string; subs: number; n: number; hits: number; avg: number; best: string }
export interface ShopWindow {
    total: number;
    over: { shorts: number; long: number };
    top_shorts: ShopVideo[]; top_long: ShopVideo[];
    small_shorts: ShopVideo[]; small_long: ShopVideo[];
    rising?: ShopVideo[];
    channels: ShopChannel[];
    cat_counts: Record<string, number>;
}
export interface ShopReport {
    generated_at: string;
    th: { shorts: number; long: number };
    cats: { key: string; label: string }[];
    windows: Record<"7" | "30", ShopWindow>;
    cat_trend: { key: string; label: string; now: number; prev: number }[];
}

const getFromSupabase = unstable_cache(
    async (): Promise<ShopReport> => {
        const { data, error } = await supabase()
            .from("shopping_reports")
            .select("payload")
            .eq("id", "latest")
            .maybeSingle();
        if (error) throw new Error(`Supabase 쇼핑 순위 조회 실패: ${error.message}`);
        if (!data?.payload) throw new Error("쇼핑 순위가 아직 없습니다");
        return data.payload as ShopReport;
    },
    ["sb-shopping-v1"],
    // 2시간마다 새로 만들어진다. 30분 캐시면 늦어도 2시간 30분 안에 반영된다.
    { revalidate: 1800 },
);

export async function getShopping(): Promise<ShopReport | null> {
    if (!isSupabase) return null;
    try {
        return await getFromSupabase();
    } catch {
        return null;
    }
}
